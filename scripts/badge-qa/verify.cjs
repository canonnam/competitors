// Run in the Node build stage against the same HTML and scripts shipped to visitors.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require('jsdom');

const today = '2026-12-01';
const yesterday = '2026-11-30';
const midnight = Date.parse('2026-12-02T00:00:00+09:00');
const featuresToday = Object.fromEntries(
  ['business-plan-library', 'operating-regulations', 'operating-committee', 'safety-plan-library',
    'infection-guidelines', 'competitor-news', 'website-requests'].map(id => [id, today])
);

async function page(t, name, scripts, payload, prepare) {
  const dom = new JSDOM(fs.readFileSync(name + '.html', 'utf8'), {
    url: 'https://example.test/' + name + '.html', runScripts: 'outside-only', pretendToBeVisual: true
  });
  const w = dom.window;
  t.after(() => w.close());
  w.Date.now = () => midnight - 2000;
  w.fetch = async url => ({ok: true, json: async () => url === '/api/card-updates' ? {updatedAt: featuresToday} : payload});
  w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  w.HTMLDialogElement.prototype.close = function () { this.open = false; };
  for (const element of w.document.scripts) {
    const file = new URL(element.src || w.location.href).pathname;
    if (!scripts.includes(file.split('/').pop())) continue;
    w.eval(fs.readFileSync('.' + file, 'utf8'));
    prepare?.(file, w);
  }
  await new Promise(resolve => setImmediate(resolve));
  return w;
}
function expire(w) {
  w.Date.now = () => midnight;
  w.dispatchEvent(new w.Event('pageshow'));
  assert.equal(w.document.querySelectorAll('[data-news-day], [data-kb-updated]:not([hidden])').length, 0);
}

test('administration reference groups every task once and keeps document and task links read-only', async t => {
  const data = JSON.parse(fs.readFileSync('data/admin_reference.json', 'utf8'));
  const ids = data.categories.flatMap(group => group.ids).sort((a,b) => a-b);
  assert.deepEqual(ids, data.tasks.map((_,i) => i));
  for (const guide of data.guides) assert.ok(guide.related.length && guide.related.every(id => data.tasks[id]));
  for (const task of data.tasks) assert.ok(task.source || (task.laws.length && task.laws.every(id => data.laws[id])));
  for (const rows of [data.tasks,data.guides]) {
    rows.forEach((row,i) => {row.updated = i ? yesterday : today;});
  }
  const w = await page(t, 'admin-reference', ['news-badge.js','admin-reference.js'],data);
  const doc = w.document;
  assert.equal(doc.querySelectorAll('#ref-catalog [data-news-day]').length,2);
  assert.equal(doc.querySelectorAll('.ref-group').length,16);
  assert.equal(doc.querySelectorAll('.ref-list:not([hidden])').length,0);
  doc.querySelector('.ref-group').click();
  doc.querySelector('.ref-list:not([hidden]) .ref-job').click();
  assert.equal(doc.getElementById('ref-title').textContent,data.tasks[0].name);
  doc.querySelector('#ref-body .ref-links button').click();
  assert.ok(doc.querySelector('#ref-body a'));
  doc.getElementById('ref-close').click();
  doc.querySelector('.ref-guide').click();
  assert.equal(doc.getElementById('ref-title').textContent,data.guides[0].name);
  doc.querySelector('#ref-body .ref-links button').click();
  assert.equal(doc.getElementById('ref-title').textContent,data.tasks[data.guides[0].related[0]].name);
  assert.equal(doc.querySelector('form, input[type=file], textarea'),null);
  doc.getElementById('ref-close').click();
  const search = doc.getElementById('ref-search');
  search.value='가상검색어없음';
  search.dispatchEvent(new w.Event('input'));
  assert.equal(doc.querySelectorAll('.ref-job').length,0);
  doc.getElementById('ref-reset').click();
  assert.equal(doc.querySelectorAll('.ref-job').length,205);
  assert.equal(doc.querySelectorAll('#ref-catalog [data-news-day]').length,2);
  expire(w);
});

test('linked originals honor branch, year, expiry, and late responses when the selection changes', async t => {
  const data = JSON.parse(fs.readFileSync('data/admin_reference.json','utf8'));
  const w = await page(t,'admin-reference',['news-badge.js','admin-reference.js'],data);
  const doc = w.document, tick = () => new Promise(resolve=>setImmediate(resolve));
  const file = (branch,year,date,token) => ({
    id:token.repeat(32),branch,kind:'committee',title:branch+' minutes',year,filename:'minutes.pdf',
    revision:2,needsReview:true,createdAt:date,downloadUrl:'/api/governance-library/files/'+token.repeat(32)
  });
  const result = (branch,documents) => ({ok:true,json:async()=>({branch,kind:'committee',documents})});
  const pending = [];
  w.fetch = (url, options) => new Promise(resolve=>pending.push({url,options,resolve}));
  const row = [...doc.querySelectorAll('.ref-job')].find(b=>b.textContent.includes('운영위원회 정기회의'));
  row.click();
  const select=doc.querySelector('.ref-file-controls select');
  const change=(input,value)=>{input.value=value; input.dispatchEvent(new w.Event('change'));};
  assert.match(pending[0].url,/branch=anyang&kind=committee/);
  change(select,'incheon');
  assert.ok(pending[0].options.signal.aborted);
  assert.match(pending[1].url,/branch=incheon&kind=committee/);
  pending[1].resolve(result('incheon',[file('incheon',2026,today,'a'),file('incheon',2025,yesterday,'b')]));
  await tick();
  pending[0].resolve(result('anyang',[file('anyang',2026,today,'c')]));
  await tick();
  assert.equal(doc.querySelectorAll('.ref-file').length,2);
  assert.equal(doc.querySelectorAll('.ref-file [data-news-day]').length,1);
  assert.doesNotMatch(doc.querySelector('.ref-files').textContent,/anyang/);
  expire(w);
  change(doc.querySelector('.ref-file-controls select:last-child'),'2025');
  assert.equal(doc.querySelectorAll('.ref-file').length,1);
  assert.ok(doc.querySelector('.ref-file a').href.endsWith('b'.repeat(32)));
  assert.ok(doc.querySelector('.ref-originals>a').href.endsWith('operating-committee.html?branch=incheon&year=2025'));
  change(select,'anyang');
  assert.equal(doc.querySelectorAll('.ref-file').length,0);
  pending[2].resolve(result('anyang',[file('incheon',2026,today,'a')]));
  await tick();
  assert.equal(doc.querySelectorAll('.ref-file a').length,0);
  doc.querySelector('.ref-files button').click();
  pending[3].resolve(result('anyang',[]));
  await tick();
  assert.match(doc.querySelector('.ref-files').textContent,/등록된.*없습니다/);
});

const libraries = {
  'business-plan-library':'plan', 'operating-regulations':'rules', 'operating-committee':'committee',
  'safety-plan-library':'safety', 'infection-guidelines':'infection'
};
test('IP administration dates and records are visible only after unlocking', async t => {
  const payload = {items: [today, yesterday].map((day, i) => ({
    ip: '192.0.2.' + (i + 1), firstSeen: Date.parse(day + 'T12:00:00+09:00') / 1000,
    lastSeen: Date.parse(day + 'T12:00:00+09:00') / 1000, hits: 1
  })), fromDate: yesterday, asOf: midnight / 1000 - 2, geoAvailable: false};
  const w = await page(t, 'access-ips', ['news-badge.js','access-ips.js'], payload);
  const doc = w.document;
  assert.equal(doc.querySelectorAll('#ip-rows tr').length, 0);
  doc.querySelector('#admin-key').value = 'fixture';
  doc.querySelector('#key-form').dispatchEvent(new w.Event('submit', {cancelable:true}));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(doc.querySelectorAll('#ip-rows tr').length, 2);
  assert.equal(doc.querySelectorAll('#ip-rows .news-new-mark').length, 1);
  expire(w);
  doc.querySelector('#lock').click();
  assert.equal(doc.querySelectorAll('#ip-rows tr').length, 0);
  assert.equal(doc.querySelector('#workspace').hidden, true);
});
for (const [name, kind] of Object.entries(libraries)) {
  test(name + ' shows only today’s version next to its title and expires it with navigation', async t => {
    const documents = [yesterday, today].map((createdAt, index) => ({
      id:'doc' + index, title:'원본 ' + index, branch:'incheon', year:2025, kind, revision:index+1, createdAt,
      role:kind === 'committee' ? 'minutes' : kind, recordKey:'one', documentDate:'2025-01-01',
      size:100, filename:'doc.pdf', downloadUrl:'/fixture.pdf'
    }));
    const review = {branch:'incheon', revision:2, summary:'검토', basis:'근거', createdAt:today,
      sectionUpdatedAt:{committee:today, rules:yesterday}, checks:[yesterday,today].map((updatedAt, index) => ({
        scope:'committee', title:'확인 ' + index, detail:'근거', status:'review', updatedAt
      }))};
    if (kind === 'committee') {
      review.checks[1].documentIds = ['doc0', 'doc1'];
    }
    if (kind === 'rules') {
      review.summary = '운영위원회 전출금 요약';
      review.basis = '회계 원장';
      review.checks.push(
        {scope:'rules', title:'경조사 의결서', detail:'회의일과 서명', status:'review', updatedAt:yesterday},
        {scope:'plan', title:'사업계획 전출금', detail:'원장 대조', status:'review', updatedAt:today}
      );
    }
    const w = await page(t, name, ['news-badge.js', 'navigation.js', 'library-popup.js', 'governance-library.js', 'business-plan-library.js'],
      {documents, reviews:[review]});
    const doc = w.document;
    assert.equal(doc.querySelector('#bp-list .bp-title .news-new-mark')?.parentNode.textContent, '원본 1 N');
    assert.equal(doc.querySelectorAll('#bp-list .bp-title .news-new-mark').length, 1);
    const actions=doc.querySelector('#bp-list .bp-card-actions');
    const controls=[...actions.querySelectorAll(':scope > .ui-button, :scope > .bp-popup-control > button')];
    assert.deepEqual(controls.slice(0,2).map(b=>b.textContent),['원본 다운','수정본 등록']);
    assert.equal(controls.at(-1).textContent,'이전 버전');
    if(kind==='committee')assert.equal(controls[2].textContent,'대조 결과');
    const history=actions.querySelector('.bp-history-control dialog');
    assert.equal(history.open,false);
    controls.at(-1).click();
    assert.equal(history.open,true);
    const currentVersion=history.querySelector('.kb-current-version');
    assert.equal(currentVersion.querySelector('strong').textContent,'원본 1');
    assert.equal(currentVersion.querySelector('a').getAttribute('href'),documents[1].downloadUrl);
    assert.equal(history.querySelector('.kb-previous-versions .bp-title').textContent,'원본 0');
    assert.deepEqual([...history.querySelectorAll('.bp-title')].map(n=>n.textContent),['원본 0']);
    assert.equal(history.querySelector('.bp-history-item a').getAttribute('aria-label'),'인천점 원본 0 버전 1 원본 다운로드');
    assert.equal(history.querySelectorAll('dialog, .bp-card-actions').length,0);
    history.querySelector('.bp-dialog-heading button').click();
    assert.equal(history.open,false);
    const marks = selector => doc.querySelectorAll(selector + ' [data-kb-updated="' + name + '"]:not([hidden])');
    assert.ok(marks('#kb-navigation').length);
    assert.equal(marks('[data-kb-feature-links]').length, 1);
    if (kind === 'rules') {
      const reviewBlock = doc.querySelector('#gl-review');
      assert.equal(reviewBlock.querySelectorAll('[data-news-day]').length, 0);
      assert.equal(reviewBlock.querySelector('.gl-review-trigger').textContent, '공통 확인 사항 1건');
      assert.equal(reviewBlock.querySelector('.gl-review-item strong').textContent, '경조사 의결서');
      assert.doesNotMatch(reviewBlock.textContent, /전출금|회계 원장/);
    }
    if (kind === 'committee') {
      const card = doc.querySelector('#gl-doc-doc1');
      assert.equal(card.querySelector('.gl-review-trigger + .bp-document-dialog').open, false);
      assert.equal(card.querySelectorAll('.gl-review-item').length, 1);
      assert.equal(card.querySelector('.gl-review-item strong [data-news-day]').parentNode.textContent, '확인 1 N');
      assert.equal(card.querySelectorAll('.gl-sources a').length, 2);
      card.querySelector('.gl-review-trigger').click();
      assert.equal(card.querySelector('.gl-review-trigger + .bp-document-dialog').open, true);
      assert.equal(card.querySelector('.gl-review-trigger + .bp-document-dialog .gl-points li').textContent, '근거');
      card.querySelector('.gl-review-trigger + .bp-document-dialog .bp-dialog-heading button').click();
      assert.equal(card.querySelector('.gl-review-trigger + .bp-document-dialog').open, false);
      assert.equal(card.querySelectorAll('.gl-review-status [data-news-day]').length, 1);
      assert.equal(doc.querySelectorAll('#gl-review .gl-review-trigger [data-news-day]').length, 1);
      assert.equal(doc.querySelector('#gl-review .gl-review-item strong').textContent, '확인 0');
      assert.equal(doc.querySelectorAll('#gl-review .gl-review-item [data-news-day]').length, 0);
    }
    expire(w);
  });
}

test('catalog cards, saved statistics and competitor detail share their item timestamp', async t => {
  const w = await page(t, 'statistics', ['statistics-data.js', 'news-badge.js', 'statistics.js'], null, (file, win) => {
    if (file.endsWith('/statistics-data.js')) {
      const data = win.STATISTICS_LIBRARY;
      for (const record of [...data.documents, ...data.bookmarks]) record.updatedAt = yesterday;
      data.bookmarks[0].updatedAt = today;
      data.documents[0].updatedAt = today;
    }
  });
  const doc = w.document;
  const title = doc.querySelector('#bookmarks-view h3');
  assert.ok(title.querySelector('[data-news-day]'));
  title.closest('article').querySelector('[data-save]').click();
  title.querySelector('button').click();
  assert.ok(doc.querySelector('#capture-title [data-news-day]'));
  doc.querySelector('#close-capture').click();
  doc.querySelector('#documents-tab').click();
  assert.equal(doc.querySelectorAll('#documents-view h3 [data-news-day]').length, 1);
  expire(w);

  const market = await page(t, 'competitors', ['competitors-data.js', 'news-badge.js', 'competitors.js'], null, (file, win) => {
    if (file.endsWith('/competitors-data.js')) {
      const records = Object.values(win.competitorData);
      for (const record of records) record.updatedAt = yesterday;
      records[0].updatedAt = today;
    }
  });
  const cards = market.document.querySelectorAll('#cards h3 [data-news-day]');
  assert.equal(cards.length, 1);
  for (const mark of cards) {
    const card = mark.closest('.card');
    assert.equal(market.competitorData[card.dataset.key].updatedAt, today);
    market.openDetail(card.dataset.key);
    assert.ok(market.document.querySelector('#detail-title [data-news-day]'));
  }
  expire(market);
});

test('minutes, archived materials and borrowing originals keep distinct views', async t => {
  const base = {branch:'incheon',year:2026,documentDate:today,createdAt:today,revision:1,
    size:100,filename:'sample.pdf',mime:'application/pdf',downloadUrl:'/example-file'};
  const minutes = {...base,kind:'committee',role:'minutes',recordKey:'one',title:'차입 안건 회의록',id:'minutes'};
  const archive = {...minutes,role:'materials',recordKey:'two',title:'과거 회의자료',id:'archive'};
  const w = await page(t,'operating-committee',['news-badge.js','library-popup.js','governance-library.js'],
    {documents:[minutes,archive],reviews:[]});
  assert.equal(w.document.querySelectorAll('#bp-list article').length,1);
  assert.match(w.document.querySelector('#bp-summary').textContent,/회의록 1건/);
  assert.equal(w.document.querySelector('#gl-archive').open,false);
  assert.match(w.document.querySelector('#gl-archive-list').textContent,/과거 회의자료/);
  assert.deepEqual([...w.document.querySelector('#gl-role').options].map(o=>o.value),['minutes']);

  const original = {...base,kind:'borrowing',role:'borrowing',recordKey:'source',
    title:'지점별 상환표',id:'old',createdAt:yesterday};
  const latest = {...original,title:'통합 상환표',id:'new',revision:2,createdAt:today};
  const b = await page(t,'borrowing-status',['news-badge.js','library-popup.js','governance-library.js'],
    {documents:[original,latest,{...original,branch:'anyang',title:'다른 지점 원본',id:'other'}],reviews:[]});
  const doc=b.document;
  assert.match(doc.querySelector('#bp-list article .bp-title').textContent,/통합 상환표 N/);
  assert.equal(doc.querySelector('#bp-list .bp-history-item [data-news-day]'),null);
  assert.equal(doc.querySelector('#bp-list .bp-actions a').search,'?view=inline');
  b.history.replaceState(null,'','?year=2025');
  doc.querySelector('#bp-branch').value='anyang';
  doc.querySelector('#bp-branch').dispatchEvent(new b.Event('change'));
  assert.match(doc.querySelector('#bp-list').textContent,/다른 지점 원본/);
  assert.doesNotMatch(doc.querySelector('#bp-list').textContent,/통합 상환표/);
  assert.equal(new URL(b.location).searchParams.get('year'),'2025');
  expire(b);
});

test('dashboard shortcuts and refreshed metrics use the same dates as categories and home cards', async t => {
  const w = await page(t, 'index', ['news-badge.js', 'dashboard.js', 'navigation.js']);
  const doc = w.document;
  const metric = () => doc.querySelector('[data-dash-key="metric-news"] [data-kb-updated]:not([hidden])');
  assert.ok(metric());
  w.HomeDashboard.update('agency', {sources:[], support:{}});
  assert.ok(metric());
  assert.ok(doc.querySelector('.dash-shortcut-grid [data-kb-updated="website-requests"]:not([hidden])'));
  assert.equal(doc.querySelectorAll('.dash-shortcut-grid [data-kb-updated="payroll-insurance"]:not([hidden])').length, 0);
  assert.ok(doc.querySelector('[data-kb-category="evaluation"] [data-kb-updated]:not([hidden])'));
  doc.querySelector('[data-kb-category="all"]').click();
  assert.ok(doc.querySelector('[data-kb-feature="infection-guidelines"] [data-kb-updated]:not([hidden])'));
  expire(w);
});

test('borrowing subtotal includes matched principal only and marks revised lenders', async t => {
  const loan = {kind:'개인', lender:'대조 항목', origin:'2026년', principal:8000, include:true,
    repayments:[{date:'2026-09-01',amount:2000}], updatedAt:today, note:'', source:'원장'};
  const pending = {...loan, lender:'대조 보류', principal:null, include:false, updatedAt:yesterday};
  const data = {asOf:'2026-10-31', branches:[
    {id:'incheon', name:'인천점', label:'대조 소계', description:'', loans:[loan,pending],
     payees:[{name:'수취인',updatedAt:today,transactions:[
       {date:today,kind:'원금',amount:2000,memo:'원금 반환'},
       {date:today,kind:'이자',amount:500,memo:'이자 지급'},
       {date:today,kind:'이자',amount:-100,memo:'중복 반환'}]}],
     filings:[{kind:'법인',lender:'신고자',amount:8000,date:yesterday,source:'신고서',updatedAt:today}]}]};
  const w = await page(t, 'borrowing-status', ['news-badge.js','borrowing-balances.js'], data);
  const doc = w.document;
  assert.equal(doc.querySelector('.principal-total').textContent,'6,000원');
  assert.equal(doc.querySelectorAll('.principal-record').length,2);
  assert.equal(doc.querySelectorAll('.principal-record [data-news-day]').length,1);
  assert.equal(doc.querySelectorAll('.principal-amount')[1].textContent,'잔액 확인 필요');
  assert.equal(doc.querySelector('#payee-section').hidden,false);
  assert.deepEqual([...doc.querySelectorAll('.payee-table tfoot td')].map(n=>n.textContent),['2,000원','400원']);
  assert.ok(doc.querySelector('.payee-table [data-news-day]'));
  assert.ok(doc.querySelector('.filing-line [data-news-day]'));
  assert.equal(doc.querySelector('#filing-branches .principal-total').textContent,'8,000원');
  expire(w);
});
