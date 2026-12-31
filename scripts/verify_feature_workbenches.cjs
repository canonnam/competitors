// Run after npm ci --prefix scripts/badge-qa
const assert=require('node:assert/strict');
const {JSDOM}=require('./badge-qa/node_modules/jsdom');
const fs=require('node:fs');
const {features}=require('../assets/navigation.js');
const code=fs.readFileSync('assets/feature-workbenches.js','utf8');
function fixture(id,html,flags={}){
  const dom=new JSDOM(html,{runScripts:'outside-only',url:'https://kb.test/'+id+'.html'});
  const w=dom.window,d=w.document,main=d.querySelector('main');
  d.body.classList.add('kb-navigable');
  main.dataset.page=id;
  const rail=d.createElement('nav');rail.className='kb-task-rail';main.prepend(rail);
  if(flags.shared)d.body.dataset.shared='true';
  if(flags.viewer)w.FacilityViewer={readOnly:true};
  w.HTMLElement.prototype.getClientRects=function(){return this.closest('[hidden]')?[]:[{}];};
  Object.defineProperty(w.HTMLElement.prototype,'innerText',{get(){return this.textContent;}});
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
  w.eval(code);
  return dom;
}
(async()=>{
  for(const feature of features){
    const page=fixture(feature.id,fs.readFileSync(feature.href.slice(1),'utf8'));
    const doc=page.window.document;
    assert.equal(doc.body.dataset.task,feature.id);
    assert.equal(doc.querySelectorAll('dialog.task-reader').length,1);
    assert.equal(doc.querySelectorAll('.task-settings .kb-task-rail').length,1);
    assert.equal(doc.querySelectorAll('.task-controls button:not([type=button])').length,0);
    page.window.close();
  }
  for(const flags of [{shared:true},{viewer:true}]){
    const page=fixture('facility-3d','<main></main>',flags);
    assert.equal(page.window.document.querySelector('.task-surface'),null);
    page.window.close();
  }
  const page=fixture('recipient-history','<main><select id="rh-view"><option value="events">변경</option><option value="records">전체</option></select><div id="rh-table"><table><thead><tr><th>기간</th><th>유형</th></tr></thead><tbody><tr><td>가상 1월</td><td>변경</td></tr><tr hidden><td>제외</td><td>숨김</td></tr><tr><td>가상 2월</td><td>갱신</td></tr></tbody></table></div></main>');
  const d=page.window.document,$=key=>d.querySelector(key);
  let updated=0;
  $('#rh-view').onchange=()=>updated++;
  $('.task-picks button:last-child').click();
  assert.equal(updated,1);assert.equal($('#rh-view').value,'records');
  $('.task-open').click();
  assert.match($('.task-entry').textContent,/가상 1월/);
  $('.task-reader-foot button:last-child').click();
  assert.match($('.task-entry').textContent,/가상 2월/);
  assert.doesNotMatch($('.task-entry').textContent,/숨김/);
  $('tbody').replaceChildren();
  await new Promise(resolve=>setTimeout(resolve,120));
  assert.equal($('.task-reader').open,false);
  assert.equal($('.task-reading').textContent,'');
  assert.equal($('.task-open').hidden,true);
  page.window.close();
  console.log('PASS',features.length,'screens, shared and map isolation, original change, hidden rows, record navigation and refresh');
})().catch(error=>{console.error(error);process.exitCode=1;});
