from copy import deepcopy
import http.client
import json
from pathlib import Path
import sqlite3
import tempfile
import threading
import unittest
from unittest.mock import patch

import app
import facility_access as access
import agency_news as news
import business_support as biz
from test_business_support import NOW, SOURCE, detail, detail_html, listing


class SupportPreferenceTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path = Path(self.temp.name) / 'agency.db'
        news.init_db(self.path)
        news.sync(self.path, NOW, lambda url: listing([1, 2, 3]) if 'View.do' in url else detail_html(detail('SaaS 개발 지원', '전국 기업')), [SOURCE])
        with news.connect(self.path) as db:
            for row in db.execute('SELECT * FROM articles').fetchall():
                item = json.loads(row['payload'])
                item['topics'] = ['돌봄'] if item['id'].endswith(('_1', '_2')) else ['연구개발']
                item['score'] = 20
                db.execute('UPDATE articles SET payload=? WHERE id=?', (json.dumps(item), item['id']))
            self.public = {'id': 'news', 'kind': 'mohw', 'published_at': '2026-09-09', 'title': '공공기관 소식'}
            db.execute('INSERT INTO articles VALUES (?,?,?)', ('news', '2026-09-09', json.dumps(self.public)))

    def choose(self, preference, identity='bizinfo:PBLN_1', reason=None):
        return biz.save_preference(self.path, identity, preference, NOW, reason=reason)

    def report(self):
        return news.report(self.path, NOW)

    def supports(self):
        return [item for item in self.report()['items'] if item.get('kind') == 'support']

    def test_interest_promotes_selected_and_similar_new_candidates_only(self):
        before = self.supports()
        self.assertEqual([item['id'] for item in before], ['bizinfo:PBLN_3', 'bizinfo:PBLN_2', 'bizinfo:PBLN_1'])
        self.choose('interested')
        after = self.supports()
        self.assertEqual([item['id'] for item in after], ['bizinfo:PBLN_1', 'bizinfo:PBLN_2', 'bizinfo:PBLN_3'])
        self.assertGreater(after[1]['recommendation_score'], after[2]['recommendation_score'])
        self.assertEqual(self.report()['items'][0], self.public)
        newcomer = {**after[1], 'id': 'bizinfo:PBLN_4', 'published_at': '2026-09-09'}
        with news.connect(self.path) as db:
            db.execute('INSERT INTO articles VALUES (?,?,?)', (newcomer['id'], newcomer['published_at'], json.dumps(newcomer)))
        self.assertGreater(next(item for item in self.supports() if item['id']==newcomer['id'])['preference_score'], 0)

    def test_dislike_lowers_similar_topics_and_excludes_selected_from_home_alerts(self):
        self.choose('not_interested')
        after = self.supports()
        self.assertEqual([item['id'] for item in after], ['bizinfo:PBLN_3', 'bizinfo:PBLN_2', 'bizinfo:PBLN_1'])
        self.assertLess(after[1]['recommendation_score'], after[0]['recommendation_score'])
        report = self.report()
        self.assertEqual(report['support']['active'], 2)
        self.assertNotIn('bizinfo:PBLN_1', report['article_ids'])
        self.assertTrue(after[-1]['application_status']['active'])
        self.assertEqual(news.report(self.path, NOW, summary=True)['support'], report['support'])

    def test_repeated_choice_switch_cancel_restart_and_crawl_preserve_correct_weights(self):
        original = self.supports()
        self.choose('interested')
        selected = self.supports()
        self.choose('interested')
        news.init_db(self.path)
        self.assertEqual(self.supports(), selected)
        news.sync(self.path, NOW, lambda url: listing([1, 2, 3]) if 'View.do' in url else detail_html(detail('SaaS 개발 지원', '전국 기업')), [SOURCE])
        self.assertEqual(self.supports(), selected)
        self.choose('not_interested')
        self.assertEqual(self.supports()[1]['preference_score'], -12)
        self.choose('neutral')
        self.assertEqual(self.supports(), original)
        self.choose('neutral')
        with news.connect(self.path) as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM support_preferences').fetchone()[0], 0)

    def test_positive_feedback_never_reactivates_expired_or_withdrawn_programs(self):
        self.choose('interested')
        with news.connect(self.path) as db:
            row = db.execute('SELECT payload FROM articles WHERE id=?', ('bizinfo:PBLN_1',)).fetchone()
            item = json.loads(row[0]);item['withdrawn'] = True
            db.execute('UPDATE articles SET payload=? WHERE id=?', (json.dumps(item), item['id']))
        self.assertNotIn('bizinfo:PBLN_1', self.report()['article_ids'])
        self.assertEqual(self.supports()[-1]['application_status']['label'], '추천 제외')
        from datetime import timedelta
        self.assertEqual(news.report(self.path, NOW+timedelta(days=100))['support']['active'], 0)

    def test_topic_adjustment_is_bounded_and_does_not_modify_base_score(self):
        items = deepcopy(self.supports())
        preferences = {str(i): {'preference': 'interested', 'topics': '["돌봄"]'} for i in range(20)}
        biz.apply_preferences(items, preferences)
        self.assertTrue(all(item['score']==20 for item in items))
        self.assertEqual(max(item['preference_score'] for item in items), 40)
        for value in preferences.values(): value['preference']='not_interested'
        biz.apply_preferences(items, preferences)
        self.assertEqual(min(item['preference_score'] for item in items), -40)

    def test_schema_upgrade_keeps_legacy_choices_and_is_repeatable(self):
        old_path = Path(self.temp.name) / 'legacy.db'
        with news.connect(old_path) as db:
            db.execute('CREATE TABLE support_preferences(article_id TEXT PRIMARY KEY, preference TEXT NOT NULL, topics TEXT NOT NULL, updated_at TEXT NOT NULL)')
            db.execute('INSERT INTO support_preferences VALUES (?,?,?,?)', ('old', 'not_interested', '["AI"]', NOW.isoformat()))
        news.init_db(old_path);news.init_db(old_path)
        with news.connect(old_path) as db:
            saved = dict(db.execute('SELECT * FROM support_preferences').fetchone())
        self.assertEqual(saved['preference'], 'not_interested');self.assertEqual(saved['reason'], '')
        self.assertEqual(saved['topics'], '["AI"]')

    def test_reason_changes_new_candidates_without_lowering_the_whole_sector(self):
        with news.connect(self.path) as db:
            for identity, title in [(1, '시니어 창업 입주기업 모집'), (2, '시니어 입주 공간 지원'), (3, '시니어 AI 연구과제 지원')]:
                item = json.loads(db.execute('SELECT payload FROM articles WHERE id=?', (f'bizinfo:PBLN_{identity}',)).fetchone()[0])
                item.update(title=title, target='전국 기업', benefit='', topics=['시니어'], score=20)
                db.execute('UPDATE articles SET payload=? WHERE id=?', (json.dumps(item), item['id']))
        feedback = self.choose('not_interested', reason='입주 공간은 필요 없고 시니어 AI 연구과제에 관심이 있습니다.')
        self.assertIn('입주', feedback['summary'])
        items = {row['id']: row for row in self.supports()}
        self.assertEqual(items['bizinfo:PBLN_2']['preference_score'], -24)
        self.assertEqual(items['bizinfo:PBLN_3']['preference_score'], 0)
        newcomer = {**items['bizinfo:PBLN_2'], 'id': 'bizinfo:PBLN_4'}
        with news.connect(self.path) as db:
            db.execute('INSERT INTO articles VALUES (?,?,?)', (newcomer['id'], newcomer['published_at'], json.dumps(newcomer)))
        self.assertEqual(next(row for row in self.supports() if row['id']==newcomer['id'])['reason_preference_score'], -24)
        self.choose('not_interested', reason='이번에는 일정이 맞지 않습니다.')
        self.assertTrue(all(row['preference_score']==0 for row in self.supports()))
        self.assertNotIn('bizinfo:PBLN_1', self.report()['article_ids'])
        self.assertIn('이번에는 일정', next(row for row in self.supports() if row['id']=='bizinfo:PBLN_1')['preference_feedback']['reason'])

    def test_reason_edit_retry_restart_crawl_switch_and_cancel(self):
        reason = '특허와 상표는 필요 없습니다.'
        self.choose('not_interested', reason=reason)
        before = self.supports()
        self.choose('not_interested', reason=reason)
        news.init_db(self.path)
        self.choose('not_interested')  # a cached old client must not erase a reason
        self.assertEqual(self.supports(), before)
        news.sync(self.path, NOW, lambda url: listing([1, 2, 3]) if 'View.do' in url else detail_html(detail('SaaS 개발 지원', '전국 기업')), [SOURCE])
        self.assertEqual(self.supports(), before)
        self.choose('interested', reason='')
        self.assertEqual(self.supports()[0]['preference_feedback']['reason'], '')
        self.choose('not_interested', reason=reason)
        self.choose('neutral', reason='')
        self.assertTrue(all(row['preference_score']==0 for row in self.supports()))
        with news.connect(self.path) as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM support_preferences').fetchone()[0], 0)

    def test_reason_penalties_are_bounded_and_never_accumulate_on_read(self):
        items = deepcopy(self.supports())
        preferences = {str(i): {'preference': 'not_interested', 'topics': '["돌봄"]', 'reason': 'AI 과제만 원합니다.'} for i in range(20)}
        biz.apply_preferences(items, preferences)
        self.assertTrue(all(row['reason_preference_score']==-24 for row in items))
        first = deepcopy(items)
        biz.apply_preferences(items, preferences)
        self.assertEqual(items, first)

    def test_unique_rules_remain_bounded_and_explicit_interest_overrides_them(self):
        items = deepcopy(self.supports())
        prefs = {str(i): {'preference': 'not_interested', 'topics': '["돌봄"]', 'reason': reason}
                 for i, reason in enumerate(['시니어 케어와 관련된 사업만 원합니다.', 'AI 과제만 원합니다.',
                                            '연구과제만 원합니다.', '실증 과제만 원합니다.'])}
        for item in items:
            item.update(title='기업 경영지원 행사', target='국내 기업', benefit='행사 참가비')
        biz.apply_preferences(items, prefs)
        self.assertTrue(all(i['reason_preference_score']==-60 and i['preference_excluded'] for i in items))
        prefs[items[0]['id']] = {'preference': 'interested', 'topics': '["돌봄"]', 'reason': ''}
        biz.apply_preferences(items, prefs)
        self.assertEqual(items[0]['reason_preference_score'], 0)
        self.assertGreaterEqual(items[0]['preference_score'], 0)
        self.assertFalse(items[0]['preference_excluded'])
        self.assertTrue(items[0]['recommended'])

    def test_sector_exclusion_flows_through_crawl_report_alerts_and_undo(self):
        self.choose('not_interested', reason='농업 분야는 관심 없습니다.')
        # A new matching announcement is collected and retained, but cannot become
        # a recommendation/alert. Unrelated research remains discoverable.
        news.sync(self.path, NOW, lambda url: listing([1, 2, 3, 4]) if 'View.do' in url
                  else detail_html(detail(title='농업 AI 기술개발 지원', target='농업 기업')), [SOURCE])
        rows = {i['id']: i for i in self.supports()}
        self.assertIn('bizinfo:PBLN_4', rows)
        self.assertTrue(rows['bizinfo:PBLN_4']['application_status']['active'])
        self.assertTrue(rows['bizinfo:PBLN_4']['preference_excluded'])
        self.assertNotIn('bizinfo:PBLN_4', self.report()['article_ids'])
        self.assertIn('bizinfo:PBLN_2', self.report()['article_ids'])
        self.assertEqual(news.report(self.path, NOW, summary=True)['support'], self.report()['support'])
        self.choose('interested', 'bizinfo:PBLN_4', reason='')
        selected = next(i for i in self.supports() if i['id']=='bizinfo:PBLN_4')
        self.assertFalse(selected['recommended'])
        self.assertEqual(selected['screening'], '관련 분야 아님')
        self.assertEqual(selected['reason_preference_score'], 0)
        self.choose('neutral', 'bizinfo:PBLN_4', reason='')
        self.assertNotIn('bizinfo:PBLN_4', self.report()['article_ids'])
        self.choose('not_interested', reason='이번에는 일정이 맞지 않습니다.')
        self.assertNotIn('bizinfo:PBLN_4', self.report()['article_ids'])
        self.assertFalse(any(i['preference_excluded'] for i in self.supports()))
        self.assertEqual(self.report()['support']['total'], 4)

    def test_old_senior_only_reasons_no_longer_hide_other_research(self):
        self.choose('not_interested', 'bizinfo:PBLN_1', '시니어 케어와 관련된 사업만 원합니다.')
        self.choose('not_interested', 'bizinfo:PBLN_2', '시니어 케어와 관련된 사업만 원합니다.')
        self.assertIn('bizinfo:PBLN_3', self.report()['article_ids'])
        self.assertEqual(next(i for i in self.supports() if i['id']=='bizinfo:PBLN_3')['reason_preference_score'], 0)
        self.choose('neutral', 'bizinfo:PBLN_1', '')
        self.assertIn('bizinfo:PBLN_3', self.report()['article_ids'])
        self.choose('neutral', 'bizinfo:PBLN_2', '')
        self.assertIn('bizinfo:PBLN_3', self.report()['article_ids'])

    def test_incidental_support_only_adjusts_rank_without_hiding_research(self):
        items = deepcopy(self.supports())
        for item in items:
            item.update(title='시니어 AI 공동연구', target='국내 연구개발 기업', benefit='연구비 및 선택형 멘토링 지원')
        biz.apply_preferences(items, {'other': {'preference': 'not_interested', 'topics': '[]', 'reason': '교육은 필요 없습니다.'}})
        self.assertTrue(all(i['reason_preference_score']==-24 for i in items))
        self.assertTrue(all(i['recommended'] and not i['preference_excluded'] for i in items))

    def test_api_validates_inputs_origin_and_storage_failures_without_webhooks(self):
        env = patch.dict('os.environ', {access.HASH_ENV: access.make_password_hash('local-support-test')})
        env.start()
        self.addCleanup(env.stop)
        cookie = access.COOKIE + '=' + access.issue_cookie()
        server = app.ThreadingHTTPServer(('127.0.0.1', 0), app.App)
        worker = threading.Thread(target=server.serve_forever, daemon=True);worker.start()
        def request(body, headers=None, raw=None):
            conn = http.client.HTTPConnection('127.0.0.1', server.server_port, timeout=5)
            conn.request('POST', '/api/agency-news/support-preference', json.dumps(body) if raw is None else raw,
                         {'Content-Type': 'application/json', 'Cookie': cookie, 'Origin': f'http://127.0.0.1:{server.server_port}', **(headers or {})})
            response = conn.getresponse();payload = json.loads(response.read());conn.close()
            self.assertIn('no-store', response.headers['Cache-Control'].split(', '))
            return response.status, payload
        body = {'article_id': 'bizinfo:PBLN_1', 'preference': 'interested'}
        try:
            with patch.object(app.support_applications, 'ensure_case'), patch.object(news, 'db_path', return_value=self.path), patch.object(app, 'post_json') as webhook:
                self.assertEqual(request(body), (200, body))
                self.assertEqual(self.supports()[0]['preference'], 'interested')
                for invalid in [[], None, {}, {**body, 'preference': []}, {**body, 'preference': 'yes'}, {**body, 'article_id': '../news'}]:
                    self.assertEqual(request(invalid)[0], 400)
                self.assertEqual(request({**body, 'article_id': 'bizinfo:PBLN_999'})[0], 404)
                self.assertEqual(request(body, {'Origin': 'https://evil.example'})[0], 403)
                self.assertEqual(request(body, {'Sec-Fetch-Site': 'cross-site'})[0], 403)
                self.assertEqual(request(body, {'Content-Type': 'text/plain'})[0], 415)
                self.assertEqual(request(body, raw='{broken')[0], 400)
                self.assertEqual(request(body, raw='x'*8193)[0], 413)
                dislike = {**body, 'preference': 'not_interested'}
                for reason in ['', '  ', [], None, False, '가'*501, 'bad\x00text']:
                    self.assertEqual(request({**dislike, 'reason': reason})[0], 400)
                self.assertEqual(request({**body, 'reason': '잘못된 선택'})[0], 400)
                code, payload = request({**dislike, 'reason': '입주 공간은 필요 없습니다.'})
                self.assertEqual(code, 200);self.assertIn('입주', payload['feedback']['summary'])
                self.assertEqual(request({**dislike, 'reason': '가'*500})[0], 200)
                with patch.object(biz, 'save_preference', side_effect=sqlite3.OperationalError('private DB path')):
                    code, payload = request(body)
                    self.assertEqual(code, 503);self.assertNotIn('private', payload['error'])
                webhook.assert_not_called()
                self.assertEqual(request({**body, 'preference': 'neutral'})[0], 200)
        finally:
            server.shutdown();server.server_close();worker.join(5)


if __name__ == '__main__': unittest.main()
