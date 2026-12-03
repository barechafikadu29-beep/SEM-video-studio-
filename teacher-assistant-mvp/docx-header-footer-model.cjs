'use strict';

// Merges experimental header/footer blocks into the existing flat DOCX model.
// The input model is never mutated; output is revalidated before return.
const { validateDocxModel, DEFAULT_LIMITS } = require('./docx-normalized-model.cjs');

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function warningText(item) {
  if (!item || typeof item !== 'object') return 'An unsupported section reference was omitted.';
  return String(item.code || 'SECTION_WARNING') + ': section ' +
    String(item.sectionIndex) + ' ' + String(item.kind || '') +
    (item.variant ? ' (' + item.variant + ')' : '');
}

function mergeHeaderFooterBlocks(model, metadata, customLimits = {}) {
  if (!model || typeof model !== 'object' || Array.isArray(model) ||
      !Array.isArray(model.blocks) || !metadata ||
      !metadata.sectionMap || !Array.isArray(metadata.sectionMap.sections) || metadata.sectionMap.sections.length > 200 ||
      !Array.isArray(metadata.headerFooterParts) || metadata.headerFooterParts.length > 64) {
    fail('INVALID_HEADER_FOOTER_MERGE_INPUT', 'Normalized model or header/footer metadata is invalid.');
  }

  validateDocxModel(model, customLimits);
  if ((metadata.sectionWarnings !== undefined && !Array.isArray(metadata.sectionWarnings)) ||
      (metadata.sectionMap.warnings !== undefined && !Array.isArray(metadata.sectionMap.warnings))) {
    fail('INVALID_HEADER_FOOTER_WARNINGS', 'Section warning collections must be arrays.');
  }

  const partIndex = new Map();
  for (const part of metadata.headerFooterParts) {
    if (!part || typeof part.partName !== 'string' ||
        !['header', 'footer'].includes(part.kind) || !Array.isArray(part.blocks) ||
        (part.warnings !== undefined && !Array.isArray(part.warnings)) ||
        partIndex.has(part.partName)) {
      fail('INVALID_HEADER_FOOTER_PART', 'Header/footer part metadata is malformed or duplicated.');
    }
    partIndex.set(part.partName, part);
  }

  const existingIds = new Set(model.blocks.map(block => block && block.id).filter(id => typeof id === 'string'));
  let nextOrder = model.blocks.reduce((max, block) =>
    Number.isSafeInteger(block && block.order) ? Math.max(max, block.order + 1) : max, 0);
  const added = [];
  const warnings = Array.isArray(model.warnings) ? model.warnings.slice() : [];
  const maxBlocks = customLimits.maxBlocks === undefined ? DEFAULT_LIMITS.maxBlocks : customLimits.maxBlocks;

  function add(kind, text, sectionIndex, reference, partName, extra = {}) {
    if (model.blocks.length + added.length >= maxBlocks) {
      fail('BLOCK_LIMIT_EXCEEDED', 'Merged document exceeds its normalized block limit.');
    }
    const id = 'hf-' + sectionIndex + '-' + reference.kind + '-' +
      reference.variant + '-' + added.length;
    if (existingIds.has(id)) fail('DUPLICATE_BLOCK_ID', 'Generated header/footer block ID collides with the body model.');
    existingIds.add(id);
    added.push({
      id,
      kind,
      text: typeof text === 'string' ? text : '',
      order: nextOrder++,
      location: { sectionIndex },
      sourcePart: partName,
      sectionIndex,
      headerFooterKind: reference.kind,
      variant: reference.variant,
      relationshipId: reference.relationshipId,
      ...extra
    });
  }

  for (let sectionPosition = 0; sectionPosition < metadata.sectionMap.sections.length; sectionPosition++) {
    const section = metadata.sectionMap.sections[sectionPosition];
    if (!section || section.sectionIndex !== sectionPosition ||
        !Array.isArray(section.references) || section.references.length > 6) {
      fail('INVALID_HEADER_FOOTER_SECTION', 'Section reference metadata is malformed.');
    }
    for (const reference of section.references) {
      if (!reference || !['header', 'footer'].includes(reference.kind) ||
          !['default', 'first', 'even'].includes(reference.variant) ||
          typeof reference.relationshipId !== 'string' || typeof reference.partName !== 'string') {
        fail('INVALID_HEADER_FOOTER_REFERENCE', 'Header/footer section reference is malformed.');
      }
      const part = partIndex.get(reference.partName);
      if (!part || part.kind !== reference.kind) {
        fail('MISSING_HEADER_FOOTER_MODEL_PART', 'Mapped header/footer content is missing or has the wrong kind.');
      }

      add(reference.kind, '', section.sectionIndex, reference, reference.partName, {
        warnings: (part.warnings || []).map(String).slice(0, 50)
      });

      for (const block of part.blocks) {
        if (!block || typeof block.kind !== 'string' || typeof block.text !== 'string') {
          fail('INVALID_HEADER_FOOTER_BLOCK', 'Header/footer block is malformed.');
        }
        const extra = {};
        for (const key of ['tableDepth', 'headerCell', 'headerRow', 'columnSpan', 'rowSpan', 'reason']) {
          if (block[key] !== undefined) extra[key] = block[key];
        }
        add(block.kind, block.text, section.sectionIndex, reference, reference.partName, extra);
      }

      if (Array.isArray(part.warnings)) {
        for (const warning of part.warnings) {
          if (warnings.length < 200 && typeof warning === 'string') warnings.push(warning.slice(0, 300));
        }
      }
    }
  }

  for (const warning of [...(metadata.sectionWarnings || []), ...(metadata.sectionMap.warnings || [])]) {
    if (warnings.length < 200) warnings.push(warningText(warning).slice(0, 300));
  }

  const merged = {
    ...model,
    blocks: [...model.blocks, ...added],
    warnings: Array.from(new Set(warnings)).slice(0, 200)
  };
  validateDocxModel(merged, customLimits);
  return merged;
}

module.exports = { mergeHeaderFooterBlocks };
