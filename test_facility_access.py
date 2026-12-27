"""Site entry and direct API/file requests enforce one server password gate."""
from http.server import ThreadingHTTPServer
from threading import Thread
from types import SimpleNamespace
import json
import os
from pathlib import Path
import hashlib
import hmac
import secrets
import tempfile
import unittest
from unittest.mock import patch
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from concurrent.futures import ThreadPoolExecutor
from email.message import Message
import facility_access as A
from test_facility_assets import QuietApp

TEST_PASSWORD = 'facility-map-demo'
TEST_HASH = A.make_password_hash(TEST_PASSWORD)


class MapAccessTests(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.env = patch.dict(os.environ, {A.HASH_ENV: TEST_HASH, 'SITE_ACCESS_DB_PATH': str(Path(self.folder.name) / 'attempts.db'), 'RAILWAY_ENVIRONMENT_ID': ''})
        self.env.start()
        self.server = ThreadingHTTPServer(('127.0.0.1', 0), QuietApp)
        self.thread = Thread(target=self.server.serve_forever, daemon=True); self.thread.start()
        self.base = f'http://127.0.0.1:{self.server.server_port}'

    def tearDown(self):
        self.server.shutdown(); self.server.server_close(); self.thread.join()
        self.env.stop(); self.folder.cleanup()

    def call(self, path=A.PREFIX+'session', method='GET', data=None, cookie=None, origin=None, extra_headers=None):
        headers={'Origin': origin or self.base, 'Content-Type': 'application/json'}
        headers.update(extra_headers or {})
        if cookie: headers['Cookie']=cookie
        req=Request(self.base+path, method=method, headers=headers, data=json.dumps(data).encode() if data is not None else None)
        try: response=urlopen(req, timeout=10)
        except HTTPError as error: response=error
        with response: return response.status,response.headers,response.read()

    def login(self):
        code,headers,raw=self.call(method='POST',data={'password':TEST_PASSWORD})
        self.assertEqual(code,200); self.assertEqual(json.loads(raw),{'unlocked':True})
        return headers['Set-Cookie'].split(';')[0]

    def test_direct_and_encoded_page_links_are_locked_and_data_cannot_be_bypassed(self):
        for path in ('/facility-3d.html','/facility-3d.html?shared=yes','/%66acility-3d.html','/assets/../facility-3d.html'):
            code,headers,raw=self.call(path)
            self.assertEqual(code,200); self.assertIn('no-store',headers['Cache-Control'])
            self.assertIn('map-access-form',raw.decode()); self.assertNotIn('project-select',raw.decode())
        for path in ('/api/facility-projects/','/api/facility-observation/data?nursing_home_id=2','/api/facility-observation/residents?nursing_home_id=2'):
            for method in ('GET','HEAD','POST','DELETE'):
                code,headers,raw=self.call(path,method,{} if method=='POST' else None)
                self.assertEqual(code,401); self.assertNotIn('elderly',raw.decode()); self.assertIn('no-store',headers['Cache-Control'])
        cookie=self.login()
        self.assertEqual(self.call('/facility_access.py',cookie=cookie)[0],404)
        self.assertEqual(self.call('/facility-map-login.html',cookie=cookie)[0],404)

    def test_only_authenticated_dashboard_viewer_allows_same_origin_embedding(self):
        path='/facility-3d.html?viewer=dashboard'
        code,headers,raw=self.call(path)
        self.assertEqual(headers['X-Frame-Options'],'DENY')
        self.assertIn('map-access-form',raw.decode())
        cookie=self.login()
        for method in ('GET','HEAD'):
            code,headers,raw=self.call(path,method,cookie=cookie)
            self.assertEqual(code,200)
            self.assertEqual(headers['X-Frame-Options'],'SAMEORIGIN')
            self.assertIn('no-store',headers['Cache-Control'])
        for path in ('/facility-3d.html','/?viewer=dashboard','/payroll.html?viewer=dashboard','/facility-3d.html?viewer=edit'):
            self.assertEqual(self.call(path,cookie=cookie)[1]['X-Frame-Options'],'DENY')

    def test_every_html_entry_and_encoded_shared_url_requires_site_password(self):
        pages = sorted(Path(__file__).parent.glob('*.html'))
        for page in pages:
            for method in ('GET','HEAD'):
                with self.subTest(page=page.name,method=method):
                    code,headers,raw=self.call('/'+page.name+'?shared=1',method)
                    self.assertEqual(code,200)
                    self.assertIn('no-store',headers['Cache-Control'])
                    self.assertIn('Cookie',headers['Vary'])
                    if method == 'GET':
                        self.assertIn('map-access-form',raw.decode())
                        self.assertNotIn('/assets/navigation.js',raw.decode())
                    else: self.assertEqual(raw,b'')
        for path in ('/','/?category=finance','/%69ndex.html','/assets/../payroll-insurance.html',
                     '/%73upport-share.html?token=demo','/staff-eval-session.html?token=demo'):
            self.assertIn('map-access-form',self.call(path)[2].decode())

    def test_admin_reference_catalog_requires_the_site_cookie(self):
        path = '/data/admin_reference.json'
        catalog = (Path(__file__).parent / path[1:]).read_bytes()
        for method in ('GET', 'HEAD'):
            code, headers, raw = self.call(path, method)
            self.assertIn('no-store', headers['Cache-Control'])
            self.assertNotIn(b'"tasks":', raw)
            self.assertTrue(code == 401 or (code == 200 and headers['Content-Type'].startswith('text/html')))
        code, headers, raw = self.call(path, cookie=self.login())
        self.assertEqual(code, 200)
        self.assertEqual(raw, catalog)
        self.assertIn('no-store', headers['Cache-Control'])

    def test_site_cookie_opens_all_general_pages_and_the_map(self):
        cookie=self.login()
        for page in sorted(Path(__file__).parent.glob('*.html')):
            if page.name in ('facility-map-login.html', 'borrowing-status.html'): continue
            with self.subTest(page=page.name):
                code,headers,raw=self.call('/'+page.name+'?shared=1',cookie=cookie)
                self.assertEqual(code,200)
                self.assertNotIn('map-access-form',raw.decode())
                self.assertIn('no-store',headers['Cache-Control'])
                self.assertIn('Cookie',headers['Vary'])
                self.assertEqual(raw,page.read_bytes())

    def test_borrowing_unlock_requires_current_site_session_and_preserves_general_reports(self):
        password = '0042'
        page = '/borrowing-status.html?year=2026'
        balances = '/api/borrowing-balances'
        general = '/api/operating-report'
        detail = general + '?view=borrowing'
        monthly = {'month': '2026-01', 'financing': 200, 'financingTransactions': [{'income': 200}],
                   'financingBreakdown': [{'type': 'other-borrowing', 'income': 200}]}
        report = {'branches': [{'id': 'demo', 'months': [monthly]}]}
        report_file = Path(self.folder.name) / 'operating.json'
        report_file.write_text(json.dumps(report))
        snapshot_file = Path(self.folder.name) / 'balances.json'
        snapshot_file.write_text('{"branches":[{"id":"demo"}]}')
        config = {A.BORROWING_HASH_ENV: A.make_password_hash(password), 'BORROWING_BALANCES_PATH': str(snapshot_file)}
        with patch.dict(os.environ, config), patch('app.OPERATING_REPORT_PATH', report_file):
            self.assertEqual(self.call(A.BORROWING_SESSION, 'POST', {'password': password})[0], 401)
            site = self.login()
            def submit(pin):
                return self.call(A.BORROWING_SESSION, 'POST', {'password': pin}, cookie=site)

            for address in (page, '/%62orrowing-status.html'):
                code, headers, raw = self.call(address, cookie=site)
                self.assertEqual(code, 200)
                self.assertIn(A.BORROWING_SESSION, raw.decode())
                self.assertIn(b'/assets/navigation.js', raw)
                self.assertIn(b'<main>', raw)
                self.assertNotIn(b'/assets/borrowing-balances.js', raw)
                self.assertNotIn(b'/assets/borrowing-status.js', raw)
                self.assertNotIn(b'balance-branches', raw)
                self.assertIn('no-store', headers['Cache-Control'])
            for address in (balances, detail):
                for method in ('GET', 'HEAD'):
                    code, headers, raw = self.call(address, method, cookie=site)
                    self.assertEqual(code, 401)
                    self.assertIn('Cookie', headers['Vary'])
                    if method == 'GET':
                        self.assertEqual(json.loads(raw)['code'], 'borrowing_locked')
                    else:
                        self.assertEqual(raw, b'')
            result = json.loads(self.call(general, cookie=site)[2])
            self.assertEqual(result['branches'][0]['months'], [{'month': '2026-01', 'financing': 200}])
            self.assertEqual(submit(TEST_PASSWORD)[0], 401)
            self.assertEqual(submit('42')[0], 401)
            code, headers, _ = submit(password)
            self.assertEqual(code, 200)
            self.assertIn('HttpOnly', headers['Set-Cookie'])
            second = headers['Set-Cookie'].split(';')[0]
            both = site + '; ' + second
            self.assertIn(b'balance-branches', self.call(page, cookie=both)[2])
            self.assertEqual(json.loads(self.call(balances, cookie=both)[2]), json.loads(snapshot_file.read_text()))
            self.assertEqual(json.loads(self.call(detail, cookie=both)[2]), report)
            self.assertEqual(self.call(detail, cookie=second)[0], 401)
            self.assertEqual(self.call(detail, cookie=self.login() + '; ' + second)[0], 401)
            with patch.dict(os.environ, {A.BORROWING_HASH_ENV: ''}):
                self.assertEqual(self.call(balances, cookie=both)[0], 401)
                self.assertEqual(submit(password)[0], 503)

    def test_borrowing_failure_limit_is_independent_of_site_login(self):
        with patch.dict(os.environ, {A.BORROWING_HASH_ENV: A.make_password_hash('0099')}):
            site = self.login()
            for _ in range(A.MAX_FAILURES - 1):
                self.assertEqual(self.call(A.BORROWING_SESSION, 'POST', {'password': 'wrong'}, cookie=site)[0], 401)
            code, headers, _ = self.call(A.BORROWING_SESSION, 'POST', {'password': 'wrong'}, cookie=site)
            self.assertEqual(code, 429)
            self.assertIn('Retry-After', headers)
            self.assertEqual(self.call(A.BORROWING_SESSION, 'POST', {'password': '0099'}, cookie=self.login())[0], 429)

    def test_borrowing_documents_keep_legacy_files_and_branch_revisions(self):
        from contextlib import closing
        import governance_library as lib
        from test_governance_library import payload
        config = {'GOVERNANCE_LIBRARY_DB_PATH': str(Path(self.folder.name) / 'library.db'),
                  A.BORROWING_HASH_ENV: A.make_password_hash('1234')}
        with patch.dict(os.environ, config):
            # Reproduce the rows written by the previous version of the library.
            for branch in ['incheon', 'anyang']:
                lib.save(payload(branch=branch, recordKey='fixture-key'))
            with closing(lib.connect()) as db, db:
                db.execute("UPDATE documents SET record_key=?, role='materials'", (lib.LEGACY_BORROWING_KEY,))
            minute = lib.save(payload(title='차입 안건을 포함한 회의록'))['document']
            site = self.login()
            self.assertEqual([d['id'] for d in json.loads(self.call(lib.PREFIX, cookie=site)[2])['documents']], [minute['id']])
            self.assertEqual(self.call(lib.BORROWING_DOCS, cookie=site)[0], 401)
            code, headers, _ = self.call(A.BORROWING_SESSION, 'POST', {'password':'1234'}, cookie=site)
            self.assertEqual(code, 200)
            both = site + '; ' + headers['Set-Cookie'].split(';')[0]
            docs = json.loads(self.call(lib.BORROWING_DOCS, cookie=both)[2])['documents']
            self.assertEqual({(d['branch'],d['kind'],d['revision']) for d in docs},
                             {('incheon','borrowing',1),('anyang','borrowing',1)})
            for d in docs:
                for method in ['GET','HEAD']:
                    self.assertEqual(self.call(d['downloadUrl'], method, cookie=site)[0], 401)
                code, headers, raw = self.call(d['downloadUrl']+'?view=inline', cookie=both)
                self.assertEqual((code,raw), (200,b'%PDF-1.4\noriginal'))
                self.assertTrue(headers['Content-Disposition'].startswith('inline;'))
            revision = payload(kind='borrowing', role='borrowing', recordKey=lib.LEGACY_BORROWING_KEY,
                               expectedRevision=1, contentBase64='JVBERi0xLjQKdjI=')
            self.assertEqual(self.call(lib.BORROWING_DOCS, 'POST', revision, cookie=site)[0], 401)
            self.assertEqual(self.call(lib.PREFIX, 'POST', revision, cookie=site)[0], 400)
            self.assertEqual(self.call(lib.PREFIX, 'POST', payload(recordKey=lib.LEGACY_BORROWING_KEY), cookie=site)[0], 400)
            self.assertEqual(self.call(lib.PREFIX, 'POST', payload(role='materials'), cookie=site)[0], 400)
            for expected in (201,200):
                code, _, raw = self.call(lib.BORROWING_DOCS, 'POST', revision, cookie=both)
                self.assertEqual((code,json.loads(raw)['document']['revision']), (expected,2))
            versions = lib.report(borrowing=True)['documents']
            self.assertEqual(sorted((d['branch'],d['revision']) for d in versions),
                             [('anyang',1),('anyang',2),('incheon',1)])

    def test_all_read_and_write_apis_are_denied_before_dispatch_without_cookie(self):
        routes = ('/api/borrowing-balances','/api/operating-report','/api/card-updates','/api/erp-longterm-verification','/api/naver-ads','/api/competitor-news',
            '/api/maps-config','/api/nearby-facilities','/api/claim-check',
            '/api/search-visibility','/api/reputation-watch','/api/agency-news',
            '/api/support/payroll-insurance','/api/support/projects',
            '/api/support/website-requests','/api/support/staff-eval',
            '/api/support/config','/api/project-share/demo', '/api/staff-eval/demo',
            '/api/facility-projects/','/api/facility-observation/data',
            '/api/liability-insurance','/api/feedback','/api/wiki-chat',
            '/%61pi/operating-report','/assets/../api/operating-report')
        for route in routes:
            for method in ('GET','HEAD','POST','DELETE'):
                with self.subTest(route=route,method=method):
                    code,headers,raw=self.call(route,method,{} if method=='POST' else None)
                    self.assertEqual(code,401)
                    self.assertIn('no-store',headers['Cache-Control'])
                    if method != 'HEAD': self.assertEqual(json.loads(raw)['code'],'site_locked')
        # Machine ingestion cannot return visitor data or bypass its own secret.
        self.assertIn(self.call('/api/website-intake','POST',{})[0],(401,503))

    def test_only_login_bootstrap_assets_are_available_without_authentication(self):
        for path in A.LOGIN_ASSETS:
            code,headers,raw=self.call('/'+path.relative_to(A.ROOT).as_posix())
            self.assertEqual(code,200)
        for path in ('/assets/navigation.js','/assets/statistics-data.js',
            '/assets/competitors-data.js','/assets/facility-3d.js',
            '/assets/facility-3d/example-floorplan.pdf',
            '/assets/contracts/templates.json','/data/statistics_knowledge.json',
            '/app.py','/.env','/assets/../app.py'):
            with self.subTest(path=path):
                self.assertEqual(self.call(path)[0],401)
        cookie=self.login()
        code,headers,raw=self.call('/assets/statistics-data.js',cookie=cookie)
        self.assertEqual(code,200)
        self.assertIn('no-store',headers['Cache-Control'])
        report_path = Path(self.folder.name) / 'erp-longterm-verification.json'
        report = {'updatedOn':'2026-11-16', 'months':{'2026-10':{'anyang':{'status':'complete'}}},
                  'findings':[], 'updates':[]}
        report_path.write_text(json.dumps(report), encoding='utf-8')
        with patch.dict(os.environ, {'ERP_LONGTERM_VERIFICATION_PATH': str(report_path)}):
            code,headers,raw=self.call('/api/erp-longterm-verification',cookie=cookie)
            self.assertEqual(code,200)
            self.assertIn('no-store',headers['Cache-Control'])
            self.assertEqual(json.loads(raw),report)
            code,headers,raw=self.call('/api/erp-longterm-verification','HEAD',cookie=cookie)
            self.assertEqual((code,raw),(200,b''))
            self.assertIn('no-store',headers['Cache-Control'])
        self.assertIn('Cookie',headers['Vary'])
        self.assertEqual(self.call('/app.py',cookie=cookie)[0],404)

    def test_legacy_map_cookie_is_rejected_and_legacy_session_issues_site_cookie(self):
        payload=f'{int(A.time.time())+A.TTL}.{secrets.token_hex(24)}'
        digest=hmac.new(TEST_HASH.encode(),('facility-map:'+payload).encode(),hashlib.sha256).hexdigest()
        old='vida_facility_map='+payload+'.'+digest
        self.assertIn('map-access-form',self.call('/',cookie=old)[2].decode())
        self.assertEqual(self.call('/api/operating-report',cookie=old)[0],401)
        code,headers,raw=self.call(A.LEGACY_PREFIX+'session','POST',{'password':TEST_PASSWORD})
        self.assertEqual(code,200)
        cookie=headers['Set-Cookie'].split(';')[0]
        self.assertTrue(cookie.startswith(A.COOKIE+'='))
        self.assertNotIn('map-access-form',self.call('/',cookie=cookie)[2].decode())

    def test_authenticated_post_cannot_be_submitted_from_another_origin(self):
        cookie=self.login()
        code,headers,raw=self.call('/api/feedback','POST',{'message':'test demo'},
                                  cookie=cookie,origin='https://other.example')
        self.assertEqual(code,403)

    def test_authenticated_api_keeps_working_and_overrides_public_cache_headers(self):
        cookie=self.login()
        for route in ('/api/operating-report','/api/nearby-facilities'):
            code,headers,raw=self.call(route,cookie=cookie)
            self.assertEqual(code,200)
            self.assertIsInstance(json.loads(raw),dict)
            self.assertIn('no-store',headers['Cache-Control'])
            self.assertIn('Cookie',headers['Vary'])

    def test_expired_cookie_locks_home_map_and_data_again(self):
        cookie=self.login()
        with patch.object(A.time,'time',return_value=A.time.time()+A.TTL+1):
            for path in ('/','/payroll-insurance.html','/facility-3d.html'):
                self.assertIn('map-access-form',self.call(path,cookie=cookie)[2].decode())
            self.assertEqual(self.call('/api/operating-report',cookie=cookie)[0],401)

    def test_correct_password_opens_page_and_cookie_survives_reconnection_without_exposing_password(self):
        cookie=self.login()
        code,headers,raw=self.call('/facility-3d.html',cookie=cookie)
        self.assertEqual(code,200); self.assertIn('project-select',raw.decode()); self.assertNotIn('map-access-form',raw.decode())
        self.assertIn('no-store',headers['Cache-Control']); self.assertNotIn(TEST_PASSWORD,cookie)
        self.assertEqual(json.loads(self.call(cookie=cookie)[2]),{'unlocked':True})
        header=A.cookie_header(SimpleNamespace(headers={'Host':'app.aivida.tech'}),A.issue_cookie(),A.TTL)
        for word in ('HttpOnly','Secure','SameSite=Strict','Path=/','Max-Age=86400'): self.assertIn(word,header)
        self.assertEqual(self.call(method='DELETE',cookie=cookie)[0],200)
        self.assertEqual(json.loads(self.call()[2]),{'unlocked':False})

    def test_wrong_password_and_csrf_never_unlock_and_repeated_failures_are_limited(self):
        self.assertEqual(self.call(method='POST',data={'password':TEST_PASSWORD},origin='https://other.example')[0],403)
        now=A.time.time()
        with patch.object(A.time,'time',return_value=now):
            for attempt in range(1,10):
                code,headers,raw=self.call(method='POST',data={'password':'wrong'})
                self.assertEqual(code,401)
                self.assertEqual(json.loads(raw)['remainingAttempts'],10-attempt)
            code,headers,raw=self.call(method='POST',data={'password':'wrong'})
            self.assertEqual(code,429); self.assertEqual(headers['Retry-After'],'3600')
            self.assertEqual(json.loads(raw)['code'],'login_temporarily_blocked')
            self.assertEqual(self.call(method='POST',data={'password':TEST_PASSWORD})[0],429)
        with patch.object(A.time,'time',return_value=now+3599):
            code,headers,raw=self.call(method='POST',data={'password':TEST_PASSWORD})
            self.assertEqual(code,429); self.assertEqual(headers['Retry-After'],'1')
        with patch.object(A.time,'time',return_value=now+3600):
            self.assertEqual(self.call(method='POST',data={'password':TEST_PASSWORD})[0],200)

    def test_forgery_expiry_changed_password_and_missing_configuration_fail_closed(self):
        token=A.issue_cookie()
        def valid(value): return A.authorized(SimpleNamespace(headers={'Cookie':A.COOKIE+'='+value}))
        self.assertTrue(valid(token)); self.assertFalse(valid(token[:-1]+('0' if token[-1]!='0' else '1')))
        with patch.object(A.time,'time',return_value=A.time.time()+A.TTL+1): self.assertFalse(valid(token))
        with patch.dict(os.environ,{A.HASH_ENV:A.make_password_hash('changed')}): self.assertFalse(valid(token))
        with patch.dict(os.environ,{A.HASH_ENV:''}):
            self.assertFalse(valid(token)); self.assertEqual(self.call(method='POST',data={'password':TEST_PASSWORD})[0],503)

    def test_success_resets_consecutive_failures_and_wrong_password_after_expiry_starts_fresh(self):
        for _ in range(3):
            self.assertEqual(self.call(method='POST',data={'password':'wrong'})[0],401)
        self.login()
        code,headers,raw=self.call(method='POST',data={'password':'wrong'})
        self.assertEqual(code,401); self.assertEqual(json.loads(raw)['remainingAttempts'],9)
        now=A.time.time()
        key=A.client_key(SimpleNamespace(client_address=('127.0.0.1',0),headers={}))
        with patch.object(A.time,'time',return_value=now):
            for _ in range(9):
                with self.assertRaises(A.LoginError): A.record_attempt(key,False)
        with patch.object(A.time,'time',return_value=now+3600):
            code,headers,raw=self.call(method='POST',data={'password':'wrong'})
            self.assertEqual(code,401); self.assertEqual(json.loads(raw)['remainingAttempts'],9)

    def test_lock_survives_server_restart_and_retries_do_not_extend_it(self):
        now=A.time.time()
        key=A.client_key(SimpleNamespace(client_address=('127.0.0.1',0),headers={}))
        with patch.object(A.time,'time',return_value=now):
            for _ in range(10):
                with self.assertRaises(A.LoginError): A.record_attempt(key,False)
        self.server.shutdown(); self.server.server_close(); self.thread.join()
        self.server=ThreadingHTTPServer(('127.0.0.1',0),QuietApp)
        self.thread=Thread(target=self.server.serve_forever,daemon=True); self.thread.start()
        self.base=f'http://127.0.0.1:{self.server.server_port}'
        with patch.object(A.time,'time',return_value=now+1200), patch.object(A.hashlib,'pbkdf2_hmac') as hashing:
            for path in (A.PREFIX+'session',A.LEGACY_PREFIX+'session'):
                code,headers,raw=self.call(path,method='POST',data={'password':TEST_PASSWORD})
                self.assertEqual(code,429); self.assertEqual(headers['Retry-After'],'2400')
            hashing.assert_not_called()
        with patch.object(A.time,'time',return_value=now+3600): self.login()

    def test_one_ip_lock_does_not_lock_other_ips_or_an_existing_authenticated_session(self):
        cookie=self.login()
        with patch.dict(os.environ,{'RAILWAY_ENVIRONMENT_ID':'synthetic'}):
            bad={'X-Real-IP':'203.0.113.10'}
            good={'X-Real-IP':'203.0.113.11'}
            key=A.client_key(SimpleNamespace(client_address=('127.0.0.1',0),headers=bad))
            for _ in range(10):
                with self.assertRaises(A.LoginError): A.record_attempt(key,False)
            self.assertEqual(self.call(method='POST',data={'password':TEST_PASSWORD},extra_headers=bad)[0],429)
            self.assertEqual(self.call(method='POST',data={'password':TEST_PASSWORD},extra_headers=good)[0],200)
            self.assertNotIn('map-access-form',self.call('/',cookie=cookie,extra_headers=bad)[2].decode())

    def test_concurrent_failure_updates_cannot_lose_counts_or_unlock_a_blocked_ip(self):
        key=A.client_key(SimpleNamespace(client_address=('127.0.0.1',0),headers={}))
        def attempt(_):
            try: A.record_attempt(key,False)
            except A.LoginError as error: return error.status
        with ThreadPoolExecutor(max_workers=12) as pool:
            statuses=list(pool.map(attempt,range(20)))
        self.assertEqual(statuses.count(401),9)
        self.assertEqual(statuses.count(429),11)
        with self.assertRaises(A.LoginError) as result: A.record_attempt(key,True)
        self.assertEqual(result.exception.status,429)

    def test_proxy_ip_cannot_be_changed_with_spoofed_leftmost_or_duplicate_headers(self):
        def key(headers,peer='127.0.0.1'):
            return A.client_key(SimpleNamespace(client_address=(peer,0),headers=headers))
        with patch.dict(os.environ,{'RAILWAY_ENVIRONMENT_ID':'synthetic'}):
            expected=key({'X-Real-IP':'203.0.113.20'})
            self.assertEqual(key({'X-Real-IP':'198.51.100.1, 203.0.113.20'}),expected)
            headers=Message()
            headers.add_header('X-Real-IP','198.51.100.1')
            headers.add_header('X-Real-IP','198.51.100.2, 203.0.113.20')
            self.assertEqual(key(headers),expected)
            self.assertEqual(key({'X-Real-IP':'::ffff:203.0.113.20'}),expected)
            self.assertEqual(key({'X-Real-IP':'203.0.113.20','X-Forwarded-For':'198.51.100.2'}),expected)
            self.assertEqual(key({'X-Real-IP':'invalid'}),key({}))
            self.assertEqual(key({'X-Forwarded-For':'198.51.100.2'}),key({}))
        self.assertEqual(key({'X-Forwarded-For':'203.0.113.20'}),key({}))

    def test_unavailable_attempt_database_fails_closed_before_password_verification(self):
        with patch.object(A,'attempt_store',side_effect=A.sqlite3.OperationalError('synthetic failure')), patch.object(A.hashlib,'pbkdf2_hmac') as hashing:
            self.assertEqual(self.call(method='POST',data={'password':TEST_PASSWORD})[0],503)
            hashing.assert_not_called()


if __name__=='__main__': unittest.main()
