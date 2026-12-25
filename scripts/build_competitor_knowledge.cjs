const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

// Export the same trusted, repository-owned data used by the dashboard.
const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'assets/competitors-data.js'), 'utf8').replace(/\r\n/g, '\n');
const context = {window: {}};
vm.runInNewContext(source, context, {timeout: 2000});
const items = Object.entries(context.window.competitorData).map(([id, row]) => ({
  id, name: row.n, type: row.type, source: row.src, url: row.url,
  updatedAt: row.updatedAt || null,
  institutions: row.institutions,
  institutionEvidence: row.institutionEvidence,
  facts: row.facts, note: row.note, price50: row.price50,
  ...(row.sources ? {sources: row.sources} : {}),
}));
if (!items.length || items.some(row => !row.name || !row.price50?.checked)) throw new Error('Invalid competitor data');
// These original entries predate item-level dates. Do not display a guessed update.
const undatedOriginals = new Set([
  'allcare', 'jipangi', 'salary', 'planner', 'well', 'aicareplus', 'maeum', 'yoyangsys',
  'hyodol', 'happy', 'skt', 'caredoc', 'cleverus', 'inzinious', 'spacebank'
]);
const {isToday} = require('../assets/news-badge.js');
for (const row of items) {
  if (row.updatedAt === null && undatedOriginals.has(row.id)) continue;
  if (!isToday(row.updatedAt, Date.parse(row.updatedAt + 'T00:00:00+09:00'))) {
    throw Error(row.id + ': record the actual analysis update date as YYYY-MM-DD in updatedAt');
  }
}
const adjacentNotes = JSON.parse(fs.readFileSync(path.join(root, 'data/competitor_adjacent.json'), 'utf8'));
if (!Array.isArray(adjacentNotes) || adjacentNotes.some(row => !row.id || !row.name || !row.url || !row.checked)) throw new Error('Invalid adjacent notes');
const output = JSON.stringify({schemaVersion: 1, sourceHash: crypto.createHash('sha256').update(source).digest('hex'), items, adjacentNotes}, null, 2) + '\n';
const destination = path.join(root, 'data/competitor_knowledge.json');
if (process.argv.includes('--check')) {
  if (fs.readFileSync(destination, 'utf8') !== output) throw new Error('Regenerate competitor knowledge');
} else {
  fs.writeFileSync(destination, output);
  console.log(`Exported ${items.length} competitors`);
}
