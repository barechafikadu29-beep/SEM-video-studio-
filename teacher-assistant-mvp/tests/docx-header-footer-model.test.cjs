'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { mergeHeaderFooterBlocks } = require('../docx-header-footer-model.cjs');
const { validateDocxModel } = require('../docx-normalized-model.cjs');

function model() {
  return {
    schemaVersion: 1,
    source: { format: 'docx', parser: 'Mammoth', parserVersion: '1.13.0' },
    document: { title: 'Sample lesson' },
    blocks: [{ id: 'body-0', kind: 'paragraph', text: 'Body text', order: 0 }]
  };
}

function metadata() {
  return {
    sectionWarnings: [],
    sectionMap: {
      sections: [
        {
          sectionIndex: 0,
          references: [
            { kind: 'header', variant: 'default', relationshipId: 'rHeader', partName: 'word/header1.xml' },
            { kind: 'footer', variant: 'first', relationshipId: 'rFooter', partName: 'word/footer1.xml' }
          ]
        },
        {
          sectionIndex: 1,
          references: [
            { kind: 'header', variant: 'default', relationshipId: 'rHeader', partName: 'word/header1.xml' }
          ]
        }
      ],
      warnings: []
    },
    headerFooterParts: [
      {
        partName: 'word/header1.xml',
        kind: 'header',
        warnings: [],
        blocks: [
          { id: 'hf-0', kind: 'paragraph', text: 'School name', order: 0 },
          { id: 'hf-1', kind: 'table', text: '', order: 1, tableDepth: 1 },
          { id: 'hf-2', kind: 'table_cell', text: 'Grade 4', order: 2, tableDepth: 1 }
        ]
      },
      {
        partName: 'word/footer1.xml',
        kind: 'footer',
        warnings: ['Dynamic field content requires review.'],
        blocks: [
          { id: 'hf-0', kind: 'paragraph', text: 'Page 1', order: 0 }
        ]
      }
    ]
  };
}

test('merges section-linked header/footer blocks without mutating the source model', () => {
  const source = model();
  const merged = mergeHeaderFooterBlocks(source, metadata());
  assert.equal(source.blocks.length, 1);
  assert.equal(merged.blocks.length, 11);
  assert.deepEqual(merged.blocks.map(block => block.order), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(merged.blocks[1].kind, 'header');
  assert.equal(merged.blocks[2].text, 'School name');
  assert.equal(merged.blocks[2].sectionIndex, 0);
  assert.equal(merged.blocks[2].headerFooterKind, 'header');
  assert.equal(merged.blocks[2].variant, 'default');
  assert.equal(merged.blocks[7].kind, 'header');
  assert.equal(merged.blocks[8].text, 'School name');
  assert.equal(merged.blocks[8].sectionIndex, 1);
  assert.ok(merged.warnings.some(w => w.includes('Dynamic field content')));
  assert.equal(validateDocxModel(merged), true);
});

test('duplicates shared header content per section while preserving source part identity', () => {
  const merged = mergeHeaderFooterBlocks(model(), metadata());
  const headerBlocks = merged.blocks.filter(block => block.headerFooterKind === 'header');
  assert.equal(headerBlocks.length, 8);
  assert.equal(new Set(headerBlocks.map(block => block.id)).size, headerBlocks.length);
  assert.ok(headerBlocks.every(block => block.sourcePart === 'word/header1.xml'));
});

test('propagates missing relationship warnings and keeps model warnings bounded', () => {
  const input = metadata();
  input.sectionMap.warnings.push({
    code: 'MISSING_SECTION_RELATIONSHIP',
    sectionIndex: 3,
    kind: 'header',
    variant: 'even',
    relationshipId: 'rMissing'
  });
  const merged = mergeHeaderFooterBlocks(model(), input);
  assert.ok(merged.warnings.some(w => w.includes('MISSING_SECTION_RELATIONSHIP')));
});

test('rejects missing or mismatched header/footer content for a mapped reference', () => {
  const input = metadata();
  input.headerFooterParts = input.headerFooterParts.filter(part => part.kind !== 'footer');
  assert.throws(() => mergeHeaderFooterBlocks(model(), input), {
    code: 'MISSING_HEADER_FOOTER_MODEL_PART'
  });
});

test('enforces normalized model block and text limits', () => {
  const input = metadata();
  assert.throws(
    () => mergeHeaderFooterBlocks(model(), input, { maxBlocks: 2 }),
    { code: 'BLOCK_LIMIT_EXCEEDED' }
  );
  const huge = metadata();
  huge.headerFooterParts[0].blocks = [{
    id: 'huge',
    kind: 'paragraph',
    text: 'x'.repeat(20001),
    order: 0
  }];
  assert.throws(() => mergeHeaderFooterBlocks(model(), huge), {
    code: 'BLOCK_TEXT_LIMIT'
  });
});


function repeatedHeaderMetadata(sectionCount, headerBlocks) {
  return {
    sectionWarnings: [],
    sectionMap: {
      sections: Array.from({ length: sectionCount }, (_, sectionIndex) => ({
        sectionIndex,
        references: [{
          kind: 'header',
          variant: 'default',
          relationshipId: 'rShared',
          partName: 'word/header1.xml'
        }]
      })),
      warnings: []
    },
    headerFooterParts: [{
      partName: 'word/header1.xml',
      kind: 'header',
      warnings: [],
      blocks: headerBlocks
    }]
  };
}

test('keeps body blocks first and appends section header/footer blocks in section order', () => {
  const input = repeatedHeaderMetadata(200, [
    { id: 'p0', kind: 'paragraph', text: 'Shared header', order: 0 }
  ]);
  const merged = mergeHeaderFooterBlocks(model(), input);
  assert.equal(merged.blocks[0].id, 'body-0');
  assert.equal(merged.blocks[1].sectionIndex, 0);
  assert.equal(merged.blocks[3].sectionIndex, 1);
  assert.equal(merged.blocks[merged.blocks.length - 1].sectionIndex, 199);
  assert.equal(merged.blocks.length, 401);
  assert.equal(validateDocxModel(merged), true);
});

test('rejects large repeated headers when merged block count exceeds the model limit', () => {
  const manyBlocks = Array.from({ length: 50 }, (_, i) => ({
    id: 'p' + i,
    kind: 'paragraph',
    text: 'line ' + i,
    order: i
  }));
  assert.throws(
    () => mergeHeaderFooterBlocks(model(), repeatedHeaderMetadata(200, manyBlocks)),
    { code: 'BLOCK_LIMIT_EXCEEDED' }
  );
});

test('rejects large repeated header text when merged total text exceeds the model limit', () => {
  const largeText = [{ id: 'large', kind: 'paragraph', text: 'x'.repeat(6000), order: 0 }];
  assert.throws(
    () => mergeHeaderFooterBlocks(model(), repeatedHeaderMetadata(200, largeText)),
    { code: 'TOTAL_TEXT_LIMIT' }
  );
});


test('rejects section gaps, excessive references and oversized metadata sets', () => {
  const gap = metadata();
  gap.sectionMap.sections[1].sectionIndex = 3;
  assert.throws(() => mergeHeaderFooterBlocks(model(), gap), {
    code: 'INVALID_HEADER_FOOTER_SECTION'
  });

  const tooManyReferences = metadata();
  tooManyReferences.sectionMap.sections[0].references = Array.from({ length: 7 }, (_, i) => ({
    kind: 'header',
    variant: ['default', 'first', 'even'][i % 3],
    relationshipId: 'r' + i,
    partName: 'word/header1.xml'
  }));
  assert.throws(() => mergeHeaderFooterBlocks(model(), tooManyReferences), {
    code: 'INVALID_HEADER_FOOTER_SECTION'
  });

  const tooManySections = repeatedHeaderMetadata(201, [
    { id: 'p0', kind: 'paragraph', text: 'header', order: 0 }
  ]);
  assert.throws(() => mergeHeaderFooterBlocks(model(), tooManySections), {
    code: 'INVALID_HEADER_FOOTER_MERGE_INPUT'
  });

  const tooManyParts = metadata();
  tooManyParts.headerFooterParts = Array.from({ length: 65 }, (_, i) => ({
    partName: 'word/header' + i + '.xml',
    kind: 'header',
    blocks: []
  }));
  assert.throws(() => mergeHeaderFooterBlocks(model(), tooManyParts), {
    code: 'INVALID_HEADER_FOOTER_MERGE_INPUT'
  });
});


test('preserves table header row and merged cell metadata when merging section content', () => {
  const input = metadata();
  input.headerFooterParts[0].blocks = [
    { id: 'row', kind: 'table_row', text: '', order: 0, tableDepth: 1, headerRow: true },
    { id: 'cell', kind: 'table_cell', text: 'Learning outcomes', order: 1, tableDepth: 1, headerCell: true, columnSpan: 2 }
  ];
  const merged = mergeHeaderFooterBlocks(model(), input);
  const row = merged.blocks.find(block => block.kind === 'table_row');
  const cell = merged.blocks.find(block => block.kind === 'table_cell');
  assert.equal(row.headerRow, true);
  assert.equal(cell.headerCell, true);
  assert.equal(cell.columnSpan, 2);
  assert.equal(validateDocxModel(merged), true);
});
