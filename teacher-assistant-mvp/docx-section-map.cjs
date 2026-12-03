'use strict';

// Pure mapping layer: consumes already-parsed section descriptors and a strict
// relationship index. It performs no XML parsing, ZIP access, filesystem or I/O.

const {
  resolveInternalTarget
} = require('./docx-opc-relationships.cjs');

const RELATIONSHIP_BASES = [
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships/',
  'http://purl.oclc.org/ooxml/officeDocument/relationships/'
];

const VARIANTS = new Set(['default', 'first', 'even']);

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function relationshipKind(type) {
  if (typeof type !== 'string') return null;
  for (const base of RELATIONSHIP_BASES) {
    if (type === base + 'header') return 'header';
    if (type === base + 'footer') return 'footer';
  }
  return null;
}

/**
 * Build an ordered section/header/footer reference map.
 * sections: [{ sectionIndex, references: [{ kind, variant, relationshipId }] }]
 * relationships: Map returned by indexRelationships().
 *
 * Missing/wrong-type references become warnings. Unsafe or external targets
 * fail closed through resolveInternalTarget(). Shared part paths are
 * deduplicated in parts while every section reference is retained.
 */
function buildSectionMap(sections, relationships, sourcePart = 'word/document.xml') {
  if (!Array.isArray(sections) || sections.length > 200 ||
      !(relationships instanceof Map) || relationships.size > 2000 ||
      typeof sourcePart !== 'string' || !sourcePart) {
    fail('INVALID_SECTION_MAP_INPUT', 'Section map input is invalid or exceeds limits.');
  }

  const mappedSections = [];
  const parts = new Map();
  const warnings = [];
  let previousIndex = -1;

  for (const section of sections) {
    if (!section || !Number.isSafeInteger(section.sectionIndex) ||
        section.sectionIndex < 0 || section.sectionIndex <= previousIndex ||
        !Array.isArray(section.references) || section.references.length > 6) {
      fail('INVALID_SECTION_DESCRIPTOR', 'Section descriptors must be ordered and bounded.');
    }
    previousIndex = section.sectionIndex;
    const mappedReferences = [];

    for (const reference of section.references) {
      if (!reference || !['header', 'footer'].includes(reference.kind) ||
          !VARIANTS.has(reference.variant) ||
          typeof reference.relationshipId !== 'string' ||
          !/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(reference.relationshipId)) {
        fail('INVALID_SECTION_REFERENCE', 'Section reference is malformed.');
      }

      const relationship = relationships.get(reference.relationshipId);
      if (!relationship) {
        warnings.push({
          code: 'MISSING_SECTION_RELATIONSHIP',
          sectionIndex: section.sectionIndex,
          kind: reference.kind,
          variant: reference.variant,
          relationshipId: reference.relationshipId
        });
        continue;
      }

      if (relationshipKind(relationship.type) !== reference.kind) {
        warnings.push({
          code: 'SECTION_RELATIONSHIP_TYPE_MISMATCH',
          sectionIndex: section.sectionIndex,
          kind: reference.kind,
          variant: reference.variant,
          relationshipId: reference.relationshipId
        });
        continue;
      }

      const partName = resolveInternalTarget(
        sourcePart,
        relationship.target,
        relationship.targetMode
      );

      if (!parts.has(partName)) {
        parts.set(partName, Object.freeze({
          partName,
          kind: reference.kind
        }));
      } else if (parts.get(partName).kind !== reference.kind) {
        fail('SECTION_PART_KIND_CONFLICT', 'One package part cannot be both a header and footer.');
      }

      mappedReferences.push(Object.freeze({
        kind: reference.kind,
        variant: reference.variant,
        relationshipId: reference.relationshipId,
        partName
      }));
    }

    mappedSections.push(Object.freeze({
      sectionIndex: section.sectionIndex,
      references: Object.freeze(mappedReferences)
    }));
  }

  return Object.freeze({
    sections: Object.freeze(mappedSections),
    parts: Object.freeze(Array.from(parts.values())),
    warnings: Object.freeze(warnings)
  });
}

module.exports = { buildSectionMap, relationshipKind };
