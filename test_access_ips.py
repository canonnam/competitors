"""Integration checks run against ephemeral storage and synthetic visitor identities."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
import http.client
import json
import os
from pathlib import Path
import sqlite3
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

import access_ips as ips
import facility_access
from test_facility_assets import QuietApp
from http.server import ThreadingHTTPServer


class AccessIPTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / 'access.db'
        env = patch.dict(os.environ, {
            'RAILWAY_ENVIRONMENT_ID': 'fixture', 'ACCESS_IP_DB_PATH': str(self.path),
            'ACCESS_IP_GEO_DB': str(self.path.with_suffix('.mmdb')),
            facility_access.HASH_ENV: facility_access.make_password_hash('test'), 'CHAT_ADMIN_TOKEN': 'test-key'
        })
        env.start()
        self.addCleanup(env.stop)
        self.cookie = facility_access.COOKIE + '=' + facility_access.issue_cookie()
        self.server = ThreadingHTTPServer(('127.0.0.1', 0), QuietApp)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def call(self, path, *, method='GET', ip='192.0.2.1', key=True, cookie=True, body=None, origin=None):
        conn = http.client.HTTPConnection('127.0.0.1', self.server.server_port, timeout=10)
        headers = {'X-Real-IP': ip, 'Content-Type': 'application/json',
                   'Origin': origin or f'http://127.0.0.1:{self.server.server_port}'}
        if key:
            headers['Authorization'] = 'Bearer test-key'
        if cookie:
            headers['Cookie'] = self.cookie
        try:
            conn.request(method, path, json.dumps(body) if body is not None else None, headers)
            response = conn.getresponse()
            return response.status, response.read()
        finally:
            conn.close()

    def change(self, ip, blocked, **kwargs):
        return self.call(ips.API + '/block', method='POST', body={'ip': ip, 'blocked': blocked}, **kwargs)[0]

    def test_permissions_and_hidden_page(self):
        self.assertNotIn('access-ips', self.call('/')[1].decode())
        self.assertIn('map-access-form', self.call('/access-ips.html', cookie=False)[1].decode())
        self.assertIn('admin-key', self.call('/access-ips.html')[1].decode())
        for method in ['GET', 'HEAD']:
            self.assertEqual(self.call(ips.API, method=method, key=False)[0], 401)
            self.assertEqual(self.call(ips.API, method=method, cookie=False)[0], 401)
        self.assertEqual(self.change('192.0.2.9', True, key=False), 401)
        self.assertEqual(self.change('192.0.2.9', True, origin='https://other.test'), 403)
        self.assertEqual(self.change('192.0.2.1', True), 409)
        self.assertEqual(self.change('192.0.2.9', True), 404)

    def test_block_enforces_every_route_and_can_be_reversed(self):
        other = '192.0.2.9'
        self.call('/', ip=other, cookie=False)
        self.assertEqual(self.change(other, True), 200)
        self.assertEqual(self.change(other, True), 200)
        ips.prepare.cache_clear()  # Force reopening the persistent store.
        for method, path in [('GET', '/'), ('HEAD', '/assets/ui-foundation.css'),
                             ('GET', ips.API), ('POST', '/api/website-intake'), ('DELETE', '/api/site-access/session')]:
            status, raw = self.call(path, method=method, ip='::ffff:' + other)
            self.assertEqual(status, 403, path)
            if method == 'HEAD':
                self.assertEqual(raw, b'')
        self.assertEqual(self.change(other, False), 200)
        self.assertEqual(self.call('/', ip=other)[0], 200)
        self.assertEqual(self.call('/', ip='2001:db8::1')[0], 200)
        rows = {r['ip']: r for r in json.loads(self.call(ips.API)[1])['items']}
        self.assertIn('2001:db8::1', rows)
        self.assertIsNone(rows[other]['blockedAt'])
        self.assertGreater(rows[other]['hits'], 1)
        self.assertNotIn('lat', rows[other])

    def test_aggregation_retention_and_unlocated_rows(self):
        other = '192.0.2.9'
        with ThreadPoolExecutor(max_workers=5) as workers:
            self.assertEqual(list(workers.map(lambda _: self.call('/', ip=other)[0], range(9))), [200] * 9)
        self.call('/favicon.ico', ip=other)
        report = json.loads(self.call(ips.API)[1])
        self.assertFalse(report['geoAvailable'])
        self.assertEqual(report['items'][0]['hits'], 9)
        self.assertEqual(self.change(other, True), 200)
        now = int(time.time())
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute('UPDATE visits SET day=?', (ips.korea_day(now) - ips.DAYS,))
        ips.prepare.cache_clear()
        only = json.loads(self.call(ips.API)[1])['items']
        self.assertEqual(len(only), 1)
        self.assertEqual(only[0]['hits'], 0)
        self.assertTrue(only[0]['blockedAt'])
        self.assertEqual(self.change(other, False), 200)
        self.assertEqual(json.loads(self.call(ips.API)[1])['items'], [])
        self.call('/', ip='')
        self.assertEqual(json.loads(self.call(ips.API)[1])['items'], [])
