const test=require('node:test');
const assert=require('node:assert/strict');
const {dailyRows,pageVisits,referrerSessions,changes,changeText,value}=require('./assets/clarity-report.js');
test('rank comparable movements and keep one-sided and incomplete counts separate',()=>{
  const prior=[['A',7],['B',1],['C',9],['D',null],['E',0]],now=[['A',0],['B',5],['D',16],['E',1],['F',12]];
  const result=changes(prior,now,1);
  assert.deepEqual(result.ranked.map(row=>row.delta),[4,1,-7]);
  assert.deepEqual(result.appeared,['F',12]);
  assert.deepEqual(result.disappeared,['C',9]);
  assert.equal(changes(prior,now,-1).ranked[0].name,'A');
  assert.equal(changes([],now,1).appeared,null);
  assert.equal(changeText(0,3,'명'),'3명 증가');
  assert.equal(changeText(8,8,'명'),'변화 없음');
  assert.equal(changeText(undefined,3,'명'),'비교 수치 미조회');
});
test('referrer summaries combine host rows without exposing paths or filling unknowns',()=>{
  assert.deepEqual(referrerSessions([{name:'https://example.test/news?a=b',sessionsCount:4},
    {name:'https://example.test/home',sessionsCount:2},{name:'Direct',sessionsCount:0}]),
    [['example.test',6],['직접 방문',0]]);
  assert.deepEqual(referrerSessions([{name:'Direct'},{name:'Direct',sessionsCount:2}]),[['직접 방문',null]]);
});
test('missing observation dates and event failures remain unknown',()=>{
  const history=[{day:'2026-10-07',sessions:8,incheon:null},{day:'2026-10-09',sessions:0,incheon:0}];
  const rows=dailyRows(history,7);
  assert.deepEqual(rows.map(row=>row.day),['2026-10-07','2026-10-08','2026-10-09']);
  assert.equal(value(rows[1].sessions),'미조회');
  assert.equal(value(rows[2].sessions),'0');
  assert.equal(value(rows[0].incheon),'미조회');
  assert.equal(value(NaN),'미조회');
});
test('history windows do not add overlapping 24-hour observations',()=>{
  const history=Array.from({length:15},(_,i)=>({day:'2026-10-'+String(i+1).padStart(2,'0'),sessions:i}));
  const rows=dailyRows(history,7);
  assert.equal(rows.length,7);
  assert.equal(rows[0].sessions,8);
  assert.equal(rows[6].sessions,14);
  assert.deepEqual(dailyRows([],30),[]);
});
test('an incomplete page count stays unknown across matching URLs',()=>{
  const rows=pageVisits([
    {url:'https://www.thevida.co.kr/services-guide',visitsCount:3},
    {url:'https://thevida.co.kr/services-guide'},
    {url:'https://www.thevida.co.kr/services-guide',visitsCount:2},
    {url:'https://www.thevida.co.kr/contact',visitsCount:0},
    {url:'https://example.test/contact',visitsCount:200}
  ]);
  assert.deepEqual(rows,[['/contact',0],['/services-guide',null]]);
  assert.equal(value(rows[1][1]),'미조회');
});
