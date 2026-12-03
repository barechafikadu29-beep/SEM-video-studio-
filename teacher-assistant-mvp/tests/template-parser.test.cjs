const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync('teacher-assistant-mvp/template-builder.html', 'utf8');
const start = html.indexOf('function parseCsv(text){');
const end = html.indexOf('\nfunction detect(text,ext){', start);
assert.ok(start >= 0 && end > start, 'CSV parser function must exist in the builder');
const parserSource = html.slice(start, end) + '\nparseCsv;';
const parseCsv = vm.runInNewContext(parserSource);

test('parses ordinary CSV and CRLF rows', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(parseCsv('Date,Subject\r\nMonday,Science\r\n'))), [
    ['Date', 'Subject'], ['Monday', 'Science']
  ]);
});

test('supports quoted commas, escaped quotes, and embedded newlines', () => {
  const result = parseCsv('Topic,Description\nScience,"Cells, plants"\nStory,"A ""bright"" day\nfor learning"');
  assert.deepEqual(JSON.parse(JSON.stringify(result)), [
    ['Topic', 'Description'],
    ['Science', 'Cells, plants'],
    ['Story', 'A "bright" day\nfor learning']
  ]);
});

test('rejects unclosed quotation marks', () => {
  assert.throws(() => parseCsv('Topic,Description\nScience,"unfinished'), /unclosed quotation mark/);
});

test('rejects characters after a closing quote', () => {
  assert.throws(() => parseCsv('Topic,Description\nScience,"good"extra'), /extra characters/);
});

test('rejects quotation marks in the middle of an unquoted cell', () => {
  assert.throws(() => parseCsv('Topic,Description\nSci"ence,good'), /invalid position/);
});

test('rejects inconsistent column counts', () => {
  assert.throws(() => parseCsv('A,B\n1,2\n3,4,5'), /row 3 has 3 columns/);
});

test('allows blank lines without changing the header column count', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(parseCsv('A,B\n\n1,2\n'))), [['A', 'B'], ['1', '2']]);
});
