'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseLessonTemplate, MAX_FILE_BYTES } = require('../lesson-template-parser.js');

function parse(fileName, content, mimeType) {
  return parseLessonTemplate({ fileName, mimeType, bytes: Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8') });
}

test('parses Markdown headings as separate sections and preserves Unicode and line breaks', () => {
  const result = parse('teacher-template.md', '# Mata-duree\nBarattoonni fractions baratu.\n\n## አላማ\nተማሪዎች ይማራሉ።\n');
  assert.equal(result.format, 'md');
  assert.deepEqual(result.sections.map(section => section.label), ['Mata-duree', 'አላማ']);
  assert.equal(result.sections[0].value, 'Barattoonni fractions baratu.');
  assert.equal(result.sections[1].value, 'ተማሪዎች ይማራሉ።');
});
test('treats plain text as one inert section and preserves internal line breaks', () => {
  const result = parse('template.txt', 'Opening activity\nTeacher models\nLearners practise', 'text/plain');
  assert.equal(result.sections.length, 1);
  assert.equal(result.sections[0].label, 'Imported text');
  assert.equal(result.sections[0].value, 'Opening activity\nTeacher models\nLearners practise');
});
test('parses CSV quoted commas, escaped quotes and TSV as plain text', () => {
  const csv = parse('lesson.csv', 'Title,Activities,Notes\nFractions,"Pairs compare, explain","Say ""why""."\n', 'text/csv');
  assert.deepEqual(csv.sections.map(section => section.value), ['Fractions', 'Pairs compare, explain', 'Say "why".']);
  const tsv = parse('lesson.tsv', 'Title\tObjectives\nBarnoota\tBarattoonni ይማራሉ።\n', 'text/tab-separated-values');
  assert.equal(tsv.sections[1].value, 'Barattoonni ይማራሉ።');
});
test('parses a flat JSON object containing only string fields', () => {
  const result = parse('template.json', JSON.stringify({ title: 'Fractions', objectives: 'Compare 1/2 and 1/3', approach: 'Teacher-selected' }), 'application/json');
  assert.deepEqual(result.sections.map(section => section.sourceKey), ['title', 'objectives', 'approach']);
});
test('parses the explicit JSON sections shape', () => {
  const result = parse('template.json', JSON.stringify({ sections: [
    { title: 'Objectives', content: 'ተማሪዎች ይለያሉ።' }, { title: 'Activities', content: 'Pair discussion' }
  ] }));
  assert.equal(result.sections[0].value, 'ተማሪዎች ይለያሉ።');
});
test('rejects malformed JSON, unsupported nested values and dangerous keys', () => {
  assert.throws(() => parse('template.json', '{"title":'), /malformed/i);
  assert.throws(() => parse('template.json', JSON.stringify({ lesson: { title: 'Nested' } })), /string value/i);
  assert.throws(() => parse('template.json', '{"__proto__":"bad"}'), /safe name/i);
});
test('rejects unsupported extensions and explicit MIME mismatches', () => {
  assert.throws(() => parse('template.docx', 'not a docx'), /unsupported file type/i);
  assert.throws(() => parse('template.json', '{"title":"Hi"}', 'text/plain'), /does not match/i);
  assert.throws(() => parse('template.csv', 'Title,Value\nOne,Two', 'application/json'), /does not match/i);
});
test('rejects malformed delimited data, duplicate headers and extra records', () => {
  assert.throws(() => parse('template.csv', 'Title,Notes\nOne,"not closed'), /unclosed quoted/i);
  assert.throws(() => parse('template.csv', 'Title,title\nOne,Two'), /unique/i);
  assert.throws(() => parse('template.csv', 'Title,Notes\nOne,Two\nThree,Four'), /one template record/i);
  assert.throws(() => parse('template.tsv', 'Title\tNotes\nOne'), /same number/i);
});
test('rejects invalid UTF-8 and files larger than 1 MiB before parsing', () => {
  assert.throws(() => parseLessonTemplate({ fileName: 'template.txt', bytes: Buffer.from([0xc3, 0x28]) }), /valid UTF-8/i);
  assert.throws(() => parseLessonTemplate({ fileName: 'template.txt', bytes: Buffer.alloc(MAX_FILE_BYTES + 1, 65) }), /1 MiB/i);
});
test('does not execute or interpret formula-like cell content', () => {
  const result = parse('template.csv', 'Title,Formula\nLesson,"=HYPERLINK(""https://example.invalid"",""click"")"\n');
  assert.equal(result.sections[1].value, '=HYPERLINK("https://example.invalid","click")');
});
