'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { guardXmlResources, DEFAULT_LIMITS } = require('../xml-resource-guard.cjs');

test('uses conservative finite defaults for XML structure and values', () => {
  assert.equal(DEFAULT_LIMITS.maxDepth, 128);
  assert.equal(DEFAULT_LIMITS.maxElements, 100000);
  assert.equal(DEFAULT_LIMITS.maxAttributesPerElement, 256);
  assert.equal(DEFAULT_LIMITS.maxTotalAttributes, 20000);
  assert.equal(DEFAULT_LIMITS.maxAttributeValueChars, 65536);
  assert.equal(DEFAULT_LIMITS.maxTextChars, 2 * 1024 * 1024);
});

test('counts nested elements and rejects excessive depth', () => {
  assert.equal(guardXmlResources('<root><a><b/></a></root>').elements, 3);
  const deep = '<a>'.repeat(5) + '</a>'.repeat(5);
  assert.throws(() => guardXmlResources(deep, { maxDepth: 4 }), { code: 'XML_DEPTH_LIMIT' });
});

test('rejects excessive total element count', () => {
  assert.throws(() => guardXmlResources('<r><a/><a/><a/></r>', { maxElements: 3 }), {
    code: 'XML_ELEMENT_LIMIT'
  });
});

test('rejects too many attributes on one element and across the document', () => {
  assert.throws(() => guardXmlResources('<r a="1" b="2"/>', { maxAttributesPerElement: 1 }), {
    code: 'XML_ATTRIBUTE_LIMIT'
  });
  assert.throws(() => guardXmlResources('<r a="1"><x b="2"/></r>', { maxTotalAttributes: 1 }), {
    code: 'XML_ATTRIBUTE_LIMIT'
  });
});

test('rejects excessive attribute values and aggregate text', () => {
  assert.throws(() => guardXmlResources('<r a="12345"/>', { maxAttributeValueChars: 4 }), {
    code: 'XML_ATTRIBUTE_VALUE_LIMIT'
  });
  assert.throws(() => guardXmlResources('<r>12345</r>', { maxTextChars: 4 }), {
    code: 'XML_TEXT_LIMIT'
  });
});

test('rejects DTDs and malformed XML in the streaming pass', () => {
  assert.throws(() => guardXmlResources('<!DOCTYPE r><r/>'), { code: 'XML_DOCTYPE_FORBIDDEN' });
  assert.throws(() => guardXmlResources('<r><x></r>'), { code: 'XML_NOT_WELL_FORMED' });
});

test('rejects invalid resource-limit configuration', () => {
  assert.throws(() => guardXmlResources('<r/>', { maxDepth: 0 }), {
    code: 'XML_LIMIT_CONFIGURATION'
  });
});


test('enforces the default element, aggregate-attribute, attribute-value and text ceilings', () => {
  const tooManyElements = '<root>' + '<x/>'.repeat(100000) + '</root>';
  assert.throws(() => guardXmlResources(tooManyElements), { code: 'XML_ELEMENT_LIMIT' });

  const attrs = Array.from({ length: 201 }, (_, i) => ' a' + i + '="v"').join('');
  const repeated = Array.from({ length: 100 }, () => '<x' + attrs + '/>').join('');
  assert.throws(() => guardXmlResources('<root>' + repeated + '</root>'), {
    code: 'XML_ATTRIBUTE_LIMIT'
  });

  const tooLongValue = '<root a="' + 'x'.repeat(65537) + '"/>';
  assert.throws(() => guardXmlResources(tooLongValue), {
    code: 'XML_ATTRIBUTE_VALUE_LIMIT'
  });

  const tooMuchText = '<root>' + 'x'.repeat(2 * 1024 * 1024 + 1) + '</root>';
  assert.throws(() => guardXmlResources(tooMuchText), { code: 'XML_TEXT_LIMIT' });
});

test('does not mistake declaration-like literals in comments and CDATA for a DTD', () => {
  const result = guardXmlResources('<root><!-- <!DOCTYPE fake> --><![CDATA[ <!DOCTYPE literal> ]]></root>');
  assert.equal(result.elements, 1);
});

test('still rejects a real DOCTYPE after comments and processing instructions', () => {
  assert.throws(
    () => guardXmlResources('<?note <!DOCTYPE fake>?><!-- harmless --><!DOCTYPE root><root/>'),
    { code: 'XML_DOCTYPE_FORBIDDEN' }
  );
});
