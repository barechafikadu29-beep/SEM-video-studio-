'use strict';

// Experimental in-memory DOCX package-to-section-map adapter. This is not
// wired into the production DOCX worker or browser upload flow.
const { readDocxParts } = require('./docx-in-memory-parts.cjs');
const { extractSectionMapFromXml } = require('./docx-section-pipeline-poc.cjs');

const DOCUMENT_PART = 'word/document.xml';
const DOCUMENT_RELATIONSHIPS_PART = 'word/_rels/document.xml.rels';

function extractDocxSectionMap(input, options = {}) {
  const requested = readDocxParts(
    input,
    [DOCUMENT_PART, DOCUMENT_RELATIONSHIPS_PART],
    options.partLimits || {}
  );
  const documentXml = requested.parts.get(DOCUMENT_PART);
  const relationshipsXml = requested.parts.get(DOCUMENT_RELATIONSHIPS_PART);

  return extractSectionMapFromXml(documentXml, relationshipsXml, options.xmlOptions || {});
}

module.exports = {
  extractDocxSectionMap,
  DOCUMENT_PART,
  DOCUMENT_RELATIONSHIPS_PART
};
