const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {prepareIdeas, filterIdeas, effectiveDate, safeHref, articleIds, paginate, moreLabel, PAGE_SIZE, homeMeta} = require('./assets/trend.js');
const {isToday} = require('./assets/news-badge.js');

const data = JSON.parse(fs.readFileSync('data/trend_ideas.json', 'utf8'));
const ideas = prepareIdeas(data);

test('merged trend ideas stay newest-first and keep blocked links', () => {
  assert.equal(data.updated, '2027-01-01');
  assert.equal(ideas.length, 147);
  assert.equal(ideas.reduce((sum, idea) => sum + idea.articles.length, 0), 223);
  assert.equal(ideas.filter(idea => idea.articles.length >= 2).length, 43);
  assert.equal(ideas[0].id, 'seollal-tteokguk-share');
  assert.equal(ideas[0].lastDate, '2026-12-31');
  assert.equal(ideas[1].id, 'admission-check-shorts');
  assert.equal(ideas[1].lastDate, '2026-12-31');
  assert.equal(ideas.find(idea => idea.id === 'fire-evac-share').lastDate, '2026-12-30');
  assert.equal(ideas.find(idea => idea.id === 'fire-evac-share').articles.length, 4);
  assert.match(ideas.find(idea => idea.id === 'fire-evac-share').summary, /요양병원/);
  assert.match(ideas.find(idea => idea.id === 'seollal-tteokguk-share').summary, /예고/);
  assert.doesNotMatch(ideas.find(idea => idea.id === 'seollal-tteokguk-share').title + ideas.find(idea => idea.id === 'seollal-tteokguk-share').summary, /인천|검단|대전|선화|THE돌봄|기력민물장어|박형진/);
  assert.doesNotMatch(ideas.find(idea => idea.id === 'fire-evac-share').title + ideas.find(idea => idea.id === 'fire-evac-share').summary, /대전|선화|인천|검단|전효정|180/);
  assert.equal(ideas.find(idea => idea.id === 'visiting-oral-checkup').lastDate, '2026-12-30');
  assert.equal(ideas.find(idea => idea.id === 'admission-eligibility-qa').lastDate, '2026-12-30');
  assert.equal(ideas.find(idea => idea.id === 'fee-change-notice').lastDate, '2026-12-24');
  assert.equal(ideas.find(idea => idea.id === 'fee-change-notice').articles.length, 3);
  assert.equal(ideas.find(idea => idea.id === 'consult-cost-questions').lastDate, '2026-12-29');
  assert.equal(ideas.find(idea => idea.id === 'children-choir-visit').lastDate, '2026-12-23');
  assert.equal(ideas.find(idea => idea.id === 'staff-yearend-donation').lastDate, '2026-12-28');
  assert.doesNotMatch(ideas.find(idea => idea.id === 'admission-check-shorts').title + ideas.find(idea => idea.id === 'admission-check-shorts').summary, /2\.1|50%|10일|15일|온담|ondam/);
  assert.doesNotMatch(ideas.find(idea => idea.id === 'visiting-oral-checkup').title + ideas.find(idea => idea.id === 'visiting-oral-checkup').summary, /치구협|임지준|이수정|중랑|10일 전/);
  assert.doesNotMatch(ideas.find(idea => idea.id === 'admission-eligibility-qa').title + ideas.find(idea => idea.id === 'admission-eligibility-qa').summary, /koon|daontd|1577/);
  assert.doesNotMatch(ideas.find(idea => idea.id === 'fee-change-notice').summary, /50만|57만|53만|40%|60%/);
  assert.doesNotMatch(ideas.find(idea => idea.id === 'consult-cost-questions').title + ideas.find(idea => idea.id === 'consult-cost-questions').summary, /dolbomhannun|octobaksok|요양기관 찾기/);
  assert.doesNotMatch(ideas.find(idea => idea.id === 'cctv-viewing-notice').title + ideas.find(idea => idea.id === 'cctv-viewing-notice').summary, /60일|10일|yoyangcheck|microcat/);
  assert.doesNotMatch(ideas.find(idea => idea.id === 'children-choir-visit').title + ideas.find(idea => idea.id === 'children-choir-visit').summary, /안성|시립소년소녀|이차연/);
  assert.doesNotMatch(ideas.find(idea => idea.id === 'staff-yearend-donation').title + ideas.find(idea => idea.id === 'staff-yearend-donation').summary, /홍성|충남|안심요양원|김영만|이현주|김유리/);
  assert.equal(ideas.filter(idea => idea.articles.some(article => article.url.includes('freeboard_id=2478'))).length, 1);
  const cheer = ideas.find(idea => idea.id === 'csat-cheer-letter');
  assert.equal(cheer.lastDate, '2026-11-02');
  assert.equal(cheer.articles.filter(article => article.url.includes('ggilbo.com')).length, 1);
  assert.equal(ideas.find(idea => idea.id === 'weekly-menu-board').lastDate, '2026-11-01');
  assert.deepEqual(ideas.map(idea => idea.lastDate), [...ideas.map(idea => idea.lastDate)].sort((a, b) => b.localeCompare(a)));
  for (const idea of ideas) {
    assert.equal(idea.lastDate, effectiveDate(idea));
    assert.deepEqual(idea.articles.map(article => article.date), [...idea.articles.map(article => article.date)].sort((a, b) => b.localeCompare(a)));
    assert.ok(idea.title && idea.summary);
  }
  const blocked = ideas.flatMap(idea => idea.articles).find(article => article.url.includes('kanghwa.or.kr'));
  assert.equal(blocked.verified, 'blocked');
  assert.equal(safeHref(blocked.url), blocked.url);
  const coffee = ideas.find(idea => idea.id === 'coffee-cart-event');
  assert.equal(coffee.articles.filter(article => article.url.includes('hshospi.com')).length, 2);
  assert.equal(ideas.find(idea => idea.id === 'garden-party-openday').articles.some(article => article.url.includes('/notices/')), true);
  assert.equal(ideas.find(idea => idea.id === 'external-performance-invite').articles.some(article => article.url.includes('pbsnews.kr')), true);
  assert.equal(ideas.filter(idea => idea.articles.some(article => article.url.includes('ptcsw.or.kr'))).length, 1);
  const created = ideas.find(idea => idea.id === 'menu-consult-phone');
  assert.equal(created.articles.length, 1);
  assert.match(created.summary, /아이디어$/);
  assert.equal(ideas[0].lastDate >= ideas.at(-1).lastDate, true);
});

test('a newer article on an old idea moves that card first', () => {
  const sample = {ideas: [
    {id:'old', title:'예전', summary:'예전 방식', tags:['홍보'], last_date:'2020-01-01', articles:[{title:'새 기사', source:'예', date:'2026-11-03', url:'https://example.com/new', verified:'ok'}]},
    {id:'recent', title:'최근', summary:'최근 방식', tags:['프로그램'], last_date:'2026-10-01', articles:[{title:'기존', source:'예', date:'2026-10-01', url:'https://example.com/old', verified:'ok'}]}
  ]};
  assert.equal(prepareIdeas(sample)[0].id, 'old');
  assert.equal(prepareIdeas(sample)[0].lastDate, '2026-11-03');
});

test('article identities follow each idea article for the unread count', () => {
  const ids = articleIds(data);
  assert.equal(ids.length, 223);
  assert.equal(new Set(ids).size, ids.length);
  const sample = {ideas: [
    {id:'old', articles:[{date:'2026-11-03', url:'https://example.com/new'}, {date:'2020-01-01', url:'https://example.com/old'}]},
    {id:'recent', articles:[{date:'2026-10-01', url:'https://example.com/old'}]},
    {id:'', articles:[{date:'2026-11-03', url:'https://example.com/skip'}]},
    {id:'broken', articles:[null, {date:'어제', url:'https://example.com/bad'}, {date:'2026-01-02'}]}
  ]};
  assert.deepEqual(articleIds(sample), [
    'old\n2026-11-03\nhttps://example.com/new',
    'old\n2020-01-01\nhttps://example.com/old',
    'recent\n2026-10-01\nhttps://example.com/old'
  ]);
  assert.equal(homeMeta(data), '최근 기사 2026. 12. 31 · 아이디어 147개');
  const html = fs.readFileSync('index.html', 'utf8');
  assert.match(html, /id="home-trend-meta" class="meta">최근 기사 확인 중/);
  assert.ok(html.includes('/assets/trend.js?v=20261112-today'));
  assert.ok(html.indexOf('/assets/news-badge.js') < html.indexOf('/assets/trend.js'));
  assert.ok(html.indexOf('/assets/trend.js') < html.indexOf('/assets/navigation.js'));
});

test('curated cards use their own reflection date, including updated ideas with older articles', () => {
  const now=Date.parse('2026-11-11T12:00:00+09:00');
  const today=ideas.filter(idea=>isToday(idea.updated,now));
  assert.deepEqual(new Set(today.map(idea=>idea.id)),new Set([
    'yearend-family-invite','night-signal-demo'
  ]));
  const next=ideas.filter(idea=>isToday(idea.updated,now+86400000));
  assert.deepEqual(new Set(next.map(idea=>idea.id)),new Set([
    'hiring-safety-leaflet','admission-proxy-day','integrated-care-booth'
  ]));
  const third=ideas.filter(idea=>isToday(idea.updated,now+2*86400000));
  assert.deepEqual(new Set(third.map(idea=>idea.id)),new Set([
    'digital-memory-photo','weekly-rights-text','birthday-invite-repost'
  ]));
  const sixth=ideas.filter(idea=>isToday(idea.updated,now+5*86400000));
  assert.deepEqual(new Set(sixth.map(idea=>idea.id)),new Set([
    'waitlist-recruit-notice','contact-concern-notice'
  ]));
  const seventh=ideas.filter(idea=>isToday(idea.updated,now+6*86400000));
  assert.deepEqual(new Set(seventh.map(idea=>idea.id)),new Set([
    'actual-roster-share','labor-consult-visit'
  ]));
  const eighth=ideas.filter(idea=>isToday(idea.updated,now+7*86400000));
  assert.deepEqual(new Set(eighth.map(idea=>idea.id)),new Set([
    'guardian-info-table','long-stay-daily','monthly-home-letter','barrier-check-photos'
  ]));
  const ninth=ideas.filter(idea=>isToday(idea.updated,now+8*86400000));
  assert.deepEqual(new Set(ninth.map(idea=>idea.id)),new Set([
    'semiannual-guardian-meeting'
  ]));
  const tenth=ideas.filter(idea=>isToday(idea.updated,now+9*86400000));
  assert.deepEqual(new Set(tenth.map(idea=>idea.id)),new Set([
    'staff-rights-education','burnout-visit-class','weekend-family-gathering','promo-compliance-check'
  ]));
  const thirteenth=ideas.filter(idea=>isToday(idea.updated,now+12*86400000));
  assert.deepEqual(new Set(thirteenth.map(idea=>idea.id)),new Set([
    'bath-transfer-check','bath-privacy-rule','care-case-share','nursing-dementia-explainer'
  ]));
  const fourteenth=ideas.filter(idea=>isToday(idea.updated,now+13*86400000));
  assert.deepEqual(new Set(fourteenth.map(idea=>idea.id)),new Set([
    'staff-award-healing','care-education-partnership','rights-assurance-notice'
  ]));
  const fifteenth=ideas.filter(idea=>isToday(idea.updated,now+14*86400000));
  assert.deepEqual(new Set(fifteenth.map(idea=>idea.id)),new Set([
    'low-salt-kimchi-class','stay-vlog'
  ]));
  const sixteenth=ideas.filter(idea=>isToday(idea.updated,now+15*86400000));
  assert.deepEqual(new Set(sixteenth.map(idea=>idea.id)),new Set([
    'winter-safety-share','staff-screening-share'
  ]));
  const seventeenth=ideas.filter(idea=>isToday(idea.updated,now+16*86400000));
  assert.deepEqual(new Set(seventeenth.map(idea=>idea.id)),new Set([
    'staff-thanks-gathering','visiting-leatherball','hairpin-board','cheese-tteokbokki','committee-minutes'
  ]));
  const twentieth=ideas.filter(idea=>isToday(idea.updated,now+19*86400000));
  assert.deepEqual(new Set(twentieth.map(idea=>idea.id)),new Set([
    'jajang-truck-share','arch-goal-roll','christmas-wish-tree'
  ]));
  const twentyfirst=ideas.filter(idea=>isToday(idea.updated,now+20*86400000));
  assert.deepEqual(new Set(twentyfirst.map(idea=>idea.id)),new Set([
    'newsletter-program-board','meringue-roll-bake','admission-contract-check','dose-handover-check','guardian-satisfaction-share','custom-evac-manual'
  ]));
  const twentysecond=ideas.filter(idea=>isToday(idea.updated,now+21*86400000));
  assert.deepEqual(new Set(twentysecond.map(idea=>idea.id)),new Set([
    'emergency-protocol-page','yearend-volunteer-call'
  ]));
  const twentythird=ideas.filter(idea=>isToday(idea.updated,now+22*86400000));
  assert.deepEqual(new Set(twentythird.map(idea=>idea.id)),new Set([
    'near-miss-risk-share','resident-hiking-club','admission-eol-plan'
  ]));
  const twentyfourth=ideas.filter(idea=>isToday(idea.updated,now+23*86400000));
  assert.deepEqual(new Set(twentyfourth.map(idea=>idea.id)),new Set([
    'csr-workshop-visit','talent-sharing-day','christmas-performance-call'
  ]));
  assert.equal(ideas.some(idea=>isToday(idea.updated,now+24*86400000)),false);
  assert.equal(ideas.some(idea=>isToday(idea.updated,now+25*86400000)),false);
  const twentyseventh=ideas.filter(idea=>isToday(idea.updated,now+26*86400000));
  assert.deepEqual(new Set(twentyseventh.map(idea=>idea.id)),new Set([
    'guardian-question-blog','kimchi-guardian-party'
  ]));
  const twentyeighth=ideas.filter(idea=>isToday(idea.updated,now+27*86400000));
  assert.deepEqual(new Set(twentyeighth.map(idea=>idea.id)),new Set([
    'admission-call-answers','winter-season-class','christmas-photo-zone'
  ]));
  const twentyninth=ideas.filter(idea=>isToday(idea.updated,now+28*86400000));
  assert.deepEqual(new Set(twentyninth.map(idea=>idea.id)),new Set([
    'infection-season-guide','intergen-yearend-choir'
  ]));
  const thirtieth=ideas.filter(idea=>isToday(idea.updated,now+29*86400000));
  assert.deepEqual(new Set(thirtieth.map(idea=>idea.id)),new Set([
    'facility-vs-hospital-guide','unit-home-fall-robot','lunch-corridor-check'
  ]));
  assert.equal(ideas.some(idea=>isToday(idea.updated,now+30*86400000)),false);
  const thirtyfourth=ideas.filter(idea=>isToday(idea.updated,now+33*86400000));
  assert.deepEqual(new Set(thirtyfourth.map(idea=>idea.id)),new Set([
    'healing-farm-program','guardian-room-stay','resident-life-choice','overseas-christmas-wish','visiting-ai-care-class'
  ]));
  const thirtyfifth=ideas.filter(idea=>isToday(idea.updated,now+34*86400000));
  assert.deepEqual(new Set(thirtyfifth.map(idea=>idea.id)),new Set([
    'yearend-memory-gathering','canada-santa-carol','care-tech-checklist'
  ]));
  const thirtysixth=ideas.filter(idea=>isToday(idea.updated,now+35*86400000));
  assert.deepEqual(new Set(thirtysixth.map(idea=>idea.id)),new Set([
    'christmas-confession','hotel-nursing-plan'
  ]));
  const thirtyseventh=ideas.filter(idea=>isToday(idea.updated,now+36*86400000));
  assert.deepEqual(new Set(thirtyseventh.map(idea=>idea.id)),new Set([
    'evening-family-concert','denture-name-checkup','caregiver-cheer-visit','invited-yearend-choir','my-room-sensory','smart-family-app'
  ]));
  const thirtyeighth=ideas.filter(idea=>isToday(idea.updated,now+37*86400000));
  assert.deepEqual(new Set(thirtyeighth.map(idea=>idea.id)),new Set([
    'opening-single-rehab','oral-care-recommendation','eval-incentive-trip'
  ]));
  assert.equal(ideas.some(idea=>isToday(idea.updated,now+38*86400000)),false);
  assert.equal(ideas.some(idea=>isToday(idea.updated,now+39*86400000)),false);
  assert.equal(ideas.some(idea=>isToday(idea.updated,now+40*86400000)),false);
  const fortysecond=ideas.filter(idea=>isToday(idea.updated,now+41*86400000));
  assert.deepEqual(new Set(fortysecond.map(idea=>idea.id)),new Set([
    'community-child-share'
  ]));
  assert.equal(ideas.some(idea=>isToday(idea.updated,now+42*86400000)),false);
  assert.equal(ideas.some(idea=>isToday(idea.updated,now+43*86400000)),false);
  assert.equal(ideas.some(idea=>isToday(idea.updated,now+44*86400000)),false);
  assert.equal(ideas.some(idea=>isToday(idea.updated,now+45*86400000)),false);
  assert.equal(ideas.some(idea=>isToday(idea.updated,now+46*86400000)),false);
  assert.equal(ideas.some(idea=>isToday(idea.updated,now+47*86400000)),false);
  const fortyninth=ideas.filter(idea=>isToday(idea.updated,now+48*86400000));
  assert.deepEqual(new Set(fortyninth.map(idea=>idea.id)),new Set([
    'staff-yearend-donation'
  ]));
  const fiftieth=ideas.filter(idea=>isToday(idea.updated,now+49*86400000));
  assert.deepEqual(new Set(fiftieth.map(idea=>idea.id)),new Set([
    'consult-cost-questions','cctv-viewing-notice','children-choir-visit'
  ]));
  const fiftyfirst=ideas.filter(idea=>isToday(idea.updated,now+50*86400000));
  assert.deepEqual(new Set(fiftyfirst.map(idea=>idea.id)),new Set([
    'admission-check-shorts','visiting-oral-checkup','admission-eligibility-qa','fee-change-notice'
  ]));
  const fiftysecond=ideas.filter(idea=>isToday(idea.updated,now+51*86400000));
  assert.deepEqual(new Set(fiftysecond.map(idea=>idea.id)),new Set([
    'seollal-tteokguk-share','fire-evac-share'
  ]));
  assert.ok([...today,...next,...third,...sixth,...seventh,...eighth,...ninth,...tenth,...thirteenth,...fourteenth,...fifteenth,...sixteenth,...seventeenth,...twentieth,...twentyfirst,...twentysecond,...twentythird,...twentyfourth,...twentyseventh,...twentyeighth,...twentyninth,...thirtieth,...thirtyfourth,...thirtyfifth,...thirtysixth,...thirtyseventh,...thirtyeighth,...fortysecond,...fortyninth,...fiftieth,...fiftyfirst,...fiftysecond].every(idea=>idea.lastDate<=idea.updated));
  assert.equal(ideas.some(idea=>isToday(idea.updated,now+52*86400000)),false);
});

test('more button pages newest-first results and a new search starts over', () => {
  assert.equal(PAGE_SIZE, 12);
  assert.equal(ideas.length, 147);
  let shown = PAGE_SIZE;
  const first = paginate(ideas, shown);
  assert.equal(first.shown, 12);
  assert.equal(first.hasMore, true);
  assert.equal(moreLabel(first), '더보기 (12/147)');
  assert.equal(first.items[0].id, ideas[0].id);
  shown += PAGE_SIZE;
  const second = paginate(ideas, shown);
  assert.equal(second.shown, 24);
  assert.equal(second.items[12].id, ideas[12].id);
  const searched = filterIdeas(ideas, {query:'김장'});
  shown = PAGE_SIZE;
  const reset = paginate(searched, shown);
  assert.equal(reset.total, searched.length);
  assert.equal(reset.hasMore, false);
  assert.equal(paginate(ideas, ideas.length).hasMore, false);
  assert.equal(paginate([], 12).shown, 0);
  assert.ok(fs.readFileSync('trend.html', 'utf8').includes('id="trend-more"'));
});

test('tag and search filters narrow the same sorted list', () => {
  assert.equal(filterIdeas(ideas, {tag:'없는태그'}).length, 0);
  const award = filterIdeas(ideas, {query:'상장'});
  assert.ok(award.some(idea => idea.id === 'resident-award-certificate'));
  assert.ok(award.every(idea => idea.lastDate >= award.at(-1).lastDate));
  const tagged = filterIdeas(ideas, {tag:'홍보', query:'식단표'});
  assert.ok(tagged.some(idea => idea.id === 'menu-consult-phone'));
  assert.ok(tagged.every((idea, index) => index === 0 || idea.lastDate <= tagged[index - 1].lastDate));
});
