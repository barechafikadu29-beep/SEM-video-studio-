'use strict';

// Experimental metadata pipeline over already-bounded, in-memory package
// parts. ZIP reading and production worker integration are intentionally out.
const path = require('node:path').posix;
const { resolveMainDocumentPart } = require('./xml-package-metadata-extractor.cjs');
const { parseRelationshipsPart } = require('./xml-relationships-extractor.cjs');
const { extractSectionDescriptors } = require('./xml-section-extractor.cjs');
const { buildSectionMap } = require('../docx-section-map.cjs');

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function relationshipPartName(sourcePart) {
  const directory = path.dirname(sourcePart);
  const basename = path.basename(sourcePart);
  return (directory === '.' ? '' : directory + '/') + '_rels/' + basename + '.rels';
}

function requirePart(parts, name) {
  const value = parts.get(name);
  if (!Buffer.isBuffer(value) || value.length === 0) {
    fail('MISSING_REQUIRED_PACKAGE_PART', 'Required package part is missing: ' + name);
  }
  return value;
}

function analyzeDocxMetadataParts(parts, options = {}) {
  if (!(parts instanceof Map) || parts.size > 4) {
    fail('INVALID_METADATA_PART_SET', 'Metadata pipeline requires a bounded Map of at most four package parts.');
  }

  const rootRelationshipsXml = requirePart(parts, '_rels/.rels');
  const contentTypesXml = requirePart(parts, '[Content_Types].xml');
  const mainDocument = resolveMainDocumentPart(rootRelationshipsXml, contentTypesXml, options);
  const documentXml = requirePart(parts, mainDocument.partName);
  const documentRelsName = relationshipPartName(mainDocument.partName);
  const documentRelationshipsXml = requirePart(parts, documentRelsName);

  const sections = extractSectionDescriptors(documentXml, options);
  const relationships = parseRelationshipsPart(documentRelationshipsXml, options);
  const sectionMap = buildSectionMap(sections.sections, relationships, mainDocument.partName);

  return Object.freeze({
    mainDocument,
    documentRelationshipsPart: documentRelsName,
    sectionCount: sections.sectionCount,
    sections: sections.sections,
    sectionWarnings: sections.warnings,
    sectionMap
  });
}

module.exports = { analyzeDocxMetadataParts, relationshipPartName };
