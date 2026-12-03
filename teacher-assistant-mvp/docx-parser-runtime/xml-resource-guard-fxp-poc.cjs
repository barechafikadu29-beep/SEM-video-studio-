'use strict';

// Development-only candidate guard using the maintained FXP XML tokenizer.
// It builds no DOM/tree; all limits are enforced while tokens are emitted.
const imported = require('@nodable/flexible-xml-parser');
const XMLParser = imported.default || imported.XMLParser || imported;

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

function guardXmlResourcesFxp(source, overrides = {}) {
  const limits = { ...DEFAULT_LIMITS, ...overrides };
  for (const [key, value] of Object.entries(limits)) {
    if (!Number.isSafeInteger(value) || value < 1) {
      throw limitError('XML_LIMIT_CONFIGURATION', 'Invalid XML resource limit: ' + key);
    }
  }
  if (source.includes('<!DOCTYPE')) {
    throw limitError('XML_DOCTYPE_FORBIDDEN', 'DOCTYPE declarations are not permitted.');
  }

  class GuardBuilder {
    constructor() {
      this.depth = 0;
      this.elements = 0;
      this.attributesInElement = 0;
      this.totalAttributes = 0;
      this.textChars = 0;
    }
    addElement() {
      this.depth += 1;
      this.elements += 1;
      this.attributesInElement = 0;
      if (this.depth > limits.maxDepth) {
        throw limitError('XML_DEPTH_LIMIT', 'XML nesting depth exceeds its configured limit.');
      }
      if (this.elements > limits.maxElements) {
        throw limitError('XML_ELEMENT_LIMIT', 'XML element count exceeds its configured limit.');
      }
    }
    closeElement() {
      if (this.depth > 0) this.depth -= 1;
    }
    addAttribute(name, value) {
      this.attributesInElement += 1;
      this.totalAttributes += 1;
      if (this.attributesInElement > limits.maxAttributesPerElement ||
          this.totalAttributes > limits.maxTotalAttributes) {
        throw limitError('XML_ATTRIBUTE_LIMIT', 'XML attribute count exceeds its configured limit.');
      }
      if (typeof value !== 'string' || value.length > limits.maxAttributeValueChars) {
        throw limitError('XML_ATTRIBUTE_VALUE_LIMIT', 'XML attribute value exceeds its configured limit.');
      }
    }
    addValue(value) {
      this.textChars += String(value).length;
      if (this.textChars > limits.maxTextChars) {
        throw limitError('XML_TEXT_LIMIT', 'XML text content exceeds its configured limit.');
      }
    }
    addLiteral(value) { this.addValue(value); }
    addComment() {}
    addInstruction() {}
    addDeclaration() {}
    addInputEntities() {
      throw limitError('XML_DOCTYPE_FORBIDDEN', 'DOCTYPE declarations are not permitted.');
    }
    onStopNode() {}
    onExit() {}
    getOutput() {
      return Object.freeze({
        depth: this.depth,
        elements: this.elements,
        totalAttributes: this.totalAttributes,
        textChars: this.textChars
      });
    }
  }

  const factory = {
    getInstance() { return new GuardBuilder(); }
  };
  const parser = new XMLParser({
    OutputBuilder: factory,
    skip: { attributes: false, whitespaceText: false, cdata: false },
    attributes: { duplicate: 'throw' },
    limits: {
      maxNestedTags: limits.maxDepth,
      maxAttributesPerTag: limits.maxAttributesPerElement
    },
    doctypeOptions: { enabled: false }
  });

  try {
    const result = parser.parse(source);
    return result;
  } catch (error) {
    if (error && typeof error.code === 'string' && error.code.startsWith('XML_')) throw error;
    if (error && error.code === 'LIMIT_MAX_NESTED_TAGS') {
      throw limitError('XML_DEPTH_LIMIT', 'XML nesting depth exceeds its configured limit.');
    }
    if (error && error.code === 'LIMIT_MAX_ATTRIBUTES') {
      throw limitError('XML_ATTRIBUTE_LIMIT', 'XML attribute count exceeds its configured limit.');
    }
    const wrapped = limitError('XML_NOT_WELL_FORMED', 'XML part failed strict streaming validation.');
    wrapped.cause = error;
    throw wrapped;
  }
}

module.exports = { guardXmlResourcesFxp, DEFAULT_LIMITS };
