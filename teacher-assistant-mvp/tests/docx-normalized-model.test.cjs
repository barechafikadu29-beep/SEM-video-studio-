const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validateDocxModel } = require('../docx-normalized-model.cjs');

function validModel() {
  return {
    schemaVersion: 1,
    source: { format: 'docx', parser: 'sem-docx-adapter', parserVersion: '0.1.0' },
    document: { title: null, languageHints: [] },
    blocks: [{
      id: 'block-001',
      kind: 'heading',
      text: 'Kaayyoo barnootaa',
      order: 0,
      location: { part: 'word/document.xml', paragraphIndex: 0 },
      confidence: 1,
      warnings: []
    }]
  };
}

test('accepts a valid normalized DOCX model and Unicode text', () => {
  assert.equal(validateDocxModel(validModel()), true);
});

test('rejects non-object parser output', () => {
  assert.throws(() => validateDocxModel('<xml/>'), { code: 'INVALID_MODEL' });
});

test('rejects unsupported schema versions and non-DOCX source types', () => {
  const wrongVersion = validModel();
  wrongVersion.schemaVersion = 2;
  assert.throws(() => validateDocxModel(wrongVersion), { code: 'UNSUPPORTED_SCHEMA' });
  const wrongFormat = validModel();
  wrongFormat.source.format = 'pdf';
  assert.throws(() => validateDocxModel(wrongFormat), { code: 'INVALID_SOURCE' });
});

test('rejects executable or unknown block kinds', () => {
  const model = validModel();
  model.blocks[0].kind = 'html';
  assert.throws(() => validateDocxModel(model), { code: 'INVALID_BLOCK_KIND' });
});

test('rejects unsafe package paths and negative source indexes', () => {
  const traversal = validModel();
  traversal.blocks[0].location.part = '../outside.xml';
  assert.throws(() => validateDocxModel(traversal), { code: 'INVALID_LOCATION' });
  const negative = validModel();
  negative.blocks[0].location.paragraphIndex = -1;
  assert.throws(() => validateDocxModel(negative), { code: 'INVALID_LOCATION' });
});

test('rejects invalid confidence and oversized text', () => {
  const confidence = validModel();
  confidence.blocks[0].confidence = 1.2;
  assert.throws(() => validateDocxModel(confidence), { code: 'INVALID_CONFIDENCE' });
  const largeText = validModel();
  largeText.blocks[0].text = 'x'.repeat(20001);
  assert.throws(() => validateDocxModel(largeText), { code: 'BLOCK_TEXT_LIMIT' });
});

test('enforces document block and aggregate text limits', () => {
  const tooMany = validModel();
  tooMany.blocks = Array.from({ length: 10001 }, (_, i) => ({
    id: 'b' + i, kind: 'paragraph', text: '', order: i
  }));
  assert.throws(() => validateDocxModel(tooMany), { code: 'BLOCK_LIMIT_EXCEEDED' });
  const tooMuchText = validModel();
  tooMuchText.blocks = [
    { id: 'a', kind: 'paragraph', text: 'x'.repeat(15000), order: 0 },
    { id: 'b', kind: 'paragraph', text: 'x'.repeat(15000), order: 1 }
  ];
  assert.throws(() => validateDocxModel(tooMuchText, { maxTextPerBlock: 20000, maxTotalText: 20000 }), { code: 'TOTAL_TEXT_LIMIT' });
});

test('rejects malformed warning metadata', () => {
  const model = validModel();
  model.blocks[0].warnings = ['x'.repeat(301)];
  assert.throws(() => validateDocxModel(model), { code: 'INVALID_WARNINGS' });
});
