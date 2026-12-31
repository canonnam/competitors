/* Home overview consumes existing collectors without acknowledging news.
   Inquiry totals use a separate aggregate-only collector without a login. */
(function(root, factory) {
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.HomeDashboard=api;
})(typeof window==='undefined'?globalThis:window, function() {
  'use strict';
  const sources={
    competitor:{title:'경쟁사·요양원 뉴스',href:'/competitor-news.html'},
    agency:{title:'정책·지원사업',href:'/agency-news.html'},
    claims:{title:'지점별 청구',href:'/claim-check.html'},
    keywords:{title:'네이버 광고',href:'/naver-ads.html'},
    visibility:{title:'검색노출',href:'/search-visibility.html'},
    reputation:{title:'평판 점검',href:'/reputation-watch.html'},
    requests:{title:'상담·무료체험 신청 현황',href:'/website-requests.html'},
    ads:{title:'네이버 광고 추이',href:'/naver-ads.html'},
    operating:{title:'운영비 분석',href:'/operating-costs.html'},
    residents:{title:'월별 입·퇴소 현황',href:'/'},
    liability:{title:'배상책임보험 운영 현황',href:'/liability-insurance.html'},
    recipients:{title:'수급자구분 변경이력',href:'/recipient-history.html'}
  };
  const state={};
  let redraw=()=>{};
  const number=value=>Number.isFinite(value)?value.toLocaleString('ko-KR'):'—';
  const date=value=>value&&Number.isFinite(Date.parse(value))?new Date(value).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}):'확인 기록 없음';
  const oldestDate=values=>values.length&&values.every(value=>value&&Number.isFinite(Date.parse(value)))?new Date(Math.min(...values.map(value=>Date.parse(value)))).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric'}):'일부 미조회';
  function update(id,data,status={}) {
    if(!sources[id])return;
    state[id]={data,status,error:false};redraw();
  }
  function fail(id) {
    if(!sources[id])return;
    state[id]={...(id==='requests'?{}:state[id]),error:true,status:{label:'연결 확인 필요',warning:true}};redraw();
  }
  function laborStatus(labor) {
    const verified=labor?.status==='verified'&&labor.annualRatio!==null&&labor.annualRatio!==''&&Number.isFinite(Number(labor.annualRatio));
    if(!verified)return {value:'—',label:labor?.status==='query_failed'?'조회 실패':'미조회',tone:'warning'};
    const label=labor.assessment==='stable'?'안정':labor.assessment==='check'?'점검 필요':'운영 기준 미설정';
    return {value:`${labor.annualRatio}%`,label,tone:label==='안정'?'success':label==='점검 필요'?'warning':''};
  }
  function visibilityMetric(record) {
    const metric={id:'visibility',title:'검색노출 현황',value:'—',note:'검색노출 확인 중',href:sources.visibility.href,warning:false};
    if(record?.error)return {...metric,note:'검색노출 연결 확인 필요',warning:true};
    if(!record?.data)return metric;
    const data=record.data,naver=data.providers?.find(provider=>provider.id==='naver');
    if(!naver?.configured)return {...metric,note:'네이버 검색 점검 연결 필요',warning:true};
    const valid=[naver.expected,naver.checked,naver.first_page].every(value=>Number.isSafeInteger(value)&&value>=0)&&naver.first_page<=naver.checked&&naver.checked<=naver.expected;
    if(!valid)return {...metric,note:'검색노출 집계 확인 필요',warning:true};
    const issue=data.enabled===false?'자동 점검 중지':naver.collection_paused||naver.collection_error?'수집 상태 확인 필요':data.keyword_source?.stale?'키워드 갱신 대기':!naver.checked?(naver.items||[]).some(item=>item.status==='error')?'측정 불가':'갱신 대기':'';
    return {...metric,value:naver.checked?`${number(naver.first_page)} / ${number(naver.checked)}개`:'—',
      note:naver.expected?`네이버 첫 페이지 · 광고 제외 · 점검 ${number(naver.checked)}/${number(naver.expected)}개 완료${issue?' · '+issue:''}`:'점검할 네이버 키워드가 없습니다',
      warning:!naver.checked||naver.checked<naver.expected||!!issue};
  }
  function snapshot(records,counts={}) {
    const ready=id=>!!records[id]?.data&&!records[id].error;
    const support=records.agency?.data?.support;
    const supportCollected=ready('agency')&&records.agency.data.sources?.some(source=>source.id==='bizinfo'&&source.last_success);
    const keywords=records.keywords?.data;
    const bothNews=ready('competitor')&&ready('agency')&&Number.isFinite(counts.competitor)&&Number.isFinite(counts.agency);
    const newsWarning=['competitor','agency'].some(id=>records[id]?.status?.warning);
    return {
      metrics:[
        {id:'news',title:'미확인 새 소식',value:bothNews?number(counts.competitor+counts.agency)+'건':'—',note:bothNews?(newsWarning?'이전 수집 포함 · 갱신 상태 확인':'경쟁사·요양원 + 정책·지원사업'):['competitor','agency'].some(id=>records[id]?.error)?'일부 소식을 불러오지 못했습니다':'새 소식 확인 중',href:'/?category=all&q=%EB%89%B4%EC%8A%A4',warning:newsWarning},
        {id:'support',title:'추천 지원사업',value:supportCollected&&Number.isFinite(support?.active)?number(support.active)+'건':'—',note:supportCollected?(records.agency.status?.warning?'수집 상태 확인 필요 · 저장된 추천':'관심·추천 기준 반영 · 접수 조건 확인'):records.agency?.error?'지원사업 연결 확인 필요':ready('agency')?'지원사업 첫 수집 대기':'추천 확인 중',href:sources.agency.href,warning:records.agency?.status?.warning},
        visibilityMetric(records.visibility),
        {id:'keywords',title:'광고 평균 3위 이내',value:ready('keywords')&&keywords.updated_at?number(keywords.top_count)+'개':'—',note:ready('keywords')?(keywords.branches?keywords.branches.map(row=>`${row.branch.replace('더비다요양원 ','')} ${!row.updated_at?'수집 대기':row.stale?'갱신 대기':number(row.top_count)+'개'}`).join(' · '):records.keywords.status?.warning?'갱신 대기 · 이전 집계':keywords.updated_at?`최근 7일 · 집행 가능 ${number(keywords.eligible_top_count)}개`:'아직 수집된 순위가 없습니다'):records.keywords?.error?'광고 순위 연결 확인 필요':'키워드 확인 중',href:sources.keywords.href,warning:records.keywords?.status?.warning}
      ]
    };
  }
  function mount(win,container,markFeatureLinks) {
    const doc=win.document;
    const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const badge=(text,tone='')=>`<span class="ui-status"${tone?` data-status="${tone===true?'warning':esc(tone)}"`:''}>${esc(text)}</span>`;
    container.className='kb-dashboard';container.id='kb-dashboard';container.setAttribute('aria-labelledby','dashboard-title');
    container.innerHTML=`<div class="dash-heading"><h1 id="dashboard-title">대시보드</h1><time class="dash-date"></time><a class="dash-directory" href="/?category=all">전체 기능 보기 →</a></div>
      <section class="dash-panel dash-facility" aria-labelledby="dashboard-facility-title"><div class="dash-panel-head"><h2 id="dashboard-facility-title">시설 3D 지도</h2></div><iframe class="dash-facility-frame" src="/facility-3d.html?viewer=dashboard" title="시설 3D 지도 조회 전용 뷰어" loading="lazy" allow="fullscreen" allowfullscreen></iframe></section>
      <div class="dash-sites" data-dash-slot="sites" aria-label="지점별 현원" aria-live="polite"></div>
      <div class="dash-metrics" data-dash-slot="metrics" aria-label="핵심 현황"></div>
      <nav class="dash-lenses" aria-label="대시보드 업무별 보기">
        <button type="button" data-lens="all" aria-pressed="true">전체 현황</button>
        <button type="button" data-lens="care" aria-pressed="false">입·퇴소와 수급자</button>
        <button type="button" data-lens="finance" aria-pressed="false">손익과 보험</button>
        <button type="button" data-lens="reach" aria-pressed="false">상담과 광고</button>
      </nav>
      <div class="dash-columns">
        <section class="dash-panel dash-residents" aria-labelledby="dashboard-residents-title"><div class="dash-panel-head"><h2 id="dashboard-residents-title">월별 입·퇴소 현황</h2></div><div data-ui-help="입·퇴소 집계 기준" data-ui-help-target="#dashboard-residents-title"><p>서울 날짜 기준으로 입소자 목록의 최근 입소일과 퇴소 기록의 퇴소일을 월별로 집계합니다. 퇴소는 지점·월별 어르신 ID를 중복 제거한 인원입니다. 같은 사람이 같은 달에 두 번 퇴소해도 1명으로 셉니다.</p><p>합계는 선택 연도의 월별 인원을 더한 누적 인원입니다. 같은 사람이 다른 달에 퇴소하면 각 달에 포함됩니다. 입소율·퇴소율은 누적 입소·퇴소 인원 ÷ 해당 연도 1월 1일 현원 × 100입니다. 전체 비율은 두 지점의 인원과 기준 현원을 각각 합쳐 계산하며 100%를 넘을 수 있습니다. 기준 현원이 0명 또는 미조회이면 비율은 ‘—’입니다.</p><p>입소 목록은 재원·퇴소자를 포함하고 삭제된 항목은 제외합니다. 재입소 시 최근 입소일로 바뀌므로 과거 입소가 누락될 수 있습니다. 입소일 미등록자는 제외하며 해당 인원을 표시합니다. 월말 현원과는 다른 수치입니다.</p><p>매시간 자동 수집합니다. 이번 달은 조회 기준일까지의 인원이며, 실패·미조회는 0명으로 표시하지 않습니다.</p></div><div data-dash-slot="residents" aria-live="polite"></div></section>
        <section class="dash-panel dash-operating" aria-labelledby="dashboard-operating-title"><div class="dash-panel-head"><h2 id="dashboard-operating-title">월별 운영손익</h2><a href="/operating-costs.html">운영비 상세 보기</a></div><div data-dash-slot="operating"></div></section>
        <section class="dash-panel dash-summary" aria-labelledby="dashboard-branches-title"><div class="dash-panel-head"><h2 id="dashboard-branches-title">지점별 상태표</h2><a href="/claim-check.html" aria-label="청구·인건비 상세 보기">상세 보기</a></div><div data-dash-slot="branches"></div><div class="dash-summary-footer"><span class="dash-meta" data-dash-slot="branches-time"></span></div></section>
        <section class="dash-panel dash-summary" aria-labelledby="dashboard-requests-title"><div class="dash-panel-head"><h2 id="dashboard-requests-title">상담·무료체험 현황</h2><a href="/website-requests.html">신청 관리</a></div><div data-dash-slot="requests" aria-live="polite"></div><div class="dash-summary-footer"><span class="dash-meta" data-dash-slot="requests-time"></span><button type="button" class="ui-button dash-refresh" data-dash-refresh="requests" aria-label="신청 현황 새로고침">새로고침</button></div></section>
        <section class="dash-panel dash-recipients-panel" aria-labelledby="dashboard-recipients-title"><div class="dash-panel-head"><h2 id="dashboard-recipients-title">수급자구분 변경이력</h2><a href="/recipient-history.html">변경이력 보기</a></div><div data-ui-help="월별 조회 기준" data-ui-help-target="#dashboard-recipients-title">매월 1일 오전 11시 한국시간에 당월 급여제공월을 조회합니다. 전체 행 수가 아닌 이전·이후 자격이 다른 인원만 자격 변경으로 표시합니다. 자격이 같은 기간 갱신과 이전·후속 자격 미확인은 구분합니다. 조회 이후 월중 변경은 다음 재조회 전까지 반영되지 않습니다.</div><div data-dash-slot="recipients" aria-live="polite"></div></section>
        <section class="dash-panel dash-liability-panel" aria-labelledby="dashboard-liability-title"><div class="dash-panel-head"><h2 id="dashboard-liability-title">배상책임보험 운영 현황</h2><a href="/liability-insurance.html">보험 관리</a></div><div data-dash-slot="liability" aria-live="polite"></div></section>
        <section class="dash-panel dash-ads-panel" aria-labelledby="dashboard-ads-title"><div class="dash-panel-head"><h2 id="dashboard-ads-title">네이버 광고 노출·클릭 추이</h2><a href="/naver-ads.html">광고 상세</a></div><div data-dash-slot="ads"></div></section>
      </div>
      <section class="dash-shortcuts" aria-labelledby="dashboard-shortcuts-title"><h2 id="dashboard-shortcuts-title">주요 업무 바로가기</h2><div class="dash-shortcut-grid">
        <a href="/website-requests.html"><strong>상담·무료체험 신청</strong><span>신청 내역과 처리 상태 확인</span></a>
        <a href="/payroll-insurance.html"><strong>월별 급여·4대보험</strong><span>월별 급여·보험료 확인</span></a>
        <a href="/operating-costs.html"><strong>운영비 분석</strong><span>지점별 수입·비용 비교</span></a>
        <a href="/support-projects.html"><strong>지원사업 준비·기록</strong><span>참여 과제와 준비 현황</span></a>
      </div></section>`;
    const facilityFrame=container.querySelector('.dash-facility-frame');
    const facilityPanel=container.querySelector('.dash-facility');
    let facilityInert=[];
    let facilityVisible=true;
    const sendFacilityVisibility=()=>facilityFrame.contentWindow?.postMessage({type:'facility-viewer-visibility',visible:facilityVisible&&!doc.hidden},win.location.origin);
    win.addEventListener('message',event=>{
      if(event.origin!==win.location.origin||event.source!==facilityFrame.contentWindow)return;
      if(event.data?.type==='facility-viewer-expanded'){
        const open=event.data.open===true;
        facilityPanel.classList.toggle('is-expanded',open);doc.body.classList.toggle('dash-facility-expanded-body',open);
        if(open){for(let node=facilityPanel;node.parentElement&&node!==doc.body;node=node.parentElement){for(const sibling of node.parentElement.children){if(sibling!==node&&!sibling.inert){sibling.inert=true;facilityInert.push(sibling);}}}}
        else{facilityInert.forEach(node=>node.inert=false);facilityInert=[];}
        return;
      }
      if(event.data?.type!=='facility-viewer-size')return;
      const height=event.data.height;
      if(Number.isFinite(height)&&height>0&&height<=1600)facilityFrame.style.height=height+'px';
    });
    facilityFrame.addEventListener('load',sendFacilityVisibility);
    doc.addEventListener('visibilitychange',sendFacilityVisibility);
    if(win.IntersectionObserver)new win.IntersectionObserver(entries=>{facilityVisible=entries.some(entry=>entry.isIntersecting);sendFacilityVisibility();}).observe(facilityFrame);
    // Replace only changed sections, preserving keyboard focus across refreshes.
    function siteOverview(insurance) {
      if(insurance?.error)return '<p class="dash-empty">지점별 현원 조회 실패 · 보험 관리에서 확인해주세요.</p>';
      if(!insurance?.data?.branches?.length)return '<p class="dash-empty">지점별 현원 확인 중</p>';
      const people=n=>Number.isInteger(n)&&n>=0?esc(n)+'명':'미조회';
      return insurance.data.branches.map(item=>{
        const when=item.occupancy?.checkedAt;
        return `<article class="dash-site" data-site="${esc(item.id)}">
          <h2>${esc(item.name)}</h2>
          <div class="dash-site-total">${item.stale?'이전 전체 현원':'전체 현원'} <strong>${people(item.occupancy?.total)}</strong></div>
          <p>보험 가입 ${people(item.policy?.insuredCount)} · ${esc(item.label||'상태 확인 중')}</p>
          <small>${when?'현원 조회 '+esc(date(when)):'현원 조회 시각 미확인'}</small>
          <div class="dash-site-links"><a href="#dashboard-liability-title">보험 현황</a><a href="#dashboard-residents-title">월별 입·퇴소</a></div>
        </article>`;
      }).join('');
    }
    function slot(name,html) {
      const target=container.querySelector('[data-dash-slot="'+name+'"]');
      if(target._html===html)return;
      const focus=target.contains(doc.activeElement)?doc.activeElement?.getAttribute('data-dash-key'):null;
      const scrolls=[...target.querySelectorAll('[data-dash-scroll]')].map(el=>[el.dataset.dashScroll,el.scrollLeft]);
      target.innerHTML=html;target._html=html;
      for(const [key,left] of scrolls){const element=[...target.querySelectorAll('[data-dash-scroll]')].find(el=>el.dataset.dashScroll===key);if(element)element.scrollLeft=left;}
      if(focus)[...target.querySelectorAll('[data-dash-key]')].find(el=>el.dataset.dashKey===focus)?.focus({preventScroll:true});
    }
    function draw() {
      const counts=win.NewsBadge?.counts()||{};
      const view=snapshot(state,counts);
      container.querySelector('.dash-date').textContent=new Date().toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'long',day:'numeric',weekday:'long'});
      slot('metrics',view.metrics.map(item=>`<a class="dash-metric" href="${item.href}" data-dash-key="metric-${item.id}"${item.warning?' data-warning="true"':''}><span>${esc(item.title)}</span><strong>${esc(item.value)}</strong><small>${esc(item.note)}</small></a>`).join(''));
      markFeatureLinks?.(container.querySelectorAll('.dash-metric'));
      const claim=state.claims?.data;
      const branches=claim?.branches||[],laborMonths=[...new Set(branches.map(branch=>branch.laborCost?.benefitMonth).filter(Boolean))];
      slot('branches',claim?`<p class="dash-meta">청구 ${esc(claim.benefitMonth)} · 인건비 ${esc(laborMonths.join(', ')||'미조회')} 조회분</p>${state.claims.error?'<p class="dash-warning">연결 확인 필요 · 아래는 이전 조회 결과입니다.</p>':''}<div class="dash-table-wrap"><table class="dash-branch-table"><caption class="dash-sr-only">지점별 청구 접수 및 연간 인건비 비율</caption><thead><tr><th scope="col">지점</th><th scope="col">청구</th><th scope="col">연간 인건비</th></tr></thead><tbody>${branches.map(branch=>{
        const labor=branch.laborCost,status=laborStatus(labor);
        return `<tr><th scope="row">${esc(branch.name)}</th><td>${badge(branch.label,branch.status==='accepted'?'success':'warning')}<span class="dash-sr-only">${esc(branch.message)}</span></td><td><div class="dash-labor-value"><strong>${esc(status.value)}</strong>${badge(status.label,status.tone)}</div></td></tr>`;
      }).join('')}</tbody></table></div>`:`<p class="dash-empty">${state.claims?.error?'지점별 상태 조회 실패 · 상세 보기에서 확인해주세요.':'청구·인건비 확인 중'}</p>`);
      slot('branches-time',claim?`저장 조회 · 청구 ${esc(oldestDate(branches.map(branch=>branch.checkedAt)))} · 인건비 ${esc(oldestDate(branches.map(branch=>branch.laborCost?.checkedAt)))}`:'');
      const insurance=state.liability;
      slot('sites',siteOverview(insurance));
      const recipients=state.recipients;
      slot('recipients',recipients?.error?'<p class="dash-empty">변경이력 조회 연결 실패 · 전용 화면에서 확인해주세요.</p>':recipients?.data&&win.RecipientHistoryUI?win.RecipientHistoryUI.summary(recipients.data):'<p class="dash-empty">변경이력 확인 중</p>');
      slot('liability',insurance?.error?'<p class="dash-empty">보험 현황 조회 실패 · 보험 관리에서 확인해주세요.</p>':insurance?.data&&win.LiabilityUI?`<div class="dash-liability-rows">${insurance.data.branches.map(branch=>`<div class="dash-liability-row">${win.LiabilityUI.branch(branch,3,{summary:true})}</div>`).join('')}</div>`:'<p class="dash-empty">보험 현황 확인 중</p>');
      const request=state.requests,data=request?.data;
      slot('requests',request?.error?'<p class="dash-empty">신청 현황 조회 실패 · 다시 새로고침해주세요.</p>':data?`<p class="dash-meta">운영 사이트 누적 · 개발 사이트 제외</p><dl class="dash-request-counts">${Object.entries({new:'새 접수',contacted:'상담 중',completed:'상담 완료',archived:'보관함'}).map(([key,label])=>`<div${key==='new'&&data.counts[key]>0?' data-status="warning"':''}><dt>${label}</dt><dd>${number(data.counts[key])}<span>건</span></dd></div>`).join('')}</dl>${data.total===0?'<p class="dash-meta">접수된 신청이 없습니다.</p>':''}`:'<p class="dash-empty">신청 현황 확인 중</p>');
      slot('requests-time',data&&!request.error?`조회 ${esc(date(data.generatedAt))}`:'');
      container.querySelector('[data-dash-refresh="requests"]').disabled=!request||(!request.data&&!request.error);
      const adsExpanded=!!container.querySelector('[data-dash-slot="ads"] details[open]');
      slot('ads',win.DashboardAds?win.DashboardAds.render(state.ads,adsExpanded):'<p class="dash-empty">광고 추이 확인 중</p>');
      slot('operating',win.DashboardOperating?win.DashboardOperating.render(state.operating):'<p class="dash-empty">운영비 자료를 불러오는 중입니다.</p>');
      slot('residents',win.DashboardResidents?win.DashboardResidents.render(state.residents):'<p class="dash-empty">입·퇴소 현황 확인 중</p>');
    }
    const lenses={
      care:['residents','recipients'],finance:['operating','branches','liability'],reach:['requests','ads']
    };
    const lensBar=container.querySelector('.dash-lenses');
    function focusPanels(key){
      for(const control of lensBar.querySelectorAll('button'))control.setAttribute('aria-pressed',String(control.dataset.lens===key));
      for(const panel of container.querySelectorAll('.dash-columns > section')){
        const id=panel.getAttribute('aria-labelledby').split('-')[1];
        panel.hidden=key!=='all'&&!lenses[key].includes(id);
      }
    }
    lensBar?.addEventListener('click',event=>{
      const key=event.target.closest('[data-lens]')?.dataset.lens;
      if(key)focusPanels(key);
    });
    // Existing metric and site links must still reach panels outside a focused view.
    container.addEventListener('click',event=>{
      const hash=event.target.closest('a[href^="#dashboard-"]')?.hash;
      if(hash&&win.document.getElementById(hash.slice(1))?.closest('section[hidden]'))focusPanels('all');
    });
    redraw=draw;win.NewsBadge?.subscribe(draw);draw();
    win.addEventListener('pageshow',draw);
    return container;
  }
  return {update,fail,mount,snapshot,laborStatus,redraw:()=>redraw()};
});
