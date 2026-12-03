'use strict';

// Experimental DOCX buffer-to-metadata pilot. This uses the bounded ZIP part
// reader but is not imported by the production worker or browser upload flow.
const { readDocxParts } = require('../docx-in-memory-parts.cjs');
const { analyzeDocxMetadataParts } = require('./xml-metadata-pipeline.cjs');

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
  return Object.freeze({
    ...result,
    packagePartCount: read.partCount,
    packagePartBytes: read.totalBytes
  });
}

module.exports = { analyzeDocxBufferMetadata, CORE_METADATA_PARTS };
