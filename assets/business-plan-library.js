(function(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root.document) api.mount(root);
})(typeof window === 'undefined' ? globalThis : window, function() {
  'use strict';
  const endpoint = '/api/business-plan-library';
  const branches = {incheon:'인천점', anyang:'안양점'};
  const kinds = {plan:'사업계획서', evaluation:'사업평가서'};
  function select(documents, branch, year='all') {
    return documents.filter(item=>item.branch===branch && (year==='all' || item.year===Number(year)))
      .sort((a,b)=>b.year-a.year || b.revision-a.revision);
  }
  function versions(documents, branch, year, kind) {
    return select(documents,branch,year).filter(item=>item.kind===kind);
  }
  function mount(win) {
    const doc=win.document, $=id=>doc.getElementById(id);
    let documents=[], busy=false, returnFocus=null;
    const params=new URLSearchParams(win.location.search);
    $('bp-branch').value=Object.hasOwn(branches,params.get('branch'))?params.get('branch'):'incheon';
    const node=(tag, className, text)=>{const n=doc.createElement(tag);if(className)n.className=className;if(text!==undefined)n.textContent=text;return n;};
    function status(target, text, tone='') {target.textContent=text;target.hidden=!text;target.className='ui-status';if(tone)target.dataset.status=tone;else delete target.dataset.status;}
    function updateURL() {
      const url=new URL(win.location.href);url.searchParams.set('branch',$('bp-branch').value);
      if($('bp-year').value==='all')url.searchParams.delete('year');else url.searchParams.set('year',$('bp-year').value);
      win.history.replaceState(null,'',url);
    }
    function renderYears(requested=$('bp-year').value) {
      const years=[...new Set(select(documents,$('bp-branch').value).map(item=>item.year))].sort((a,b)=>b-a);
      $('bp-year').replaceChildren(new Option('전체 연도','all'),...years.map(year=>new Option(year+'년',String(year))));
      if(years.includes(Number(requested)))$('bp-year').value=requested;
    }
    function fileView(item, history=false) {
      const block=node('div',history?'bp-history-item':'bp-record');
      block.append(win.NewsBadge.appendToday(node('p','bp-title',item.title), item.createdAt));
      const size=item.size>=1024*1024?(item.size/1024/1024).toFixed(1)+' MB':Math.max(1,Math.round(item.size/1024))+' KB';
      const stamp=new Date(item.createdAt).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'});
      block.append(node('p','bp-meta','등록 '+stamp+' · 버전 '+item.revision));
      const info=history?block:node('details','bp-details');
      if(!history){info.append(node('summary','','자료 상세'));block.append(info);}
      if(item.note)info.append(node('p','bp-note',item.note));
      info.append(node('p','bp-meta',item.filename+' · '+size));
      const actions=node('div',history?'bp-actions':'bp-actions bp-card-actions'), link=node('a','ui-button','원본 다운');
      link.href=item.downloadUrl;link.download=item.filename;
      link.setAttribute('aria-label',branches[item.branch]+' '+item.title+' 버전 '+item.revision+' 원본 다운로드');
      actions.append(link);block.append(actions);return block;
    }
    function render() {
      const branch=$('bp-branch').value, rows=select(documents,branch,$('bp-year').value);
      const years=[...new Set(rows.map(item=>item.year))];
      const count=new Set(rows.map(item=>item.year+':'+item.kind)).size;
      $('bp-summary').textContent=branches[branch]+' · '+count+'종 등록';
      $('bp-list').replaceChildren();
      if(!rows.length) {
        const empty=node('section','bp-empty');empty.append(node('h2','',branches[branch]+' 자료 등록 대기'));
        empty.append(node('p','','사업계획서와 사업평가서를 등록하면 연도별로 함께 확인할 수 있습니다.'));
        $('bp-list').append(empty);
      }
      for(const year of years) {
        const section=node('section','bp-year'), heading=node('div','bp-year-heading');
        heading.append(node('h2','',year+'년'),node('span','bp-meta',branches[branch]));section.append(heading);
        const cols=node('div','bp-columns');
        for(const [kind,label] of Object.entries(kinds)) {
          const list=versions(documents,branch,year,kind), column=node('div','bp-column'), top=node('div','bp-document-heading');
          top.append(node('h3','',label));const badge=node('span','ui-status',list.length?'등록됨':'미등록');
          if(list.length)badge.dataset.status='success';top.append(badge);column.append(top);
          if(list.length) {
            column.append(fileView(list[0]));
          } else column.append(node('p','bp-note','아직 등록된 '+label+'가 없습니다.'));
          const add=node('button','ui-button',list.length?'수정본 등록':'자료 등록');add.type='button';
          add.setAttribute('aria-label',branches[branch]+' '+year+'년 '+label+' '+add.textContent);
          add.addEventListener('click',()=>openForm(branch,year,kind));
          let actions=column.querySelector('.bp-card-actions');
          if(!actions){actions=node('div','bp-actions bp-card-actions');column.append(actions);}
          actions.append(add);
          if(list.length>1){
            const previous=list.slice(1).map(item=>fileView(item,true));
            actions.append(win.LibraryPopup.history(list[0].title,branches[branch]+' · '+year+'년 · '+label,previous,list[0]));
          }
          cols.append(column);
        }
        section.append(cols);$('bp-list').append(section);
      }
      updateURL();
    }
    async function refresh() {
      const response=await win.fetch(endpoint,{credentials:'same-origin',cache:'no-store'});
      const body=await response.json();if(!response.ok)throw Error(body.error || '자료를 불러오지 못했습니다.');
      documents=body.documents;renderYears(params.get('year') || $('bp-year').value);params.delete('year');render();
    }
    function formContext() {
      const list=versions(documents,$('bp-form-branch').value,Number($('bp-form-year').value),$('bp-form-kind').value);
      $('bp-form').dataset.revision=String(list[0]?.revision || 0);
      $('bp-form-context').textContent=list.length?'현재 버전 '+list[0].revision+'이 등록되어 있습니다. 수정본을 등록해도 이전 파일은 보관됩니다.':'새 자료를 등록합니다.';
    }
    function defaultTitle() {$('bp-form-title').value=$('bp-form-year').value+'년도 더비다요양원 '+branches[$('bp-form-branch').value]+' '+kinds[$('bp-form-kind').value];}
    function openForm(branch=$('bp-branch').value,year=new Date().getFullYear(),kind='plan') {
      if(busy)return;returnFocus=doc.activeElement;$('bp-form').reset();
      $('bp-form-branch').value=branch;$('bp-form-year').value=year;$('bp-form-kind').value=kind;
      defaultTitle();formContext();status($('bp-form-message'),'');$('bp-dialog').showModal();
    }
    function closeForm(){if(!busy){$('bp-dialog').close();returnFocus?.focus();}}
    $('bp-open').addEventListener('click',()=>openForm());
    $('bp-close').addEventListener('click',closeForm);$('bp-cancel').addEventListener('click',closeForm);
    $('bp-dialog').addEventListener('cancel',event=>{if(busy)event.preventDefault();});
    $('bp-dialog').addEventListener('close',()=>returnFocus?.focus());
    $('bp-dialog').addEventListener('click',event=>{if(event.target===$('bp-dialog')){const r=$('bp-dialog').getBoundingClientRect();if(event.clientX<r.left || event.clientX>r.right || event.clientY<r.top || event.clientY>r.bottom)closeForm();}});
    ['bp-form-branch','bp-form-year','bp-form-kind'].forEach(id=>$(id).addEventListener('change',()=>{defaultTitle();formContext();}));
    $('bp-branch').addEventListener('change',()=>{renderYears('all');render();});$('bp-year').addEventListener('change',render);
    $('bp-retry').addEventListener('click',load);
    $('bp-form').addEventListener('submit',async event=>{
      event.preventDefault();if(busy)return;
      const file=$('bp-form-file').files[0];
      if(!file || !file.size || file.size>15*1024*1024){status($('bp-form-message'),'비어 있지 않은 15MB 이하 문서를 선택해주세요.','error');return;}
      busy=true;const controls=Array.from($('bp-dialog').querySelectorAll('button,input,select,textarea'));
      const payload={branch:$('bp-form-branch').value,year:Number($('bp-form-year').value),kind:$('bp-form-kind').value,title:$('bp-form-title').value,note:$('bp-form-note').value,filename:file.name,expectedRevision:Number($('bp-form').dataset.revision)};
      controls.forEach(n=>n.disabled=true);status($('bp-form-message'),'파일을 등록하고 있습니다.');
      let saved=false;
      try {
        payload.contentBase64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(Error('파일을 읽지 못했습니다.'));reader.readAsDataURL(file);});
        const response=await win.fetch(endpoint,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
        const body=await response.json();if(!response.ok)throw Error(body.error || '자료 등록에 실패했습니다.');
        if(!body.duplicate)win.dispatchEvent(new win.Event('kb-feature-published'));
        saved=true;documents=documents.filter(item=>item.id!==body.document.id).concat(body.document);
        $('bp-branch').value=payload.branch;renderYears('all');render();
        status($('bp-message'),body.duplicate?'같은 파일이 이미 등록되어 있습니다.':'자료를 등록했습니다.','success');
      } catch(error) {status($('bp-form-message'),error.message,'error');}
      finally {busy=false;controls.forEach(n=>n.disabled=false);if(saved)closeForm();}
    });
    async function load(){
      $('bp-retry').hidden=true;status($('bp-message'),'자료를 불러오고 있습니다.');
      try{await refresh();status($('bp-message'),'');}
      catch(error){status($('bp-message'),error.message,'error');$('bp-retry').hidden=false;}
    }
    load();
  }
  return {select,versions,mount};
});
