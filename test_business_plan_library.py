"""Protect originals, branch/year scope, revision concurrency and authenticated delivery."""
import base64
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
import hashlib
from http.server import ThreadingHTTPServer
from io import BytesIO
import json
import os
from pathlib import Path
import tempfile
from threading import Thread
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen
import zipfile

import business_plan_library as library
import facility_access
from test_facility_assets import QuietApp


def payload(**changes):
    value = {'branch': 'incheon', 'year': 2025, 'kind': 'plan', 'expectedRevision': 0,
             'title': '2025년도 사업계획서', 'filename': '사업계획서.pdf', 'note': '검증용 합성 문서',
             'contentBase64': base64.b64encode(b'%PDF-1.4\n% synthetic fixture\n%%EOF').decode()}
    return {**value, **changes}


class LibraryTests(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.env = patch.dict(os.environ, {'BUSINESS_PLAN_LIBRARY_DB_PATH': str(Path(self.folder.name) / 'plans.db'),
                            facility_access.HASH_ENV: facility_access.make_password_hash('test-library')})
        self.env.start()

    def tearDown(self):
        self.env.stop()
        self.folder.cleanup()

    def test_versions_keep_originals_and_duplicate_retry_is_idempotent(self):
        first = library.save(payload())
        second = library.save(payload(expectedRevision=1, contentBase64=base64.b64encode(b'%PDF-1.4\nrevised\n%%EOF').decode()))
        self.assertEqual(second['document']['revision'], 2)
        self.assertEqual(library.save(payload()), {**first, 'duplicate': True})
        self.assertEqual(len(library.report()['documents']), 2)
        with closing(library.connect()) as db:
            raw = db.execute('SELECT content FROM documents WHERE id=?', (first['document']['id'],)).fetchone()[0]
        self.assertEqual(raw, base64.b64decode(payload()['contentBase64']))

    def test_branch_year_and_kind_are_independent_and_reports_exclude_file_bytes(self):
        for change in ({}, {'branch':'anyang'}, {'year':2026}, {'kind':'evaluation'}):
            self.assertEqual(library.save(payload(**change))['document']['revision'], 1)
        report = library.report()
        self.assertEqual(len(report['documents']), 4)
        self.assertNotIn('content', report['documents'][0])
        self.assertNotIn('contentBase64', json.dumps(report))
        self.assertEqual([b['id'] for b in report['branches']], ['incheon', 'anyang'])

    def test_conflicting_registration_does_not_overwrite_or_discard(self):
        library.save(payload())
        def attempt(number):
            try:
                return library.save(payload(expectedRevision=1, contentBase64=base64.b64encode(f'%PDF-1.4\nversion {number}'.encode()).decode()))['document']['revision']
            except library.api.ApiError as error:
                return error.status
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(attempt, [2,3]))
        self.assertEqual(sorted(results), [2,409])
        self.assertEqual(len(library.report()['documents']), 2)

    def test_rejects_bad_files_metadata_and_oversize(self):
        for change in ({'branch':[]}, {'year':True}, {'year':1999}, {'kind':'unknown'}, {'expectedRevision':-1},
                       {'filename':'../x.pdf'}, {'filename':'script.html'}, {'filename':'x\r\n.pdf'},
                       {'title':''}, {'note':'a'*1501}, {'contentBase64':'not base64'},
                       {'contentBase64':base64.b64encode(b'<html>not PDF</html>').decode()},
                       {'filename':'x.docx'}, {'filename':'x.hwp'}, {'contentBase64':''}):
            with self.subTest(change=change), self.assertRaises(ValueError):
                library.save(payload(**change))
        with patch.object(library, 'MAX_FILE', 5), self.assertRaises(ValueError):
            library.save(payload())
        self.assertEqual(library.report()['documents'], [])

    def test_office_archives_validate_structure_without_extracting(self):
        for extension, entries in [('.docx', ['[Content_Types].xml','word/document.xml']),
                                   ('.hwpx', ['Contents/content.hpf','mimetype'])]:
            buffer=BytesIO()
            with zipfile.ZipFile(buffer,'w') as archive:
                for name in entries: archive.writestr(name,'test')
            result=library.save(payload(filename='문서'+extension,contentBase64=base64.b64encode(buffer.getvalue()).decode(),kind='evaluation' if extension=='.hwpx' else 'plan'))
            self.assertEqual(result['document']['filename'],'문서'+extension)

    def test_http_auth_origin_download_headers_and_immutable_versions(self):
        server=ThreadingHTTPServer(('127.0.0.1',0),QuietApp)
        worker=Thread(target=server.serve_forever,daemon=True);worker.start()
        url=f'http://127.0.0.1:{server.server_port}'
        cookie=facility_access.COOKIE+'='+facility_access.issue_cookie()
        def call(path, method='GET', body=None, authenticated=True, origin=None):
            headers={'Origin':origin or url,'Content-Type':'application/json'}
            if authenticated:headers['Cookie']=cookie
            req=Request(url+path,method=method,data=json.dumps(body).encode() if body is not None else None,headers=headers)
            try: response=urlopen(req,timeout=10)
            except HTTPError as error: response=error
            with response:return response.status,response.headers,response.read()
        try:
            for method in ('GET','HEAD','POST','DELETE'):
                self.assertEqual(call(library.PREFIX,method,{},False)[0],401)
            self.assertEqual(call('/business-plan-library.html',authenticated=False)[0],200)
            self.assertIn(b'map-access-form',call('/business-plan-library.html',authenticated=False)[2])
            self.assertEqual(call('/business-plan-library.html')[0],200)
            self.assertEqual(call(library.PREFIX,'POST',payload(),origin='https://another.example')[0],403)
            code,headers,raw=call(library.PREFIX,'POST',payload());self.assertEqual(code,201)
            saved=json.loads(raw)['document']
            code,headers,raw=call(saved['downloadUrl']);self.assertEqual(code,200)
            self.assertEqual(hashlib.sha256(raw).hexdigest(),saved['sha256'])
            self.assertIn('no-store',headers['Cache-Control']);self.assertIn("filename*=UTF-8''",headers['Content-Disposition'])
            self.assertEqual(headers['X-Content-Type-Options'],'nosniff')
            self.assertEqual(call(saved['downloadUrl'],authenticated=False)[0],401)
            self.assertEqual(call(saved['downloadUrl'],'HEAD')[2],b'')
            self.assertEqual(call(saved['downloadUrl'],'DELETE')[0],405)
            self.assertEqual(call(library.PREFIX+'/files/../../app.py')[0],404)
            self.assertEqual(call('/.local/plans.db')[0],404)
            self.assertEqual(call(library.PREFIX,'POST',payload())[0],200)
        finally:
            server.shutdown();server.server_close();worker.join()


if __name__=='__main__':unittest.main()
