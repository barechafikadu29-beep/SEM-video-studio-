'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createDocxAdapter } = require('../docx-parser-adapter.cjs');

function validNormalized() {
  return {
    document: { title: 'Sample lesson plan' },
    blocks: [
      { id: 'b1', kind: 'heading', text: 'Learning objectives', order: 0 },
      { id: 'b2', kind: 'paragraph', text: 'Students identify key ideas.', order: 1 }
    ],
    warnings: []
  };
}

test('passes a buffer to Mammoth with external access disabled and images inert', async () => {
  let receivedInput;
  let receivedOptions;
  const adapter = createDocxAdapter({
    mammoth: {
      images: { imgElement(handler) { return handler; } },
      async convertToHtml(input, options) {
        receivedInput = input;
        receivedOptions = options;
        return { value: '<h1>Title</h1>', messages: [] };
      }
    },
    htmlToNormalizedModel: async () => validNormalized()
  });

  const buffer = Buffer.from('synthetic-docx-bytes');
  const model = await adapter.parseBuffer(buffer);

  assert.equal(receivedInput.buffer, buffer);
  assert.equal(receivedOptions.externalFileAccess, false);
  assert.deepEqual(await receivedOptions.convertImage({}), { src: '' });
  assert.equal(model.source.parser, 'mammoth');
  assert.equal(model.source.parserVersion, '1.13.0');
});

test('rejects non-buffer and empty input', async () => {
  const adapter = createDocxAdapter({
    mammoth: { images: { imgElement: handler => handler }, convertToHtml: async () => ({ value: '' }) },
    htmlToNormalizedModel: async () => validNormalized()
  });

  await assert.rejects(() => adapter.parseBuffer('not a buffer'), { code: 'INVALID_INPUT' });
  await assert.rejects(() => adapter.parseBuffer(Buffer.alloc(0)), { code: 'INVALID_INPUT' });
});

test('rejects input that exceeds configured size limit before parsing', async () => {
  let called = false;
  const adapter = createDocxAdapter({
    mammoth: { images: { imgElement: handler => handler }, convertToHtml: async () => { called = true; return { value: '' }; } },
    htmlToNormalizedModel: async () => validNormalized(),
    limits: { maxInputBytes: 4 }
  });

  await assert.rejects(() => adapter.parseBuffer(Buffer.from('12345')), {
    code: 'INPUT_LIMIT_EXCEEDED'
  });
  assert.equal(called, false);
});

test('rejects oversized converted HTML before normalization', async () => {
  let normalized = false;
  const adapter = createDocxAdapter({
    mammoth: { images: { imgElement: handler => handler }, convertToHtml: async () => ({ value: '123456', messages: [] }) },
    htmlToNormalizedModel: async () => { normalized = true; return validNormalized(); },
    limits: { maxHtmlCharacters: 5 }
  });

  await assert.rejects(() => adapter.parseBuffer(Buffer.from('docx')), {
    code: 'OUTPUT_LIMIT_EXCEEDED'
  });
  assert.equal(normalized, false);
});

test('validates normalized blocks and carries bounded parser warnings', async () => {
  const adapter = createDocxAdapter({
    mammoth: {
      images: { imgElement: handler => handler },
      convertToHtml: async () => ({
        value: '<p>Unicode: Afaan Oromoo, አማርኛ</p>',
        messages: [{ message: 'Unsupported style was ignored.' }]
      })
    },
    htmlToNormalizedModel: async () => validNormalized()
  });

  const model = await adapter.parseBuffer(Buffer.from('docx'));
  assert.equal(model.blocks[1].text, 'Students identify key ideas.');
  assert.deepEqual(model.warnings, ['Unsupported style was ignored.']);
});

test('rejects malformed normalizer output and invalid normalized block data', async () => {
  const malformed = createDocxAdapter({
    mammoth: { images: { imgElement: handler => handler }, convertToHtml: async () => ({ value: '<p>x</p>' }) },
    htmlToNormalizedModel: async () => null
  });
  await assert.rejects(() => malformed.parseBuffer(Buffer.from('docx')), {
    code: 'INVALID_NORMALIZED_OUTPUT'
  });

  const invalidBlock = createDocxAdapter({
    mammoth: { images: { imgElement: handler => handler }, convertToHtml: async () => ({ value: '<p>x</p>' }) },
    htmlToNormalizedModel: async () => ({
      document: {},
      blocks: [{ id: 'bad', kind: 'script', text: 'x', order: 0 }]
    })
  });
  await assert.rejects(() => invalidBlock.parseBuffer(Buffer.from('docx')), {
    code: 'INVALID_BLOCK_KIND'
  });
});

test('rejects unknown or unsafe parser limits', () => {
  assert.throws(() => createDocxAdapter({
    mammoth: { images: { imgElement: handler => handler }, convertToHtml: async () => ({ value: '' }) },
    htmlToNormalizedModel: async () => validNormalized(),
    limits: { maxInputBytes: 0 }
  }), { code: 'INVALID_LIMITS' });

  assert.throws(() => createDocxAdapter({
    mammoth: { images: { imgElement: handler => handler }, convertToHtml: async () => ({ value: '' }) },
    htmlToNormalizedModel: async () => validNormalized(),
    limits: { unlimited: 999 }
  }), { code: 'INVALID_LIMITS' });
});
