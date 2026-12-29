(function(){
  'use strict';
  function node(tag,cls,text){
   const element=document.createElement(tag);
   if(cls)element.className=cls;
   if(text!==undefined)element.textContent=text;
   return element;
  }
  let nextDialog=0;
  function create(trigger,title,context,content){
   const wrapper=node('div','bp-popup-control');
   const dialog=node('dialog','bp-dialog bp-document-dialog');
   const head=node('div','bp-dialog-heading');
   const heading=node('h2','',title);
   heading.id='bp-document-dialog-'+(++nextDialog);
   dialog.setAttribute('aria-labelledby',heading.id);
   trigger.type='button';
   trigger.setAttribute('aria-haspopup','dialog');
   const close=node('button','ui-button','닫기');
   close.type='button';
   close.addEventListener('click',()=>dialog.close());
   head.append(heading,close);
   content.classList.add('bp-popup-body');
   dialog.append(head,node('p','bp-meta',context),content);
   trigger.addEventListener('click',()=>{
    dialog.showModal();
    content.scrollTop=0;
    close.focus({preventScroll:true});
   });
   dialog.addEventListener('click',e=>{
    if(e.target!==dialog)return;
    const r=dialog.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
   });
   dialog.addEventListener('close',()=>trigger.focus({preventScroll:true}));
   wrapper.append(trigger,dialog);
   return wrapper;
  }
  function history(documentTitle,context,items,current){
   const title='이전 버전 '+items.length+'건';
   const trigger=node('button','ui-button bp-history-trigger','이전 버전');
   trigger.setAttribute('aria-label',documentTitle+' '+title);
   trigger.title=title;
   const content=node('div','bp-versions');
   if(current){
    const latest=node('section','kb-current-version');
    latest.append(node('h3','','최신 등록본 · 버전 '+current.revision),
      node('strong','',current.title),node('p','bp-meta',current.filename));
    if(current.documentDate)latest.append(node('p','bp-meta',current.documentDate));
    if(current.needsReview)latest.append(node('span','ui-status','확인 필요'));
    if(current.note)latest.append(node('p','bp-note',current.note));
    const link=node('a','ui-button','최신 원본 다운');
    link.href=current.downloadUrl;
    link.download=current.filename;
    latest.append(link);
    const prior=node('section','kb-previous-versions');
    prior.append(node('h3','','이전 등록본'),...items);
    content.append(latest,prior);
   }else content.append(...items);
   const control=create(trigger,title,context+' · '+documentTitle,content);
   control.classList.add('bp-history-control');
   return control;
  }
  window.LibraryPopup={create,history};
})();
