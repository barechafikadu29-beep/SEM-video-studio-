'use strict';

// Adapter boundary for the future isolated DOCX parser.
// This module deliberately does not parse ZIP/XML or HTML itself.
const { validateDocxModel } = require('./docx-normalized-model.cjs');

const DEFAULT_LIMITS = Object.freeze({
  maxInputBytes: 10 * 1024 * 1024,
  maxHtmlCharacters: 2 * 1024 * 1024,
  maxWarnings: 200
});

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function createDocxAdapter({
  mammoth,
  htmlToNormalizedModel,
  parserVersion = '1.13.0',
  limits = {}
} = {}) {
  if (!mammoth || typeof mammoth.convertToHtml !== 'function') {
    fail('INVALID_PARSER', 'A Mammoth-compatible converter is required.');
  }
  if (typeof htmlToNormalizedModel !== 'function') {
    fail('INVALID_NORMALIZER', 'A reviewed HTML-to-model normalizer is required.');
  }
  if (!mammoth.images || typeof mammoth.images.imgElement !== 'function') {
    fail('INVALID_IMAGE_CONVERTER', 'Mammoth image-converter support is required so source images are not embedded.');
  }
  const inertImageConverter = mammoth.images.imgElement(() => Promise.resolve({ src: '' }));
  if (typeof parserVersion !== 'string' || !parserVersion.trim() || parserVersion.length > 100) {
    fail('INVALID_PARSER_VERSION', 'Parser version metadata is invalid.');
  }

  const effectiveLimits = { ...DEFAULT_LIMITS, ...limits };
  for (const [key, value] of Object.entries(effectiveLimits)) {
    if (!Object.hasOwn(DEFAULT_LIMITS, key) || !Number.isSafeInteger(value) || value < 1) {
      fail('INVALID_LIMITS', 'Parser limits must be positive safe integers with known names.');
    }
  }

  async function parseBuffer(buffer) {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
      fail('INVALID_INPUT', 'DOCX input must be a non-empty Node.js Buffer.');
    }
    if (buffer.length > effectiveLimits.maxInputBytes) {
      fail('INPUT_LIMIT_EXCEEDED', 'DOCX input exceeds the configured size limit.');
    }

    let converted;
    try {
      converted = await mammoth.convertToHtml(
        { buffer },
        {
          // Never permit the parser to resolve external file relationships.
          externalFileAccess: false,
          // Do not embed source images as data URLs in intermediate HTML.
          convertImage: inertImageConverter
        }
      );
    } catch (error) {
      const wrapped = new Error('DOCX conversion failed.');
      wrapped.code = 'DOCX_CONVERSION_FAILED';
      throw wrapped;
    }

    if (!converted || typeof converted.value !== 'string') {
      fail('INVALID_CONVERTER_OUTPUT', 'DOCX converter returned an invalid result.');
    }
    if (converted.value.length > effectiveLimits.maxHtmlCharacters) {
      fail('OUTPUT_LIMIT_EXCEEDED', 'Converted document exceeds the configured output limit.');
    }

    const parserWarnings = Array.isArray(converted.messages)
      ? converted.messages.slice(0, effectiveLimits.maxWarnings).map(item => {
          const message = item && typeof item.message === 'string'
            ? item.message
            : 'The DOCX parser reported an unspecified warning.';
          return message.slice(0, 300);
        })
      : [];

    // The normalizer must be a separately reviewed HTML parser. Do not render
    // converted HTML or pass it to the browser as trusted markup.
    const normalized = await htmlToNormalizedModel(converted.value);
    if (!normalized || typeof normalized !== 'object' || Array.isArray(normalized)) {
      fail('INVALID_NORMALIZED_OUTPUT', 'DOCX normalizer must return a document model object.');
    }

    const model = {
      schemaVersion: 1,
      source: {
        format: 'docx',
        parser: 'mammoth',
        parserVersion
      },
      document: normalized.document,
      blocks: normalized.blocks,
      warnings: [
        ...(Array.isArray(normalized.warnings) ? normalized.warnings : []),
        ...parserWarnings
      ].slice(0, effectiveLimits.maxWarnings)
    };

    validateDocxModel(model);
    return model;
  }

  return Object.freeze({ parseBuffer });
}

module.exports = { createDocxAdapter, DEFAULT_LIMITS };
