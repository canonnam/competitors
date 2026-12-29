(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root.document)api.mount(root);})(typeof window==='undefined'?globalThis:window,function(){
'use strict';
const eventLabels={phone_click_incheon:'인천점 전화 클릭',phone_click_anyang:'안양점 전화 클릭',consultation_submitted:'상담 신청 완료'};
const pageLabels={'/':'홈페이지','/contact':'방문상담 신청','/system':'시설 운영시스템','/locations/incheon':'인천점 소개','/locations/anyang':'안양점 소개','/services-guide':'서비스 안내','/rehabilitation':'재활프로그램','/cognitive':'인지프로그램','/birthday':'생신잔치','/facility-dashboard':'시설 맞춤 대시보드'};
const sourceLabels=new Map([['search.naver.com','네이버 검색'],['m.search.naver.com','네이버 모바일 검색'],
  ['blog.naver.com','네이버 블로그'],['m.blog.naver.com','네이버 모바일 블로그']]);
const sourceLabel=name=>sourceLabels.get(name)||name;
const valid=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
Object.assign(pageLabels,{'/cost-calculator.html':'입소비용 계산기','/grade-test.html':'장기요양등급 예상 테스트'});
const value=(n,suffix='')=>valid(n)?n.toLocaleString('ko-KR',{maximumFractionDigits:2})+suffix:'미조회';
function pageVisits(items){
  const totals=new Map();
  for(const item of items){
    try{
      const url=new URL(item.url);
      if(!['www.thevida.co.kr','thevida.co.kr'].includes(url.hostname))continue;
      const previous=totals.has(url.pathname)?totals.get(url.pathname):0;
      totals.set(url.pathname,valid(previous)&&valid(item.visitsCount)?previous+item.visitsCount:null);
    }catch{/* Invalid links are never rendered. */}
  }
  return [...totals].sort((a,b)=>(b[1]??-1)-(a[1]??-1));
}
function referrerSessions(items){
  const totals=new Map();
  for(const item of items){
    if(!item.name)continue;
    let source=item.name.trim();
    if(/^https?:\/\//i.test(source)){
      try{source=new URL(source).hostname;}catch{continue;}
    }
    if(!source)continue;
    if(source.toLowerCase()==='direct')source='직접 방문';
    const previous=totals.has(source)?totals.get(source):0;
    totals.set(source,valid(previous)&&valid(item.sessionsCount)?previous+item.sessionsCount:null);
  }
  return [...totals];
}
function changes(previous,current,direction){
  const before=new Map(previous),after=new Map(current);
  const compared=[];
  for(const [name,count] of after){
    const prior=before.get(name);
    if(valid(prior)&&valid(count))compared.push({name,prior,count,delta:count-prior});
  }
  const ranked=compared.filter(item=>item.delta!==0).sort((a,b)=>
    Number(Math.sign(b.delta)===direction)-Number(Math.sign(a.delta)===direction)||
    Math.abs(b.delta)-Math.abs(a.delta)||a.name.localeCompare(b.name,'ko'));
  function onlyIn(one,other){
    if(!other.size)return null;
    return [...one].filter(([name,n])=>!other.has(name)&&valid(n)&&n>0)
      .sort((a,b)=>b[1]-a[1])[0];
  }
  return {ranked:ranked.slice(0,3),matched:compared.length,
    appeared:onlyIn(after,before),disappeared:onlyIn(before,after)};
}
function changeText(previous,current,unit){
  if(!valid(previous)||!valid(current))return '비교 수치 미조회';
  const delta=current-previous;
  if(!delta)return '변화 없음';
  return value(Math.abs(delta),unit)+(delta>0?' 증가':' 감소');
}
function dailyRows(history,days){
  if(!history.length)return[];
  const latest=history[history.length-1].day,byDay=new Map(history.map(row=>[row.day,row]));
  const count=Math.min(days,Math.floor((Date.parse(latest+'T00:00:00Z')-Date.parse(history[0].day+'T00:00:00Z'))/86400000)+1);
  return Array.from({length:count},(_,i)=>{const day=new Date(Date.parse(latest+'T00:00:00Z')-(count-i-1)*86400000).toISOString().slice(0,10);return byDay.get(day)||{day};});
}
function mount(win){
  const doc=win.document,$=id=>doc.getElementById(id);if(!$('clarity-status'))return;
  let payload=null;
  const el=(tag,text,cls)=>{const node=doc.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;};
  const stamp=raw=>new Date(raw).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
  function rows(id,list){const body=$(id);body.replaceChildren();for(const cells of list){const tr=el('tr');for(const cell of cells){const td=el('td');if(cell&&typeof cell==='object')td.append(cell);else td.textContent=cell;tr.append(td);}body.append(tr);}if(!list.length){const td=el('td','이 구간에 조회된 항목이 없습니다.');td.colSpan=2;const tr=el('tr');tr.append(td);body.append(tr);}}
  function metric(key,field){return payload.latest.metrics[key]?.[0]?.[field];}
  function distribution(id,list,labels={}){const container=$(id);container.replaceChildren();for(const item of list){const row=el('div');row.append(el('span',labels[item.name]||item.name),el('strong',value(item.sessionsCount,' 세션')));container.append(row);}if(!list.length)container.append(el('p','조회된 항목이 없습니다.','cr-caption'));}
  function comparison(){
    const range=$('clarity-compare-range'),label=range.selectedOptions[0].textContent;
    const baseline=payload.comparisons?.[range.value],current=payload.latest;
    returningComparison(current.inspection_analysis,baseline?.inspection_analysis,label);
    const box=$('clarity-comparison');
    box.replaceChildren();
    if(!baseline){
      box.append(el('p',label+'에 저장된 관측 기록이 없어 비교할 수 없습니다. 다른 비교 기준을 선택해 보세요.','cr-caption'));
      return;
    }
    const oldTraffic=baseline.metrics.Traffic?.[0]||{},traffic=current.metrics.Traffic?.[0]||{};
    const before=oldTraffic.distinctUserCount,now=traffic.distinctUserCount;
    const direction=valid(before)&&valid(now)?Math.sign(now-before):0;
    const summary=el('div',undefined,'cr-comparison-summary');
    const pct=direction&&before>0?' ('+value(Math.abs(now-before)*100/before)+'%)':'';
    summary.append(el('strong',label+' 대비 방문자 '+changeText(before,now,'명')+pct));
    const pair=(name,prior,count,unit)=>name+' '+value(prior,unit)+' → '+value(count,unit);
    summary.append(el('p',[pair('방문자',before,now,'명'),pair('세션',oldTraffic.totalSessionCount,traffic.totalSessionCount,'개'),
      pair('실제 상담 접수',baseline.intake.status==='ok'?baseline.intake.total:null,current.intake.status==='ok'?current.intake.total:null,'건')].join(' · ')));
    box.append(summary);
    const evidence=el('div',undefined,'cr-evidence');
    function dimension(title,prior,latest,unit,nameFor){
      const group=el('div'),result=changes(prior,latest,direction);
      group.append(el('h3',title));
      if(result.ranked.length){
        const list=el('ul');
        for(const item of result.ranked){
          const row=el('li');
          row.append(el('span',nameFor(item.name)),el('strong',value(item.prior)+' → '+value(item.count)+' · '+changeText(item.prior,item.count,unit)));
          list.append(row);
        }
        group.append(list);
      }else{
        group.append(el('p',result.matched?'양쪽에서 확인된 항목의 수치는 같습니다.':'두 구간에 공통으로 집계된 수치가 없습니다.','cr-caption'));
      }
      for(const [prefix,item] of [['이번 목록에만 표시',result.appeared],['비교 목록에만 표시',result.disappeared]]){
        if(item)group.append(el('p',prefix+' · '+nameFor(item[0])+' '+value(item[1],unit)+' (증감 미상)','cr-caption'));
      }
      evidence.append(group);
      return result.ranked[0];
    }
    const source=dimension('유입 출처별 세션 변화',referrerSessions(baseline.metrics.ReferrerUrl||[]),referrerSessions(current.metrics.ReferrerUrl||[]),'세션',sourceLabel);
    const page=dimension('페이지별 방문 변화',pageVisits(baseline.metrics.PopularPages||[]),pageVisits(current.metrics.PopularPages||[]),'회',path=>pageLabels[path]||path);
    if(direction){
      const signals=[];
      if(source&&Math.sign(source.delta)===direction)signals.push(sourceLabel(source.name)+' 유입은 '+value(Math.abs(source.delta),'세션'));
      if(page&&Math.sign(page.delta)===direction)signals.push((pageLabels[page.name]||page.name)+' 방문은 '+value(Math.abs(page.delta),'회'));
      summary.append(el('p',signals.length?signals.join(', ')+(direction>0?' 늘었습니다.':' 줄었습니다.'):
        '비교 가능한 유입 출처와 페이지에서는 방문자와 같은 방향의 변화가 확인되지 않았습니다.'));
    }
    const windowText=item=>stamp(item.window_start)+' ~ '+stamp(item.window_end);
    box.append(evidence,el('p','비교 '+windowText(baseline)+' / 이번 '+windowText(current)+' (한국시간)','cr-caption cr-window-note'));
  }
  function returningComparison(current,prior,label){
    const box=$('clarity-returning');
    box.replaceChildren();
    function available(entry){
      return entry?.status==='ok'&&valid(entry.outside_returning);
    }
    function missing(entry){
      if(entry?.status==='partial')return '점검 여부가 확인된 세션 '+value(entry.classified)+' / '+value(entry.total)+'개';
      return entry?'점검 분류 집계를 확인할 수 없습니다.':'점검 분류 기록이 없습니다.';
    }
    if(!available(current)){
      box.append(el('p','이번 구간 · '+missing(current),'cr-caption'));
      return;
    }
    const count=value(current.outside_returning,'세션');
    const both=available(prior);
    box.append(el('strong',both?label+' 대비 '+changeText(prior.outside_returning,current.outside_returning,'세션'):'이번 구간 '+count));
    if(both)box.append(el('p',label+' '+value(prior.outside_returning,'세션')+' → 이번 '+count,'cr-caption'));
    else box.append(el('p',label+' · '+missing(prior),'cr-caption'));
    box.append(el('p','이번 재방문 '+value(current.returning,'세션')+' 중 내부 점검 재방문 '+value(current.inspection_returning,'세션')+' 제외 · 전체 내부 점검 '+value(current.inspection,'세션'),'cr-caption'));
  }
  function history(){
    const data=dailyRows(payload.history,Number($('clarity-history-range').value));
    rows('clarity-history',data.map(item=>[item.day,value(item.sessions),value(item.incheon),value(item.anyang),value(item.consultation),value(item.intake)]));
    const box=$('clarity-chart');box.replaceChildren();if(!data.length)return;
    const ns='http://www.w3.org/2000/svg',svg=doc.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 760 180');svg.setAttribute('role','img');svg.setAttribute('aria-label','관측일별 최근 24시간 Clarity 세션 추이. 아래 표에 같은 수치가 있습니다.');
    const shape=(tag,attrs,text)=>{const n=doc.createElementNS(ns,tag);for(const [k,v]of Object.entries(attrs))n.setAttribute(k,v);if(text)n.textContent=text;svg.append(n);return n;};
    const max=Math.max(1,...data.filter(x=>valid(x.sessions)).map(x=>x.sessions)),x=i=>48+(data.length===1?330:i*660/(data.length-1)),y=n=>132-n/max*106;
    shape('line',{x1:48,y1:132,x2:718,y2:132,class:'cr-axis'});shape('text',{x:8,y:30},value(max));shape('text',{x:8,y:136},'0');
    let segment=[];const flush=()=>{if(segment.length>1)shape('polyline',{points:segment.join(' '),class:'cr-line'});segment=[];};
    data.forEach((item,i)=>{if(!valid(item.sessions)){flush();return;}segment.push(x(i)+','+y(item.sessions));const circle=shape('circle',{cx:x(i),cy:y(item.sessions),r:4});const title=doc.createElementNS(ns,'title');title.textContent=item.day+' · '+value(item.sessions,' 세션');circle.append(title);});flush();
    shape('text',{x:48,y:160},data[0].day);if(data.length>1)shape('text',{x:718,y:160,'text-anchor':'end'},data[data.length-1].day);box.append(svg);
  }
  function render(){
    const latest=payload.latest,sync=payload.sync,status=$('clarity-status');
    $('clarity-content').hidden=!latest;
    if(!latest){status.dataset.status=sync.error?'error':'warning';status.textContent=sync.error||(!sync.configured?'Clarity 연결 설정을 확인해 주세요.':'첫 분석 결과를 수집 중입니다. 잠시 후 저장 결과를 새로고침해 주세요.');$('clarity-window').textContent='';return;}
    status.dataset.status=sync.error||sync.stale?'warning':'success';
    const partial=sync.error&&!sync.stale&&Date.parse(sync.last_attempt)===Date.parse(latest.collected);
    const headline=sync.error?(partial?'일부 결과 저장 · ':'이전 저장 결과 · ')+sync.error
      :sync.stale?'이전 저장 결과 · 갱신이 지연되고 있습니다.':'분석 결과 저장 완료';
    status.textContent=headline+' · '+stamp(latest.collected);
    $('clarity-window').textContent='조회 구간 '+stamp(latest.window_start)+' ~ '+stamp(latest.window_end)+' (한국시간 · 최근 24시간)';
    const cards=[['Clarity 세션',metric('Traffic','totalSessionCount'),'개','Clarity 방문 통계 기준'],['방문자',metric('Traffic','distinctUserCount'),'명','Clarity에서 구분한 방문자'],['평균 스크롤 깊이',metric('ScrollDepth','averageScrollDepth'),'%','페이지 아래까지 본 정도'],['활성시간',metric('EngagementTime','activeTime'),'초','Clarity 활성시간 지표']];
    $('clarity-metrics').replaceChildren(...cards.map(([label,n,suffix,note])=>{const article=el('article',undefined,'cr-metric');article.append(el('span',label),el('strong',value(n,suffix)),el('small',note));return article;}));
    $('clarity-insights').replaceChildren(...payload.insights.map(text=>el('li',text)));
    $('clarity-event-base').textContent='봇 제외 방문 '+value(latest.event_sessions.all_non_bot,' 세션')+' · 여러 번 클릭해도 같은 세션은 한 번 집계';
    rows('clarity-events',Object.entries(eventLabels).map(([key,label])=>[label,value(latest.event_sessions[key],' 세션')]));
    $('clarity-event-errors').textContent=Object.values(latest.event_errors).length?'일부 이벤트가 미조회 상태입니다. 이전 관측 기록과 Clarity 상세를 확인하세요.':'';
    rows('clarity-intake',[['전화·방문 상담신청',value(latest.intake.visit,'건')],['무료체험',value(latest.intake.trial,'건')],['비용 문의',value(latest.intake.pricing,'건')],['전체 접수',value(latest.intake.total,'건')]]);
    $('clarity-intake-branches').textContent=latest.intake.status==='ok'?'상담신청 지점 · 인천 '+value(latest.intake.incheon,'건')+' / 안양 '+value(latest.intake.anyang,'건'):'실제 접수 집계를 불러오지 못했습니다.';
    rows('clarity-pages',pageVisits(latest.metrics.PopularPages||[]).map(([path,n])=>{const a=el('a',pageLabels[path]||path);a.href='https://www.thevida.co.kr'+path;a.target='_blank';a.rel='noopener noreferrer';return[a,value(n)];}));
    distribution('clarity-devices',latest.metrics.Device||[],{Mobile:'모바일',PC:'PC',Tablet:'태블릿',Other:'기타'});distribution('clarity-referrers',latest.metrics.ReferrerUrl||[],{Direct:'직접 방문'});
    rows('clarity-friction',[['DeadClickCount','반응 없는 클릭'],['RageClickCount','짧은 시간 반복 클릭'],['QuickbackClick','빠른 뒤로 가기'],['ExcessiveScroll','과도한 스크롤'],['ScriptErrorCount','스크립트 오류'],['ErrorClickCount','오류 클릭']].map(([key,label])=>[label,value(metric(key,'sessionsWithMetricPercentage'),'%')]));
    comparison();
    history();
  }
  async function load(){const btn=$('clarity-reload');btn.disabled=true;try{const response=await win.fetch('/api/clarity-report',{cache:'no-store'});if(!response.ok)throw Error(response.status===401?'로그인이 만료되었습니다. 페이지를 다시 열어 주세요.':'분석 결과 조회에 실패했습니다.');const data=await response.json();if(!data.sync||!Array.isArray(data.history)||!Array.isArray(data.insights))throw Error('분석 응답을 확인하지 못했습니다.');payload=data;render();}catch(error){$('clarity-status').dataset.status='error';$('clarity-status').textContent=payload?.latest?'이전 표시 결과 · '+error.message:error.message;}finally{btn.disabled=false;}}
  $('clarity-reload').addEventListener('click',load);$('clarity-history-range').addEventListener('change',()=>{if(payload)history();});
  $('clarity-compare-range').addEventListener('change',()=>{if(payload?.latest)comparison();});
  doc.querySelectorAll('.cr-scroll').forEach(node=>{node.tabIndex=0;node.setAttribute('role','region');node.setAttribute('aria-label',node.closest('section')?.querySelector('h2')?.textContent||'분석 표');});
  load();
}
return{dailyRows,pageVisits,referrerSessions,changes,changeText,value,mount};
});
