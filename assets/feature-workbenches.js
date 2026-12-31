/* Feature workbenches use only rendered, permitted records. No additional API calls. */
(() => {
  'use strict';
  const main=document.querySelector('body.kb-navigable > main[data-page]');
  const rail=main?.querySelector('.kb-task-rail');
  if(!rail||window.FacilityViewer?.readOnly||document.body.dataset.shared==='true')return;
  const page=main.dataset.page;
  const find=(selector,scope=main)=>scope.querySelector(selector);
  const all=(selector,scope=main)=>Array.from(scope.querySelectorAll(selector));
  const visible=node=>!!node?.isConnected&&!node.closest('dialog,[hidden],[inert],[aria-hidden=true],.kb-task-rail,.task-surface')&&node.getClientRects().length>0;
  const rows=selector=>all(selector).filter(visible);
  const node=(tag,name,value)=>{
    const el=document.createElement(tag);
    if(name)el.className=name;
    if(value!==undefined)el.textContent=value;
    return el;
  };
  const button=(label,action,name)=>{
    const el=node('button',name,label);el.type='button';el.addEventListener('click',action);return el;
  };
  const label=el=>(el?.innerText||el?.textContent||'').trim().replace(/\s+/g,' ');
  const target=selector=>rows(selector)[0];
  function go(el){
    if(!visible(el))return;
    if(el.matches('details'))el.open=true;
    if(!el.matches('button,input,select,textarea,summary,a[href],[tabindex]'))el.tabIndex=-1;
    el.focus({preventScroll:true});el.scrollIntoView({block:'center',inline:'nearest'});
  }
  const surface=node('div','task-surface');
  const area=node('div','task-controls');
  const dialog=node('dialog','task-reader');
  const top=node('header','task-reader-top'),title=node('h2'),content=node('div','task-reading'),foot=node('footer','task-reader-foot');
  title.id='task-reader-title';dialog.setAttribute('aria-labelledby',title.id);
  top.append(title,button('닫기',()=>dialog.close(),'task-close'));
  content.tabIndex=0;dialog.append(top,content,foot);
  // Remove snapshots on close. Recompute from the currently displayed branch on every open.
  let active=null;
  dialog.addEventListener('close',()=>{active=null;content.replaceChildren();foot.replaceChildren();});
  // Keep the first action close to the record, including in keyboard-only workflows.
  function fragments(el){
    const source=el;
    const actionTexts=new Set(all('button,.bp-actions a,.ui-button',source).filter(visible).map(label));
    const parts=(source.innerText||'').split(/\n+/).map(s=>s.trim()).filter(t=>t&&!actionTexts.has(t));
    return parts.length?parts:[source.getAttribute('aria-label')||label(source)||'본문에서 확인'];
  }
  function richCard(card,el){
    const put=(tag,cls,where)=>{
      const source=find(where,el);
      if(visible(source))card.append(node(tag,cls,label(source)));
    };
    if(el.matches('.li-branch')){
      put('strong','','.li-heading h2');put('p','read-status','.ui-status');
      const pair=node('div','read-pair');
      for(const entry of all('.li-counts > div',el).filter(visible)){
        pair.append(node('div','',label(entry)));
      }
      card.append(pair);
      if(!pair.children.length)put('p','read-number','.li-counts');
      put('p','read-delta','.li-compare strong');put('p','','.li-period');put('p','','.li-issues');
      put('p','read-caption','.li-compare small');return true;
    }
    if(el.matches('.kpi,.cr-metric')){
      put('strong','','.label');put('p','read-number','.value');
      const spark=find('.kb-spark',el);
      if(spark)card.append(spark.cloneNode(true));
      put('p','read-caption','.delta');
      return card.childElementCount>0;
    }
    if(el.matches('.bp-record,.bp-history-item')){
      put('strong','','.bp-title');put('p','read-date','.bp-meta');
      put('p','','.bp-note');put('p','read-status','.ui-status');
      return card.childElementCount>0;
    }
    if(el.matches('.bookmark-card')){
      put('small','read-status','.topic-tag');put('strong','','h3,h4');
      put('p','','.insight');put('p','read-note','.application');put('p','read-caption','.caveat');
      return card.childElementCount>1;
    }
    if(el.matches('.count')){
      card.append(node('strong','',el.firstChild.textContent),node('p','read-number',label(find('strong',el))+'건'));
      return true;
    }
    return false;
  }
  function shortName(item){
    if(item.cells)return Array.from(item.cells).slice(0,2).map(label).join(' · ').slice(0,35);
    const caption=find('.bp-title,h2,h3,h4,.label,.title,.date,.trend-title',item);
    return (caption&&visible(caption)?label(caption):fragments(item)[0]).slice(0,35);
  }
  function showCard(el,index){
    const card=node('article','task-entry');
    const table=el.closest('table');
    if(table&&el.cells){
      const headers=Array.from(table.tHead?.rows[table.tHead.rows.length-1]?.cells||[]);
      const dl=node('dl');
      for(const [i,cell] of Array.from(el.cells).entries()){
        if(!visible(cell))continue;
        const value=label(cell);
        if(!value)continue;
        dl.append(node('dt','',headers.length===el.cells.length?label(headers[i]):'항목 '+(i+1)),node('dd','',value));
      }
      card.append(dl);
    }else if(!richCard(card,el)){
      card.replaceChildren();
      const text=fragments(el);
      if(!text.length)text.push(el.getAttribute('aria-label')||'원래 화면에서 확인');
      text.forEach((line,i)=>card.append(node(i?'p':'strong','',line)));
    }
    card.prepend(node('small','task-index',String(index+1).padStart(2,'0')));
    card.append(button('본문에서 열기 ↗',()=>{dialog.close();go(el);},'task-source'));
    return card;
  }
  const readable=e=>!!label(e)&&!e.querySelector('input[type=password],textarea')&&(!e.cells||e.cells.length>1);
  function read(selector,name,compare=false){
    const items=rows(selector).filter(readable);
    if(!items.length)return;
    active={items};
    let pos=0,other=1;
    const paired=compare&&items.length>1;
    dialog.classList.toggle('is-comparison',paired);
    function draw(){
      if(!items.every(visible)){dialog.close();return;}
      title.textContent=name;
      const move=(by)=>{pos+=by;draw();content.focus();};
      foot.replaceChildren();
      if(paired){
        const choose=left=>{
          const select=node('select');
          select.setAttribute('aria-label',left?'왼쪽 비교 항목':'오른쪽 비교 항목');
          items.forEach((item,i)=>{
            const o=new Option((i+1)+' · '+shortName(item),i);
            o.selected=(left?pos:other)===i;o.disabled=(left?other:pos)===i;
            select.add(o);
          });
          select.onchange=()=>{if(left)pos=+select.value;else other=+select.value;draw();foot.querySelectorAll('select')[left?0:1].focus();};
          return select;
        };
        foot.append(choose(true),choose(false));
        content.replaceChildren(showCard(items[pos],pos),showCard(items[other],other));
      }else{
        const prev=button('← 이전',()=>move(-1)),next=button('다음 →',()=>move(1));
        prev.disabled=!pos;next.disabled=pos===items.length-1;
        foot.append(prev,node('span','',(pos+1)+' / '+items.length),next);
        content.replaceChildren(showCard(items[pos],pos));
      }
      content.scrollTop=0;
    }
    draw();dialog.showModal();
  }
  // The panel is supplemental. Keep all original actions and validation messages in place.
  let sync=[];
  function reader(name,selector,compare=false){
    const open=button(name+' ↗',()=>read(selector,name,compare),'task-open');
    open.setAttribute('aria-haspopup','dialog');
    area.append(open);
    sync.push(()=>{
      const candidates=rows(selector).filter(readable);
      open.hidden=!candidates.length;
      open.textContent=(compare&&candidates.length===1?name.replace('비교','상세').replace('대조','상세'):name)+' ↗';
    });
  }
  function anchors(entries,style=''){
    const group=node('div','task-route '+style);
    for(const [name,selector] of entries){
      const jump=button(name,()=>go(target(selector)));
      sync.push(()=>{jump.hidden=!target(selector);});
      group.append(jump);
    }
    area.append(group);
  }
  function deck(selector,style,caption){
    const group=node('div','task-deck '+style);area.append(group);
    let previous='';
    sync.push(()=>{
      const items=rows(selector),labels=items.map((item,i)=>caption(item,i));
      const key=JSON.stringify(labels);
      if(previous===key)return;
      previous=key;
      group.replaceChildren(...labels.map((name,i)=>{
        const control=button('',()=>go(rows(selector)[i]));
        control.append(node('b','',String(i+1).padStart(2,'0')),node('span','',name));
        return control;
      }));
    });
  }
  function fromHeading(item,i){
    return (label(find('h2,h3,h4,summary,strong',item))||label(item)||'항목 '+(i+1)).slice(0,36);
  }
  function toggle(name,klass,selector){
    const control=button(name,()=>{
      const on=main.classList.toggle(klass);
      control.setAttribute('aria-pressed',String(on));
      window.dispatchEvent(new Event('resize'));
    },'task-choice');
    control.setAttribute('aria-pressed','false');area.append(control);
    sync.push(()=>{control.hidden=!target(selector);});
  }
  function options(selector,limit=8){
    const group=node('div','task-route task-picks');
    area.append(group);let last='',bound=null;
    sync.push(()=>{
      const input=target(selector);
      const opts=Array.from(input?.options||[]).filter(o=>!o.hidden);
      const key=JSON.stringify([input?.disabled,input?.value,opts.map(o=>[o.label,o.value,o.disabled])]);
      if(last===key&&bound===input&&(!input||input.options[0]===group.firstOption))return;
      group.firstOption=input?.options[0];
      bound=input;
      last=key;group.replaceChildren();
      if(!input||opts.length<2||opts.length>limit)return;
      for(const o of opts){
        const pick=button(o.label,()=>{
          if(!input.isConnected||input.disabled||o.disabled||!o.isConnected)return;
          input.value=o.value;input.dispatchEvent(new Event('change',{bubbles:true}));
          if(page==='website-requests'&&input.form&&!input.form.querySelector('button:disabled'))input.form.requestSubmit();
          update();
          group.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
        });
        pick.disabled=input.disabled||o.disabled;
        pick.setAttribute('aria-pressed',String(o.selected));group.append(pick);
      }
    });
  }
  function fields(map){
    const group=node('div','task-route task-steps');area.append(group);
    for(const [name,id] of map){
      const step=button(name,()=>go(target(id)));
      sync.push(()=>{const el=target(id);step.hidden=!el;
        if(el)step.classList.toggle('has-value',!!el.value&&el.validity?.valid===true);});
      group.append(step);
    }
  }
  function timeline(selector){
    const group=node('div','task-route task-dates');area.append(group);let previous='';
    sync.push(()=>{
      const dates=new Map();
      for(const item of rows(selector)){
        const stamp=label(item).match(/\d{4}[-./]\s?\d{1,2}[-./]\s?\d{1,2}/)?.[0]||label(item).slice(0,10);
        if(stamp&&!dates.has(stamp))dates.set(stamp,item);
      }
      const key=Array.from(dates.keys()).join('|');
      if(previous===key)return;
      previous=key;
      group.replaceChildren(...Array.from(dates.keys()).map(stamp=>button(stamp,()=>go(rows(selector).find(el=>label(el).includes(stamp))))));
    });
  }
  function search(selector,terms){
    const group=node('div','task-route task-picks');area.append(group);
    for(const term of [...terms,'지우기']){
      const pick=button(term,()=>{
        const el=target(selector);if(!el||el.disabled)return;
        el.value=term==='지우기'?'':term;el.dispatchEvent(new Event('input',{bubbles:true}));el.focus();
      });
      group.append(pick);
    }
    sync.push(()=>group.hidden=!target(selector));
  }
  // Each screen follows its own source of truth. No copying state across pages.
  const tasks={
    'admin-reference'(){
      search('#ref-search',['소방','교육','보험']);
      anchors([['지침 원문','#ref-guides'],['업무별 기준','#ref-groups']]);
      reader('업무별 준비 자료','#ref-groups .ref-job');
    },
    'bank-transactions'(){
      anchors([['조회 월','#bt-month'],['입출금 합계','#bt-summary'],['검증 항목','#bt-checks'],['원장','#bt-table']],'receipt');
      reader('거래 두 건 대조','#bt-table tbody tr',true);
    },
    'recipient-history'(){
      options('#rh-view');
      reader('자격 변동 기록','#rh-table tbody tr');
    },
    'liability-insurance'(){
      anchors([['증서와 가입 기간','.li-period'],['현원 차이','.li-compare'],['확인할 항목','.li-issues']]);
      reader('지점별 증서 비교','.li-branch',true);
    },
    'payroll-insurance'(){
      anchors([['월별 총액','#pi-totals'],['직종별','#pi-groups'],['개인 검색','#pi-search'],['대사 결과','#pi-reconcile']],'ledger');
      reader('직종별 금액 대조','#pi-groups tbody tr',true);
    },
    severance(){
      fields([['입사일','#sv-hire'],['마지막 근무일','#sv-last'],['기준 임금','#sv-ordinary-daily'],['산정 내역','#sv-totals'],['보관함','#sv-history']]);
      reader('계산 근거','#sv-period,#sv-extra-summary,#sv-result-detail,#sv-warnings');
    },
    'support-projects'(){
      anchors([['과제 선택','#app .cards'],['진행률','#app .metrics'],['준비 항목','#app .task-list'],['예산안','#app .budget-inputs'],['활동 일지','#app .journal-form']],'milestones');
      reader('과제별 준비 현황','#app .cards > *,#app .task-list > *');
    },
    'website-requests'(){
      options('#filters select[name=kind]');
      anchors([['접수함','#request-board']]);
      reader('처리 단계별 건수','#counts .count',true);
    },
    payroll(){
      fields([['기관','#org-title'],['근로자','#employee-title'],['계약 기간','#term-title'],['근무표','#schedule-title'],['임금','#pay-title'],['지급 조건','#payment-title'],['예상 급여','#total']]);
      reader('급여 산정표','#pay-breakdown,#hour-breakdown,#formula-details');
    },
    'staff-eval'(){
      anchors([['응시 링크','#eval-create'],['대상자 찾기','#eval-filter'],['채점 결과','#eval-review'],['답변 기록','#eval-transcript'],['확정 점수','#eval-score']],'milestones');
      reader('문항별 검토','#eval-items tr');
    },
    'facility-acquisition'(){
      toggle('인수 항목 한 열로','task-handover','.facility-grid');
      reader('인수 항목 비교','.facility-card,.facility-file-group',true);
    },
    'facility-3d'(){
      anchors([['건물 선택','#project-select'],['층과 공간','#floor-list'],['공간 편집','#room-list'],['직원 배치','#staff-details'],['층 관리','.f3-floor-tools']],'plan');
      reader('선택 층 공간 목록','#room-list > *');
    },
    'claim-check'(){
      anchors([['청구월','#claim-month'],['마감 확인','#claim-deadline'],['청구 금액','.claim-amounts'],['인건비 비율','.claim-labor'],['확인 기준','.claim-rules']],'deadline');
      reader('두 지점 청구 내역','.claim-branch',true);
    },
    'erp-longterm-verification'(){
      options('#verification-type');
      reader('지점별 점검 범위','.verification-branch',true);
    },
    'budget-library'(){
      toggle('예산서 목록으로','task-budget','#bp-list .bp-year');
      reader('예산서 등록 내역 비교','#bp-list .bp-record',true);
    },
    'borrowing-status'(){
      anchors([['원금','#balance-branches'],['상환 자료','#borrowing-documents'],['지급처','#payee-section'],['신고','#filing-section'],['월별 흐름','#history']],'flow');
      reader('차입 기록 대조','#history tbody tr',true);
    },
    'business-plan-library'(){
      toggle('계획·평가 세로로','task-stack','#bp-list .bp-columns');
      reader('계획과 평가 등록 내역','#bp-list .bp-column',true);
    },
    'operating-regulations'(){
      timeline('#bp-list .bp-record > .bp-meta');
      anchors([['개정 검색','#gl-search'],['등록본','#bp-list'],['검토 근거','#gl-review']]);
      reader('개정 이력','#bp-list .bp-record,#bp-list .bp-history-item');
    },
    'infection-guidelines'(){
      search('#gl-search',['감염','격리','소독']);
      reader('대응 자료 읽기','#gl-review .gl-review-item,#bp-list .bp-record');
    },
    'safety-plan-library'(){
      search('#gl-search',['재난','대피','훈련']);
      reader('안전 계획 점검','#gl-review .gl-review-item,#bp-list .bp-record');
    },
    'operating-committee'(){
      anchors([['회의록','#bp-list'],['부속 자료','#gl-archive'],['검토 내역','#gl-review']],'minutes');
      reader('회의별 기록','#bp-list .bp-record');
    },
    competitors(){
      options('#institution-filter');
      toggle('서비스 한 줄씩','task-listing','#cards .card');
      reader('서비스 요약 비교','#cards .card',true);
    },
    'competitor-uiux'(){
      anchors([['핵심 지표','.uiux-kpis'],['화면 비교','#compare'],['사용성 검토','#uxtest'],['개선 순서','#roadmap']],'chapters');
      reader('분석 장별 읽기','.uiux-block');
    },
    'competitor-news'(){
      timeline('#news-timeline .date');
      reader('뉴스 이어 읽기','#news-timeline .item');
    },
    'agency-news'(){
      options('#support-preference-filter');
      reader('공고 조건 비교','.agency-item',true);
    },
    'support-resources'(){
      toggle('연락처 중심 목록','task-directory','.support-card');
      reader('지원처 연락 정보','.support-card',true);
    },
    'ai-hub-data'(){
      deck('.dataset','data',fromHeading);
      reader('데이터셋 비교','.dataset',true);
    },
    'naver-ads'(){
      options('#period');
      reader('광고 지표 나란히 보기','#kpis .kpi',true);
    },
    'clarity-report'(){
      anchors([['유입','#clarity-referrers'],['방문 페이지','#clarity-pages'],['행동','#clarity-events'],['불편 신호','#clarity-friction'],['문의','#clarity-intake'],['재방문','#clarity-returning']],'flow');
      reader('행동 지표 상세','.cr-metric');
    },
    'search-visibility'(){
      options('#visibility-filter');
      reader('검색어별 노출 비교','#visibility-keywords tr',true);
    },
    'reputation-watch'(){
      anchors([['선별 상태','#reputation-status'],['검토 대상','#reputation-list'],['수집처','#reputation-sources'],['근거 문서','#reputation-documents'],['점검 이력','#reputation-history']],'review');
      reader('원문 확인 전 검토','.reputation-finding');
    },
    'operating-costs'(){
      anchors([['월 선택','#month'],['손익','#summary-title'],['변동 원인','#drivers'],['비용 구성','#cost-detail'],['현금 흐름','#cash-bridge'],['원자료','#source-details']],'ledger');
      reader('지점별 손익 대조','#branches .branch-card',true);
    },
    'nearby-facilities'(){
      options('#radius');
      reader('주변 시설 두 곳 비교','#facility-list .facility-item',true);
    },
    statistics(){
      anchors([['주요 수치','#highlights'],['통계 검색','#statistics-search'],['주제','#topics'],['저장한 자료','#saved-only']],'shelf');
      reader('통계 해석 비교','.bookmark-card,.document-card',true);
    },
    trend(){
      toggle('기사 목록으로','task-byline','.trend-card');
      reader('주제별 흐름','.trend-card');
    }
  };
  if(!Object.hasOwn(tasks,page))return;
  document.body.dataset.task=page;
  const tools=node('details','task-settings');
  tools.append(node('summary','','화면 도구'));
  rail.before(surface);surface.append(area,tools);tools.append(rail);document.body.append(dialog);
  document.addEventListener('click',e=>{if(tools.open&&!tools.contains(e.target))tools.open=false;});
  tools.addEventListener('keydown',e=>{if(e.key==='Escape'){tools.open=false;tools.querySelector('summary').focus();}});
  rail.addEventListener('change',()=>{tools.open=false;});
  tasks[page]();
  let timer;
  function update(){
    if(dialog.open&&active&&active.items.some(el=>!visible(el)))dialog.close();
    for(const fn of sync)fn();
    area.hidden=!all('button',area).some(el=>!el.hidden&&(el.parentElement===area||!el.parentElement.hidden));
  }
  function schedule(){
    if(timer)return;
    timer=setTimeout(()=>{timer=0;update();},80);
  }
  const observer=new MutationObserver(changes=>{
    if(dialog.open&&active&&changes.some(c=>active.items.some(el=>!el.isConnected||el.contains(c.target))))dialog.close();
    if(changes.some(c=>!surface.contains(c.target)&&!rail.contains(c.target)&&
      !c.target.closest?.('#viewport,.f3-viewport,#map,.f3-status,dialog')))schedule();
  });
  observer.observe(main,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','disabled']});
  main.addEventListener('input',schedule);
  main.addEventListener('change',()=>{if(dialog.open)dialog.close();schedule();});
  main.addEventListener('toggle',schedule,true);
  window.addEventListener('pageshow',schedule);
  window.addEventListener('resize',schedule);
  update();
})();
