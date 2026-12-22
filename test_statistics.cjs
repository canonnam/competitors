const assert = require('node:assert/strict');
const fs = require('node:fs');
const data = require('./assets/statistics-data.js');
const {readSaved, filterItems} = require('./assets/statistics.js');
const manifest = JSON.parse(fs.readFileSync('data/statistics_sources.json', 'utf8'));
const articleSources = JSON.parse(fs.readFileSync('data/statistics_article_sources.json', 'utf8'));

// Corrupt/stale browser storage must not break the page or introduce unknown IDs.
assert.deepEqual([...readSaved('not json')], []);
assert.deepEqual([...readSaved('{"length":100}')], []);
assert.deepEqual([...readSaved('["choosing-a-home","choosing-a-home","deleted",null,4]')], ['choosing-a-home']);
assert.equal(filterItems({savedOnly:true,saved:new Set()}).length, 0);
assert.deepEqual(filterItems({savedOnly:true,saved:new Set(['family-priorities']),topic:'돌봄·품질'}).map(x=>x.id), ['family-priorities']);
assert.equal(filterItems({savedOnly:true,saved:new Set(['family-priorities']),topic:'입소·수요'}).length, 0);
assert.deepEqual(filterItems({query:'  물리적   환경  '}).map(x=>x.id), ['choosing-a-home','facility-choice-2025']);
assert.deepEqual(filterItems({query:'ＩＣＴ'}).map(x=>x.id), ['digital-care']);
assert.equal(filterItems({query:'없는통계검색어'}).length, 0);
assert.equal(filterItems({documentId:'housing'}).length, 2);
assert.equal(filterItems({documentId:'ltc-2025'}).length, 12);
assert.equal(filterItems({documentId:'restraint-report-2026'}).length, 2);
assert.deepEqual(filterItems({view:'documents',topic:'비급여·비용',query:'건강보험연구원'}).map(x=>x.id), ['ltc-noncovered-2025']);
assert.equal(filterItems({documentId:'ltc-noncovered-2025',topic:'비급여·비용'}).length, 4);
assert.deepEqual(filterItems({query:'인천 270'}).map(x=>x.id), ['restraint-use-facilities']);
assert.deepEqual(filterItems({view:'documents',query:'2023'}).map(x=>x.id), ['ltc-evaluation','housing']);
assert.equal(filterItems({view:'documents',topic:'인력·운영'}).length, 5);
assert.deepEqual(filterItems({topic:'기관평가'}).map(x=>x.id), ['facility-evaluation']);
assert.equal(filterItems({topic:'안전·사고'}).length, 8);
assert.deepEqual(filterItems({topic:'안전·사고',query:'낙상 재발'}).map(x=>x.id), ['fall-repeat']);
assert.deepEqual(filterItems({view:'documents',query:'국회예산정책처'}).map(x=>x.id), ['nabo-dementia-2026','ltc-evaluation']);
assert.deepEqual(filterItems({query:'요양보호사 21.4% 2,970,359명'}).map(x=>x.id), ['care-worker-participation-2024']);
assert.deepEqual(filterItems({query:'인천 41,524명'}).map(x=>x.id), ['care-worker-regions-2025']);
assert.deepEqual([...readSaved('["choosing-a-home","fall-repeat"]')], ['choosing-a-home','fall-repeat']);

assert.deepEqual(filterItems({documentId:'kdi-skilled-nursing-2026'}).map(x=>x.figure), ['표 2','표 3']);
assert.deepEqual(filterItems({view:'documents',query:'즉시형 장기요양연금'}).map(x=>x.id), ['kiri-care-annuity-2026']);
assert.equal(filterItems({documentId:'kiri-care-annuity-2026'})[0].printedPage,17);
assert.deepEqual(filterItems({query:'손위생 50명'}).map(x=>x.id), ['hand-hygiene-training-compliance']);
assert.deepEqual(filterItems({query:'1인 가구 36.6% 일반가구'}).map(x=>x.id), ['single-household-share-2025']);
const [brushing] = filterItems({query:'칫솔질 54.7%'});
assert.equal(brushing.id,'toothbrushing-assistance-seoul');
assert.deepEqual(brushing.rows.map(([,v])=>parseInt(v,10)), [58,19,51]);
assert.match(brushing.metricLabel,/70명\/128명/);
assert.deepEqual([brushing.printedPage,brushing.pdfPage],[278,4]);
assert.deepEqual(filterItems({query:'1인 가구 70세 20.7%'}).map(x=>x.id), ['single-households-age70-2025']);
assert.deepEqual(filterItems({documentId:'single-households-2026'}).map(x=>x.pdfPage).sort(), [47,48]);
assert.deepEqual(filterItems({query:'주야간보호 충족률 인천 28.3% 경기 32.7%'}).map(x=>x.id), ['day-care-capacity-2026']);
assert.equal(filterItems({documentId:'integrated-care-supply-2026'})[0].pdfPage, 15);
assert.deepEqual(filterItems({query:'통합돌봄 78,677명'}).map(x => x.id), ['integrated-care-service-linkage-2026']);
assert.deepEqual(filterItems({query:'애들레이드 12명'}).map(x => x.id), ['adelaide-gp-interviews-2026']);
assert.deepEqual(filterItems({query:'Brookings InCARE'}).map(x => x.id), ['brookings-ltss-financing-comparison']);

const homeNursing = filterItems({query:'방문간호 3.8% 2,843명'});
assert.deepEqual(homeNursing.map(x => x.id), ['home-nursing-use-2025']);
assert.deepEqual(homeNursing[0].rows.find(([name]) => name === '방문간호'), ['방문간호','3.8%']);
assert.equal(homeNursing[0].rows.some(([name]) => name === '단기보호'), false);
assert.deepEqual([homeNursing[0].printedPage,homeNursing[0].pdfPage], [10,8]);

// Every displayed source and crop has reproducible provenance and valid dimensions.
assert.equal(new Set(data.documents.map(x=>x.id)).size,data.documents.length);
assert.equal(new Set(data.bookmarks.map(x=>x.id)).size,data.bookmarks.length);
for (const doc of data.documents) {
  if (doc.format === 'article') {
    const source = articleSources.articles.find(x=>x.id===doc.id);
    assert.ok(source);
    assert.equal(source.url,doc.sourceUrl);
    assert.equal(source.primaryMaterialAvailable,false);
    assert.equal(new URL(doc.sourceUrl).hostname,'www.ppnews.kr');
    continue;
  }
  if (doc.format === 'viewer') {
    const url = new URL(doc.sourceUrl);
    assert.equal(url.origin,'https://dl.nanet.go.kr');
    assert.match(url.searchParams.get('controlNo'), /^MONO\d+$/);
    assert.ok(Number.isInteger(doc.viewerPages) && doc.viewerPages > 0);
    assert.equal(doc.downloadUrl,undefined);
    continue;
  }
  if (doc.format === 'journal') {
    assert.equal(new URL(doc.sourceUrl).origin, 'https://www.icjournal.org');
    assert.equal(doc.downloadUrl, undefined);
    continue;
  }
  const source = manifest.documents.find(x=>x.id===doc.id);
  assert.ok(source);
  assert.equal(source.downloadUrl,doc.downloadUrl);
  assert.equal(source.pdfPages,doc.pdfPages);
  assert.match(source.sha256,/^[a-f0-9]{64}$/);
  for (const url of [doc.downloadUrl,doc.sourceUrl,doc.relatedUrl].filter(Boolean)) {
    const parsed = new URL(url);
    assert.equal(parsed.protocol,'https:');
    if (doc.id === 'jkda-oral-care-2026') {
      assert.equal(doc.sourceUrl, 'https://www.jkda.or.kr/journal/view.php?number=7343');
      assert.equal(doc.downloadUrl, 'https://www.jkda.or.kr/upload/pdf/jkda-2026-64-8-002.pdf');
      assert.ok([doc.sourceUrl, doc.downloadUrl].includes(url));
      continue;
    }
    if (doc.id === 'single-households-2026') {
      assert.equal(doc.sourceUrl, 'https://www.korea.kr/briefing/pressReleaseView.do?newsId=156793803');
      assert.equal(doc.downloadUrl, 'https://www.korea.kr/common/download.do?fileId=198610810&tblKey=GMN');
      assert.ok([doc.sourceUrl, doc.downloadUrl].includes(url));
      continue;
    }
    if (doc.id === 'integrated-care-supply-2026') {
      assert.equal(doc.sourceUrl, 'https://www.korea.kr/briefing/pressReleaseView.do?newsId=156784964');
      assert.equal(doc.downloadUrl, 'https://www.korea.kr/common/download.do?fileId=198568935&tblKey=GMN');
      assert.ok([doc.sourceUrl, doc.downloadUrl].includes(url));
      continue;
    }
    assert.ok(['www.kihasa.re.kr','repository.kihasa.re.kr','nabo.go.kr','sri.kostat.go.kr','www.data.go.kr','www.mohw.go.kr','www.kdi.re.kr','www.kiri.or.kr','www.cambridge.org','www.brookings.edu'].includes(parsed.hostname));
  }
  assert.ok(doc.year <= Number(doc.published.slice(0,4)));
}
for (const item of data.bookmarks) {
  if (item.rows) {
    const doc = data.documents.find(x=>x.id===item.documentId);
    assert.ok(doc?.topics.includes(item.topic));
    if (doc.format === 'viewer') {
      assert.ok(Number.isInteger(item.viewerPage) && item.viewerPage >= 1 && item.viewerPage <= doc.viewerPages);
      assert.ok(Number.isInteger(item.printedPage) && item.printedPage > 0);
      assert.match(item.figure,/^표 \d+(?:-\d+)?$/);
    } else if (doc.format === 'journal') {
      assert.equal(item.sourceAnchor, 'T2');
      assert.equal(item.figure, '표 2');
      assert.match(item.rows[0][1], /80\.0%/);
      assert.match(item.rows[1][1], /12\.0%/);
    } else if (doc.downloadUrl) {
      const source = manifest.documents.find(x => x.id === doc.id);
      assert.ok(Number.isInteger(item.pdfPage) && item.pdfPage >= 1 && item.pdfPage <= source.pdfPages);
      assert.ok(Number.isInteger(item.printedPage) && item.printedPage > 0);
      assert.equal(item.image, undefined);
    } else {
      assert.equal(doc.format,'article');
    }
    assert.ok(data.topics.includes(item.topic));
    assert.ok(item.rows.length >= 3);
    assert.ok(item.rows.every(row => row.length === 2));
    for (const field of ['insight','action','caveat']) assert.ok(item[field].length>20);
    continue;
  }
  const source = manifest.documents.find(x=>x.id===item.documentId);
  const capture = source.captures.find(x=>x.id===item.id);
  assert.ok(data.topics.includes(item.topic));
  assert.ok(item.pdfPage >= 1 && item.pdfPage <= source.pdfPages);
  assert.equal(capture.pdfPage,item.pdfPage);
  assert.equal(capture.printedPage,item.printedPage);
  assert.equal(capture.figure,item.figure);
  assert.deepEqual(capture.capture,item.capture);
  assert.equal(capture.image,item.image);
  const png = fs.readFileSync('.'+item.image);
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16),item.capture[2]-item.capture[0]);
  assert.equal(png.readUInt32BE(20),item.capture[3]-item.capture[1]);
  for (const field of ['insight','action','caveat','alt']) assert.ok(item[field].length>20);
}
assert.deepEqual(articleSources.articles[0].figures.abuseVictimsByYear, {'2023':72,'2024':161,'2025':184});
assert.equal(articleSources.articles[0].figures.facilitiesEverUsingRestraintsAsOf2025May.nursingHomes + articleSources.articles[0].figures.facilitiesEverUsingRestraintsAsOf2025May.groupHomes, 3940);
console.log(`Statistics: filters, saved state and provenance verified (${data.documents.length} sources, ${data.bookmarks.length} bookmarks).`);
