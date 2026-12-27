import base64
from contextlib import closing
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from http.server import ThreadingHTTPServer
from threading import Thread
from urllib.request import Request,urlopen
from urllib.error import HTTPError
import governance_library as lib
import facility_access
from test_facility_assets import QuietApp

def payload(**kw):
    return dict({'branch':'anyang','kind':'committee','recordKey':'2025-q4','year':2025,'documentDate':'2025-12-19','role':'minutes','expectedRevision':0,'title':'회의록','filename':'회의록.pdf','needsReview':True,'note':'문서 일자 대조','contentBase64':base64.b64encode(b'%PDF-1.4\noriginal').decode()},**kw)

class GovernanceTests(unittest.TestCase):
    def test_budget_xlsx_is_scoped_and_annual_revisions_are_preserved(self):
        from io import BytesIO
        import zipfile
        buf=BytesIO()
        with zipfile.ZipFile(buf,'w') as archive:
            for name in ['[Content_Types].xml','xl/workbook.xml','xl/worksheets/sheet1.xml']:
                archive.writestr(name,'<fixture/>')
        raw=buf.getvalue()
        body=payload(kind='budget',role='budget',year=2027,documentDate='2026-12-02',filename='예산안.xlsx',contentBase64=base64.b64encode(raw).decode())
        first=lib.save(body)['document']
        self.assertEqual(first['recordKey'],'annual-budget-2027')
        self.assertEqual(first['mime'],'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
        self.assertTrue(lib.save(body)['duplicate'])
        self.assertEqual(lib.save(dict(body,branch='incheon'))['document']['revision'],1)
        for kind,role in [('committee','minutes'),('safety','safety'),('rules','rules')]:
            with self.subTest(kind=kind),self.assertRaises(ValueError):
                lib.save(dict(body,kind=kind,role=role,documentDate='2027-01-01'))
        with self.assertRaises(ValueError):lib.files.file_data(body)
        with self.assertRaises(ValueError):lib.save(dict(body,contentBase64=base64.b64encode(b'%PDF-1.4').decode()))
        with self.assertRaises(ValueError):lib.save(dict(body,role='minutes'))
        revised=lib.save(dict(body,expectedRevision=1,filename='예산안.pdf',contentBase64=base64.b64encode(b'%PDF-1.4\nrevision').decode()))['document']
        self.assertEqual(revised['revision'],2)
        self.assertEqual(len(lib.report()['documents']),3)

    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.env=patch.dict(os.environ,{'GOVERNANCE_LIBRARY_DB_PATH':str(Path(self.temp.name)/'gov.db'),facility_access.HASH_ENV:facility_access.make_password_hash('fixture')});self.env.start()
    def tearDown(self):self.env.stop();self.temp.cleanup()
    def test_original_versions_idempotence_and_conflict(self):
        one=lib.save(payload());self.assertTrue(lib.save(payload())['duplicate'])
        two=lib.save(payload(expectedRevision=1,contentBase64=base64.b64encode(b'%PDF-1.4\nrevision').decode()))
        self.assertEqual(two['document']['revision'],2)
        with self.assertRaises(lib.api.ApiError):lib.save(payload(contentBase64=base64.b64encode(b'%PDF-1.4\nother').decode()))
        with closing(lib.connect()) as db:self.assertEqual(db.execute('SELECT content FROM documents WHERE id=?',(one['document']['id'],)).fetchone()[0],b'%PDF-1.4\noriginal')
        self.assertNotIn('contentBase64',json.dumps(lib.report()))
    def test_separate_meetings_and_regulations(self):
        for change in ({},{'recordKey':'2025-q3','documentDate':'2025-09'},{'branch':'incheon'},{'kind':'rules','role':'rules','recordKey':'latest'}):self.assertEqual(lib.save(payload(**change))['document']['revision'],1)
        self.assertEqual(len(lib.report()['documents']),4)
    def test_safety_years_and_branches_keep_independent_revisions(self):
        base=payload(kind='safety',role='safety',documentDate='2026-12-01',recordKey='arbitrary')
        first=lib.save(base)['document']
        self.assertEqual(first['recordKey'],'annual-safety-2025')
        second=lib.save(dict(base,year=2026))['document']
        other=lib.save(dict(base,branch='incheon'))['document']
        changed=base64.b64encode(b'%PDF-1.4\nupdated safety plan').decode()
        revision=lib.save(dict(base,recordKey='different-key',expectedRevision=1,contentBase64=changed))['document']
        self.assertEqual(revision['revision'],2)
        self.assertEqual((second['revision'],other['revision']),(1,1))
        with self.assertRaises(lib.api.ApiError):
            lib.save(dict(base,recordKey='new-random-key',contentBase64=base64.b64encode(b'%PDF-1.4\nconflicting plan').decode()))
        self.assertEqual(len(lib.report()['documents']),4)
    def test_safety_roles_cannot_be_used_for_minutes_or_rules(self):
        for kind,role in [('rules','safety'),('committee','safety'),('safety','rules'),('safety','minutes')]:
            with self.subTest(kind=kind,role=role),self.assertRaises(ValueError):lib.save(payload(kind=kind,role=role))
    def test_infection_isolated_from_safety_and_keeps_year_revisions(self):
        base=payload(kind='infection',role='infection',documentDate='2026-12-01',recordKey='arbitrary')
        first=lib.save(base)['document']
        self.assertEqual(first['recordKey'],'annual-infection-2025')
        for change in ({'year':2026},{'branch':'incheon'},{'kind':'safety','role':'safety'}):
            self.assertEqual(lib.save(dict(base,**change))['document']['revision'],1)
        revision=lib.save(dict(base,expectedRevision=1,needsReview=False,contentBase64=base64.b64encode(b'%PDF-1.4\nconfirmed guideline').decode()))['document']
        self.assertEqual(revision['revision'],2)
        self.assertFalse(revision['needsReview'])
        self.assertEqual(len(lib.report()['documents']),5)
        for kind,role in [('infection','safety'),('safety','infection'),('committee','infection'),('rules','infection')]:
            with self.subTest(kind=kind,role=role),self.assertRaises(ValueError):lib.save(payload(kind=kind,role=role))
    def test_rejects_invalid_metadata_and_files(self):
        for change in ({'branch':[]},{'documentDate':'2025-02-30'},{'documentDate':'2026-01'},{'year':True},{'recordKey':'../x'},{'role':'rules'},{'expectedRevision':-1},{'needsReview':'no'},{'filename':'evil.html'},{'contentBase64':'x'}):
            with self.subTest(change=change),self.assertRaises(ValueError):lib.save(payload(**change))
    def test_review_is_versioned_and_isolated_from_minutes(self):
        body={'branch':'anyang','expectedRevision':0,'basis':'자료 기준','summary':'검토 요약','checks':[{'scope':'committee','status':'review','title':'안건','detail':'확인 필요'}]}
        self.assertEqual(lib.save_review(body)['review']['revision'],1);self.assertTrue(lib.save_review(body)['duplicate'])
        with self.assertRaises(lib.api.ApiError):lib.save_review(dict(body,summary='새 검토'))
        self.assertEqual(lib.report()['documents'],[])
    def test_review_badges_follow_each_visible_section_and_check(self):
        from datetime import datetime
        import card_updates
        old = '2026-11-30T13:00:00+09:00'
        today = '2026-12-01T23:59:58+09:00'
        rule = {'scope':'rules', 'status':'matched', 'title':'규정', 'detail':'동일'}
        committee = dict(rule, scope='committee', title='회의록')
        body = {'branch':'anyang', 'expectedRevision':0, 'basis':'공통 기준', 'summary':'검토', 'checks':[rule, committee]}
        lib.save_review(body)
        revised = dict(body, expectedRevision=1, summary='전출금 요약', basis='원장',
                       checks=[rule, dict(committee, detail='변경'),
                               dict(rule, scope='plan', title='사업계획 대조')])
        lib.save_review(revised)
        self.assertTrue(lib.save_review(revised)['duplicate'])
        with closing(lib.connect()) as db, db:
            db.executemany('UPDATE reviews SET created_at=? WHERE revision=?', [(old, 1), (today, 2)])
        review, = lib.report()['reviews']
        self.assertEqual(review['sectionUpdatedAt'], {'rules':old, 'committee':today})
        self.assertEqual([c['updatedAt'] for c in review['checks']], [old, today, today])
        with patch.object(card_updates, 'read_json', return_value={}):
            marks = card_updates.recent(Path(self.temp.name), datetime.fromisoformat(today))
            self.assertIn('operating-committee', marks)
            self.assertNotIn('operating-regulations', marks)
            midnight = datetime.fromisoformat('2026-12-02T00:00:00+09:00')
            self.assertNotIn('operating-committee', card_updates.recent(Path(self.temp.name), midnight))

    def test_reference_scopes_latest_versions_and_keeps_each_meeting(self):
        for branch in ('anyang','incheon'):
            lib.save(payload(branch=branch))
        current = lib.save(payload(expectedRevision=1,contentBase64=base64.b64encode(b'%PDF-1.4\nnew').decode()))['document']
        another = lib.save(payload(recordKey='2025-q3',documentDate='2025-09'))['document']
        lib.save(payload(kind='borrowing',role='borrowing',recordKey=lib.LEGACY_BORROWING_KEY),borrowing=True)
        lib.save(payload(kind='borrowing',role='borrowing',recordKey='separate'),borrowing=True)
        report = lib.reference_documents('branch=anyang&kind=committee')
        self.assertEqual([d['id'] for d in report['documents']], [current['id'],another['id']])
        self.assertTrue(all(d['branch']=='anyang' and 'note' not in d and 'content' not in d for d in report['documents']))
        self.assertEqual(lib.reference_documents('branch=incheon&kind=committee')['documents'][0]['revision'],1)
        self.assertEqual(lib.reference_documents('branch=incheon&kind=safety')['documents'],[])
        for args in ('kind=rules','branch=anyang','branch=anyang&branch=incheon&kind=committee',
                     'branch=other&kind=safety','branch=anyang&kind=borrowing','branch=anyang&kind=rules&kind=budget'):
            with self.subTest(args=args),self.assertRaises(ValueError):
                lib.reference_documents(args)

    def test_reference_library_links_include_annual_plans_and_evaluations(self):
        with patch.dict(os.environ,{'BUSINESS_PLAN_LIBRARY_DB_PATH':str(Path(self.temp.name)/'biz.db')}):
            for kind in lib.files.KINDS:
                lib.files.save(payload(kind=kind))
                lib.files.save(payload(kind=kind,branch='incheon'))
                newest = lib.files.save(payload(kind=kind,expectedRevision=1,contentBase64=base64.b64encode(b'%PDF-1.4\nv2').decode()))['document']
                lib.files.save(payload(kind=kind,year=2024))
                docs=lib.reference_documents('branch=anyang&kind='+kind)['documents']
                self.assertEqual([(d['year'],d['revision']) for d in docs],[(2025,2),(2024,1)])
                self.assertEqual(docs[0]['downloadUrl'],newest['downloadUrl'])
        for kind in ('rules','safety','infection','budget'):
            original = lib.save(payload(kind=kind,role=kind))['document']
            docs=lib.reference_documents('branch=anyang&kind='+kind)['documents']
            self.assertEqual(docs[0]['downloadUrl'],original['downloadUrl'])
            self.assertTrue(docs[0]['needsReview'])

    def test_authenticated_delivery_and_origin(self):
        server=ThreadingHTTPServer(('127.0.0.1',0),QuietApp);Thread(target=server.serve_forever,daemon=True).start();url=f'http://127.0.0.1:{server.server_port}'
        def call(path,body=None,auth=True,origin=None,method=None):
            headers={'Content-Type':'application/json','Origin':origin or url}
            if auth:headers['Cookie']=facility_access.COOKIE+'='+facility_access.issue_cookie()
            req=Request(url+path,data=json.dumps(body).encode() if body else None,headers=headers,method=method)
            try:r=urlopen(req,timeout=10)
            except HTTPError as e:r=e
            with r:return r.status,r.headers,r.read()
        try:
            self.assertEqual(call(lib.PREFIX,auth=False)[0],401)
            for page in ('operating-regulations','operating-committee','safety-plan-library','infection-guidelines'):self.assertEqual(call('/'+page+'.html')[0],200)
            self.assertEqual(call(lib.PREFIX,payload(),origin='https://evil.example')[0],403)
            code,_,raw=call(lib.PREFIX,payload());self.assertEqual(code,201);d=json.loads(raw)['document']
            reference=lib.PREFIX+'/reference?branch=anyang&kind=committee'
            self.assertEqual(call(reference,auth=False)[0],401)
            self.assertEqual(call(reference,method='POST')[0],405)
            self.assertEqual(call(lib.PREFIX+'/reference?kind=committee')[0],400)
            self.assertEqual(json.loads(call(reference)[2])['documents'][0]['downloadUrl'],d['downloadUrl'])
            self.assertEqual(call(reference,method='HEAD')[2],b'')
            code,headers,raw=call(d['downloadUrl']);self.assertEqual(raw,b'%PDF-1.4\noriginal');self.assertEqual(headers['Cache-Control'],'no-store, private')
            self.assertEqual(call(d['downloadUrl'],auth=False)[0],401)
            self.assertEqual(call(d['downloadUrl'],method='HEAD')[2],b'')
        finally:server.shutdown();server.server_close()

    def test_review_actions_year_and_sources_survive_revision_without_changing_originals(self):
        document=lib.save(payload())['document']
        check={'scope':'committee','status':'review','title':'집행 보고','detail':'근거 대조','year':2025,'action':'배포자료 확인','documentIds':[document['id']]}
        body={'branch':'anyang','expectedRevision':0,'basis':'자료 기준','summary':'검토','checks':[check]}
        first=lib.save_review(body)['review']
        self.assertEqual(first['checks'],[check])
        second=lib.save_review(dict(body,expectedRevision=1,checks=[dict(check,action='추가 첨부자료 확인')]))['review']
        self.assertEqual(second['revision'],2)
        self.assertEqual(lib.report()['documents'],[document])
        with closing(lib.connect()) as db:
            self.assertEqual(json.loads(db.execute('SELECT body FROM reviews WHERE revision=1').fetchone()[0])['checks'],[check])

    def test_review_rejects_bad_year_unknown_or_cross_branch_source(self):
        other=lib.save(payload(branch='incheon'))['document']
        check={'scope':'committee','status':'review','title':'집행 보고','detail':'근거 대조'}
        for extra in ({'year':True},{'year':'2026'},{'year':1999},{'action':''},{'documentIds':['../x']},{'documentIds':['a'*32]},{'documentIds':[other['id']]}):
            with self.subTest(extra=extra),self.assertRaises(ValueError):
                lib.save_review({'branch':'anyang','expectedRevision':0,'basis':'자료 기준','summary':'검토','checks':[dict(check,**extra)]})
        self.assertEqual(lib.report()['reviews'],[])

if __name__=='__main__':unittest.main()
