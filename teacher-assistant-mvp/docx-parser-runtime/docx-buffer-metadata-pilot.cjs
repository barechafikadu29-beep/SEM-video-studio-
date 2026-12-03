'use strict';

// Experimental DOCX buffer-to-metadata pilot. This uses the bounded ZIP part
// reader but is not imported by the production worker or browser upload flow.
const { readDocxParts, READER_DEFAULTS } = require('../docx-in-memory-parts.cjs');
const { preflightDocxZip } = require('../docx-zip-preflight.cjs');
const { analyzeDocxMetadataParts } = require('./xml-metadata-pipeline.cjs');
const { parseContentTypesPart } = require('./xml-package-metadata-extractor.cjs');
const { inspectHeaderFooterPart } = require('./xml-header-footer-extractor.cjs');
const { mergeHeaderFooterBlocks } = require('../docx-header-footer-model.cjs');

const CORE_METADATA_PARTS = Object.freeze([
  '[Content_Types].xml',
  '_rels/.rels',
  'word/document.xml',
  'word/_rels/document.xml.rels'
]);

function analyzeDocxBufferMetadata(input, readerLimits = {}, xmlOptions = {}) {
  const read = readDocxParts(input, CORE_METADATA_PARTS, readerLimits);
  const result = analyzeDocxMetadataParts(read.parts, xmlOptions);
  if (result.mainDocument.partName !== 'word/document.xml') {
    const error = new Error('This DOCX buffer pilot currently supports the standard word/document.xml main part only.');
    error.code = 'UNSUPPORTED_MAIN_DOCUMENT_PATH';
    throw error;
  }

  const referencedParts = result.sectionMap.parts;
  if (referencedParts.length > READER_DEFAULTS.maxRequestedParts) {
    const error = new Error('Unique header/footer part count exceeds the bounded reader limit.');
    error.code = 'HEADER_FOOTER_PART_LIMIT';
    throw error;
  }

  const maxPartBytes = readerLimits.maxPartBytes === undefined
    ? READER_DEFAULTS.maxPartBytes
    : readerLimits.maxPartBytes;
  const maxTotalBytes = readerLimits.maxTotalBytes === undefined
    ? READER_DEFAULTS.maxTotalBytes
    : readerLimits.maxTotalBytes;
  const archive = preflightDocxZip(input);
  const archiveEntries = new Map(archive.entries.map(entry => [entry.name, entry]));
  let projectedTotalBytes = read.totalBytes;

  for (const part of referencedParts) {
    const entry = archiveEntries.get(part.partName);
    if (!entry) {
      const error = new Error('A referenced header/footer part is missing from the DOCX package.');
      error.code = 'MISSING_DOCX_PART';
      throw error;
    }
    if (entry.expandedSize > maxPartBytes) {
      const error = new Error('A referenced header/footer part exceeds its expanded-size limit.');
      error.code = 'DOCX_PART_SIZE_LIMIT';
      throw error;
    }
    projectedTotalBytes += entry.expandedSize;
    if (!Number.isSafeInteger(projectedTotalBytes) || projectedTotalBytes > maxTotalBytes) {
      const error = new Error('Core and header/footer parts exceed the aggregate expanded-size limit.');
      error.code = 'DOCX_PART_TOTAL_LIMIT';
      throw error;
    }
  }

  const contentTypes = parseContentTypesPart(read.parts.get('[Content_Types].xml'), xmlOptions);
  const headerFooterRead = referencedParts.length
    ? readDocxParts(input, referencedParts.map(part => part.partName), readerLimits)
    : { parts: new Map(), totalBytes: 0, partCount: 0 };

  const headerFooterParts = referencedParts.map(part => {
    const expectedContentType = part.kind === 'header'
      ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml'
      : 'application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml';
    const contentType = contentTypes.overrides.get(part.partName);
    if (contentType !== expectedContentType) {
      const error = new Error('Header/footer part has a missing or incompatible content type.');
      error.code = 'INVALID_HEADER_FOOTER_CONTENT_TYPE';
      throw error;
    }
    const inspection = inspectHeaderFooterPart(
      headerFooterRead.parts.get(part.partName),
      part.kind,
      xmlOptions
    );
    return Object.freeze({ partName: part.partName, contentType, ...inspection });
  });

  return Object.freeze({
    ...result,
    headerFooterParts: Object.freeze(headerFooterParts),
    packagePartCount: read.partCount + headerFooterRead.partCount,
    packagePartBytes: read.totalBytes + headerFooterRead.totalBytes
  });
}

function mergeDocxBufferMetadata(input, normalizedBodyModel, readerLimits = {}, xmlOptions = {}) {
  const metadata = analyzeDocxBufferMetadata(input, readerLimits, xmlOptions);
  const model = mergeHeaderFooterBlocks(normalizedBodyModel, metadata);
  return Object.freeze({ model, metadata });
}

module.exports = { analyzeDocxBufferMetadata, mergeDocxBufferMetadata, CORE_METADATA_PARTS };
