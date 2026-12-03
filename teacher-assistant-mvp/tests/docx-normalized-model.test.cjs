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

test('rejects duplicate block identifiers and order values', () => {
  const duplicateId = validModel();
  duplicateId.blocks.push({ ...duplicateId.blocks[0], order: 1 });
  assert.throws(() => validateDocxModel(duplicateId), { code: 'DUPLICATE_BLOCK_ID' });
  const duplicateOrder = validModel();
  duplicateOrder.blocks.push({ id: 'block-002', kind: 'paragraph', text: 'Second', order: 0 });
  assert.throws(() => validateDocxModel(duplicateOrder), { code: 'DUPLICATE_BLOCK_ORDER' });
});

test('rejects Windows-style and URI-like package part references', () => {
  const windowsPath = validModel();
  windowsPath.blocks[0].location.part = 'word\\\\..\\\\outside.xml';
  assert.throws(() => validateDocxModel(windowsPath), { code: 'INVALID_LOCATION' });
  const uriPath = validModel();
  uriPath.blocks[0].location.part = 'file:outside.xml';
  assert.throws(() => validateDocxModel(uriPath), { code: 'INVALID_LOCATION' });
});

test('rejects invalid custom validation limits', () => {
  assert.throws(() => validateDocxModel(validModel(), { maxBlocks: -1 }), { code: 'INVALID_LIMITS' });
  assert.throws(() => validateDocxModel(validModel(), { maxTotalText: Infinity }), { code: 'INVALID_LIMITS' });
});


function headerFooterBlock(overrides = {}) {
  return {
    id: 'hf-0',
    kind: 'paragraph',
    text: 'School name',
    order: 1,
    sectionIndex: 0,
    headerFooterKind: 'header',
    variant: 'default',
    relationshipId: 'rId1',
    sourcePart: 'word/header1.xml',
    location: { sectionIndex: 0 },
    ...overrides
  };
}

test('accepts complete section-linked header/footer metadata', () => {
  const model = validModel();
  model.blocks.push(headerFooterBlock());
  assert.equal(validateDocxModel(model), true);
});

test('rejects incomplete or invalid header/footer metadata', () => {
  const incomplete = validModel();
  incomplete.blocks[0] = headerFooterBlock({ relationshipId: undefined });
  assert.throws(() => validateDocxModel(incomplete), {
    code: 'INCOMPLETE_HEADER_FOOTER_METADATA'
  });

  const invalidKind = validModel();
  invalidKind.blocks[0] = headerFooterBlock({ headerFooterKind: 'body' });
  assert.throws(() => validateDocxModel(invalidKind), {
    code: 'INVALID_HEADER_FOOTER_KIND'
  });

  const invalidVariant = validModel();
  invalidVariant.blocks[0] = headerFooterBlock({ variant: 'odd' });
  assert.throws(() => validateDocxModel(invalidVariant), {
    code: 'INVALID_HEADER_FOOTER_VARIANT'
  });

  const invalidRelationship = validModel();
  invalidRelationship.blocks[0] = headerFooterBlock({ relationshipId: '../rId1' });
  assert.throws(() => validateDocxModel(invalidRelationship), {
    code: 'INVALID_RELATIONSHIP_ID'
  });
});

test('rejects unsafe header/footer source part names', () => {
  for (const sourcePart of [
    '../header.xml',
    '/word/header.xml',
    'word\\header.xml',
    'word/%68eader.xml',
    'word/header.xml?query',
    'word/header.xml#fragment',
    'word/../header.xml',
    'word/./header.xml',
    'word/\0header.xml'
  ]) {
    const model = validModel();
    model.blocks[0] = headerFooterBlock({ sourcePart });
    assert.throws(() => validateDocxModel(model), {
      code: 'INVALID_SOURCE_PART'
    });
  }
});

test('validates header/footer wrapper, section index and structural metadata', () => {
  const wrongWrapper = validModel();
  wrongWrapper.blocks[0] = headerFooterBlock({ kind: 'footer' });
  assert.throws(() => validateDocxModel(wrongWrapper), {
    code: 'INVALID_HEADER_FOOTER_WRAPPER'
  });

  const badSection = validModel();
  badSection.blocks[0] = headerFooterBlock({ sectionIndex: 200, location: { sectionIndex: 200 } });
  assert.throws(() => validateDocxModel(badSection), {
    code: 'INVALID_SECTION_INDEX'
  });

  const mismatch = validModel();
  mismatch.blocks[0] = headerFooterBlock({
    sectionIndex: 1,
    location: { sectionIndex: 0 }
  });
  assert.throws(() => validateDocxModel(mismatch), {
    code: 'SECTION_INDEX_MISMATCH'
  });

  const badDepth = validModel();
  badDepth.blocks[0].tableDepth = 33;
  assert.throws(() => validateDocxModel(badDepth), { code: 'INVALID_TABLE_DEPTH' });

  const badSpan = validModel();
  badSpan.blocks[0].columnSpan = 0;
  assert.throws(() => validateDocxModel(badSpan), { code: 'INVALID_CELL_SPAN' });
});
