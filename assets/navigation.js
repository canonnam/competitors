/* Shared feature directory and browser-local navigation preferences. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root.document && !root.FacilityViewer?.readOnly) api.mount(root);
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const categories = [
    {id:'operations', title:'운영·인사·회계'},
    {id:'evaluation', title:'평가 · 지도점검'},
    {id:'facility', title:'시설 인수·개설'},
    {id:'marketing', title:'홍보·상담·영업'},
    {id:'support', title:'정책·지원사업'},
    {id:'market', title:'시장·경쟁'},
    {id:'research', title:'자료·AI'}
  ];
  const features = [
    {id:'admin-reference', category:'operations', title:'행정업무 기준표·지침', description:'분야별 업무 기한과 준비서류, 지침 확인', keywords:'기관 운영관리 요양원 법령 평가지표 급여제공지침 소방 시설안전 승강기 인사 교육 보험 회계 운영규정 예산 감염관리'},
    {id:'bank-transactions', category:'operations', title:'운영비 거래내역 검증', description:'하나은행 월별 원본 엑셀과 계좌·기간·합계·잔액 검증', keywords:'운영비 은행 하나 공단부담금 입출금 거래내역 엑셀 다운로드 인천 안양 매월 1일 전월'},
    {id:'recipient-history', category:'operations', title:'수급자구분 변경이력', description:'월별 수급자 자격 변경·기간 갱신·확인 필요 내역', keywords:'롱텀 공단 수급자 구분 변경 자격 일반 감경 기초 의료 적용일 종료일 매월 1일 당월'},
    {id:'liability-insurance', category:'operations', title:'배상책임보험 관리', description:'전체 현원·가입 인원 비교와 증서·만료일 관리', keywords:'안양 인천 배상 책임 보험 현원 가입 증서 만료 갱신 매일'},
    {id:'payroll-insurance', category:'operations', title:'월별 급여·4대보험', description:'직원별 급여·보험료와 직책별 합계', keywords:'사회복지사 간호사 간호조무사 물리치료사 작업치료사 요양보호사 급여대장 인건비 사회보험 매월 10일'},
    {id:'severance', category:'operations', title:'퇴직금 관리', description:'급여 연동 산정·저장과 직인 포함 엑셀 내역서', keywords:'퇴직 퇴사 퇴직급 연차 통상임금 평균임금 산정내역서 정산'},
    {id:'support-projects', category:'support', title:'지원사업 준비·기록', description:'지원 조건·준비 현황·컨소시엄·예산 관리', keywords:'정부 과제 AX 실증밸리 공모 멀티모달'},
    {id:'website-requests', category:'marketing', title:'상담·무료체험 신청', description:'방문상담·무료체험 접수와 담당자 메모', keywords:'고객 문의 홈페이지 영업 리드'},
    {id:'payroll', category:'operations', title:'급여 계산·근로계약서', description:'근무조건별 급여 계산과 계약서 작성', keywords:'월급 인건비 직원 채용 인사 노무 PDF'},
    {id:'staff-eval', category:'operations', title:'종사자 평가', description:'요양보호사 지침 숙지·상황판단을 대화로 측정하고, 링크를 공유합니다. (테스트)', keywords:'요양보호사 지침 숙지 상황판단 평가 링크 대화 직원'},
    {id:'facility-acquisition', category:'facility', title:'요양원 인수·개설', description:'인수 점검·허가 절차·지정심사 제출서류', keywords:'시설 매입 인수 개설 허가 설치신고 지정심사 건물도면 소방 전기 가스 체크리스트 컨설팅 HWP'},
    {id:'facility-3d', category:'facility', title:'시설 3D 지도', description:'이미지·PDF 자동 구성·공간 이름 연결·다층 건물 보기', keywords:'3D 3차원 입체 공간 건물 지도 도면 평면도 층 생활실 침대 5층 건축 PDF OCR 자동 공간 이름 추가 삭제'},
    {id:'claim-check', category:'operations', title:'지점별 청구 점검', description:'급여 청구 여부와 처리상태 확인', keywords:'공단 장기근속장려금 접수 안양 인천'},
    {id:'erp-longterm-verification', category:'evaluation', title:'ERP와 롱텀보고 검증', description:'케어포·공단 기록 대조', keywords:'안양점 인천점 장기요양 점검 평가 입퇴소 외박 근무 기타자료 프로그램 월별 점검 현황 지적사항'},
    {id:'budget-library', category:'evaluation', title:'예산서', description:'세입·세출 예산안과 추경', keywords:'인천점 안양점 예산 예산서 예산안 추경 본예산 세입 세출 엑셀 XLSX 지점 연도별 차년도'},
    {id:'borrowing-status', category:'evaluation', title:'차입금 현황', description:'차입처별 원금·상환액·잔액', keywords:'차입 대출 금융기관차입금 기타차입금 원금상환 원금상환금 대여 상환 회계 자금흐름 개인차입 법인차입 금융차입 잔액 지점별 대조 근거'},
    {id:'business-plan-library', category:'evaluation', title:'사업계획서·사업평가서', description:'연도별 사업계획과 평가', keywords:'인천점 안양점 사업계획 사업평가 평가서 연간 계획서 HWP 한글 워드 문서 자료함 지점별 연간 원본 수정 이력 관리'},
    {id:'operating-regulations', category:'evaluation', title:'운영규정', description:'최신 규정과 개정 이력', keywords:'인천점 안양점 운영규정 회의록 개정 전출금 문서 자료함 지점별 최신'},
    {id:'infection-guidelines', category:'evaluation', title:'감염병 지침', description:'감염병별 대처 지침', keywords:'인천점 안양점 감염병 감염관리 코로나 독감 결핵 옴 노로바이러스 소독 지침 자료함 지점별 개정 이력'},
    {id:'safety-plan-library', category:'evaluation', title:'안전관리계획서', description:'연간 안전계획과 수정 이력', keywords:'인천점 안양점 안전관리 연간 소방 재난 점검 훈련 소독 계획서 지점별 안전관리계획'},
    {id:'operating-committee', category:'evaluation', title:'운영위원회', description:'지점별 운영위원회 회의록', keywords:'인천점 안양점 운영위원회 회의록 개정 전출금 문서 자료함 지점별 확인'},
    {id:'competitors', category:'market', title:'경쟁사 분석', description:'ERP·AI·디지털 돌봄 서비스 비교', keywords:'시장 기능 가격 운영 모델'},
    {id:'competitor-uiux', category:'market', title:'경쟁사 UIUX 분석', description:'엔젤·케어포·더비다 화면 비교와 실입력 사용성 테스트', keywords:'UIUX UX 사용성 화면비교 UXTEST 실입력 엔젤시스템 케어포 더비다 입소자 투약 본인부담금 메시지'},
    {id:'competitor-news', category:'market', title:'경쟁사 및 요양원 뉴스', description:'업계 소식과 사건·안전·정책 기사', keywords:'경쟁 뉴스 낙상 제도 사고'},
    {id:'agency-news', category:'support', title:'건보공단·복지부 뉴스·지원사업', description:'공공기관 소식과 지원사업 공고', keywords:'정부 정책 공모 장기요양 제도'},
    {id:'support-resources', category:'support', title:'후원·재능기부', description:'요양원에서 신청할 수 있는 재능기부·후원품·무료공연·체험', keywords:'재능기부 자원봉사 후원 후원품 물품 무료공연 문화프로그램 체험 기부 봉사 요양원'},
    {id:'ai-hub-data', category:'research', title:'AI 허브 활용데이터', description:'요양원 ERP와 연결할 데이터셋·활용안', keywords:'AI Hub 인공지능 연구 건강 간호'},
    {id:'naver-ads', category:'marketing', title:'네이버 광고분석', description:'월별 광고 추이와 소재별 성과', keywords:'마케팅 파워링크 플레이스 광고비 인천'},
    {id:'clarity-report', category:'marketing', title:'홈페이지 방문·상담 분석', description:'방문 흐름·전화 클릭·상담 완료와 개선 후보', keywords:'Clarity 클라리티 홈페이지 방문자 유입 스크롤 이벤트 보고서 인천 안양 전화 전환'},
    {id:'search-visibility', category:'marketing', title:'검색노출 현황', description:'네이버·ChatGPT·Gemini 검색노출 확인', keywords:'SEO AEO GEO 안양 인천 홍보'},
    {id:'reputation-watch', category:'marketing', title:'평판 점검', description:'공개 뉴스·검색의 부정적 언급 확인', keywords:'불만 리뷰 안양 인천'},
    {id:'operating-costs', category:'operations', title:'운영비 분석', description:'지점별 월별 수입·비용과 자금 흐름', keywords:'안양 인천 손익 매출 지출 회계'},
    {id:'nearby-facilities', category:'marketing', title:'주변 영업처 지도', description:'지점 주변 기관의 거리와 연락처', keywords:'안양 인천 요양병원 경로당 주야간보호 영업'},
    {id:'statistics', category:'research', title:'통계자료', description:'통계 문서와 표·그래프 책갈피', keywords:'입소 상담 돌봄 품질 직원 근무환경 연구'},
    {id:'trend', category:'research', title:'트렌드', description:'요양 트렌드에서 고른 시설 프로그램·홍보 아이디어', keywords:'트렌드 요양트렌드 시설아이디어 프로그램 행사 상장 가족소통'}
  ].map(item => ({...item, href:'/' + item.id + '.html'}));
  const key = 'vida-navigation-v1';
  const ids = new Set(features.map(item => item.id));
  const cleanIds = value => Array.isArray(value) ? [...new Set(value.filter(id => ids.has(id)))].slice(0, features.length) : [];
  const normalize = value => String(value).normalize('NFKC').toLocaleLowerCase().replace(/\s+/g, '');
  function matchFeatures(query = '', category = 'all', favorites = []) {
    const terms = String(query).trim().split(/\s+/).filter(Boolean).map(normalize);
    return features.filter(item => {
      const label = categories.find(group => group.id === item.category).title;
      return (category === 'all' || (category === 'favorites' ? favorites.includes(item.id) : category === item.category)) &&
        terms.every(term => normalize(['더비다요양원', item.title, item.description, item.keywords, label].join(' ')).includes(term));
    });
  }
  function createPreferences(storage) {
    let state = {favorites:[], view:'cards'};
    function read() {
      try {
        const saved = JSON.parse(storage.getItem(key));
        if (saved && typeof saved === 'object') {
          state = {favorites:cleanIds(saved.favorites), view:saved.view==='list'?'list':'cards'};
          if(saved.layoutVersion!==2||'recent' in saved)save();
        } else state = {favorites:[], view:'cards'};
      } catch { /* Keep usable in-memory preferences when storage is blocked. */ }
    }
    function save() { try { storage.setItem(key, JSON.stringify({...state,layoutVersion:2})); } catch { /* Device-local storage is optional. */ } }
    read();
    return {
      get:() => ({...state, favorites:[...state.favorites]}),
      reload:read,
      toggle(id) { if (!ids.has(id)) return; state.favorites = state.favorites.includes(id) ? state.favorites.filter(value => value !== id) : [...state.favorites,id]; save(); },
      move(id, delta) { const index=state.favorites.indexOf(id), next=index+delta; if (index<0 || next<0 || next>=state.favorites.length) return; [state.favorites[index],state.favorites[next]]=[state.favorites[next],state.favorites[index]]; save(); },
      view(value) { state.view=value==='list'?'list':'cards'; save(); }
    };
  }
  // Only existing query filters are eligible. The native control still owns the
  // value, allowed choices, disabled state, URL handling and request lifecycle.
  function branchOptions(win,main) {
    const ids=['ref-branch','bt-branch','bp-branch','verification-branch','ad-branch',
      'pi-branch','rh-branch','visibility-branch'];
    for(const id of ids){
      const select=main.querySelector('select#'+id);
      if(!select||select.closest('dialog,form')||select.options.length<2||select.options.length>3)continue;
      const doc=select.ownerDocument;
      const label=select.closest('label');
      const source=label||select;
      const group=doc.createElement('div');
      group.className='kb-branch-options';
      group.setAttribute('role','group');
      const caption=select.labels?.[0]?.firstChild?.textContent?.trim();
      group.setAttribute('aria-label',select.getAttribute('aria-label')||caption||'지점 선택');
      const options=Array.from(select.options);
      const controls=options.map(option=>{
        const choice=doc.createElement('button');
        choice.type='button';
        choice.textContent=option.label;
        choice.addEventListener('click',()=>{
          if(select.matches(':disabled')||option.disabled||option.selected)return;
          select.value=option.value;
          select.dispatchEvent(new win.Event('change',{bubbles:true}));
          sync();
        });
        group.append(choice);
        return choice;
      });
      function sync(){
        // Revert to the original filter if its permissions or choices change.
        const fallback=select.hidden||source.hidden||select.selectedIndex<0||
          select.options.length!==options.length||options.some((o,i)=>o!==select.options[i]||o.hidden);
        source.classList.toggle('kb-branch-original',!fallback);
        group.hidden=fallback;
        controls.forEach((choice,i)=>{
          choice.setAttribute('aria-pressed',String(options[i].selected));
          choice.disabled=select.matches(':disabled')||options[i].disabled;
        });
      }
      source.after(group);
      select.addEventListener('change',sync);
      // Existing upload flows can set select.value directly before closing.
      win.addEventListener('pageshow',sync);
      doc.addEventListener('close',sync,true);
      win.addEventListener('kb-feature-published',sync);
      const observer=new win.MutationObserver(sync);
      observer.observe(source,{attributes:true,attributeFilter:['disabled','hidden','selected'],childList:true,subtree:true});
      sync();
    }
  }
  // Pair each task with related screens. Never forward filters or identifiers.
  const workspaces = {
    ledger: ['bank-transactions','recipient-history','payroll-insurance','claim-check','erp-longterm-verification','operating-costs','borrowing-status'],
    studio: ['payroll','staff-eval','severance'],
    archive: ['admin-reference','budget-library','business-plan-library','operating-regulations','infection-guidelines','safety-plan-library','operating-committee'],
    place: ['facility-acquisition','facility-3d','nearby-facilities'],
    monitor: ['liability-insurance','website-requests','naver-ads','clarity-report','search-visibility','reputation-watch'],
    stream: ['support-projects','agency-news','support-resources','competitor-news','trend'],
    research: ['competitors','competitor-uiux','ai-hub-data','statistics']
  };
  function workspace(win,main,current){
    const doc=win.document;
    const kind=Object.keys(workspaces).find(key=>workspaces[key].includes(current.id));
    if(!kind)return;
    main.dataset.workspace=kind;
    main.dataset.page=current.id;
    const heading=main.querySelector('.kb-page-heading,.sp-heading,.kb-breadcrumb');
    if(!heading)return;
    const rail=doc.createElement('nav');
    rail.className='kb-task-rail';
    rail.setAttribute('aria-label','현재 업무 도구');
    const jump=doc.createElement('select');
    jump.setAttribute('aria-label','이 화면의 항목으로 이동');
    let sections=[];
    function refresh(){
      sections=[...main.querySelectorAll('h2,h3,table caption')].filter(node=>
        !node.closest('dialog,[hidden],.kb-page-heading,.kb-inspector,[aria-hidden=true]')&&
        node.getClientRects().length&&node.textContent.trim()).slice(0,80);
      jump.replaceChildren(new win.Option('화면 목차',''));
      sections.forEach((node,i)=>jump.add(new win.Option((i+1)+'. '+node.textContent.trim().replace(/\s+/g,' ').slice(0,52),String(i))));
      jump.hidden=sections.length<2;
    }
    jump.addEventListener('change',()=>{
      if(!jump.value)return;
      const node=sections[Number(jump.value)];
      jump.value='';
      if(!node?.isConnected)return;
      if(!node.hasAttribute('tabindex'))node.tabIndex=-1;
      node.focus({preventScroll:true});node.scrollIntoView({block:'center'});
    });
    const layout=doc.createElement('button');
    layout.type='button';layout.setAttribute('aria-pressed','false');
    layout.textContent=({ledger:'간격 좁히기',studio:'입력에 집중',archive:'간격 좁히기',place:'넓게 보기',monitor:'넓게 보기',stream:'목록 펼치기',research:'넓게 보기'})[kind];
    layout.addEventListener('click',()=>{
      const active=main.classList.toggle('kb-task-focus');
      layout.setAttribute('aria-pressed',String(active));
      win.dispatchEvent(new win.Event('resize'));
    });
    const related=doc.createElement('select');
    related.setAttribute('aria-label','관련 업무 열기');
    related.add(new win.Option('관련 업무',''));
    for(const item of features){
      if(item!==current&&(item.category===current.category||workspaces[kind].includes(item.id)))
        related.add(new win.Option(item.title,item.href));
    }
    related.onchange=()=>{const url=related.value;related.value='';if(url)win.location.assign(url);};
    rail.append(jump,layout,related);heading.after(rail);
    const year=main.querySelector('select#bp-year');
    if(year&&!year.closest('form,dialog')){
      const strip=doc.createElement('div');
      strip.className='kb-years';
      strip.setAttribute('role','group');strip.setAttribute('aria-label','자료 연도 바로 선택');
      const source=year.closest('label')||year;
      source.after(strip);
      function years(){
        const options=[...year.options],active=options.length>1&&options.length<=7&&year.selectedIndex>=0&&!source.hidden;
        strip.hidden=!active;
        source.classList.toggle('kb-year-source',active);
        strip.replaceChildren();
        if(active)for(const option of options){
          const choice=doc.createElement('button');
          choice.type='button';choice.textContent=option.label;
          choice.disabled=year.disabled||option.disabled;
          choice.setAttribute('aria-pressed',String(option.selected));
          choice.onclick=()=>{
            year.value=option.value;year.dispatchEvent(new win.Event('change',{bubbles:true}));
            strip.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
          };
          strip.append(choice);
        }
      }
      new win.MutationObserver(years).observe(year,{attributes:true,attributeFilter:['disabled','selected'],subtree:true,childList:true});
      year.addEventListener('change',years);win.addEventListener('pageshow',years);years();
    }
    let queued=false;
    const observer=new win.MutationObserver(changes=>{
      if(queued||!changes.some(c=>!rail.contains(c.target)&&
        (c.target.matches?.('h2,h3,caption')||[...c.addedNodes,...c.removedNodes].some(n=>n.matches?.('h2,h3,caption')||n.querySelector?.('h2,h3,caption')))))return;
      queued=true;win.setTimeout(()=>{queued=false;if(doc.activeElement!==jump)refresh();});
    });
    observer.observe(main,{childList:true,subtree:true});
    main.addEventListener('change',event=>{if(!rail.contains(event.target))win.setTimeout(refresh);});
    main.addEventListener('toggle',()=>win.setTimeout(refresh),true);
    refresh();
  }
  function mount(win) {
    const doc = win.document;
    if (doc.body.dataset.shared === 'true' || doc.getElementById('kb-navigation')) return;
    const main = doc.querySelector('body > main');
    const header = doc.querySelector('body > header');
    if (!main || !header) return;
    let storage;
    try { storage=win.localStorage; } catch { storage=null; }
    const preferences=createPreferences(storage);
    const home=doc.body.classList.contains('kb-homepage');
    const current=features.find(item=>item.href===win.location.pathname);
    const params=new URLSearchParams(win.location.search);
    const hasDashboard=home&&!!win.HomeDashboard;
    const defaultCategory=hasDashboard?'dashboard':'all';
    const allowedCategories=new Set(['all','favorites',...categories.map(item=>item.id),...(hasDashboard?['dashboard']:[])]);
    let category=allowedCategories.has(params.get('category'))?params.get('category'):params.get('q')?'all':defaultCategory;
    let query=home?(params.get('q')||''):'';
    if(query&&category==='dashboard')category='all';
    let editing=false;
    const el=(tag, className, text)=>{const node=doc.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=text;return node;};
    const button=(text,className)=>{const node=el('button',className,text);node.type='button';return node;};
    const link=(item,className)=>{const node=el('a',className,item.title);node.href=item.href;if(current?.id===item.id)node.setAttribute('aria-current','page');return node;};
    const icon=(id)=>{const mark=el('span','kb-menu-icon');const asset=id==='evaluation'?'recipient-history':id;mark.style.setProperty('--kb-icon','url("/assets/icons/line/'+asset+'.svg")');mark.setAttribute('aria-hidden','true');return mark;};
    const newsBadge=win.NewsBadge;
    let updatedAt={};
    function membersFor(id){
      if(id==='dashboard-news')return matchFeatures('뉴스');
      return id==='all'?features:id==='favorites'?features.filter(item=>preferences.get().favorites.includes(item.id)):features.filter(item=>item.category===id||item.id===id);
    }
    function newMark(id){
      const mark=el('span','news-new-mark kb-new-mark','N');
      mark.dataset.kbUpdated=id;
      mark.setAttribute('role','img');
      if(newsBadge){
        mark.title=newsBadge.todayLabel;
        mark.setAttribute('aria-label',newsBadge.todayLabel);
      }
      mark.hidden=true;
      return mark;
    }
    function markFeatureLinks(anchors) {
      const now = Date.now();
      for (const anchor of anchors) {
        const item = features.find(feature => feature.href === anchor.pathname);
        const id = item?.id || (anchor.dataset.dashKey === 'metric-news' ? 'dashboard-news' : null);
        if (!id || anchor.querySelector('[data-kb-updated]')) continue;
        const title = anchor.querySelector(':scope > span:first-child, :scope > strong:first-child') || anchor;
        const mark = newMark(id);
        mark.hidden = !membersFor(id).some(member => newsBadge?.isToday(updatedAt[member.id], now));
        title.append(' ', mark);
      }
    }
    function syncNewsMarkers(){
      const now=Date.now();
      const active=new Set(features.filter(item=>newsBadge?.isToday(updatedAt[item.id],now)).map(item=>item.id));
      const updatedToday=id=>membersFor(id).some(item=>active.has(item.id));
      doc.querySelectorAll('[data-kb-updated]').forEach(mark=>{
        mark.hidden=!updatedToday(mark.dataset.kbUpdated);
      });
      dialogFilters.querySelectorAll('option').forEach(option=>{
        const group=[{id:'all',title:'전체 업무'},{id:'favorites',title:'즐겨찾기'},...categories].find(item=>item.id===option.value);
        option.textContent=group.title+(updatedToday(group.id)?' · N':'');
      });
    }
    doc.body.classList.add('kb-navigable');
    main.id ||= 'kb-main-content';
    const skip=el('a','kb-skip','본문으로 건너뛰기');skip.href='#'+main.id;doc.body.prepend(skip);
    const sidebar=el('aside','kb-sidebar');sidebar.id='kb-navigation';sidebar.setAttribute('aria-label','업무별 메뉴');header.after(sidebar);
    if(typeof win.ResizeObserver==='function') {
      const observer=new win.ResizeObserver(()=>doc.body.style.setProperty('--kb-header-height',header.getBoundingClientRect().height+'px'));
      observer.observe(header);
    }
    const homeLink=el('a','kb-sidebar-home','대시보드');homeLink.href='/';if(!home){
      const allLink=el('a','kb-sidebar-home','전체 기능');
      allLink.href='/?category=all';
      sidebar.append(homeLink,allLink);
    }
    const nav=el('nav','kb-feature-nav');nav.setAttribute('aria-label','업무별 기능');sidebar.append(nav);
    const status=el('p','kb-sr-only');status.setAttribute('role','status');doc.body.append(status);

    // A native modal provides focus trapping, Escape and focus restoration on all pages.
    const dialog=el('dialog','kb-feature-dialog');dialog.id='kb-feature-dialog';dialog.setAttribute('aria-labelledby','kb-feature-dialog-title');
    const dialogHead=el('div','kb-feature-dialog-head');const dialogTitle=el('h2','', '기능 찾기');dialogTitle.id='kb-feature-dialog-title';
    const close=button('닫기','kb-control');close.addEventListener('click',()=>dialog.close());dialogHead.append(dialogTitle,close);
    const dialogSearch=el('input','kb-search-input');dialogSearch.type='search';dialogSearch.placeholder='급여, 손익, 네이버…';dialogSearch.setAttribute('aria-label','전체 기능 검색');
    const dialogFilters=el('select','kb-category-select');dialogFilters.setAttribute('aria-label','검색할 업무');
    [{id:'all',title:'전체 업무'},{id:'favorites',title:'즐겨찾기'},...categories].forEach(item=>{const option=el('option','',item.title);option.value=item.id;dialogFilters.append(option);});
    const dialogCount=el('p','kb-search-count');dialogCount.setAttribute('role','status');
    const dialogResults=el('div','kb-dialog-results');dialog.append(dialogHead,dialogSearch,dialogFilters,dialogCount,dialogResults);doc.body.append(dialog);
    function renderDialog() {
      const matches=matchFeatures(dialogSearch.value,dialogFilters.value,preferences.get().favorites);
      dialogCount.textContent=matches.length+'개 기능';dialogResults.replaceChildren();
      matches.forEach(item=>{const row=link(item,'kb-dialog-result');row.replaceChildren(el('span','kb-dialog-copy'));const copy=row.lastChild;copy.append(el('span','kb-dialog-name',item.title),el('span','kb-dialog-description',item.description));row.append(newMark(item.id));dialogResults.append(row);});
      if(!matches.length)dialogResults.append(el('p','kb-empty','검색 결과가 없습니다. 다른 검색어나 업무를 선택해 주세요.'));
      syncNewsMarkers();
    }
    function openDialog() {if(dialog.open)return;dialogSearch.value='';dialogFilters.value='all';renderDialog();dialog.showModal();dialogSearch.focus();}
    dialogSearch.addEventListener('input',renderDialog);dialogFilters.addEventListener('change',renderDialog);
    dialogSearch.addEventListener('keydown',event=>{if(event.key==='Enter'){const first=dialogResults.querySelector('a');if(first){event.preventDefault();first.click();}}if(event.key==='ArrowDown'){event.preventDefault();dialogResults.querySelector('a')?.focus();}});
    dialog.addEventListener('click',event=>{if(event.target===dialog){const rect=dialog.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)dialog.close();}});
    doc.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'&&!doc.querySelector('dialog[open], .modal.open')){event.preventDefault();openDialog();}});

    const groupTitles=new Map(), shortcutStates=new Map();
    let homeTools, searchLabel, homeSearch, mobileMenu, mobileSummary, mobileNav, favoritesSection, favoriteRows, editButton, resultCount, resultTitle, empty, grid, toolbar, dashboard;
    const cards=new Map();
    if(home) {
      grid=main.querySelector('.grid');
      homeTools=el('section','kb-home-tools');homeTools.setAttribute('aria-label','기능 탐색');
      searchLabel=el('label','kb-search-label kb-sr-only','기능 검색');searchLabel.htmlFor='kb-home-search';
      homeSearch=el('input','kb-search-input');homeSearch.id='kb-home-search';homeSearch.type='search';homeSearch.placeholder='기능 검색';homeSearch.value=query;
      mobileMenu=el('details','kb-mobile-menu');mobileSummary=el('summary');mobileNav=el('nav','kb-mobile-categories');mobileNav.setAttribute('aria-label','모바일 업무별 기능');mobileMenu.append(mobileSummary,mobileNav);
      homeTools.append(searchLabel,homeSearch,mobileMenu);
      favoritesSection=el('section','kb-shortcut-section');favoritesSection.setAttribute('aria-label','저장한 기능');
      const favoriteHead=el('div','kb-section-head');
      editButton=button('순서 편집','kb-text-button');editButton.setAttribute('aria-pressed','false');editButton.addEventListener('click',()=>{editing=!editing;render();});favoriteHead.append(el('h2','','즐겨찾기'),editButton);
      favoriteRows=el('div','kb-shortcuts');favoritesSection.append(favoriteHead,favoriteRows);
      toolbar=el('div','kb-results-toolbar');const heading=el('h1');resultTitle=el('span');resultCount=el('span','kb-result-count');resultCount.setAttribute('role','status');heading.append(resultTitle,resultCount);
      const views=el('div','kb-view-controls');views.setAttribute('aria-label','표시 방식');['cards','list'].forEach(view=>{const control=button(view==='cards'?'카드':'목록','kb-control');control.dataset.kbView=view;control.addEventListener('click',()=>{preferences.view(view);render();});views.append(control);});toolbar.append(heading,views);
      homeTools.prepend(toolbar);
      grid.before(homeTools,favoritesSection);
      if(hasDashboard){
        dashboard=win.HomeDashboard.mount(win,el('section'),markFeatureLinks);homeTools.after(dashboard);
      }
      empty=el('div','kb-empty');empty.hidden=true;const emptyText=el('p','', '검색 결과가 없습니다. 검색어나 선택한 업무를 확인해 주세요.');
      const reset=button('전체 기능 보기','kb-control');reset.addEventListener('click',()=>{category='all';query='';homeSearch.value='';updateHomeURL();render();homeSearch.focus();});empty.append(emptyText,reset);grid.after(empty);
      grid.querySelectorAll(':scope > article').forEach(card=>{
        const item=features.find(feature=>card.querySelector('a[href="'+feature.href+'"]'));
        if(!item)return;cards.set(item.id,card);card.classList.add('kb-feature-card');card.dataset.kbFeature=item.id;
        const heading=card.querySelector('h2'),titleLink=link(item,'kb-feature-title');titleLink.replaceChildren(el('span','kb-feature-name',item.title));heading.replaceChildren(icon(item.category),titleLink);
        const description=card.querySelector(':scope > p');if(description)description.textContent=item.description;
        const content=el('div','kb-card-content');content.append(heading);if(description)content.append(description);content.append(el('span','kb-card-category',categories.find(group=>group.id===item.category).title));
        const live=el('div','kb-card-status');live.hidden=true;
        // Move, never clone, live status nodes so existing collectors retain their IDs.
        [...card.children].forEach(node=>{
          if(node.classList.contains('icon')||node.tagName==='A')node.remove();
          else if(node.classList.contains('card-topline')){const badge=node.querySelector('.card-update-badge');if(badge)live.append(badge);node.remove();}
          else if(node.classList.contains('card-heading')){[...node.children].forEach(child=>live.append(child));node.remove();}
          else live.append(node);
        });
        heading.append(newMark(item.id));
        const pin=button('','kb-favorite-button');pin.append(icon('favorites'));pin.dataset.kbPin=item.id;pin.addEventListener('click',()=>{preferences.toggle(item.id);render();status.textContent=item.title+(preferences.get().favorites.includes(item.id)?' 즐겨찾기에 추가했습니다.':' 즐겨찾기에서 해제했습니다.');if(!card.hidden)pin.focus();else homeSearch.focus();});
        const summary=el('div','kb-card-summary');summary.setAttribute('role','status');
        const actions=el('div','kb-card-actions');actions.append(summary,pin);
        card.append(content,actions,live);
        function summarize(){
          const text=id=>doc.getElementById(id)?.textContent.trim().replace(/\s+/g,' ')||'';
          let value='';
          if(item.id==='claim-check')value=text('home-claim-status');
          else if(item.id==='erp-longterm-verification')value=text('home-erp-longterm-status');
          else if(item.id==='liability-insurance')value=text('home-liability-status');
          else if(item.id==='recipient-history')value=text('home-recipient-history-status');
          else if(item.id==='payroll-insurance')value='매월 10일 갱신';
          else if(item.id==='staff-eval')value=text('home-staff-eval-badge')||'테스트 · 요양보호사';
          else if(item.id==='competitor-news')value=text('home-news-update').includes('확인 중')?'뉴스 갱신 중':text('home-news-badge');
          else if(item.id==='agency-news')value=text('home-support-status').split(' · ')[0];
          else if(item.id==='naver-ads')value=text('home-keyword-status');
          else if(item.id==='search-visibility')value=/불가|실패|확인 필요/.test(text('home-visibility-status'))?'검색노출 확인 필요':text('home-visibility-next').replace(/\s*\(한국시간\)/,'');
          else if(item.id==='reputation-watch'){const state=text('home-reputation-status');value=/찾지 못했습니다/.test(state)?'부정적 언급 후보 없음':state;}
          else if(item.id==='trend'){const meta=text('home-trend-meta');value=meta==='최근 기사 확인 중'?'':meta;}
          else if(item.id==='support-resources'){const meta=text('home-support-resources-meta');value=meta==='최근 수집 확인 중'?'':meta;}
          summary.textContent=value;summary.title=value;summary.hidden=!value;
          summary.classList.toggle('is-warning',/필요|실패|지연|불가|불러오지 못/.test(value));
          const mirror=shortcutStates.get(item.id);
          if(mirror)syncShortcut(summary,mirror);
        }
        if(typeof win.MutationObserver==='function')new win.MutationObserver(summarize).observe(live,{subtree:true,childList:true,characterData:true});
        summarize();
      });
      // Keep the original, live articles in keyboard order within each group.
      categories.forEach(group=>{
        const heading=el('h3','kb-group-title',group.title);
        groupTitles.set(group.id,heading);
        grid.append(heading);
        cards.forEach((card,id)=>{
          if(features.find(item=>item.id===id).category===group.id)grid.append(card);
        });
      });
      homeSearch.addEventListener('input',()=>{query=homeSearch.value;if(category==='dashboard')category='all';updateHomeURL();render();});
    }
    function updateHomeURL() {
      const url=new URL(win.location.href);
      query?url.searchParams.set('q',query):url.searchParams.delete('q');
      category===defaultCategory?url.searchParams.delete('category'):url.searchParams.set('category',category);
      win.history.replaceState(null,'',url.pathname+url.search+url.hash);
    }
    function renderNav() {
      const focused=doc.activeElement?.dataset.kbCategory;
      nav.replaceChildren();
      if(home) {
        mobileNav.replaceChildren();
        [...(hasDashboard?[{id:'dashboard',title:'대시보드'}]:[]),{id:'all',title:'전체 기능'},{id:'favorites',title:'즐겨찾기'},...categories].forEach(group=>{
          [nav,mobileNav].forEach(target=>{
            const control=button('','kb-category-button');control.dataset.kbCategory=group.id;control.setAttribute('aria-pressed',String(category===group.id));
            control.append(icon(group.id==='dashboard'?'all':group.id),el('span','kb-category-label',group.title));
            if(group.id!=='dashboard')control.append(newMark(group.id),el('span','kb-category-count',String(matchFeatures('',group.id,preferences.get().favorites).length)));
            control.addEventListener('click',()=>{category=group.id;if(category==='dashboard'){query='';homeSearch.value='';}updateHomeURL();mobileMenu.open=false;render();if(target===mobileNav)mobileSummary.focus();});target.append(control);
          });
          if(category===group.id){mobileSummary.replaceChildren(icon(group.id==='dashboard'?'all':group.id),el('span','kb-category-label',group.title),newMark(group.id),el('span','kb-menu-chevron','⌄'));}
        });
        if(focused)nav.querySelector('[data-kb-category="'+focused+'"]')?.focus();
      } else {
        const pinned=preferences.get().favorites;
        const navLink=item=>{const anchor=link(item,'kb-nav-link');anchor.append(newMark(item.id));return anchor;};
        if(pinned.length){const group=el('div','kb-nav-group'),title=el('p');title.append(icon('favorites'),el('span','','즐겨찾기'),newMark('favorites'));group.append(title);pinned.forEach(id=>group.append(navLink(features.find(item=>item.id===id))));nav.append(group);}
        categories.forEach(category=>{const group=el('details','kb-nav-group');group.open=current?.category===category.id||(!current&&category.id==='operations');const summary=el('summary');summary.append(icon(category.id),el('span','kb-category-label',category.title),newMark(category.id));group.append(summary);features.filter(item=>item.category===category.id).forEach(item=>group.append(navLink(item)));nav.append(group);});
      }
    }
    function renderCards() {
      if(!home)return;
      const overview=category==='dashboard'&&!query;
      if(dashboard)dashboard.hidden=!overview;
      // 검색만 접고 모바일 카테고리 메뉴는 유지한다.
      searchLabel.hidden=overview;homeSearch.hidden=overview;
      homeTools.classList.toggle('kb-dashboard-tools',overview);
      grid.hidden=overview;toolbar.hidden=overview;
      if(overview){empty.hidden=true;return;}
      const saved=preferences.get();const matches=matchFeatures(query,category,saved.favorites);const matching=new Set(matches.map(item=>item.id));
      cards.forEach((card,id)=>{card.hidden=!matching.has(id);const pin=card.querySelector('[data-kb-pin]');const item=features.find(item=>item.id===id);const active=saved.favorites.includes(id);pin.setAttribute('aria-pressed',String(active));pin.setAttribute('aria-label',item.title+' 즐겨찾기 '+(active?'해제':'추가'));});
      groupTitles.forEach((heading,id)=>{
        const group=matches.filter(item=>item.category===id);
        heading.hidden=category!=='all'||!group.length;
      });
      grid.classList.toggle('kb-list-view',saved.view==='list');
      resultTitle.textContent=category==='all'?'전체 기능':category==='favorites'?'즐겨찾기':categories.find(group=>group.id===category).title;
      resultCount.textContent=matches.length+'개';empty.hidden=matches.length>0;
      doc.querySelectorAll('[data-kb-view]').forEach(control=>control.setAttribute('aria-pressed',String(control.dataset.kbView===saved.view)));
    }
    function syncShortcut(source,target){
      target.textContent=source.textContent;
      target.title=source.textContent;
      target.hidden=source.hidden;
      target.classList.toggle('is-warning',source.classList.contains('is-warning'));
    }
    function renderShortcuts() {
      if(!home)return;
      const saved=preferences.get();favoriteRows.replaceChildren();shortcutStates.clear();
      favoritesSection.hidden=!saved.favorites.length;
      editButton.hidden=saved.favorites.length<2;editButton.textContent=editing?'편집 완료':'순서 편집';editButton.setAttribute('aria-pressed',String(editing));
      saved.favorites.forEach((id,index)=>{const item=features.find(item=>item.id===id);const row=el('div','kb-shortcut');const shortcut=link(item,'kb-shortcut-link');
        const glyph=el('span','kb-shortcut-icon');
        glyph.append(icon(['budget-library','business-plan-library','infection-guidelines','operating-committee','operating-regulations','safety-plan-library','liability-insurance','payroll-insurance','severance'].includes(id)?id:item.category));
        const top=el('span','kb-shortcut-top');
        const arrow=el('span','','↗');arrow.setAttribute('aria-hidden','true');
        top.append(glyph,arrow);
        const label=el('span','kb-shortcut-title',item.title);
        label.append(newMark(id));
        shortcut.replaceChildren(top,label);
        const source=cards.get(id)?.querySelector('.kb-card-summary');
        if(source){
          const target=el('span','kb-card-summary');
          shortcutStates.set(id,target);
          syncShortcut(source,target);
          shortcut.append(target);
        }
        row.append(shortcut);
        if(editing){[-1,1].forEach(delta=>{const control=button(delta<0?'←':'→','kb-reorder');control.disabled=delta<0?index===0:index===saved.favorites.length-1;control.setAttribute('aria-label',item.title+(delta<0?' 앞으로 이동':' 뒤로 이동'));control.addEventListener('click',()=>{preferences.move(id,delta);render();editButton.focus();status.textContent=item.title+' 순서를 변경했습니다.';});row.append(control);});}favoriteRows.append(row);});
    }
    function render(){renderNav();renderCards();renderShortcuts();if(dialog.open)renderDialog();syncNewsMarkers();}
    win.addEventListener('storage',event=>{if(event.key===key||event.key===null){preferences.reload();render();}});
    win.addEventListener('pageshow',()=>{preferences.reload();render();});
    win.addEventListener('popstate',()=>{const next=new URLSearchParams(win.location.search);query=next.get('q')||'';category=allowedCategories.has(next.get('category'))?next.get('category'):query?'all':defaultCategory;if(query&&category==='dashboard')category='all';if(homeSearch)homeSearch.value=query;render();});
    render();
    // Reveal the home only after the category/search UI has transformed the
    // legacy card markup, preventing the old three-column grid from flashing.
    if(home) doc.body.classList.add('kb-navigation-ready');
    else {
      branchOptions(win,main);
      if(current){
        workspace(win,main,current);
        const script=doc.createElement('script');
        script.src='/assets/feature-workbenches.js';
        doc.head.append(script);
      }
    }
    markFeatureLinks(doc.querySelectorAll('[data-kb-feature-links] a[href]'));
    if(dashboard)markFeatureLinks(dashboard.querySelectorAll('.dash-panel-head > a[href], .dash-shortcut-grid > a[href]'));
    let loadingUpdates=false, refreshAfterSave=false;
    async function refreshUpdateMarks(){
      if(loadingUpdates||doc.hidden)return;
      loadingUpdates=true;
      try{
        const response=await win.fetch('/api/card-updates',{cache:'no-store',signal:win.AbortSignal.timeout(15000)});
        if(response.ok)updatedAt=(await response.json()).updatedAt||{};
      }catch(_){}
      finally{
        loadingUpdates=false;syncNewsMarkers();
        if(refreshAfterSave){refreshAfterSave=false;refreshUpdateMarks();}
      }
    }
    win.addEventListener('kb-feature-published',()=>{
      if(loadingUpdates)refreshAfterSave=true;
      else refreshUpdateMarks();
    });
    refreshUpdateMarks();win.setInterval(refreshUpdateMarks,300000);
    win.addEventListener('news-day-change',syncNewsMarkers);
    win.addEventListener('pageshow',refreshUpdateMarks);
    doc.addEventListener('visibilitychange',refreshUpdateMarks);
  }
  return {features,categories,matchFeatures,createPreferences,mount};
});
