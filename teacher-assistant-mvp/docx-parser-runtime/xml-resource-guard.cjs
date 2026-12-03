'use strict';

// Streaming, fail-closed resource guard for untrusted OOXML XML parts.
// The byte limit is applied by the caller before this parser is invoked.
const { SaxesParser } = require('saxes');

const DEFAULT_LIMITS = Object.freeze({
  maxDepth: 128,
  maxElements: 100000,
  maxAttributesPerElement: 256,
  maxTotalAttributes: 20000,
  maxAttributeValueChars: 65536,
  maxTextChars: 2 * 1024 * 1024
});

function limitError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function guardXmlResources(source, overrides = {}) {
  const limits = { ...DEFAULT_LIMITS, ...overrides };
  for (const [key, value] of Object.entries(limits)) {
    if (!Number.isSafeInteger(value) || value < 1) {
      throw limitError('XML_LIMIT_CONFIGURATION', 'Invalid XML resource limit: ' + key);
    }
  }

  let depth = 0;
  let elements = 0;
  let attributesInElement = 0;
  let totalAttributes = 0;
  let textChars = 0;
  let parserError = null;

  const parser = new SaxesParser({ xmlns: true, fragment: false });
  parser.onopentagstart = () => {
    attributesInElement = 0;
  };
  parser.onattribute = attribute => {
    attributesInElement += 1;
    totalAttributes += 1;
    if (attributesInElement > limits.maxAttributesPerElement ||
        totalAttributes > limits.maxTotalAttributes) {
      throw limitError('XML_ATTRIBUTE_LIMIT', 'XML attribute count exceeds its configured limit.');
    }
    if (typeof attribute.value !== 'string' ||
        attribute.value.length > limits.maxAttributeValueChars) {
      throw limitError('XML_ATTRIBUTE_VALUE_LIMIT', 'XML attribute value exceeds its configured limit.');
    }
  };
  parser.onopentag = () => {
    depth += 1;
    elements += 1;
    if (depth > limits.maxDepth) {
      throw limitError('XML_DEPTH_LIMIT', 'XML nesting depth exceeds its configured limit.');
    }
    if (elements > limits.maxElements) {
      throw limitError('XML_ELEMENT_LIMIT', 'XML element count exceeds its configured limit.');
    }
  };
  parser.onclosetag = () => {
    depth -= 1;
  };
  const countText = value => {
    textChars += value.length;
    if (textChars > limits.maxTextChars) {
      throw limitError('XML_TEXT_LIMIT', 'XML text content exceeds its configured limit.');
    }
  };
  parser.ontext = countText;
  parser.oncdata = countText;
  parser.ondoctype = () => {
    throw limitError('XML_DOCTYPE_FORBIDDEN', 'DOCTYPE declarations are not permitted.');
  };
  parser.onerror = error => {
    parserError = error;
    throw limitError('XML_NOT_WELL_FORMED', 'XML part is not well formed.');
  };

  try {
    parser.write(source).close();
  } catch (error) {
    if (error && error.code && error.code.startsWith('XML_')) throw error;
    const wrapped = limitError('XML_NOT_WELL_FORMED', 'XML part failed strict streaming validation.');
    wrapped.cause = error;
    throw wrapped;
  }
  if (parserError) {
    const wrapped = limitError('XML_NOT_WELL_FORMED', 'XML part is not well formed.');
    wrapped.cause = parserError;
    throw wrapped;
  }
  return Object.freeze({ depth: 0, elements, totalAttributes, textChars });
}

module.exports = { guardXmlResources, DEFAULT_LIMITS };
