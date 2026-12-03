'use strict';

// Experimental in-memory package reader for section-linked header/footer parts.
// It does not extract files to disk, follow external relationships or run macros.
const { readDocxParts } = require('./docx-in-memory-parts.cjs');
const { extractDocxSectionMap } = require('./docx-section-package-poc.cjs');
const { normalizeHeaderFooterXml } = require('./docx-header-footer-xml-poc.cjs');
const { mergeHeaderFooterBlocks } = require('./docx-header-footer-model.cjs');

const MAX_HEADER_FOOTER_PARTS = 64;

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function extractDocxHeaderFooterPackage(input, options = {}) {
  const sectionMap = extractDocxSectionMap(input, options);
  if (sectionMap.parts.length > MAX_HEADER_FOOTER_PARTS) {
    fail('HEADER_FOOTER_PART_LIMIT', 'DOCX package references too many unique header/footer parts.');
  }

  const names = sectionMap.parts.map(part => part.partName);
  const extracted = names.length
    ? readDocxParts(input, names, options.partLimits || {})
    : { parts: new Map(), totalBytes: 0, partCount: 0 };

  const headerFooterParts = sectionMap.parts.map(part => {
    const xml = extracted.parts.get(part.partName);
    if (!xml) fail('MISSING_HEADER_FOOTER_PART', 'A mapped header/footer part was not loaded.');
    const normalized = normalizeHeaderFooterXml(xml, part.kind, options.xmlOptions || {});
    return Object.freeze({
      partName: part.partName,
      kind: part.kind,
      blocks: normalized.blocks,
      warnings: normalized.warnings
    });
  });

  return Object.freeze({
    sectionMap,
    headerFooterParts: Object.freeze(headerFooterParts),
    warnings: Object.freeze([
      ...sectionMap.warnings,
      ...headerFooterParts.flatMap(part => part.warnings)
    ].slice(0, 400)),
    loadedBytes: extracted.totalBytes
  });
}

function mergeDocxHeaderFooterPackage(input, normalizedBodyModel, options = {}) {
  const extraction = extractDocxHeaderFooterPackage(input, options);
  const model = mergeHeaderFooterBlocks(normalizedBodyModel, extraction, options.modelLimits || {});
  return Object.freeze({
    model,
    sectionMap: extraction.sectionMap,
    warnings: model.warnings,
    loadedBytes: extraction.loadedBytes
  });
}

module.exports = {
  extractDocxHeaderFooterPackage,
  mergeDocxHeaderFooterPackage,
  MAX_HEADER_FOOTER_PARTS
};
