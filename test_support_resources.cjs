const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {
  prepareItems, filterItems, selectionForCopy, copyBlocks, normalizeSites, deadlineLabel, scheduleText, itemIds, paginate, moreLabel, PAGE_SIZE, homeMeta, safeHref, canonicalUrl, seoulToday
} = require('./assets/support-resources.js');
const {features, matchFeatures} = require('./assets/navigation.js');

const TODAY = '2026-11-03';
const stored = JSON.parse(fs.readFileSync('data/support_resources.json', 'utf8'));

function item(overrides) {
  return {
    id: 'id',
    title: '제목',
    org: '기관',
    type: '체험',
    summary: '요약',
    target: '노인요양시설',
    region: '전국',
    apply_start: null,
    deadline: null,
    how_to_apply: '원문에서 신청',
    url: 'https://example.com/item',
    collected_date: TODAY,
    ...overrides
  };
}

const sample = {updated: TODAY, items: [
  item({id:'performance', title:'음악 공연', org:'문화재단', type:'무료공연·문화프로그램', summary:'', deadline:'2026-11-10', apply_start:'2026-10-01', url:'https://www.Example.com/show/', collected_date:TODAY}),
  item({id:'performance-old', title:'음악  공연', org:'문화재단', type:'무료공연·문화프로그램', summary:'요양원 공연', deadline:null, url:'http://example.com/show', collected_date:'2026-10-01', sources:[{id:'clip', title:'음악 공연', org:'문화재단', url:'https://news.example.com/clip', collected_date:'2026-09-01'}]}),
  item({id:'bridge', title:'다른 제목', org:'다른 기관', type:'후원품·물품', summary:'', url:'http://example.com/show', collected_date:'2026-10-20'}),
  item({id:'goods', title:'물품 후원', org:'복지관', type:'후원품·물품', summary:'기저귀', deadline:null, url:'https://example.com/goods?b=2&a=1', collected_date:'2026-10-20'}),
  item({id:'goods-copy', title:'물품 후원', org:'복지관', type:'후원품·물품', summary:'', url:'https://example.com/goods?a=1&b=2', collected_date:'2026-10-02'}),
  item({id:'past', title:'지난 봉사', org:'대학', type:'재능기부·자원봉사', summary:'이미 마감', deadline:'2026-10-01', url:'https://example.com/past', collected_date:'2026-11-02'}),
  item({id:'today', title:'오늘 체험', org:'박물관', type:'체험', summary:'오늘 마감', deadline:TODAY, url:'https://example.com/today', collected_date:'2026-10-27'}),
  item({id:'older', title:'오래된 체험', org:'도서관', type:'체험', summary:'8일 전 수집', deadline:'2026-10-15', url:'https://example.com/older', collected_date:'2026-10-26'}),
  item({id:'script', title:'잘못된 주소', org:'기관', type:'체험', summary:'스크립트', url:'javascript:alert(1)', collected_date:TODAY}),
  {id:'', title:'빠진 id'},
  null
]};

test('the stored notices keep both collection days without merging duplicates', () => {
  const rows = prepareItems(stored, TODAY);
  const byId = Object.fromEntries(rows.map(entry => [entry.id, entry]));
  assert.equal(stored.updated, '2027-01-01');
  assert.equal(stored.items.length, 12);
  assert.equal(rows.length, 12);
  assert.deepEqual(rows.map(entry => entry.id), [
    'incheon-city-arts-outreach-2027', 'seulgileoun-book-volunteer-2026', 'munhwabapsang-2026-12', 'wooyang-you-artist-2026', 'kakdang-welldying-theater-2026', 'anyang-lifelong-donate', 'coad-autodoor',
    'anyang-city-choir', 'ggac-welfare-performance', 'kepco-happy-share', 'anyang-volunteer-1365', 'anyang-foodbank'
  ]);
  assert.equal(byId['anyang-lifelong-donate'].collectedDate, '2026-11-05');
  assert.equal(byId['anyang-lifelong-donate'].closed, false);
  assert.equal(byId['coad-autodoor'].collectedDate, '2026-11-04');
  assert.equal(byId['coad-autodoor'].closed, false);
  assert.equal(rows.filter(entry => entry.type === '무료공연·문화').length, 6);
  assert.equal(rows.filter(entry => entry.type === '재능기부').length, 2);
  assert.equal(rows.filter(entry => entry.type === '재능기부(자원봉사 연계)').length, 1);
  assert.equal(rows.filter(entry => entry.type === '후원품').length, 2);
  assert.equal(rows.filter(entry => entry.type === '기타(문화예술 프로그램 사업비 지원)').length, 1);
  assert.equal(rows.filter(entry => entry.deadline === null).length, 10);
  assert.equal(rows.some(entry => entry.id === 'bupyeong-handbell-yeowoo'), false);
  for (const id of ['wooyang-kimchi-2026', 'handon-kimchi-2026', 'munhwabapsang-2026', 'happygiver-donghaeng-2026', 'gf-sponsor-activity']) {
    assert.equal(rows.some(entry => entry.id === id), false);
  }
  const expectedSites = {
    'anyang-city-choir': ['안양'],
    'anyang-volunteer-1365': ['안양'],
    'anyang-foodbank': ['안양'],
    'anyang-lifelong-donate': ['안양'],
    'ggac-welfare-performance': ['안양'],
    'kepco-happy-share': ['전국'],
    'coad-autodoor': ['전국'],
    'kakdang-welldying-theater-2026': ['전국'],
    'wooyang-you-artist-2026': ['전국'],
    'munhwabapsang-2026-12': ['인천', '안양'],
    'seulgileoun-book-volunteer-2026': ['인천', '안양'],
    'incheon-city-arts-outreach-2027': ['인천']
  };
  assert.deepEqual(Object.fromEntries(rows.map(entry => [entry.id, entry.sites])), expectedSites);
  assert.deepEqual(normalizeSites(['전국', '안양', '기타']), ['전국']);
  assert.ok(filterItems(rows, {site:'안양'}).some(entry => entry.id === 'anyang-lifelong-donate'));
  assert.ok(filterItems(rows, {site:'안양'}).some(entry => entry.id === 'kepco-happy-share'));
  assert.equal(filterItems(rows, {site:'인천'}).some(entry => entry.id === 'anyang-city-choir'), false);
  assert.ok(filterItems(rows, {site:'전국'}).every(entry => entry.sites.length === 1 && entry.sites[0] === '전국'));
  assert.equal(paginate(filterItems(rows, {site:'안양'}), PAGE_SIZE).total, filterItems(rows, {site:'안양'}).length);
  assert.equal(scheduleText(byId['kepco-happy-share']), '작품별, 공연일 2~20일 전 신청 가능');
  assert.equal(byId['coad-autodoor'].deadline_note, '한 번 신청하면 매월 자동 심사 대상(매월 재신청 없음). 발표는 매월 25일 전후, 선정자에게 이메일 안내');
  assert.equal(scheduleText(byId['coad-autodoor']), byId['coad-autodoor'].deadline_note);
  assert.equal(JSON.stringify(stored.items.find(entry => entry.id === 'coad-autodoor')).includes('WISH'), false);
  assert.equal(JSON.stringify(stored.items.find(entry => entry.id === 'coad-autodoor')).includes('상시접수'), false);
  assert.equal(byId['coad-autodoor'].contact, '원문 미기재');
  assert.equal(byId['coad-autodoor'].url, 'https://coaddoor.com/about/csr');
  assert.equal(byId['coad-autodoor'].sources, undefined);
  assert.equal(JSON.stringify(stored.items.find(entry => entry.id === 'coad-autodoor')).includes('wish.welfare.seoul.kr'), false);
  assert.equal(byId['anyang-lifelong-donate'].deadline, null);
  assert.equal(scheduleText(byId['anyang-lifelong-donate']), '연 2회, 수시 신청');
  assert.equal(byId['anyang-lifelong-donate'].contact, '원문 미기재');
  assert.equal(new Set(rows.map(entry => canonicalUrl(entry.url))).size, 12);
  assert.ok(rows.every(entry => safeHref(entry.url)));
  assert.equal(homeMeta(stored, TODAY), '최근 수집 2027. 01. 01 · 12건');
  assert.equal(rows[0].id, 'incheon-city-arts-outreach-2027');
  assert.deepEqual(byId['incheon-city-arts-outreach-2027'].sites, ['인천']);
  assert.equal(byId['incheon-city-arts-outreach-2027'].deadline, '2027-01-15');
  assert.equal(byId['incheon-city-arts-outreach-2027'].contact, '');
  assert.equal(scheduleText(byId['incheon-city-arts-outreach-2027']), '접수 2026-12-31 ~ 2027-01-15 선정 확정 2027년 1월 말 예정 · D-73');
  assert.match(byId['incheon-city-arts-outreach-2027'].summary, /인천시 예산으로 무료/);
  assert.equal(JSON.stringify(stored.items.find(entry => entry.id === 'incheon-city-arts-outreach-2027')).includes('@'), false);
  assert.ok(filterItems(rows, {site:'인천'}).some(entry => entry.id === 'incheon-city-arts-outreach-2027'));
  assert.equal(filterItems(rows, {site:'안양'}).some(entry => entry.id === 'incheon-city-arts-outreach-2027'), false);
  assert.deepEqual(byId['seulgileoun-book-volunteer-2026'].sites, ['인천', '안양']);
  assert.equal(byId['seulgileoun-book-volunteer-2026'].deadline, null);
  assert.equal(byId['seulgileoun-book-volunteer-2026'].deadlineInfo.text, '상시·미정');
  assert.equal(scheduleText(byId['seulgileoun-book-volunteer-2026']), '마감 미기재');
  assert.equal(scheduleText(byId['seulgileoun-book-volunteer-2026']).includes('D-'), false);
  assert.equal(byId['seulgileoun-book-volunteer-2026'].contact, '');
  assert.equal(byId['seulgileoun-book-volunteer-2026'].target, '확인 필요');
  assert.equal(JSON.stringify(stored.items.find(entry => entry.id === 'seulgileoun-book-volunteer-2026')).includes('@'), false);
  assert.ok(filterItems(rows, {site:'인천'}).some(entry => entry.id === 'seulgileoun-book-volunteer-2026'));
  assert.ok(filterItems(rows, {site:'안양'}).some(entry => entry.id === 'seulgileoun-book-volunteer-2026'));
  assert.equal(filterItems(rows, {site:'전국'}).some(entry => entry.id === 'seulgileoun-book-volunteer-2026'), false);
  assert.deepEqual(byId['munhwabapsang-2026-12'].sites, ['인천', '안양']);
  assert.equal(byId['munhwabapsang-2026-12'].deadline, null);
  assert.equal(scheduleText(byId['munhwabapsang-2026-12']), '원문 미기재');
  assert.equal(scheduleText(byId['munhwabapsang-2026-12']).includes('D-'), false);
  assert.equal(byId['munhwabapsang-2026-12'].contact, '');
  assert.equal(byId['munhwabapsang-2026-12'].target, '경기·인천 지역 복지시설 등');
  assert.equal(byId['munhwabapsang-2026-12'].how_to_apply, '원문 첨부 기관공모신청서(hwp) 작성. 제출처와 문의는 원문에서 확인');
  assert.match(byId['munhwabapsang-2026-12'].summary, /1회기 90분/);
  assert.equal(byId['munhwabapsang-2026-12'].sources.some(source => source.id === 'munhwabapsang-2026-12-quote-1208' && source.title.includes('시간 초과')), true);
  assert.equal(byId['munhwabapsang-2026-12'].url, 'https://www.bokji.net/not/biz/01_01.bokji?BOARDIDX=33282');
  assert.equal(JSON.stringify(stored.items.find(entry => entry.id === 'munhwabapsang-2026-12')).includes('@'), false);
  assert.ok(filterItems(rows, {site:'인천'}).some(entry => entry.id === 'munhwabapsang-2026-12'));
  assert.ok(filterItems(rows, {site:'안양'}).some(entry => entry.id === 'munhwabapsang-2026-12'));
  assert.equal(filterItems(rows, {site:'전국'}).some(entry => entry.id === 'munhwabapsang-2026-12'), false);
  assert.deepEqual(byId['wooyang-you-artist-2026'].sites, ['전국']);
  assert.equal(byId['wooyang-you-artist-2026'].collectedDate, '2026-12-01');
  assert.equal(byId['wooyang-you-artist-2026'].closed, false);
  assert.equal(byId['wooyang-you-artist-2026'].contact, '');
  assert.equal(scheduleText(byId['wooyang-you-artist-2026']), '접수 2026-11-16 ~ 2026-12-09 선정 발표와 사업비 송금 2026-12-18까지, 사업 2026-12-20~2027-04-20, 결과보고 2027-04-20~04-30, 전시 2027년 5월(선정 단체와 조율) · D-36');
  assert.match(copyBlocks([byId['wooyang-you-artist-2026']]), /^\[전국\] 2026 문화예술지원사업 <당신,예술가>\nhttps:\/\/www\.wooyang\.org\/News\/\?bmode=view&idx=175658475\n마감 2026-12-09$/);
  assert.equal(filterItems(rows, {type:'기타(문화예술 프로그램 사업비 지원)'}).length, 1);
  assert.deepEqual(byId['kakdang-welldying-theater-2026'].sites, ['전국']);
  assert.equal(byId['kakdang-welldying-theater-2026'].collectedDate, '2026-11-06');
  assert.equal(scheduleText(byId['kakdang-welldying-theater-2026']), '상시(원문에 마감일 미기재)');
  assert.deepEqual(new Set(itemIds(stored)), new Set(rows.map(entry => entry.id)));
  assert.equal(homeMeta({items: []}, TODAY), '아직 등록된 항목이 없어요');
  const page = fs.readFileSync('support-resources.html', 'utf8');
  assert.match(page, /아직 등록된 항목이 없어요\. 평일마다 새 항목이 추가됩니다\./);
  assert.match(fs.readFileSync('assets/support-resources.js', 'utf8'), /noopener noreferrer/);
  const supportCss = fs.readFileSync('assets/support-resources.css', 'utf8');
  assert.match(supportCss, /\.support-card-head \{[^}]*flex-direction:column/);
  assert.match(supportCss, /\.support-card-badges \{[^}]*flex-wrap:wrap/);
  assert.match(supportCss, /\.support-card \.ui-status \{[^}]*white-space:nowrap/);
  assert.equal(supportCss.includes('.support-card .ui-status { white-space:normal'), false);
  assert.ok(fs.readFileSync('app.py', 'utf8').includes("support-resources.html"));
  assert.ok(fs.readFileSync('app.py', 'utf8').includes('support_resources.json'));
  assert.match(fs.readFileSync('data/SUPPORT_RESOURCES.md', 'utf8'), /deadline_note/);
});

test('the same url, organization and title, or id collapse into one newest record', () => {
  const items = prepareItems(sample, TODAY);
  const performance = items.find(entry => entry.id === 'performance');
  assert.equal(items.filter(entry => entry.title.replace(/\s+/g, ' ') === '음악 공연' || entry.id === 'bridge').length, 1);
  assert.equal(performance.summary, '요양원 공연');
  assert.equal(performance.collectedDate, TODAY);
  assert.equal(canonicalUrl(performance.url), 'example.com/show');
  assert.ok(performance.sources.some(source => source.id === 'performance-old'));
  assert.ok(performance.sources.some(source => source.id === 'bridge'));
  assert.ok(performance.sources.some(source => source.id === 'clip'));
  const goods = items.find(entry => entry.id === 'goods');
  assert.equal(items.filter(entry => entry.org === '복지관').length, 1);
  assert.equal(goods.sources.filter(source => source.id === 'goods-copy').length, 1);
  assert.equal(items.some(entry => entry.id === ''), false);
  assert.equal(safeHref(items.find(entry => entry.id === 'script').url), '');
  assert.equal(safeHref('https://example.com/today'), 'https://example.com/today');
});

test('collected dates lead, closed notices sink, and deadlines keep D-day labels', () => {
  const items = prepareItems(sample, TODAY);
  assert.deepEqual(items.map(entry => entry.id), ['performance', 'script', 'today', 'goods', 'past', 'older']);
  assert.equal(items.at(-1).id, 'older');
  assert.deepEqual(items.filter(entry => entry.closed).map(entry => entry.id), ['past', 'older']);
  assert.deepEqual(items.find(entry => entry.id === 'performance').deadlineInfo, {key:'soon', text:'D-7', days:7});
  assert.equal(deadlineLabel(TODAY, TODAY).text, '오늘 마감');
  assert.equal(deadlineLabel(null, TODAY).text, '상시·미정');
  assert.equal(deadlineLabel('2026-11-02', TODAY).key, 'closed');
  assert.match(scheduleText(items.find(entry => entry.id === 'performance')), /접수 2026-10-01 ~ 2026-11-10 · D-7/);
  assert.equal(scheduleText(items.find(entry => entry.id === 'goods')), '상시·미정');
  assert.equal(scheduleText(items.find(entry => entry.id === 'today')), '마감 2026-11-03 · 오늘 마감');
  const open = items.filter(entry => !entry.closed);
  assert.deepEqual(open.map(entry => entry.collectedDate), [...open.map(entry => entry.collectedDate)].sort((a, b) => b.localeCompare(a)));
});

test('read identities cover every merged notice and dates are in Korean time', () => {
  const items = prepareItems(sample, TODAY);
  assert.deepEqual(new Set(itemIds(sample)), new Set(items.map(entry => entry.id)));
  assert.equal(homeMeta(sample, TODAY), '최근 수집 2026. 11. 03 · 6건');
  assert.equal(seoulToday(new Date('2026-11-02T15:30:00Z')), '2026-11-03');
  assert.equal(seoulToday(new Date('2026-11-02T14:30:00Z')), '2026-11-02');
});

test('type chips and the closed toggle narrow the same sorted list', () => {
  const items = prepareItems(sample, TODAY);
  assert.equal(filterItems(items, {type:'없는유형'}).length, 0);
  const talent = filterItems(items, {type:'재능기부·자원봉사'});
  assert.deepEqual(talent.map(entry => entry.id), ['past']);
  const hidden = filterItems(items, {includeClosed:false});
  assert.equal(hidden.some(entry => entry.closed), false);
  assert.equal(hidden.at(-1).collectedDate <= hidden[0].collectedDate, true);
  assert.equal(filterItems(items, {type:'체험', includeClosed:false}).some(entry => entry.id === 'older'), false);
  assert.equal(filterItems(items, {type:'체험', includeClosed:true}).some(entry => entry.id === 'older'), true);
});

test('home, menu and cache keys expose the support resource list', () => {
  const feature = features.find(entry => entry.id === 'support-resources');
  assert.equal(feature.category, 'support');
  assert.equal(feature.href, '/support-resources.html');
  assert.equal(matchFeatures('재능기부', 'support')[0].id, 'support-resources');
  assert.equal(matchFeatures('무료 공연').some(entry => entry.id === 'support-resources'), true);
  assert.ok(fs.existsSync('support-resources.html'));
  const home = fs.readFileSync('index.html', 'utf8');
  assert.match(home, /id="home-support-resources-meta" class="meta">최근 수집 확인 중/);
  assert.ok(home.includes('/assets/support-resources.js?v=20261112-today'));
  assert.ok(fs.readFileSync('support-resources.html', 'utf8').includes('id="support-copy"'));
  assert.ok(home.indexOf('/assets/news-badge.js') < home.indexOf('/assets/support-resources.js'));
  assert.ok(home.indexOf('/assets/support-resources.js') < home.indexOf('/assets/navigation.js'));
  for (const file of fs.readdirSync('.').filter(name => name.endsWith('.html'))) {
    const html = fs.readFileSync(file, 'utf8');
    if (file === 'support-share.html' || file === 'staff-eval-session.html' || file === 'facility-map-login.html') {
      assert.equal(html.includes('/assets/support-resources.js'), false, file);
      continue;
    }
    assert.equal((html.match(/\/assets\/support-resources\.js/g) || []).length, 1, file);
    assert.ok(html.indexOf('/assets/support-resources.js') < html.indexOf('/assets/navigation.js'), file);
    assert.match(html, /\/assets\/navigation\.js\?v=[^"]+/, file);
    assert.match(html, /\/assets\/news-badge\.js\?v=[^"]+/, file);
  }
});

test('confirming support notices clears only that browser and a new id returns', () => {
  const vm = require('node:vm');
  function memory() {const values=new Map();return {getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};}
  function boot(saved) {
    const listeners={};
    const context={localStorage:saved,document:{hidden:false},addEventListener(name,fn){(listeners[name]??=[]).push(fn);}};
    vm.runInNewContext(fs.readFileSync('assets/news-badge.js','utf8'), context);
    return {context, listeners};
  }
  const ids = itemIds(stored);
  const browserA = memory();
  const first = boot(browserA);
  const home=first.context.NewsBadge.create('support-resources',{});
  home.update(ids);
  assert.equal(first.context.NewsBadge.counts()['support-resources'], ids.length);
  const browserB = memory();
  const other = boot(browserB);
  other.context.NewsBadge.create('support-resources',{}).update(ids);
  assert.equal(other.context.NewsBadge.counts()['support-resources'], ids.length);
  first.context.NewsBadge.create('support-resources',{detail:true}).update(ids);
  home.update(ids);
  assert.equal(first.context.NewsBadge.counts()['support-resources'], 0);
  assert.equal(other.context.NewsBadge.counts()['support-resources'], ids.length);
  const added = ids.concat(['new-notice']);
  home.update(added);
  assert.equal(first.context.NewsBadge.counts()['support-resources'], 1);
  other.context.NewsBadge.create('support-resources',{}).update(added);
  assert.equal(other.context.NewsBadge.counts()['support-resources'], added.length);
});

test('more button pages the filtered support list and a filter starts over', () => {
  assert.equal(PAGE_SIZE, 10);
  const items = prepareItems(stored, '2026-11-05');
  assert.equal(items.length, 12);
  const only = paginate(items, PAGE_SIZE);
  assert.equal(only.shown, 10);
  assert.equal(only.hasMore, true);
  assert.equal(moreLabel(only), '더보기 (10/12)');
  const paged = items.concat([
    item({id:'extra-page', title:'추가 페이지', url:'https://example.com/extra', collected_date:'2026-11-05'}),
    item({id:'extra-page-2', title:'추가 페이지 2', url:'https://example.com/extra-2', collected_date:'2026-11-04'})
  ]);
  let shown = PAGE_SIZE;
  const first = paginate(paged, shown);
  assert.equal(first.shown, 10);
  assert.equal(first.hasMore, true);
  assert.equal(moreLabel(first), `더보기 (10/${paged.length})`);
  assert.equal(first.items[0].id, paged[0].id);
  shown += PAGE_SIZE;
  const second = paginate(paged, shown);
  assert.equal(second.shown, paged.length);
  assert.equal(second.hasMore, false);
  assert.ok(second.items.filter(item => item.closed).every(item => item.deadlineInfo));
  const open = filterItems(items, {includeClosed:false});
  shown = PAGE_SIZE;
  const reset = paginate(open, shown);
  assert.equal(reset.total, open.length);
  assert.ok(reset.items.every(item => !item.closed));
  const typed = filterItems(items, {type: items[0].type});
  const typedPage = paginate(typed, PAGE_SIZE);
  assert.equal(typedPage.total, typed.length);
  assert.ok(typedPage.items.every(item => item.type === items[0].type));
  assert.ok(fs.readFileSync('support-resources.html', 'utf8').includes('id="support-more"'));
  const sampleRows = [
    {id:'a', title:'문화밥상', url:'https://example.com/a', sites:['인천','안양'], deadline:'2026-11-10', deadline_note:'모집 마감'},
    {id:'b', title:'한돈', url:'https://example.com/b', sites:['전국'], deadline:null, deadline_note:'상시접수'}
  ];
  assert.equal(copyBlocks(selectionForCopy(sampleRows, new Set())), '[인천·안양] 문화밥상\nhttps://example.com/a\n마감 2026-11-10\n\n[전국] 한돈\nhttps://example.com/b\n상시접수');
  assert.equal(copyBlocks(selectionForCopy(sampleRows, new Set(['b']))), '[전국] 한돈\nhttps://example.com/b\n상시접수');
  assert.equal(copyBlocks([{title:'제목 없음 후보', url:'https://example.com/c'}]), '제목 없음 후보\nhttps://example.com/c\n상시모집');
  assert.equal(copyBlocks([{title:'공연', url:'https://example.com/d', deadline:'2026-11-06', deadline_note:'18:00'}]), '공연\nhttps://example.com/d\n마감 2026-11-06 18:00');
  assert.equal(copyBlocks(selectionForCopy(sampleRows, new Set(['gone']))), copyBlocks(sampleRows));
  const visible = filterItems(prepareItems(stored, '2026-11-05'), {site:'안양'});
  const page = paginate(visible, PAGE_SIZE);
  assert.equal(copyBlocks(selectionForCopy(visible, new Set())).split('\n\n').length, visible.length);
  assert.ok(page.shown <= visible.length);
});
