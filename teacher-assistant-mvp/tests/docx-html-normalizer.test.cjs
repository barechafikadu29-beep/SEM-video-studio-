'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHtmlNormalizer, LIMITS } = require('../docx-html-normalizer.cjs');

const text = value => ({ nodeName: '#text', value });
const el = (tagName, ...childNodes) => ({ nodeName: tagName, tagName, childNodes });
const doc = (...childNodes) => ({ nodeName: '#document', childNodes });

function normalizerFor(tree) {
  let received;
  const normalize = createHtmlNormalizer({
    parse(html) {
      received = html;
      return tree;
    }
  });
  return { normalize, getReceived: () => received };
}

test('maps headings, paragraphs, lists, tables and multilingual Unicode to ordered blocks', async () => {
  const tree = doc(
    el('html', el('body',
      el('h1', text('Lesson plan')),
      el('h2', text('Kaayyoo barnootaa / የትምህርት ዓላማ')),
      el('p', text('Students learn '), el('strong', text('safely')), text('.')),
      el('ol',
        el('li', text('First activity')),
        el('li', text('Second activity'),
          el('ul', el('li', text('Nested step')))
        )
      ),
      el('table', el('tbody',
        el('tr', el('th', text('Stage')), el('th', text('Time'))),
        el('tr', el('td', text('Practice')), el('td', text('15 minutes')))
      ))
    ))
  );
  const { normalize, getReceived } = normalizerFor(tree);
  const model = await normalize('<h1>untrusted input is parsed, not rendered</h1>');

  assert.equal(getReceived(), '<h1>untrusted input is parsed, not rendered</h1>');
  assert.equal(model.document.title, 'Lesson plan');
  assert.deepEqual(model.blocks.map(block => block.kind), [
    'title', 'heading', 'paragraph',
    'list_item', 'list_item', 'list_item',
    'table', 'table_row', 'table_cell', 'table_cell',
    'table_row', 'table_cell', 'table_cell'
  ]);
  assert.equal(model.blocks[1].text, 'Kaayyoo barnootaa / የትምህርት ዓላማ');
  assert.equal(model.blocks[2].text, 'Students learn safely.');
  assert.equal(model.blocks[3].listType, 'number');
  assert.equal(model.blocks[5].listDepth, 2);
  assert.equal(model.blocks[8].headerCell, true);
  assert.equal(model.blocks[12].text, '15 minutes');
  assert.deepEqual(model.blocks.map(block => block.order), model.blocks.map((_, index) => index));
});

test('preserves ordinary letters while normalizing whitespace and non-breaking spaces', async () => {
  const { normalize } = normalizerFor(doc(el('body',
    el('p', text('Teaching Afaan Oromoo\tand Amharic\u00a0together'))
  )));
  const model = await normalize('<p>fixture</p>');
  assert.equal(model.blocks[0].text, 'Teaching Afaan Oromoo and Amharic together');
});

test('preserves explicit line breaks as actual newlines', async () => {
  const { normalize } = normalizerFor(doc(el('body',
    el('p', text('Line one'), el('br'), text('Line two'))
  )));
  const model = await normalize('<p>fixture</p>');
  assert.equal(model.blocks[0].text, 'Line one\nLine two');
});

test('omits active embedded content and marks images without retaining markup or attributes', async () => {
  const tree = doc(
    el('body',
      el('p', text('Visible text')),
      el('script', text('alert(1)')),
      el('iframe', text('remote content')),
      el('img')
    )
  );
  const { normalize } = normalizerFor(tree);
  const model = await normalize('<p>ignored test input</p>');

  assert.equal(model.blocks[0].text, 'Visible text');
  assert.equal(model.blocks.some(block => block.text.includes('alert')), false);
  assert.equal(model.blocks.some(block => block.text.includes('remote')), false);
  assert.equal(model.blocks.at(-1).kind, 'image_placeholder');
  assert.equal(model.warnings.length, 3);
});

test('reduces unrecognized elements to plain text and emits a warning', async () => {
  const { normalize } = normalizerFor(doc(el('body', el('custom-widget', text('Readable fallback')))));
  const model = await normalize('<custom-widget>Readable fallback</custom-widget>');
  assert.equal(model.blocks[0].kind, 'unknown');
  assert.equal(model.blocks[0].text, 'Readable fallback');
  assert.match(model.warnings[0], /Unrecognized document element/);
});

test('rejects invalid input, excessive HTML and parser failures', async () => {
  const { normalize } = normalizerFor(doc());
  await assert.rejects(() => normalize(null), { code: 'INVALID_HTML' });
  await assert.rejects(() => normalize('x'.repeat(LIMITS.maxHtmlCharacters + 1)), {
    code: 'HTML_LIMIT_EXCEEDED'
  });

  const broken = createHtmlNormalizer({ parse() { throw new Error('parser detail'); } });
  await assert.rejects(() => broken('<p>x</p>'), { code: 'HTML_PARSE_FAILED' });
});

test('enforces block and total-text bounds', async () => {
  const tooMany = normalizerFor(doc(el('body',
    ...Array.from({ length: LIMITS.maxBlocks + 1 }, (_, i) => el('p', text('p' + i)))
  ))).normalize;
  await assert.rejects(() => tooMany('<p>many</p>'), { code: 'BLOCK_LIMIT_EXCEEDED' });

  const tooMuchText = normalizerFor(doc(el('body',
    el('p', text('x'.repeat(LIMITS.maxTextPerBlock + 1)))
  ))).normalize;
  await assert.rejects(() => tooMuchText('<p>large</p>'), { code: 'BLOCK_TEXT_LIMIT' });
});

test('requires an injected parser and rejects an invalid parser tree', async () => {
  assert.throws(() => createHtmlNormalizer(), { code: 'INVALID_HTML_PARSER' });
  const invalidTree = createHtmlNormalizer({ parse: () => null });
  await assert.rejects(() => invalidTree('<p>x</p>'), { code: 'HTML_PARSE_FAILED' });
});
