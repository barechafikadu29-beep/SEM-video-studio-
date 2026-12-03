'use strict';

// End-to-end experimental composition of the section XML reader, relationship
// XML reader and pure package-target mapper. No ZIP or production worker wiring.
const { extractDocxSections } = require('./docx-section-xml-poc.cjs');
const { parseRelationshipsXml } = require('./docx-relationships-xml-poc.cjs');
const { buildSectionMap } = require('./docx-section-map.cjs');

function extractSectionMapFromXml(documentXml, relationshipsXml, options = {}) {
  const parsedSections = extractDocxSections(documentXml, options);
  const relationships = parseRelationshipsXml(relationshipsXml, options);
  const mapped = buildSectionMap(parsedSections.sections, relationships);

  return Object.freeze({
    sections: mapped.sections,
    parts: mapped.parts,
    warnings: Object.freeze([
      ...parsedSections.warnings,
      ...mapped.warnings
    ].slice(0, 400))
  });
}

module.exports = { extractSectionMapFromXml };
