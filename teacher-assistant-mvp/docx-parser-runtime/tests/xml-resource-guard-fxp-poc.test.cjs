'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { guardXmlResourcesFxp } = require('../xml-resource-guard-fxp-poc.cjs');

test('FXP candidate guard emits bounded structural metrics without a tree', () => {
  const result = guardXmlResourcesFxp('<root a="1"><child>lesson</child></root>');
  assert.deepEqual(result, {
    depth: 0,
    elements: 2,
    totalAttributes: 1,
    textChars: 6
  });
});

test('FXP candidate enforces nesting and element count limits', () => {
  assert.throws(
    () => guardXmlResourcesFxp('<a>'.repeat(5) + '</a>'.repeat(5), { maxDepth: 4 }),
    { code: 'XML_DEPTH_LIMIT' }
  );
  assert.throws(
    () => guardXmlResourcesFxp('<r><a/><a/><a/></r>', { maxElements: 3 }),
    { code: 'XML_ELEMENT_LIMIT' }
  );
});

test('FXP candidate enforces per-element and aggregate attribute limits', () => {
  assert.throws(
    () => guardXmlResourcesFxp('<r a="1" b="2"/>', { maxAttributesPerElement: 1 }),
    { code: 'XML_ATTRIBUTE_LIMIT' }
  );
  assert.throws(
    () => guardXmlResourcesFxp('<r a="1"><x b="2"/></r>', { maxTotalAttributes: 1 }),
    { code: 'XML_ATTRIBUTE_LIMIT' }
  );
  assert.throws(
    () => guardXmlResourcesFxp('<r a="12345"/>', { maxAttributeValueChars: 4 }),
    { code: 'XML_ATTRIBUTE_VALUE_LIMIT' }
  );
});

test('FXP candidate enforces aggregate text and rejects malformed XML', () => {
  assert.throws(
    () => guardXmlResourcesFxp('<r>12345</r>', { maxTextChars: 4 }),
    { code: 'XML_TEXT_LIMIT' }
  );
  assert.throws(
    () => guardXmlResourcesFxp('<r><a></r>'),
    { code: 'XML_NOT_WELL_FORMED' }
  );
  assert.throws(
    () => guardXmlResourcesFxp('<r a="1" a="2"/>'),
    { code: 'XML_NOT_WELL_FORMED' }
  );
});

test('FXP candidate rejects DTDs and invalid resource configurations', () => {
  assert.throws(
    () => guardXmlResourcesFxp('<!DOCTYPE r><r/>'),
    { code: 'XML_DOCTYPE_FORBIDDEN' }
  );
  assert.throws(
    () => guardXmlResourcesFxp('<r/>', { maxDepth: 0 }),
    { code: 'XML_LIMIT_CONFIGURATION' }
  );
});

test('FXP candidate rejects the default resource ceilings', () => {
  assert.throws(
    () => guardXmlResourcesFxp('<r>' + '<x/>'.repeat(100000) + '</r>'),
    { code: 'XML_ELEMENT_LIMIT' }
  );
  const attrs = Array.from({ length: 201 }, (_, i) => ' a' + i + '="v"').join('');
  const repeated = Array.from({ length: 100 }, () => '<x' + attrs + '/>').join('');
  assert.throws(() => guardXmlResourcesFxp('<root>' + repeated + '</root>'), {
    code: 'XML_ATTRIBUTE_LIMIT'
  });
  assert.throws(
    () => guardXmlResourcesFxp('<root a="' + 'x'.repeat(65537) + '"/>'),
    { code: 'XML_ATTRIBUTE_VALUE_LIMIT' }
  );
  assert.throws(
    () => guardXmlResourcesFxp('<root>' + 'x'.repeat(2 * 1024 * 1024 + 1) + '</root>'),
    { code: 'XML_TEXT_LIMIT' }
  );
});
