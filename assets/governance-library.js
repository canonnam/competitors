(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root.document)api.mount(root);})(typeof window==='undefined'?globalThis:window,function(){
 'use strict';
 const annualKinds=new Set(['safety','infection','budget']);
 const endpoint='/api/governance-library',branches={incheon:'인천점',anyang:'안양점'},roles={rules:'운영규정',minutes:'회의록',materials:'회의자료',resolution:'심의·의결 자료',safety:'안전관리계획서',infection:'감염병 지침',budget:'예산서·예산안'},kindRoles={rules:['rules'],committee:['minutes','materials','resolution'],safety:['safety'],infection:['infection'],budget:['budget']},kindLabels={rules:'운영규정',committee:'운영위원회',safety:'안전관리계획서',infection:'감염병 지침',budget:'예산서·예산안'};
 function latest(docs){const found=new Map();for(const d of docs){const key=[d.branch,d.kind,d.recordKey].join(':');if(!found.has(key)||found.get(key).revision<d.revision)found.set(key,d);}return [...found.values()];}
 function select(docs,branch,kind,year='all',search=''){const q=search.trim().toLowerCase();return latest(docs).filter(d=>d.branch===branch&&d.kind===kind&&(year==='all'||d.year===Number(year))&&(!q||[d.title,d.filename,d.note].join(' ').toLowerCase().includes(q))).sort((a,b)=>b.year-a.year||b.documentDate.localeCompare(a.documentDate)||b.createdAt.localeCompare(a.createdAt));}
 function reviewItems(review,kind,year='all'){return (review?.checks||[]).filter(c=>c.scope===kind&&(year==='all'||c.year===undefined||c.year===Number(year)));}
 function mount(win){
  const doc=win.document,$=id=>doc.getElementById(id),kind=doc.body.dataset.libraryKind,params=new URLSearchParams(win.location.search);
  let documents=[],reviews=[],busy=false,returnFocus=null,recordKey='';
  $('bp-branch').value=Object.hasOwn(branches,params.get('branch'))?params.get('branch'):'incheon';
  const node=(tag,cls,text)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
  const marked=(tag, cls, text, date)=>win.NewsBadge.appendToday(node(tag,cls,text), date);
  const status=(id,text,tone='')=>{const n=$(id);n.textContent=text;n.hidden=!text;if(tone)n.dataset.status=tone;else delete n.dataset.status;};
  $('gl-role').replaceChildren(...Object.entries(roles).filter(([k])=>kindRoles[kind].includes(k)).map(([k,v])=>new Option(v,k)));
  function years(requested=$('bp-year').value){const ys=[...new Set(latest(documents).filter(d=>d.branch===$('bp-branch').value&&d.kind===kind).map(d=>d.year))].sort((a,b)=>b-a);$('bp-year').replaceChildren(new Option('전체 연도','all'),...ys.map(y=>new Option(y+'년',String(y))));if(ys.includes(Number(requested)))$('bp-year').value=requested;}
  function reviewView(){
   const block=$('gl-review');block.replaceChildren();const branch=$('bp-branch').value,year=$('bp-year').value;
   const r=annualKinds.has(kind)?null:reviews.find(x=>x.branch===branch);block.hidden=!r;if(!r)return;
   const evidence=(c)=>{const details=node('details','gl-evidence');details.append(node('summary','','금액·근거 보기'),node('p','',c.detail));
    const refs=(c.documentIds||[]).map(id=>documents.find(d=>d.id===id&&d.branch===branch)).filter(Boolean);
    if(refs.length){const links=node('div','bp-actions');for(const d of refs){const a=node('a','ui-button',d.title+' 원본');a.href=d.downloadUrl;a.download=d.filename;links.append(a);}details.append(links);}return details;};
   if(kind==='rules'){
    const checks=reviewItems(r,kind,year);
    if(!checks.length){block.hidden=true;return;}
    const pending=checks.filter(c=>c.status==='review');
    block.append(marked('h2','','운영규정 확인 필요 '+pending.length+'건',r.sectionUpdatedAt?.rules));
    for(const c of [...pending,...checks.filter(c=>c.status==='matched')]){
     const details=node('details','');
     const summary=marked('summary','',(c.status==='review'?'확인 필요 · ':'대조됨 · ')+c.title,c.updatedAt);
     summary.dataset.status=c.status;
     details.append(summary,node('p','',c.detail));
     block.append(details);
    }
    if(r.sectionUpdatedAt?.rules){
     const stamp=new Date(r.sectionUpdatedAt.rules).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'});
     block.append(node('p','bp-meta','운영규정 검토 '+stamp));
    }
    return;
   }else{
    const checks=reviewItems(r,kind,year),pending=checks.filter(c=>c.status==='review'),matched=checks.filter(c=>c.status==='matched');
    block.append(marked('h2','','확인할 사항 '+pending.length+'건',r.sectionUpdatedAt?.[kind]),node('p','bp-meta',branches[branch]+' · '+(year==='all'?'전체 연도':year+'년')+' · 연도 공통 항목 포함'));if(year==='all')block.append(node('p','',r.summary));block.append(node('p','bp-meta',r.basis));
    if(pending.length){const list=node('ol','gl-review-list');for(const c of pending){const item=node('li','gl-review-item');item.append(marked('h3','',c.title,c.updatedAt),node('p','gl-action',c.action||c.detail));if(c.action)item.append(evidence(c));list.append(item);}block.append(list);}
    else block.append(node('p','','선택한 연도에 등록된 추가 확인 항목이 없습니다.'));
    if(matched.length){const done=node('details','gl-matched');done.append(node('summary','','대조된 항목 '+matched.length+'건'));for(const c of matched){const item=node('div','gl-review-item');item.append(marked('h3','',c.title,c.updatedAt),node('p','',c.action||c.detail));if(c.action)item.append(evidence(c));done.append(item);}block.append(done);}
    const flagged=select(documents,branch,kind,year,$('gl-search').value).filter(d=>d.needsReview);
    if(flagged.length){const group=node('details','gl-document-checks');group.append(node('summary','','원본별 확인 메모 '+flagged.length+'건'));const list=node('ul','gl-review-list');for(const d of flagged){const item=node('li','gl-review-item'),a=marked('a','',d.title,d.createdAt);a.href='#gl-doc-'+d.id;item.append(a,node('p','',d.note||'등록된 원본의 확인 필요 사유를 담당자에게 확인해주세요.'));list.append(item);}group.append(list);block.append(group);}
    const related=r.checks.filter(c=>c.scope==='plan');if(related.length){const group=node('details','');group.append(node('summary','','연관 사업계획 검토'));for(const c of related){group.append(marked('p','',c.title,c.updatedAt),node('p','bp-meta',c.detail));}block.append(group);}
   }
   const stamp=new Date(r.createdAt).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'});block.append(node('p','bp-meta','검토 등록 '+stamp+' · 버전 '+r.revision));
  }
  function fileView(d,historical=false){const block=node('div',historical?'bp-history-item':'');block.append(marked('p','bp-title',d.title,d.createdAt),node('p','bp-meta',roles[d.role]+' · '+(annualKinds.has(kind)?d.year+'년 · 작성·개정 ':'')+(d.documentDate||'문서 일자 미확인')+' · 버전 '+d.revision),node('p','bp-meta',d.filename+' · '+(d.size/1024/1024).toFixed(1)+' MB'));if(d.needsReview)block.append(node('p','gl-warning','내용 확인 필요'));if(d.note)block.append(node('p','bp-note',d.note));const actions=node('div','bp-actions'),a=node('a','ui-button','원본 다운로드');a.href=d.downloadUrl;a.download=d.filename;a.setAttribute('aria-label',branches[d.branch]+' '+d.title+' 버전 '+d.revision+' 원본 다운로드');actions.append(a);if(!historical){const button=node('button','ui-button','수정본 등록');button.type='button';button.addEventListener('click',()=>openForm(d));actions.append(button);}block.append(actions);return block;}
  function render(){reviewView();const branch=$('bp-branch').value,rows=select(documents,branch,kind,$('bp-year').value,$('gl-search').value).filter(d=>!$('gl-only-review')?.checked||d.needsReview);$('bp-summary').textContent=branches[branch]+' · '+rows.length+'건'+($('gl-only-review')?.checked?' · 확인 필요 자료':'');const list=$('bp-list');list.className='gl-records';list.replaceChildren();if(!rows.length){const e=node('section','bp-empty');e.append(node('h2','','표시할 자료가 없습니다.'),node('p','','지점·연도·검색어·확인 필요 필터를 확인하거나 보관할 원본을 등록해주세요.'));list.append(e);}for(const d of rows){const card=node('article','bp-year');card.id='gl-doc-'+d.id;card.append(fileView(d));const old=documents.filter(x=>x.branch===d.branch&&x.kind===d.kind&&x.recordKey===d.recordKey&&x.revision<d.revision).sort((a,b)=>b.revision-a.revision);if(old.length){const details=node('details','bp-history');details.append(node('summary','','이전 버전 '+old.length+'건'));old.forEach(x=>details.append(fileView(x,true)));card.append(details);}list.append(card);}const url=new URL(win.location.href);url.searchParams.set('branch',branch);if($('bp-year').value==='all')url.searchParams.delete('year');else url.searchParams.set('year',$('bp-year').value);win.history.replaceState(null,'',url);doc.querySelectorAll('nav[aria-label="평가 자료함"] a').forEach(a=>{const u=new URL(a.href);u.searchParams.set('branch',branch);a.href=u.href;});}
  function openForm(d=null){if(busy)return;returnFocus=doc.activeElement;$('bp-form').reset();recordKey=d?.recordKey||win.crypto.randomUUID();$('bp-form-branch').value=d?.branch||$('bp-branch').value;$('bp-form-branch').disabled=!!d;$('bp-form-year').value=d?.year||new Date().getFullYear();$('bp-form-year').disabled=!!d&&annualKinds.has(kind);$('gl-role').value=d?.role||kindRoles[kind][0];$('gl-date').value=d?.documentDate||'';$('bp-form-title').value=d?.title||branches[$('bp-form-branch').value]+' '+kindLabels[kind];$('bp-form-note').value=d?.note||'';$('gl-needs-review').checked=!!d?.needsReview;$('bp-form').dataset.revision=d?.revision||0;$('bp-form-context').textContent=d?'기존 원본을 보관하고 새 버전으로 등록합니다.':annualKinds.has(kind)?'새 연도 자료는 자료 등록으로, 이미 있는 연도의 변경은 수정본 등록으로 보관합니다.':'새 원본을 등록합니다. 회의록이 없는 회의는 자료를 새로 작성하지 않습니다.';status('bp-form-message','');$('bp-dialog').showModal();}
  function close(){if(!busy){$('bp-dialog').close();returnFocus?.focus();}}
  $('bp-open').addEventListener('click',()=>openForm());$('bp-close').addEventListener('click',close);$('bp-cancel').addEventListener('click',close);$('bp-dialog').addEventListener('close',()=>returnFocus?.focus());$('bp-dialog').addEventListener('cancel',e=>{if(busy)e.preventDefault();});$('bp-dialog').addEventListener('click',e=>{if(e.target===$('bp-dialog')){const r=$('bp-dialog').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();}});
  $('bp-branch').addEventListener('change',()=>{years('all');render();});$('bp-year').addEventListener('change',render);$('gl-search').addEventListener('input',render);
  $('gl-only-review')?.addEventListener('change',render);
  $('bp-form').addEventListener('submit',async e=>{e.preventDefault();if(busy)return;const file=$('bp-form-file').files[0];if(!file||!file.size||file.size>64*1024*1024){status('bp-form-message','비어 있지 않은 64MB 이하 문서를 선택해주세요.','error');return;}const payload={branch:$('bp-form-branch').value,kind,recordKey:annualKinds.has(kind)?'annual-'+kind+'-'+$('bp-form-year').value:recordKey,year:Number($('bp-form-year').value),documentDate:$('gl-date').value.trim(),role:$('gl-role').value,title:$('bp-form-title').value,note:$('bp-form-note').value,needsReview:$('gl-needs-review').checked,expectedRevision:Number($('bp-form').dataset.revision),filename:file.name};busy=true;const controls=[...$('bp-dialog').querySelectorAll('button,input,select,textarea')],disabled=controls.map(n=>n.disabled);controls.forEach(n=>n.disabled=true);status('bp-form-message','원본을 등록하고 있습니다.');let saved=false;try{payload.contentBase64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(Error('파일을 읽지 못했습니다.'));reader.readAsDataURL(file);});const response=await win.fetch(endpoint,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});const body=await response.json();if(!response.ok)throw Error(body.error||'등록에 실패했습니다.');if(!body.duplicate)win.dispatchEvent(new win.Event('kb-feature-published'));documents=documents.filter(d=>d.id!==body.document.id).concat(body.document);$('bp-branch').value=payload.branch;years('all');$('gl-search').value='';render();status('bp-message',body.duplicate?'같은 원본이 이미 등록되어 있습니다.':'원본을 등록했습니다.','success');saved=true;}catch(error){status('bp-form-message',error.message,'error');}finally{busy=false;controls.forEach((n,i)=>n.disabled=disabled[i]);if(saved)close();}});
  async function load(){status('bp-message','자료를 불러오고 있습니다.');$('bp-retry').hidden=true;try{const response=await win.fetch(endpoint,{credentials:'same-origin',cache:'no-store'}),body=await response.json();if(!response.ok)throw Error(body.error||'자료를 불러오지 못했습니다.');documents=body.documents;reviews=body.reviews;years(params.get('year')||$('bp-year').value);params.delete('year');render();status('bp-message','');}catch(error){status('bp-message',error.message,'error');$('bp-retry').hidden=false;}}
  $('bp-retry').addEventListener('click',load);load();
 }
 return {latest,select,reviewItems,mount};
});
