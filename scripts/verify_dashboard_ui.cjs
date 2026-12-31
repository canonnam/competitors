// DOM checks: npm ci --prefix scripts/badge-qa
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM}=require('./badge-qa/node_modules/jsdom');
const html=fs.readFileSync('index.html','utf8');
function boot(query='') {
  const dom=new JSDOM(html,{url:'https://app.aivida.tech/'+query,runScripts:'outside-only'}),w=dom.window;
  w.setInterval=()=>0;
  w.DashboardAds=require('../assets/dashboard-ads.js');
  w.DashboardOperating=require('../assets/dashboard-operating.js');
  w.DashboardResidents=require('../assets/dashboard-residents.js');
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){this.open=false;};
  const liveNodes=[...w.document.querySelectorAll('[id^="home-"]')];
  for(const script of ['news-badge','dashboard','navigation'])w.eval(fs.readFileSync('assets/'+script+'.js','utf8'));
  for(const node of liveNodes)assert.equal(w.document.getElementById(node.id),node,'collector node identity '+node.id);
  return dom;
}
const dom=boot(),w=dom.window,d=w.document;
try {
  const dashboard=d.getElementById('kb-dashboard'),grid=d.querySelector('main > .grid');
  assert.equal(dashboard.querySelector('section').classList.contains('dash-facility'),true);
  const viewer=dashboard.querySelector('.dash-facility-frame');
  w.HomeDashboard.update('liability',{branches:[
    {id:'a',name:'가상 A',occupancy:{total:0},policy:{insuredCount:0}},
    {id:'b',name:'가상 B',occupancy:null,policy:null,stale:true}
  ]});
  const sites=dashboard.querySelector('.dash-sites');
  assert.match(sites.firstElementChild.textContent,/가상 A[\s\S]*전체 현원 0명[\s\S]*보험 가입 0명/);
  assert.match(sites.lastElementChild.textContent,/가상 B[\s\S]*이전 전체 현원 미조회[\s\S]*보험 가입 미조회/);
  w.HomeDashboard.fail('liability');
  assert.match(sites.textContent,/조회 실패/);
  assert.doesNotMatch(sites.textContent,/가상 A/);
  assert.equal(viewer,dashboard.querySelector('.dash-facility-frame'));
  assert.equal(dashboard.hidden,false);assert.equal(grid.hidden,true);
  const input=d.getElementById('kb-home-search'),searchLabel=d.querySelector('label[for="kb-home-search"]');
  assert.equal(input.hidden,true);assert.equal(searchLabel.hidden,true);
  assert.equal(dashboard.querySelector('.dash-heading button'),null);
  assert.equal(dashboard.querySelector('.dash-heading p'),null);
  assert.equal(dashboard.querySelector('.dash-heading h1').textContent,'대시보드');
  assert.match(dashboard.querySelector('.dash-date').textContent,/\d{4}년/);
  const mobileMenu=d.querySelector('.kb-mobile-menu');
  assert.equal(mobileMenu.closest('[hidden]'),null,'dashboard keeps mobile navigation');
  d.dispatchEvent(new w.KeyboardEvent('keydown',{key:'k',ctrlKey:true,bubbles:true,cancelable:true}));
  const dialog=d.querySelector('dialog[open]');
  assert.ok(dialog,'keyboard search remains available');
  assert.equal(d.activeElement,dialog.querySelector('input'));
  dialog.querySelector('button').click();assert.equal(dialog.open,false);
  assert.ok(d.body.classList.contains('kb-navigation-ready'));
  assert.equal(d.getElementById('dashboard-attention-title'),null);
  assert.equal(d.getElementById('dashboard-claims-title'),null);
  assert.ok(d.getElementById('dashboard-branches-title'));
  assert.ok(d.getElementById('dashboard-requests-title'));
  assert.ok(d.getElementById('dashboard-ads-title'));
  assert.ok(d.getElementById('dashboard-operating-title'));
  assert.ok(d.querySelector('.dash-columns > :first-child').contains(d.getElementById('dashboard-residents-title')),'monthly resident movement is directly below the four metrics');
  assert.ok(d.querySelector('.dash-residents').nextElementSibling.contains(d.getElementById('dashboard-operating-title')),'monthly resident movement is directly above operating profit');
  const lenses=d.querySelector('.dash-lenses');
  assert.equal(d.querySelector('.dash-metrics').nextElementSibling,lenses);
  assert.equal(lenses.nextElementSibling,d.querySelector('.dash-columns'));
  const lensFrame=d.querySelector('.dash-facility iframe');
  for(const [name,expected] of Object.entries({care:['residents','recipients'],finance:['operating','branches','liability'],reach:['requests','ads'],all:['residents','operating','branches','requests','recipients','liability','ads']})){
    const button=lenses.querySelector('[data-lens="'+name+'"]');
    button.click();
    assert.equal(button.getAttribute('aria-pressed'),'true');
    assert.deepEqual([...d.querySelectorAll('.dash-columns > section:not([hidden])')].map(p=>p.getAttribute('aria-labelledby').split('-')[1]),expected);
    assert.equal(d.querySelector('.dash-facility iframe'),lensFrame);
  }
  w.HomeDashboard.update('residents',{schemaVersion:1,today:'2026-10-08',branches:[{id:2,name:'안양점',asOf:'2026-10-08',months:[{month:'2026-09',admitted:4,discharged:2}],stale:false},{id:3,name:'인천점',asOf:'2026-10-08',months:[],stale:false}]});
  assert.ok(d.querySelector('[aria-label="안양점 9월 입소 4명"]'),'actual dashboard accepts and displays the movement collector');
  w.HomeDashboard.fail('residents');assert.match(d.querySelector('.dash-residents').textContent,/갱신 실패.*이전 조회/);
  assert.equal(d.getElementById('dashboard-news-title'),null);
  assert.equal(d.getElementById('dashboard-marketing-title'),null);
  const select=id=>d.querySelector('#kb-navigation [data-kb-category="'+id+'"]').click();
  select('all');assert.equal(dashboard.hidden,true);assert.equal(grid.hidden,false);assert.equal(w.location.search,'?category=all');
  assert.equal(input.hidden,false);assert.equal(searchLabel.hidden,false);
  d.querySelector('[data-kb-view="cards"]').click();assert.equal(grid.classList.contains('kb-list-view'),false);
  select('dashboard');assert.equal(dashboard.hidden,false);
  assert.equal(input.hidden,true);assert.equal(searchLabel.hidden,true);
  mobileMenu.open=true;mobileMenu.querySelector('[data-kb-category="all"]').click();
  assert.equal(mobileMenu.open,false);assert.equal(d.activeElement,mobileMenu.querySelector('summary'));
  assert.equal(input.hidden,false);assert.equal(searchLabel.hidden,false);
  input.value='손익';input.dispatchEvent(new w.Event('input'));
  assert.equal(dashboard.hidden,true);assert.equal(grid.querySelectorAll('article:not([hidden])').length,1);
  assert.equal(grid.querySelector('article:not([hidden])').dataset.kbFeature,'operating-costs');
  select('dashboard');assert.equal(input.value,'');assert.equal(w.location.search,'');
  select('all');d.querySelector('[data-kb-pin="payroll"]').click();select('dashboard');
  assert.equal(d.querySelector('.kb-shortcut-section').hidden,false);
  assert.ok(d.querySelector('.kb-shortcuts').textContent.includes('급여'));
  const comp=w.NewsBadge.create('competitor',{}),agency=w.NewsBadge.create('agency',{});
  comp.update(['a','b']);agency.update(['c']);
  w.HomeDashboard.update('competitor',{total:2,updated_at:'2026-09-22'},{});
  w.HomeDashboard.update('agency',{total:1,support:{active:1},sources:[{id:'bizinfo',last_success:'2026-09-22'}]},{});
  assert.match(d.querySelector('[data-dash-key="metric-news"]').textContent,/3건/);
  assert.equal(w.localStorage.getItem('vida-news-seen-v1:competitor'),null,'dashboard must not mark news read');
  const anchor=d.querySelector('[data-dash-key="metric-news"]');anchor.focus();
  w.HomeDashboard.fail('agency');
  assert.equal(d.activeElement.dataset.dashKey,'metric-news','focus survives refresh');
  assert.match(d.querySelector('[data-dash-key="metric-news"]').textContent,/—/);
  assert.match(d.querySelector('[data-dash-key="metric-news"]').textContent,/불러오지 못했습니다/);
  assert.equal(new URL(anchor.href).searchParams.get('q'),'뉴스','news shortcut cannot target the removed panel');
  w.HomeDashboard.update('agency',{support:{active:1},sources:[{id:'bizinfo',last_success:'2026-09-22'}]});
  assert.match(d.querySelector('[data-dash-key="metric-news"]').textContent,/3건/);
  const claims={benefitMonth:'2026-08',deadline:'2026-09-10',branches:['anyang','incheon'].map((id,i)=>({id,name:id,status:'accepted',label:'접수 완료',message:'필수 청구 접수 완료',checkedAt:'2026-09-10T13:52:10+09:00',lastQueryFailureAt:'2026-09-10T20:04:28+09:00',laborCost:{status:'verified',annualRatio:i?'68.7':'63.7',assessment:'stable',year:2026,benefitMonth:'2026-07',benchmarkRatio:'62.5',checkedAt:'2026-09-20T23:41:00+09:00'}}))};
  w.HomeDashboard.update('claims',claims);
  assert.equal(d.querySelector('[data-dash-key="metric-claims"]'),null);
  w.HomeDashboard.update('visibility',{enabled:true,providers:[{id:'naver',configured:true,checked:2,expected:8,first_page:1}]});
  const searchMetric=d.querySelector('[data-dash-key="metric-visibility"]');
  assert.equal(searchMetric.getAttribute('href'),'/search-visibility.html');
  // Read each field independently: the shared N badge belongs inside the title.
  assert.match(searchMetric.querySelector('span').textContent,/검색노출 현황/);
  assert.equal(searchMetric.querySelector('strong').textContent,'1 / 2개');
  assert.match(searchMetric.querySelector('small').textContent,/점검 2\/8개 완료/);
  searchMetric.focus();w.HomeDashboard.fail('visibility');
  assert.equal(d.activeElement.dataset.dashKey,'metric-visibility');
  assert.match(d.activeElement.textContent,/—.*연결 확인 필요/);
  assert.equal(d.querySelectorAll('.dash-branch-table [data-status="warning"]').length,0);
  assert.doesNotMatch(d.querySelector('[data-dash-slot="branches"]').textContent,/재조회 실패/);
  assert.match(d.querySelector('[data-dash-slot="branches-time"]').textContent,/청구 9\. 10\..*인건비 9\. 20\./,'verification dates are summarized once');
  assert.equal(d.querySelectorAll('.dash-branch-table small').length,0,'rows only show the core statuses');
  assert.deepEqual([...d.querySelectorAll('.dash-labor-value strong')].map(el=>el.textContent),['63.7%','68.7%']);
  assert.match(d.querySelector('[data-dash-slot="branches"]').textContent,/2026-07 조회분/);
  assert.ok(claims.branches.every(branch=>branch.lastQueryFailureAt),'failure history is not removed from data');
  w.HomeDashboard.fail('claims');
  assert.match(d.querySelector('[data-dash-slot="branches"] .dash-warning').textContent,/연결 확인 필요.*이전 조회 결과/);
  assert.equal(d.querySelectorAll('.dash-branch-table [data-status="warning"]').length,0,'connection failures do not relabel accepted branches');
  w.HomeDashboard.update('claims',claims);
  assert.equal(d.querySelector('[data-dash-slot="branches"] .dash-warning'),null);
  w.HomeDashboard.update('claims',{benefitMonth:'2026-08',deadline:'2026-09-10',branches:[{id:'x',name:'<img src=x onerror=alert(1)>',status:'check',label:'확인',message:'<script>alert(1)</script>'}]});
  assert.equal(dashboard.querySelectorAll('img,script').length,0,'untrusted data stays text');
  assert.ok(d.querySelector('.dash-branch-table [data-status="warning"]'),'unaccepted branch still needs attention');
  const requestSlot=d.querySelector('[data-dash-slot="requests"]');
  assert.doesNotMatch(requestSlot.textContent,/0건/,'loading is not zero');
  w.HomeDashboard.update('requests',null);
  assert.doesNotMatch(requestSlot.textContent,/담당자 로그인/);
  const totals={counts:{new:2,contacted:1,completed:3,archived:0},kinds:{visit:2,trial:3,pricing:1},total:6,generatedAt:'2026-09-22T10:00:00+09:00',lastReceivedAt:'2026-09-21T09:00:00+09:00'};
  w.HomeDashboard.update('requests',totals);
  assert.deepEqual([...requestSlot.querySelectorAll('dd')].map(el=>el.textContent),['2건','1건','3건','0건']);
  assert.match(requestSlot.textContent,/운영 사이트 누적 · 개발 사이트 제외/);
  assert.doesNotMatch(requestSlot.textContent,/최근 접수|방문상담/,'secondary breakdown is left in request management');
  assert.match(d.querySelector('[data-dash-slot="requests-time"]').textContent,/조회/);
  w.HomeDashboard.fail('requests');
  assert.equal(requestSlot.querySelectorAll('dd').length,0,'private totals disappear on fetch failure');
  w.HomeDashboard.update('requests',totals);
  w.HomeDashboard.update('requests',null);
  assert.equal(requestSlot.querySelectorAll('dd').length,0,'totals disappear while reloading');
  assert.equal(d.querySelector('[data-dash-slot="requests-time"]').textContent,'','private freshness metadata is cleared too');
  w.HomeDashboard.update('requests',{...totals,total:0,lastReceivedAt:null,counts:{new:0,contacted:0,completed:0,archived:0},kinds:{visit:0,trial:0,pricing:0}});
  assert.match(requestSlot.textContent,/접수된 신청이 없습니다/);
  const ads={branch:'인천점',through:'2026-09-21',updated_at:'2026-09-22T10:30:00+09:00',sync:{enabled:true},daily:[{level:'campaign',date:'2026-09-21',impressions:200,clicks:5}]};
  w.HomeDashboard.update('ads',ads);
  const adSlot=d.querySelector('[data-dash-slot="ads"]');
  assert.equal(adSlot.querySelectorAll('svg[role="img"]').length,2);
  // Fixed synthetic months: published reports keep growing independently of this UI test.
  const report={schemaVersion:1,branches:['anyang','incheon'].map((id,b)=>({
    id,name:b?'인천점':'안양점',months:Array.from({length:8},(_,i)=>{
      const profit=(i+1)*(b?300000:500000);
      return {month:'2026-0'+(i+1),revenue:5000000+profit,cost:5000000,profit,cashChange:profit,accounts:[]};
    })
  }))};
  w.HomeDashboard.update('operating',report);
  const operating=d.querySelector('[data-dash-slot="operating"]');
  assert.equal(operating.querySelectorAll('.branch-card').length,0);
  assert.equal(operating.querySelectorAll('.dash-profit-bar').length,16);
  assert.equal(operating.querySelector('select'),null);
  assert.equal(operating.querySelectorAll('[data-operating-option]').length,3);
  assert.match(operating.querySelector('[data-operating-trigger]').getAttribute('aria-label'),/현재 안양점과 인천점/);
  assert.deepEqual([...operating.querySelectorAll('.dash-profit-bar.is-latest')].map(e=>Number(e.dataset.profit)),[4000000,2400000]);
  assert.doesNotMatch(operating.textContent,/실제 입출금 기준|자료 기준|월별 수치 보기|자동 수집하지 않습니다/);
  const operatingLink=operating.querySelector('[data-dash-key="operating-2026-08-anyang"]');
  assert.equal(new URL(operatingLink.href).searchParams.get('month'),'2026-08');
  operating.querySelector('.dash-operating-scroll').scrollLeft=120;
  operatingLink.focus();w.HomeDashboard.fail('operating');
  assert.match(operating.textContent,/이전에 불러온 자료/);
  assert.equal(d.activeElement.dataset.dashKey,'operating-2026-08-anyang');
  assert.equal(operating.querySelectorAll('.dash-profit-bar').length,16);
  assert.equal(operating.querySelectorAll('details').length,1);
  assert.doesNotMatch(operating.querySelector('summary').textContent,/월별 수치 보기/);
  assert.equal(operating.querySelector('.dash-operating-scroll').scrollLeft,120);
  w.HomeDashboard.update('operating',report);assert.equal(operating.querySelector('.dash-warning'),null);
  assert.equal(adSlot.querySelectorAll('tbody tr').length,14);
  assert.match(adSlot.textContent,/200회/);assert.match(adSlot.textContent,/5회/);
  adSlot.querySelector('details').open=true;
  adSlot.querySelector('summary').focus();
  w.HomeDashboard.fail('ads');
  assert.match(adSlot.textContent,/이전에 불러온 결과/);
  assert.ok(adSlot.querySelector('details').open);
  assert.equal(d.activeElement.dataset.dashKey,'ads-values');
  assert.equal(adSlot.querySelectorAll('svg[role="img"]').length,2);
  select('all');assert.equal(grid.classList.contains('kb-list-view'),false,'saved view survives dashboard');
  console.log('PASS: dashboard sections, branch/labor status, open-access totals, ad charts and gaps, live nodes, navigation, error/recovery, focus, escaping and unread preservation');
} finally {dom.window.close();}
for(const [query,isDashboard] of [['?category=all',false],['?category=operations',false],['?q=손익',false],['?category=dashboard&q=손익',false],['?category=invalid',true]]) {
  const current=boot(query);
  assert.equal(current.window.document.getElementById('kb-dashboard').hidden,!isDashboard,query);
  assert.equal(current.window.document.getElementById('kb-home-search').hidden,isDashboard,query+' search');
  assert.equal(current.window.document.querySelector('label[for="kb-home-search"]').hidden,isDashboard,query+' search label');
  current.window.close();
}
console.log('PASS: direct URLs and old category/search links');
const news=boot('?category=all&q=%EB%89%B4%EC%8A%A4');
try {
  const shown=[...news.window.document.querySelectorAll('main > .grid article:not([hidden])')].map(e=>e.dataset.kbFeature);
  assert.ok(shown.includes('competitor-news')&&shown.includes('agency-news'));
} finally {news.window.close();}
for(const [file,id] of [['budget-library.html','bp-branch'],['erp-longterm-verification.html','verification-branch'],['naver-ads.html','ad-branch']]){
  const page=new JSDOM(fs.readFileSync(file,'utf8'),{url:'https://app.aivida.tech/'+file,runScripts:'outside-only'});
  try {
    const win=page.window,doc=win.document,select=doc.getElementById(id);
    win.setInterval=()=>0;
    const seen=[];
    select.addEventListener('change',()=>seen.push(select.value));
    win.eval(fs.readFileSync('assets/navigation.js','utf8'));
    const controls=[...doc.querySelectorAll('.kb-branch-options button')];
    assert.equal(controls.length,select.options.length);
    const initial=select.selectedIndex,next=(initial+1)%controls.length;
    assert.equal(controls[initial].getAttribute('aria-pressed'),'true');
    controls[next].click();
    controls[next].click();
    assert.deepEqual(seen,[select.options[next].value]);
    assert.equal(controls[next].getAttribute('aria-pressed'),'true');
    select.disabled=true;
    controls[initial].click();
    assert.equal(seen.length,1);
    select.disabled=false;
    select.selectedIndex=initial;
    doc.dispatchEvent(new win.Event('close'));
    assert.equal(controls[initial].getAttribute('aria-pressed'),'true');
    assert.equal(doc.querySelectorAll('dialog .kb-branch-options, header .kb-branch-options').length,0);
  }finally{page.window.close();}
}
console.log('PASS: local branch controls, original option order, disabled and dialog state');
