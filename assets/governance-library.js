(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root.document)api.mount(root);})(typeof window==='undefined'?globalThis:window,function(){
 'use strict';
 const annualKinds=new Set(['safety','infection','budget']);
 const branches={incheon:'인천점',anyang:'안양점'},roles={borrowing:'잔액·상환이력',rules:'운영규정',minutes:'회의록',materials:'회의자료',resolution:'심의·의결 자료',safety:'안전관리계획서',infection:'감염병 지침',budget:'예산서·예산안'},kindRoles={rules:['rules'],committee:['minutes'],borrowing:['borrowing'],safety:['safety'],infection:['infection'],budget:['budget']},kindLabels={borrowing:'차입금 잔액·상환이력',rules:'운영규정',committee:'운영위원회 회의록',safety:'안전관리계획서',infection:'감염병 지침',budget:'예산서·예산안'};
 function latest(docs){const found=new Map();for(const d of docs){const key=[d.branch,d.kind,d.recordKey].join(':');if(!found.has(key)||found.get(key).revision<d.revision)found.set(key,d);}return [...found.values()];}
 function select(docs,branch,kind,year='all',search=''){const q=search.trim().toLowerCase();return latest(docs).filter(d=>d.branch===branch&&d.kind===kind&&(year==='all'||d.year===Number(year))&&(!q||[d.title,d.filename,d.note].join(' ').toLowerCase().includes(q))).sort((a,b)=>b.year-a.year||b.documentDate.localeCompare(a.documentDate)||b.createdAt.localeCompare(a.createdAt));}
 function reviewItems(review,kind,year='all'){return (review?.checks||[]).filter(c=>c.scope===kind&&(year==='all'||c.year===undefined||c.year===Number(year)));}
 // Keep dates, amounts and quoted source text intact. Shorten only familiar sentence endings.
 function reviewPoints(text=''){
  return text.split(/\r?\n|(?<=[가-힣)])\.(?=\s|$)|;\s+|[•▪]|\s+(?=[①-⑳])/u)
   .map(line=>line.trim().replace(/^[-*]\s+/,''))
   .filter(Boolean)
   .map(line=>line
    .replace(/해\s*주세요$/,'하기').replace(/하세요$/,'하기')
    .replace(/(?:했습니다|했다)$/,'했음').replace(/(?:합니다|한다)$/,'함')
    .replace(/(?:되었습니다|됐다)$/,'됐음').replace(/(?:됩니다|된다)$/,'됨')
    .replace(/(?:있습니다|있다)$/,'있음').replace(/(?:없습니다|없다)$/,'없음')
    .replace(/(?:않습니다|않는다)$/,'않음').replace(/않았다$/,'않았음')
    .replace(/(?:입니다|이다)$/,'임'));
 }
 function mount(win){
  const doc=win.document,$=id=>doc.getElementById(id),kind=doc.body.dataset.libraryKind,params=new URLSearchParams(win.location.search);
  const borrowing=kind==='borrowing';
  const endpoint=borrowing?'/api/governance-library/borrowing':'/api/governance-library';
  let documents=[],reviews=[],busy=false,returnFocus=null,recordKey='';
  $('bp-branch').value=Object.hasOwn(branches,params.get('branch'))?params.get('branch'):'incheon';
  const node=(tag,cls,text)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
  const marked=(tag, cls, text, date)=>win.NewsBadge.appendToday(node(tag,cls,text), date);
  const status=(id,text,tone='')=>{const n=$(id);n.textContent=text;n.hidden=!text;if(tone)n.dataset.status=tone;else delete n.dataset.status;};
  $('gl-role').replaceChildren(...Object.entries(roles).filter(([k])=>kindRoles[kind].includes(k)).map(([k,v])=>new Option(v,k)));
  function years(requested=$('bp-year')?.value){
   if(!$('bp-year'))return;
   const branch=$('bp-branch').value;
   const available=new Set(select(documents,branch,kind).map(d=>d.year));
   const review=reviews.find(r=>r.branch===branch);
   for(const c of reviewItems(review,kind)){
    if(c.year)available.add(c.year);
   }
   const sorted=[...available].sort((a,b)=>b-a);
   $('bp-year').replaceChildren(new Option('전체 연도','all'),...sorted.map(y=>new Option(y+'년',String(y))));
   if(available.has(Number(requested)))$('bp-year').value=requested;
  }
  function sourceLink(d,label){
   const link=node('a','ui-button',label);
   link.href=d.downloadUrl;
   link.download=d.filename;
   link.setAttribute('aria-label',branches[d.branch]+' '+d.title+' 버전 '+d.revision+' 원본 다운로드');
   return link;
  }
  function bulletGroup(parent,label,text){
   const points=reviewPoints(text);
   if(!points.length)return;
   const list=node('ul','gl-points');
   for(const point of points)list.append(node('li','',point));
   parent.append(node('h4','gl-list-label',label),list);
  }
  function checkView(check,sources){
   const item=node('div','gl-review-item');
   const state=node('span','gl-verdict',check.status==='review'?'확인 필요':'대조됨');
   state.dataset.status=check.status;
   item.append(state,marked('strong','',check.title,check.updatedAt));
   bulletGroup(item,'할 일',check.action);
   if(check.detail!==check.action)bulletGroup(item,check.action||check.status==='matched'?'대조 근거':'확인 내용',check.detail);
   const links=node('div','gl-sources');
   for(const id of check.documentIds||[]){
    const d=sources.get(id);
    if(d)links.append(sourceLink(d,d.title+' · 버전 '+d.revision));
   }
   if(links.childElementCount)item.append(node('h4','gl-list-label','근거 원본'),links);
   return item;
  }
  function reviewFooter(review,unlinked,sources,year,onlyReview){
   const block=$('gl-review');
   if(!block)return;
   block.replaceChildren();
   block.hidden=true;
   if(!review)return;
   const checks=unlinked.filter(c=>!onlyReview||c.status==='review');
   const related=kind==='committee'?reviewItems(review,'plan',year):[];
   if(kind==='rules'&&!reviewItems(review,kind,year).length)return;
   const panel=node('div','');
   const pending=checks.filter(c=>c.status==='review').length;
   const label=pending?'공통 확인 사항 '+pending+'건':checks.length?'공통 검토 '+checks.length+'건':'검토 기록';
   const trigger=marked('button','gl-review-trigger',label,review.sectionUpdatedAt?.[kind]);
   if(pending)trigger.classList.add('gl-pending');
   for(const c of checks)panel.append(checkView(c,sources));
   if(kind==='committee'){
    if(year==='all')bulletGroup(panel,'검토 요약',review.summary);
    bulletGroup(panel,'대조 기준',review.basis);
    if(related.length){
     const plans=node('details','bp-history');
     plans.append(node('summary','','연관 사업계획 검토'));
     for(const c of related)plans.append(checkView(c,sources));
     panel.append(plans);
    }
   }
   const date=kind==='rules'?review.sectionUpdatedAt?.rules:review.createdAt;
   if(date){
    const stamp=new Date(date).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'});
    panel.append(node('p','bp-meta',kind==='rules'?'운영규정 검토 '+stamp:'검토 등록 '+stamp+' · 버전 '+review.revision));
   }
   block.append(win.LibraryPopup.create(trigger,label,branches[review.branch]+' · '+(year==='all'?'전체 연도':year+'년'),panel));
   block.hidden=false;
  }
  function fileView(d,checks,sources,historical=false,archived=false){
   const block=node('div',historical?'bp-history-item':'bp-record');
   const pending=checks.filter(c=>c.status==='review');
   const meta=[roles[d.role]];
   if(annualKinds.has(kind))meta.push(d.year+'년');
   meta.push((annualKinds.has(kind)?'작성·개정 ':borrowing?'문서 기준일 ':'')+(d.documentDate||'문서 일자 미확인'),'버전 '+d.revision);
   block.append(marked(historical?'p':borrowing?'h4':'h2','bp-title',d.title,d.createdAt),node('p','bp-meta',meta.join(' · ')));
   const size=d.size>=1024*1024?(d.size/1024/1024).toFixed(1)+' MB':Math.max(1,Math.round(d.size/1024))+' KB';
   const fileMeta=node('p','bp-meta',d.filename+' · '+size);
   const actions=node('div',historical?'bp-actions':'bp-actions bp-card-actions');
   if(borrowing&&d.mime==='application/pdf'){
    const preview=node('a','ui-button','상환표 보기');
    preview.href=d.downloadUrl+'?view=inline';
    preview.target='_blank';
    preview.rel='noopener';
    preview.setAttribute('aria-label',d.title+' 버전 '+d.revision+' PDF 보기 (새 탭)');
    actions.append(preview);
   }
   actions.append(sourceLink(d,'원본 다운'));
   if(historical){
    if(d.needsReview){
     const badge=node('span','ui-status','확인 필요');
     badge.dataset.status='error';
     block.append(badge);
    }
    bulletGroup(block,'문서 메모',d.note||(d.needsReview?'담당자에게 확인 사유 문의':''));
    block.append(fileMeta,actions);
    return block;
   }
   if(!archived){
    const revise=node('button','ui-button','수정본 등록');
    revise.type='button';
    revise.addEventListener('click',()=>openForm(d));
    actions.append(revise);
   }
   if(d.needsReview||checks.length){
    const trigger=node('button','ui-button gl-review-trigger','대조 결과');
    trigger.id='gl-open-review-'+d.id;
    trigger.setAttribute('aria-label',d.title+' 대조 결과');
    const statusLine=node('label','gl-review-status');
    statusLine.htmlFor=trigger.id;
    if(d.needsReview||pending.length){
     const currentPending=pending.some(c=>c.documentIds.includes(d.id));
     const badge=node('span','ui-status',d.needsReview||currentPending?'확인 필요':'이전 버전 확인');
     badge.dataset.status='error';
     statusLine.append(badge,' ',pending.length?pending[0].title+(pending.length>1?' 외 '+(pending.length-1)+'건':''):'확인 메모');
    }else statusLine.textContent='대조됨 '+checks.length+'건';
    block.append(win.NewsBadge.appendToday(statusLine,...checks.map(c=>c.updatedAt)));
    const content=node('div','');
    for(const c of pending)content.append(checkView(c,sources));
    bulletGroup(content,'문서 메모',d.note||(d.needsReview?'담당자에게 확인 사유 문의':''));
    const matched=checks.filter(c=>c.status==='matched');
    let results=content;
    if(matched.length&&(d.needsReview||pending.length)){
     results=node('details','bp-history');
     results.append(node('summary','','대조된 항목 '+matched.length+'건'));
     content.append(results);
    }
    for(const c of matched)results.append(checkView(c,sources));
    content.append(fileMeta);
    actions.append(win.LibraryPopup.create(trigger,d.title,branches[d.branch]+' · '+meta.join(' · '),content));
   }else{
    const details=node('details','bp-details');
    details.append(node('summary','','자료 상세'));
    if(d.note)details.append(node('p','bp-note',d.note));
    details.append(fileMeta);
    block.append(details);
   }
   block.append(actions);
   return block;
  }
  function render(){
   const branch=$('bp-branch').value,year=$('bp-year')?.value||'all';
   const onlyReview=$('gl-only-review')?.checked;
   const review=annualKinds.has(kind)?null:reviews.find(r=>r.branch===branch);
   const sources=new Map(documents.filter(d=>d.branch===branch).map(d=>[d.id,d]));
   const records=select(documents,branch,kind,year);
   const byRecord=new Map(records.map(d=>[d.recordKey,[]]));
   const unlinked=[];
   for(const check of reviewItems(review,kind,year)){
    // Match the exact cited revision, then group by its record. Never infer a link from a title.
    const keys=new Set();
    for(const id of check.documentIds||[]){
     const source=sources.get(id);
     if(source?.kind===kind&&byRecord.has(source.recordKey))keys.add(source.recordKey);
    }
    if(!keys.size)unlinked.push(check);
    for(const key of keys)byRecord.get(key).push(check);
   }
   const query=$('gl-search')?.value.trim().toLowerCase()||'';
   const rows=records.filter(d=>{
    const checks=byRecord.get(d.recordKey);
    if(onlyReview&&!d.needsReview&&!checks.some(c=>c.status==='review'))return false;
    return !query||[d.title,d.filename,d.note,...checks.map(c=>c.title)].join(' ').toLowerCase().includes(query);
   });
   const isArchive=d=>kind==='committee'&&d.role!=='minutes';
   const archiveRows=rows.filter(isArchive);
   const count=rows.length-archiveRows.length;
   if($('bp-summary'))$('bp-summary').textContent=branches[branch]+' · '+(kind==='committee'?'회의록 ':'')+count+'건'+(onlyReview?' · 확인 필요 자료':'');
   const list=$('bp-list');
   list.className='gl-records';
   list.replaceChildren();
   const archive=$('gl-archive-list');
   if(archive){
    archive.replaceChildren();
    $('gl-archive').hidden=!archiveRows.length;
    $('gl-archive-count').textContent='기존 회의자료·의결자료 '+archiveRows.length+'건';
   }
   if(!count){
    const empty=node('section','bp-empty');
    empty.append(node('h2','',kind==='committee'?'표시할 회의록이 없습니다.':borrowing?'등록된 상환표가 없습니다.':'표시할 자료가 없습니다.'));
    if(!borrowing)empty.append(node('p','','지점·연도·검색 조건을 확인하거나 자료를 등록해 주세요.'));
    list.append(empty);
   }
   for(const d of rows){
    const card=node('article','bp-year');
    card.id='gl-doc-'+d.id;
    card.append(fileView(d,byRecord.get(d.recordKey),sources,false,isArchive(d)));
    const old=documents.filter(x=>x.branch===branch&&x.kind===kind&&x.recordKey===d.recordKey&&x.revision<d.revision).sort((a,b)=>b.revision-a.revision);
    if(old.length){
     const history=win.LibraryPopup.history(d.title,branches[d.branch]+' · '+d.year+'년',old.map(x=>fileView(x,[],sources,true)),d);
     card.querySelector('.bp-card-actions').append(history);
    }
    (isArchive(d)?archive:list).append(card);
   }
   reviewFooter(review,unlinked,sources,year,onlyReview);
   const url=new URL(win.location.href);
   url.searchParams.set('branch',branch);
   if(!borrowing){if(year==='all')url.searchParams.delete('year');else url.searchParams.set('year',year);}
   win.history.replaceState(null,'',url);
   for(const a of doc.querySelectorAll('nav[aria-label="평가 자료함"] a')){
    const u=new URL(a.href);
    u.searchParams.set('branch',branch);
    a.href=u.href;
   }
  }
  function openForm(d=null){if(busy)return;returnFocus=doc.activeElement;$('bp-form').reset();recordKey=d?.recordKey||win.crypto.randomUUID();$('bp-form-branch').value=d?.branch||$('bp-branch').value;$('bp-form-branch').disabled=!!d;$('bp-form-year').value=d?.year||new Date().getFullYear();$('bp-form-year').disabled=!!d&&annualKinds.has(kind);$('gl-role').value=d?.role||kindRoles[kind][0];$('gl-date').value=d?.documentDate||'';$('bp-form-title').value=d?.title||branches[$('bp-form-branch').value]+' '+kindLabels[kind];$('bp-form-note').value=d?.note||'';$('gl-needs-review').checked=!!d?.needsReview;$('bp-form').dataset.revision=d?.revision||0;$('bp-form-context').textContent=d?'기존 원본을 보관하고 새 버전으로 등록합니다.':annualKinds.has(kind)?'새 연도 자료는 자료 등록으로, 이미 있는 연도의 변경은 수정본 등록으로 보관합니다.':kind==='committee'?'실제 회의록 원본을 등록합니다.':'새 원본을 등록합니다.';status('bp-form-message','');$('bp-dialog').showModal();}
  function close(){if(!busy){$('bp-dialog').close();returnFocus?.focus();}}
  $('bp-open').addEventListener('click',()=>openForm());$('bp-close').addEventListener('click',close);$('bp-cancel').addEventListener('click',close);$('bp-dialog').addEventListener('close',()=>returnFocus?.focus());$('bp-dialog').addEventListener('cancel',e=>{if(busy)e.preventDefault();});$('bp-dialog').addEventListener('click',e=>{if(e.target===$('bp-dialog')){const r=$('bp-dialog').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();}});
  $('bp-branch').addEventListener('change',()=>{years('all');render();});$('bp-year')?.addEventListener('change',render);$('gl-search')?.addEventListener('input',render);
  $('gl-only-review')?.addEventListener('change',render);
  $('bp-form').addEventListener('submit',async e=>{e.preventDefault();if(busy)return;const file=$('bp-form-file').files[0];if(!file||!file.size||file.size>64*1024*1024){status('bp-form-message','비어 있지 않은 64MB 이하 문서를 선택해주세요.','error');return;}const payload={branch:$('bp-form-branch').value,kind,recordKey:annualKinds.has(kind)?'annual-'+kind+'-'+$('bp-form-year').value:recordKey,year:Number($('bp-form-year').value),documentDate:$('gl-date').value.trim(),role:$('gl-role').value,title:$('bp-form-title').value,note:$('bp-form-note').value,needsReview:$('gl-needs-review').checked,expectedRevision:Number($('bp-form').dataset.revision),filename:file.name};busy=true;const controls=[...$('bp-dialog').querySelectorAll('button,input,select,textarea')],disabled=controls.map(n=>n.disabled);controls.forEach(n=>n.disabled=true);status('bp-form-message','원본을 등록하고 있습니다.');let saved=false;try{payload.contentBase64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(Error('파일을 읽지 못했습니다.'));reader.readAsDataURL(file);});const response=await win.fetch(endpoint,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});const body=await response.json();if(!response.ok)throw Error(body.error||'등록에 실패했습니다.');if(!body.duplicate)win.dispatchEvent(new win.Event('kb-feature-published'));documents=documents.filter(d=>d.id!==body.document.id).concat(body.document);$('bp-branch').value=payload.branch;years('all');if($('gl-search'))$('gl-search').value='';render();status('bp-message',body.duplicate?'같은 원본이 이미 등록되어 있습니다.':'원본을 등록했습니다.','success');saved=true;}catch(error){status('bp-form-message',error.message,'error');}finally{busy=false;controls.forEach((n,i)=>n.disabled=disabled[i]);if(saved)close();}});
  async function load(){status('bp-message','자료를 불러오고 있습니다.');$('bp-retry').hidden=true;try{const response=await win.fetch(endpoint,{credentials:'same-origin',cache:'no-store'}),body=await response.json();if(!response.ok)throw Error(body.error||'자료를 불러오지 못했습니다.');documents=body.documents;reviews=body.reviews;years(params.get('year')||$('bp-year')?.value);params.delete('year');render();status('bp-message','');}catch(error){status('bp-message',error.message,'error');$('bp-retry').hidden=false;}}
  $('bp-retry').addEventListener('click',load);load();
 }
 return {latest,select,reviewItems,reviewPoints,mount};
});
