const test=require('node:test');
const assert=require('node:assert/strict');
const model=require('./assets/business-plan-library.js');
const nav=require('./assets/navigation.js');
const documents=[
 {id:'a',branch:'incheon',year:2025,kind:'plan',revision:1},
 {id:'b',branch:'incheon',year:2025,kind:'plan',revision:2},
 {id:'c',branch:'incheon',year:2025,kind:'evaluation',revision:1},
 {id:'d',branch:'incheon',year:2026,kind:'plan',revision:1},
 {id:'e',branch:'anyang',year:2025,kind:'plan',revision:1}
];
test('branch and year filters never mix files or synthesize missing evaluations',()=>{
 assert.deepEqual(model.select(documents,'anyang').map(d=>d.id),['e']);
 assert.deepEqual(model.select(documents,'incheon','2026').map(d=>d.id),['d']);
 assert.deepEqual(model.versions(documents,'incheon',2026,'evaluation'),[]);
 assert.deepEqual(model.select(documents,'anyang','2026'),[]);
});
test('latest revision is first and earlier originals remain available',()=>{
 assert.deepEqual(model.versions(documents,'incheon',2025,'plan').map(d=>d.id),['b','a']);
 assert.equal(documents[0].id,'a');
});
test('business plans are discoverable in evaluation by branch or Korean document names',()=>{
 for(const query of ['사업계획서','사업평가서','인천 한글','안양 자료함']){
  assert.ok(nav.matchFeatures(query,'evaluation').some(d=>d.id==='business-plan-library'));
 }
 assert.ok(!nav.matchFeatures('사업계획서','operations').some(d=>d.id==='business-plan-library'));
});
