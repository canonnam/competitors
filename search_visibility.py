"""Scheduled search visibility. Unavailable checks never mean not mentioned."""
from __future__ import annotations

from datetime import datetime, time as day_time, timedelta
import hashlib
import json
import logging
import os
from pathlib import Path
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

from agency_news import Document
from competitor_news import KST, connect, normalized, timestamp
import naver_ads
import aeo_missions
import web_search_results
import naver_web_results

ROOT = Path(__file__).resolve().parent
LOG = logging.getLogger('search_visibility')
SCHEDULE = '매주 월·수·금 10:50 (한국시간)'
SCHEDULE_DAYS = {0, 2, 4}
VERSION = 'visibility-v1'
NAVER_ORIGIN = 'https://search.naver.com'
PROVIDERS = {'naver': {'name': '네이버 검색', 'kind': 'search'}}
LOCKS = {'naver': threading.Lock()}
AD_PARSER_VERSION = 2


class SearchAccessLimited(ValueError):
    pass


class WebResultLayoutError(ValueError):
    def __init__(self, anchors, marked, valid, headline_links=0, marked_headlines=0, profile_links=0):
        super().__init__('Search result layout changed')
        self.anchors, self.marked, self.valid = anchors, marked, valid
        self.headline_links = headline_links
        self.marked_headlines = marked_headlines
        self.profile_links = profile_links


def settings():
    config = json.loads((ROOT / 'data/search_visibility.json').read_text(encoding='utf-8'))
    config.update(json.loads(os.getenv('SEARCH_VISIBILITY_CONFIG_JSON', '{}')))
    config['max_pages'] = max(1, min(10, int(os.getenv('SEARCH_VISIBILITY_MAX_PAGES', '5'))))
    config['ai_limit'] = max(1, min(12, int(os.getenv('SEARCH_VISIBILITY_AI_LIMIT', '6'))))
    return config


def db_path():
    return Path(os.getenv('SEARCH_VISIBILITY_DB_PATH', '/data/search-visibility.db'))


def enabled():
    return os.getenv('SEARCH_VISIBILITY_SYNC_ENABLED', 'true').lower() not in {'false', '0', 'no'}


def configured(provider):
    # Consumer AI services are measured in the browser; inference API collection is retired.
    return provider == 'naver'


def model_for(provider):
    return 'PC 공개 검색'


def init_db(path):
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    with connect(path) as db:
        db.executescript('''
            CREATE TABLE IF NOT EXISTS observations (
                provider TEXT NOT NULL, keyword TEXT NOT NULL, day TEXT NOT NULL,
                signature TEXT NOT NULL, payload TEXT NOT NULL,
                PRIMARY KEY(provider,keyword,day,signature));
            CREATE TABLE IF NOT EXISTS checks (id TEXT PRIMARY KEY, payload TEXT NOT NULL);
            CREATE INDEX IF NOT EXISTS visibility_history ON observations(day DESC);
        ''')
    aeo_missions.init_db(path)
    web_search_results.init_db(path)


def due_at(now):
    local = now.astimezone(KST)
    scheduled = datetime.combine(local.date(), day_time(10, 50), KST)
    while scheduled > local or scheduled.weekday() not in SCHEDULE_DAYS:
        scheduled -= timedelta(days=1)
    return scheduled


def next_scheduled(now):
    scheduled = due_at(now) + timedelta(days=1)
    while scheduled.weekday() not in SCHEDULE_DAYS:
        scheduled += timedelta(days=1)
    return scheduled


def safe_url(value):
    if not isinstance(value, str):
        return ''
    try:
        parsed = urllib.parse.urlsplit(value)
        return value if parsed.scheme in {'http', 'https'} and parsed.hostname and not parsed.username and not parsed.password else ''
    except ValueError:
        return ''


def is_owned(url, config):
    if not safe_url(url):
        return False
    value = urllib.parse.urlsplit(url)
    if value.hostname in {'map.naver.com', 'm.place.naver.com', 'pcmap.place.naver.com', 'place.naver.com'}:
        place = re.search(r'/(?:place|hospital|nursinghome)/(\d+)(?:/|$)', value.path)
        if place and place.group(1) in config.get('place_ids', []):
            return True
    for entry in config.get('owned_urls', []):
        if not safe_url(entry):
            continue
        owned = urllib.parse.urlsplit(entry)
        host = value.hostname.removeprefix('www.').removeprefix('m.')
        if host != owned.hostname.removeprefix('www.').removeprefix('m.'):
            continue
        base = owned.path.rstrip('/')
        if host == 'blog.naver.com' and value.path.endswith('PostView.naver'):
            if urllib.parse.parse_qs(value.query).get('blogId') == [base.strip('/')]:
                return True
        if value.path == base or value.path.startswith(base + '/') or not base:
            return True
    return False


def brand_mentioned(text, config):
    value = normalized(text)
    return any(normalized(alias) in value for alias in config['aliases'])


def fetch_html(url):
    # Read public results only; do not follow advertising click links.
    parsed = urllib.parse.urlsplit(url)
    if parsed.scheme != 'https' or parsed.netloc != 'search.naver.com' or parsed.path != '/search.naver':
        raise ValueError('Unexpected search page')
    if os.getenv('SERPAPI_KEY'):
        return fetch_serp_html(url)
    time.sleep(3)
    request = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0', 'Accept-Language': 'ko-KR,ko;q=0.9'})
    with urllib.request.urlopen(request, timeout=25) as response:
        raw = response.read(3_000_001)
        if len(raw) > 3_000_000:
            raise ValueError('Search page too large')
        return raw.decode('utf-8')


def fetch_serp_html(url):
    params = urllib.parse.parse_qs(urllib.parse.urlsplit(url).query)
    page = int(params.get('page', ['1'])[0])
    query = {'engine': 'naver', 'query': params['query'][0], 'page': page,
             'where': 'nexearch' if page == 1 else 'web', 'device': 'desktop', 'api_key': os.environ['SERPAPI_KEY']}
    request = urllib.request.Request('https://serpapi.com/search.json?' + urllib.parse.urlencode(query))
    with urllib.request.urlopen(request, timeout=100) as response:
        data = json.load(response)
    if data.get('search_metadata', {}).get('status') != 'Success' or data.get('error'):
        raise ValueError('Search provider did not return a successful page')
    raw_url = data.get('search_metadata', {}).get('raw_html_file', '')
    parsed = urllib.parse.urlsplit(raw_url)
    if parsed.scheme != 'https' or parsed.netloc != 'serpapi.com' or not parsed.path.startswith('/searches/') or not parsed.path.endswith('.html'):
        raise ValueError('Missing search page evidence')
    with urllib.request.urlopen(raw_url, timeout=30) as response:
        raw = response.read(3_000_001)
        if len(raw) > 3_000_000:
            raise ValueError('Search page too large')
        return raw.decode('utf-8')


def post_json(url, payload, headers):
    request = urllib.request.Request(url, data=json.dumps(payload, ensure_ascii=False).encode(),
                                     headers={'Content-Type': 'application/json', **headers}, method='POST')
    with urllib.request.urlopen(request, timeout=100) as response:
        raw = response.read(2_000_001)
        if len(raw) > 2_000_000:
            raise ValueError('API response too large')
        return json.loads(raw)


def search_url(keyword):
    return NAVER_ORIGIN + '/search.naver?' + urllib.parse.urlencode({'where': 'nexearch', 'query': keyword})


def public_result_links(doc, *, allow_title_only=False):
    # Naver marks ordinary web results as .link and indexed PDF results as .pdf.
    anchors = list(doc.all('a'))
    marked = [a for a in anchors if a.attrs.get('data-heatmap-target') in {'.link', '.pdf'}]
    links = [a for a in marked if safe_url(a.attrs.get('href'))]
    if len(links) < 2:
        # Count only structural markers. The failed block can contain personal information.
        def contains_class_prefix(anchor, prefix):
            return any(token.startswith(prefix) for node in (anchor, *anchor.all())
                       for token in (node.attrs.get('class') or '').split())

        public = [a for a in anchors if safe_url(a.attrs.get('href'))]
        headlines = [a for a in public if contains_class_prefix(a, 'sds-comps-text-type-headline')]
        profiles = [a for a in public if contains_class_prefix(a, 'sds-comps-profile-info')]
        # Some reputation cards have a marked headline but no publisher link.
        # Accept only an unambiguous, visible title. Never infer one by position.
        error = WebResultLayoutError(len(anchors), len(marked), len(links), len(headlines),
                                     sum(a in links for a in headlines), len(profiles))
        if (allow_title_only and len(headlines) == 1
                and not any(contains_class_prefix(a, 'sds-comps-profile-info') for a in anchors)):
            title = headlines[0]
            host = urllib.parse.urlsplit(title.attrs['href']).hostname.rstrip('.')
            primary = [n for n in (title, *title.all())
                       if 'sds-comps-text-type-headline1' in (n.attrs.get('class') or '').split()]
            # Archived primary links open a new tab with nocr=1. A sublink, ad or
            # publisher marker must never qualify by simply looking like a heading.
            marked_title = len(marked) == 1 and links == [title]
            standalone = False
            if not marked:
                checks = {
                    'unmarked_title': not title.attrs.get('data-heatmap-target'),
                    'nocr_one': title.attrs.get('nocr') == '1',
                    'new_tab': title.attrs.get('target') == '_blank',
                    'single_headline': sum(contains_class_prefix(a, 'sds-comps-text-type-headline')
                                           for a in anchors) == 1,
                }
                standalone = all(checks.values())
                error.primary_count = len(primary)
                error.standalone = standalone
                error.standalone_checks = checks
            if ((marked_title or standalone) and host
                    and host not in {'ader.naver.com', 'adcr.naver.com', 'search.naver.com'}
                    and len(primary) == 1 and primary[0].text()
                    and title.text().removesuffix(' 새 창 열림') == primary[0].text()):
                return [title]
        raise error
    return links


def public_ad_results(root, url, page):
    def is_title(a):
        return (a.has_class('lnk_tit') or a.has_class('lnk_head')) and a.text() and safe_url(a.attrs.get('href')) and urllib.parse.urlsplit(a.attrs['href']).hostname in {'ader.naver.com', 'adcr.naver.com'}
    # Scope descriptions to one ad. A neighbouring facility must never provide
    # the location for our branch or create a false brand match.
    descriptions = {}
    for card in root.all('li'):
        titles = [a for a in card.all('a') if is_title(a)]
        if len(titles) == 1:
            descriptions[id(titles[0])] = card.text()[:1200]
    results = []
    for a in root.all('a'):
        if is_title(a):
            # Save the search page, never the chargeable advertising redirect.
            results.append({'area': 'ad', 'title': a.text(), 'snippet': descriptions.get(id(a), a.text()),
                            'url': url, 'position': len(results)+1, 'page': page})
    return results


def parse_naver(html, url, expected_page=1, *, for_reputation=False):
    root = Document(html).root
    text = root.text()
    if any(marker in text for marker in ('자동입력 방지', '비정상적인 접근', '접근이 제한', '보안 확인을 완료')):
        raise SearchAccessLimited('Search access unavailable')
    current = next((a for a in root.all('a') if a.attrs.get('aria-current') == 'page'
                    and re.fullmatch(r'\d+\s*페이지', a.attrs.get('aria-label') or a.text())), None)
    if expected_page > 1 and not current:
        raise ValueError('Search page number is not verifiable')
    page = int(re.search(r'\d+', current.attrs.get('aria-label') or current.text()).group()) if current else expected_page
    if page != expected_page:
        raise ValueError('Search returned a different page')
    results = []
    for doc in root.all('div'):
        if not doc.has_class('fds-web-doc-root'):
            continue
        links = public_result_links(doc, allow_title_only=for_reputation)
        title_link = links[0] if len(links) == 1 else links[1]
        # Never use a publisher's AI description or unmarked links as reputation evidence.
        if for_reputation:
            title = title_link.text()
            snippet = ' '.join(a.text() for a in links[2:])
        else:
            title = title_link.text().removesuffix(' 새 창 열림')
            snippet = doc.text()[:1200]
        results.append({'area': 'web', 'title': title, 'url': title_link.attrs['href'],
                        'snippet': snippet, 'position': len(results)+1, 'page': page})
    # Place cards have a separate order from web documents and paid text advertisements.
    place_root = next((n for n in root.all() if n.has_class('place-app-root')), None)
    if place_root:
        place_links = [a for a in place_root.all('a') if a.has_class('U70Fj')]
        if not place_links:
            raise ValueError('Place result layout changed or did not load')
        for a in place_links:
            href = a.attrs.get('href', '')
            area = 'place_ad' if urllib.parse.urlsplit(href).hostname in {'ader.naver.com', 'adcr.naver.com'} else 'place'
            if not safe_url(href):
                continue
            position = 1 + sum(row['area'] == area for row in results)
            # A search-page evidence link avoids chargeable ad redirects.
            results.append({'area': area, 'title': a.text(), 'url': url if area == 'place_ad' else href,
                            'snippet': a.text(), 'position': position, 'page': page})
    results.extend(public_ad_results(root, url, page))
    if not any(row['area'] == 'web' for row in results) and not any(marker in text for marker in ('검색결과가 없습니다', '검색 결과가 없습니다')):
        raise ValueError('Web results not present in returned page')
    following = next((a.attrs.get('href') for a in root.all('a') if a.has_class('btn_next') and a.attrs.get('aria-disabled') != 'true'), None)
    next_url = urllib.parse.urljoin(url, following) if following else None
    if next_url:
        parsed = urllib.parse.urlsplit(next_url)
        params = urllib.parse.parse_qs(parsed.query)
        original = urllib.parse.parse_qs(urllib.parse.urlsplit(url).query).get('query')
        corrected = params.get('query', [])
        current_query = urllib.parse.parse_qs(urllib.parse.urlsplit(current.attrs.get('href', '')).query).get('query') if current else None
        explicit_correction = (page == 1 and len(corrected) == 1 and current_query == corrected
                               and normalized(corrected[0]+'으로 검색한 결과입니다') in normalized(text))
        if (parsed.scheme != 'https' or parsed.netloc != 'search.naver.com' or parsed.path != '/search.naver'
                or params.get('page') != [str(page+1)] or corrected != original and not explicit_correction):
            raise ValueError('Unexpected search pagination')
    return results, next_url


def collect_naver(query, config, fetcher=fetch_html, stop=None):
    url, matches, evidence, visited = search_url(query['keyword']), [], [], set()
    correction = None
    for page in range(1, config['max_pages']+1):
        if stop and stop.is_set():
            raise InterruptedError()
        if url in visited:
            raise ValueError('Repeated search page')
        visited.add(url)
        rows, following = parse_naver(fetcher(url), url, page)
        evidence.append({'page': page, 'url': url, 'web_results': sum(row['area'] == 'web' for row in rows)})
        for row in rows:
            owned = is_owned(row['url'], config)
            if owned or brand_mentioned(row['title']+' '+row['snippet'], config):
                matches.append({**row, 'owned': owned})
        if not following:
            break
        corrected = urllib.parse.parse_qs(urllib.parse.urlsplit(following).query)['query'][0]
        if page == 1 and corrected != query['keyword']:
            correction = {'from': query['keyword'], 'to': corrected}
        url = following
        if stop and stop.wait(0.4):
            raise InterruptedError()
    organic = [row for row in matches if row['area'] in {'web', 'place'}]
    return {'matches': matches, 'evidence': evidence, 'pages_checked': len(evidence), 'search_correction': correction,
            'ad_parser_version': AD_PARSER_VERSION,
            'mentioned': bool(organic), 'first_page': min((row['page'] for row in organic), default=None),
            'method': 'PC 비로그인 공개 검색 · 웹문서 및 첫 화면 플레이스 · 광고 별도 표시'}


def active_keyword_queries(items):
    """Deduplicate only enabled rows, including for a stale inventory."""
    queries = {}
    for item in items:
        # Older snapshots only recorded delivery eligibility. Fail closed there.
        if item.get('enabled', item.get('eligible')) is not True:
            continue
        keyword = str(item['keyword']).strip()
        if keyword:
            query = queries.setdefault(keyword, {'keyword': keyword, 'groups': [],
                                      'average_ad_rank': item.get('average_rank'), 'eligible': False, 'enabled': True})
            if item['group'] not in query['groups']:
                query['groups'].append(item['group'])
            query['eligible'] |= item.get('eligible') is True
    return list(queries.values())


def keyword_queries(ad_path, now):
    report = naver_ads.keyword_report(ad_path, now)
    # Configuration failures must not silently turn an old keyword inventory into a fresh check.
    if not report.get('updated_at') or report.get('stale'):
        return [], report
    return active_keyword_queries(report['items']), report


def naver_queries(ad_path, now, config, show_stale=False):
    inventories = {}
    combined = {}
    registered = set()
    for branch in naver_ads.BRANCHES:
        inventory = naver_ads.keyword_report(naver_ads.branch_path(ad_path, branch), now, branch=branch)
        inventories[branch] = inventory
        registered.update((row.get('keyword', '').strip(), branch) for row in inventory.get('items', []))
        queries = active_keyword_queries(inventory.get('items', [])) if inventory.get('updated_at') and (show_stale or not inventory.get('stale')) else []
        for query in queries:
            combined[(query['keyword'], branch)] = {**query, 'branch': branch, 'source': 'ad_account', 'inventory_stale': inventory.get('stale', True)}
    for query in config.get('naver_queries', []):
        keyword, branch = query['keyword'].strip(), query['branch']
        if (keyword, branch) in registered and (keyword, branch) not in combined:
            continue  # A regional fallback must not restore an OFF or unverified advertising keyword.
        if keyword and query.get('enabled', True) is True:
            combined.setdefault((keyword, branch), {**query, 'keyword': keyword, 'source': 'regional',
                                                    'groups': [], 'average_ad_rank': None, 'eligible': None})
    dates = [row.get('updated_at') for row in inventories.values() if row.get('updated_at')]
    return list(combined.values()), {'branches': inventories, 'updated_at': min(dates) if dates else None,
                                    'stale': any(row.get('stale', True) for row in inventories.values())}


def evidence_branch(text, url, config):
    """Use evidence identity, never the search keyword, to identify a branch."""
    branches = config.get('branches', [])
    if safe_url(url):
        place = [b['id'] for b in branches if is_owned(url, {'place_ids': b.get('place_ids', [])})]
        if len(place) == 1:
            return place[0]
    if not brand_mentioned(text, config):
        return None
    # Other facilities elsewhere in the answer must not supply our branch's city.
    aliases = '|'.join(re.escape(normalized(alias)) for alias in config['aliases'])
    found = set()
    for line in text.splitlines():
        value = normalized(line)
        for match in re.finditer(aliases, value):
            context = value[max(0, match.start()-40):match.end()+80]
            found.update(b['id'] for b in branches if any(normalized(term) in context for term in b['location_terms']))
    return next(iter(found)) if len(found) == 1 else None


def branch_observation(observation, branch, config):
    """Derive a branch view from saved evidence without repeating paid checks."""
    if 'matches' in observation:
        matches, unknown = [], []
        for row in observation.get('matches', []):
            identity = evidence_branch(row['title'], row['url'], config)
            if not identity:
                identity = evidence_branch(row['title']+'\n'+row.get('snippet', ''), row['url'], config)
            if identity == branch:
                matches.append(row)
            elif not identity:
                unknown.append(row)
        organic = [row for row in matches if row['area'] in {'web', 'place'}]
        return {'matches': matches, 'unconfirmed_matches': unknown, 'mentioned': bool(organic),
                'first_page': min((row['page'] for row in organic), default=None),
                'branch_unconfirmed': any(row['area'] in {'web', 'place'} for row in unknown)}
    identity = evidence_branch(observation.get('answer', ''), '', config)
    return {'mentioned': bool(observation.get('mentioned') and identity == branch),
            'branch_unconfirmed': bool(observation.get('mentioned') and not identity),
            'owned_cited': any(is_owned(c['url'], {'place_ids': b['place_ids']})
                               for b in config.get('branches', []) if b['id'] == branch
                               for c in observation.get('citations', []))}


def query_signature(provider, query, config):
    # Preserve the existing Naver observation identity across this migration.
    fields = [VERSION, provider, query['keyword'], None, 'PC 공개 검색', config['aliases'], config.get('owned_urls'), config.get('place_ids'),
              ['public-pages-v2', config['max_pages'], bool(os.getenv('SERPAPI_KEY'))]]
    return hashlib.sha256(json.dumps(fields, ensure_ascii=False).encode()).hexdigest()


def check_id(provider, query, config):
    return provider + ':' + query_signature(provider, query, config)


def safe_error(exc):
    if isinstance(exc, urllib.error.HTTPError):
        if exc.code == 429:
            try:
                message = json.loads(exc.read(16000)).get('error', {}).get('message', '').lower()
                if 'prepayment credits are depleted' in message:
                    return 'Gemini API 크레딧 부족 · Google AI Studio에서 충전 필요'
            except (ValueError, OSError, AttributeError):
                pass
        return f'연결 확인 필요 (HTTP {exc.code})'
    if isinstance(exc, (TimeoutError, urllib.error.URLError)):
        return '응답 지연 · 재시도 대기'
    return '측정 결과를 확인할 수 없어 저장하지 않았습니다'


def sync_provider(path, provider, queries, config, now=None, fetcher=fetch_html, stop=None):
    if config.get('naver_collection') == 'browser':
        return []
    live_clock = now is None
    now = now or datetime.now(KST)
    if due_at(now).date() != now.astimezone(KST).date():
        return []
    if not configured(provider) or not LOCKS[provider].acquire(blocking=False):
        return []
    results = []
    try:
        with connect(path) as db:
            blocked = db.execute('SELECT payload FROM checks WHERE id=?', (provider+':cooldown',)).fetchone()
        block_state = json.loads(blocked[0]) if blocked else {}
        if block_state and block_state.get('serpapi', False) == bool(os.getenv('SERPAPI_KEY')) and timestamp(block_state['until']) > now:
            return []
        for query in queries:
            if stop and stop.is_set():
                break
            identity = check_id(provider, query, config)
            with connect(path) as db:
                row = db.execute('SELECT payload FROM checks WHERE id=?', (identity,)).fetchone()
            previous = json.loads(row[0]) if row else {}
            last = timestamp(previous.get('last_success'))
            if last and last >= due_at(now) and (provider != 'naver' or previous.get('last_success_version') == AD_PARSER_VERSION):
                continue
            # At most two attempts per scheduled day; persist attempts before paid calls.
            cycle = due_at(now).date().isoformat()
            attempts = previous.get('attempts', 0) if previous.get('cycle') == cycle else 0
            if provider == 'naver' and previous.get('attempt_version') != AD_PARSER_VERSION:
                attempts = 0
            attempt_at = timestamp(previous.get('last_attempt'))
            # Resume an interrupted free public-page read after a deployment. Paid
            # provider attempts remain counted because the request may have completed.
            if provider == 'naver' and not os.getenv('SERPAPI_KEY') and previous.get('running'):
                attempts = max(0, attempts-1)
                attempt_at = None
            if attempts >= 2 or (attempts and attempt_at and now < attempt_at + timedelta(minutes=30)):
                continue
            state = {**previous, 'provider': provider, 'keyword': query['keyword'], 'cycle': cycle,
                     'attempts': attempts+1, 'last_attempt': now.isoformat(), 'error': '', 'running': True}
            if provider == 'naver':
                state['attempt_version'] = AD_PARSER_VERSION
            with connect(path) as db:
                db.execute('INSERT OR REPLACE INTO checks VALUES(?,?)', (identity, json.dumps(state, ensure_ascii=False)))
            try:
                payload = collect_naver(query, config, fetcher, stop)
                observed = datetime.now(KST) if live_clock else now
                payload.update(provider=provider, keyword=query['keyword'], observed_at=observed.isoformat(),
                               signature=query_signature(provider, query, config), query=query)
                completed = {**state, 'last_success': observed.isoformat(), 'error': '', 'running': False}
                if provider == 'naver':
                    completed['last_success_version'] = AD_PARSER_VERSION
                with connect(path) as db:
                    db.execute('INSERT OR REPLACE INTO observations VALUES(?,?,?,?,?)',
                               (provider, query['keyword'], cycle, payload['signature'], json.dumps(payload, ensure_ascii=False)))
                    db.execute('INSERT OR REPLACE INTO checks VALUES(?,?)', (identity, json.dumps(completed, ensure_ascii=False)))
                state = completed
                LOG.info('Visibility checked: %s %s', provider, query['keyword'])
            except InterruptedError:
                break
            except Exception as exc:
                state.update(error=safe_error(exc), running=False)
                with connect(path) as db:
                    db.execute('INSERT OR REPLACE INTO checks VALUES(?,?)', (identity, json.dumps(state, ensure_ascii=False)))
                LOG.warning('Visibility check failed: %s %s %s', provider, query['keyword'], state['error'])
                if provider == 'naver' and (isinstance(exc, SearchAccessLimited) or isinstance(exc, urllib.error.HTTPError) and exc.code in {403, 429}):
                    with connect(path) as db:
                        db.execute('INSERT OR REPLACE INTO checks VALUES(?,?)', (provider+':cooldown', json.dumps({
                            'until': next_scheduled(now).isoformat(), 'serpapi': bool(os.getenv('SERPAPI_KEY')),
                            'error': '검색 제공처의 조회 제한 · 다음 정기 점검까지 중단'})))
                    results.append(state)
                    break
            results.append(state)
        return results
    finally:
        LOCKS[provider].release()


def report(path, ad_path=None, now=None, summary=False):
    now, config = now or datetime.now(KST), settings()
    search_queries, ad_report = naver_queries(ad_path or naver_ads.db_path(), now, config, show_stale=True)
    ai_queries = config['ai_queries'][:config['ai_limit']]
    with connect(path) as db:
        states = {row['id']: json.loads(row['payload']) for row in db.execute('SELECT * FROM checks')}
        history = [json.loads(row['payload']) for row in db.execute('SELECT payload FROM observations WHERE day>=? ORDER BY day DESC', ((now-timedelta(days=30)).date().isoformat(),))]
    providers = []
    for provider, metadata in [('naver', PROVIDERS['naver'])]:
        queries = search_queries if provider == 'naver' else ai_queries
        connected = configured(provider)
        cooldown = states.get(provider+':cooldown', {})
        paused = bool(cooldown and cooldown.get('serpapi', False) == bool(os.getenv('SERPAPI_KEY'))
                      and timestamp(cooldown['until']) > now)
        items = []
        for query in queries:
            signature = query_signature(provider, query, config)
            records = [row for row in history if row['provider'] == provider and row['keyword'] == query['keyword'] and row['signature'] == signature]
            observation = records[0] if records else {}
            state = states.get(check_id(provider, query, config), {})
            fresh = bool(connected and observation and timestamp(observation['observed_at']) >= due_at(now) and not state.get('error')
                         and (provider == 'naver' or observation.get('grounded')))
            if provider == 'naver' and query['source'] == 'ad_account' and query.get('inventory_stale', ad_report.get('stale')):
                fresh = False
            status = 'ready' if fresh else 'unconfigured' if not connected else 'error' if state.get('error') else 'running' if state.get('running') else 'pending'
            if observation and provider != 'naver' and not observation.get('grounded') and not state.get('error'):
                status = 'unverified'
            if not fresh and paused:
                status = 'error'
                state = {**state, 'error': cooldown.get('error') or '검색 제공처의 조회 제한 · 다음 정기 점검까지 중단'}
            branch = query.get('branch') or next((b['id'] for b in config.get('branches', []) if b['city'] == query.get('city')), None)
            branch_result = branch_observation(observation, branch, config)
            branch_result['history'] = [{'at': row['observed_at'], **{k: value for k, value in branch_observation(row, branch, config).items()
                                                                   if k in {'mentioned', 'first_page'}}}
                                        for row in records[:30] if provider == 'naver' or row.get('grounded')]
            item = {**observation, 'keyword': query['keyword'], 'query': query, 'branch': branch, 'branch_result': branch_result, 'status': status, 'stale': not fresh,
                    'error': state.get('error', ''), 'last_attempt': state.get('last_attempt'),
                    'history': [{'at': row['observed_at'], 'mentioned': row['mentioned'], 'first_page': row.get('first_page')} for row in records[:30] if provider == 'naver' or row.get('grounded')]}
            if provider == 'naver':
                item['ad_coverage_complete'] = observation.get('ad_parser_version') == AD_PARSER_VERSION
            if summary and config.get('naver_collection') != 'browser':
                item = {key: item.get(key) for key in ('keyword', 'branch', 'status', 'stale', 'mentioned', 'first_page', 'observed_at', 'error', 'last_attempt')}
                item['branch_result'] = {k: value for k, value in branch_result.items() if k in {'mentioned', 'first_page', 'branch_unconfirmed'}}
            items.append(item)
        checked = [item for item in items if item['status'] == 'ready']
        providers.append({'id': provider, **metadata, 'configured': connected, 'model': model_for(provider),
                          'expected': len(queries), 'checked': len(checked), 'mentioned': sum(bool(item.get('mentioned')) for item in checked),
                          'first_page': sum(item.get('first_page') == 1 for item in checked),
                          'collection_paused': paused, 'collection_error': cooldown.get('error', '') if paused else '',
                          'items': items})
    if config.get('naver_collection') == 'browser':
        providers[0] = naver_web_results.report(path, providers[0], config, now, summary, ad_report.get('stale'))
    providers.extend(web_search_results.reports(path, ai_queries, config, now, summary))
    if not summary:
        aeo_missions.attach(path, providers, config.get('branches', []))
    return {'brand': config['brand'], 'schedule': SCHEDULE, 'enabled': enabled(), 'due_at': due_at(now).isoformat(), 'next_run': next_scheduled(now).isoformat(),
            'naver_collection': 'Computer Use' if config.get('naver_collection') == 'browser' else 'SerpApi' if os.getenv('SERPAPI_KEY') else '공개 검색 페이지',
            'max_pages': config['max_pages'], 'owned_urls': config.get('owned_urls', []), 'providers': providers,
            'branches': [{'id': b['id'], 'name': b['name']} for b in config.get('branches', [])],
            'keyword_source': {'updated_at': ad_report.get('updated_at'), 'stale': ad_report.get('stale'), 'total': len(search_queries),
                               'ad_count': sum(q['source'] == 'ad_account' for q in search_queries),
                               'regional_count': sum(q['source'] == 'regional' for q in search_queries),
                               'branches': {key: {'updated_at': value.get('updated_at'), 'stale': value.get('stale'), 'error': value.get('error'),
                                                 'ad_count': sum(q['source'] == 'ad_account' and q['branch'] == key for q in search_queries)} for key, value in ad_report.get('branches', {}).items()},
                               'method': '인천·안양 광고 계정 ON 키워드와 활성 지역 점검 키워드'},
            'ai_queries': ai_queries, 'web_collection': {'mode': 'browser', 'schedule': SCHEDULE, 'api_collection': False},
            'generated_at': now.isoformat()}


def start_scheduler(path, ad_path=None):
    stop = threading.Event()

    def run(provider):
        while not stop.is_set():
            try:
                config = settings()
                queries = naver_queries(ad_path or naver_ads.db_path(), datetime.now(KST), config)[0] if provider == 'naver' else config['ai_queries'][:config['ai_limit']]
                sync_provider(path, provider, queries, config, stop=stop)
            except Exception:
                LOG.warning('Visibility scheduler retry: %s', provider)
            stop.wait(60)

    if enabled() and settings().get('naver_collection') != 'browser':
        for provider in ('naver',):
            threading.Thread(target=run, args=(provider,), daemon=True, name='visibility-'+provider).start()
    return stop
