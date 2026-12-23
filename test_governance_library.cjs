const test=require('node:test'),assert=require('node:assert/strict');
const {reviewItems,reviewPoints,select}=require('./assets/governance-library.js');
test('committee reviews separate years and scopes while retaining unscoped older checks',()=>{
 const review={checks:[
  {scope:'committee',year:2025,title:'지난해'},
  {scope:'committee',year:2026,title:'올해',status:'review'},
  {scope:'committee',title:'연도 공통'},
  {scope:'rules',year:2026,title:'규정'},
  {scope:'plan',year:2026,title:'사업계획'}
 ]};
 assert.deepEqual(reviewItems(review,'committee','2026').map(x=>x.title),['올해','연도 공통']);
 assert.deepEqual(reviewItems(review,'committee','2025').map(x=>x.title),['지난해','연도 공통']);
 assert.equal(reviewItems(review,'committee').length,3);
 assert.deepEqual(reviewItems(null,'committee'),[]);
});
test('review-only candidates use latest original without resurrecting an old warning',()=>{
 const base={branch:'anyang',kind:'committee',recordKey:'2026-q1',year:2026,documentDate:'2026-03-13',createdAt:'2026-12-01',title:'회의',filename:'회의.pdf',note:''};
 const docs=[{...base,id:'old',revision:1,needsReview:true},{...base,id:'new',revision:2,needsReview:false},{...base,id:'other',branch:'incheon',revision:1,needsReview:true}];
 assert.deepEqual(select(docs,'anyang','committee','2026').filter(d=>d.needsReview),[]);
 assert.equal(docs.length,3);
});

test('popup bullets retain dates, decimal amounts, negation and completed actions',()=>{
 const text='2026. 12. 3. 회의록과 원본을 대조했다. 1.5% 증액은 확정되지 않았다.\n- 원본 서명을 확인해 주세요.';
 assert.deepEqual(reviewPoints(text),['2026. 12. 3. 회의록과 원본을 대조했음','1.5% 증액은 확정되지 않았음','원본 서명을 확인하기']);
 assert.deepEqual(reviewPoints(''),[]);
 assert.deepEqual(reviewPoints('일정 미정; 참석자 확인 필요'),['일정 미정','참석자 확인 필요']);
});
