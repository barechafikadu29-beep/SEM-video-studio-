'use strict';

// Validate untrusted DOCX-adapter output before it reaches the UI or storage.
// This is a schema guard, not a DOCX/ZIP/XML parser.
const DEFAULT_LIMITS = Object.freeze({
  maxBlocks: 10000,
  maxTextPerBlock: 20000,
  maxTotalText: 1000000,
  maxWarningsPerBlock: 50
});

const ALLOWED_KINDS = new Set([
  'title', 'paragraph', 'heading', 'list_item', 'table',
  'table_row', 'table_cell', 'header', 'footer', 'page_break',
  'image_placeholder', 'unknown'
]);

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function safeIndex(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function validateLocation(location) {
  if (location === undefined || location === null) return;
  if (!isPlainObject(location)) fail('INVALID_LOCATION', 'Block location must be a plain object.');
  const allowed = new Set([
    'part', 'paragraphIndex', 'tableIndex', 'rowIndex',
    'cellIndex', 'page', 'sectionIndex'
  ]);
  for (const [key, value] of Object.entries(location)) {
    if (!allowed.has(key)) fail('INVALID_LOCATION', 'Block location contains an unsupported key.');
    if (key === 'part') {
      if (typeof value !== 'string' || value.length > 120 || value.includes('..') || value.includes('\\') || value.startsWith('/') || value.includes(':') || value.split('/').some(segment => segment === '')) {
        fail('INVALID_LOCATION', 'Block part reference is invalid.');
      }
    } else if (value !== null && !safeIndex(value)) {
      fail('INVALID_LOCATION', 'Block location indexes must be non-negative safe integers.');
    }
  }
}

function validateSourcePart(value) {
  if (typeof value !== 'string' || !value || value.length > 1024 ||
      value.startsWith('/') || value.includes('\\') || value.includes('%') ||
      value.includes(':') || value.includes('?') || value.includes('#') ||
      value.includes('\0') || value.split('/').some(segment =>
        !segment || segment === '.' || segment === '..')) {
    fail('INVALID_SOURCE_PART', 'Header/footer source part must be a canonical package path.');
  }
}

function validateHeaderFooterMetadata(block) {
  const hasHeaderFooterMetadata = block.headerFooterKind !== undefined ||
    block.variant !== undefined || block.relationshipId !== undefined || block.sourcePart !== undefined;

  if (block.sectionIndex !== undefined && (!safeIndex(block.sectionIndex) || block.sectionIndex > 199)) {
    fail('INVALID_SECTION_INDEX', 'Block section index is outside the supported range.');
  }
  if (block.headerFooterKind !== undefined &&
      !['header', 'footer'].includes(block.headerFooterKind)) {
    fail('INVALID_HEADER_FOOTER_KIND', 'Block header/footer kind is invalid.');
  }
  if (block.variant !== undefined && !['default', 'first', 'even'].includes(block.variant)) {
    fail('INVALID_HEADER_FOOTER_VARIANT', 'Block header/footer variant is invalid.');
  }
  if (block.relationshipId !== undefined &&
      (typeof block.relationshipId !== 'string' ||
       !/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(block.relationshipId))) {
    fail('INVALID_RELATIONSHIP_ID', 'Block relationship ID is invalid.');
  }
  if (block.sourcePart !== undefined) validateSourcePart(block.sourcePart);
  if (hasHeaderFooterMetadata &&
      (block.sectionIndex === undefined || block.headerFooterKind === undefined ||
       block.variant === undefined || block.relationshipId === undefined ||
       block.sourcePart === undefined)) {
    fail('INCOMPLETE_HEADER_FOOTER_METADATA', 'Header/footer blocks require complete section and source metadata.');
  }
  if ((block.kind === 'header' || block.kind === 'footer') &&
      block.headerFooterKind !== block.kind) {
    fail('INVALID_HEADER_FOOTER_WRAPPER', 'Header/footer wrapper kind must match its metadata.');
  }
}

function validateStructuralMetadata(block) {
  if (block.tableDepth !== undefined &&
      (!Number.isSafeInteger(block.tableDepth) || block.tableDepth < 0 || block.tableDepth > 32)) {
    fail('INVALID_TABLE_DEPTH', 'Table depth is outside the supported range.');
  }
  if (block.headerCell !== undefined && typeof block.headerCell !== 'boolean') {
    fail('INVALID_HEADER_CELL', 'Header cell marker must be boolean.');
  }
  if (block.headerRow !== undefined && typeof block.headerRow !== 'boolean') {
    fail('INVALID_HEADER_ROW', 'Header row marker must be boolean.');
  }
  for (const key of ['columnSpan', 'rowSpan']) {
    if (block[key] !== undefined &&
        (!Number.isSafeInteger(block[key]) || block[key] < 1 || block[key] > 1000)) {
      fail('INVALID_CELL_SPAN', 'Table cell spans must be positive bounded integers.');
    }
  }
  if (block.reason !== undefined &&
      (typeof block.reason !== 'string' || block.reason.length > 300)) {
    fail('INVALID_BLOCK_REASON', 'Block reason must be a short string.');
  }
}

function validateDocxModel(model, customLimits = {}) {
  const limits = { ...DEFAULT_LIMITS, ...customLimits };
  for (const [key, value] of Object.entries(limits)) {
    if (!Number.isSafeInteger(value) || value < 1) {
      fail('INVALID_LIMITS', 'Validation limits must be positive safe integers.');
    }
  }
  if (!isPlainObject(model)) fail('INVALID_MODEL', 'DOCX parser output must be a plain object.');
  if (model.schemaVersion !== 1) fail('UNSUPPORTED_SCHEMA', 'Unsupported normalized document schema version.');
  if (!isPlainObject(model.source) || model.source.format !== 'docx') {
    fail('INVALID_SOURCE', 'Normalized source format must be docx.');
  }
  for (const key of ['parser', 'parserVersion']) {
    if (typeof model.source[key] !== 'string' || !model.source[key].trim() || model.source[key].length > 100) {
      fail('INVALID_SOURCE', 'Parser identity metadata is missing or invalid.');
    }
  }
  if (!isPlainObject(model.document)) fail('INVALID_DOCUMENT', 'Document metadata must be a plain object.');
  if (!Array.isArray(model.blocks)) fail('INVALID_BLOCKS', 'Document blocks must be an array.');
  if (model.blocks.length > limits.maxBlocks) fail('BLOCK_LIMIT_EXCEEDED', 'Document contains too many blocks.');

  let totalText = 0;
  const blockIds = new Set();
  const blockOrders = new Set();
  for (const block of model.blocks) {
    if (!isPlainObject(block)) fail('INVALID_BLOCK', 'Each document block must be a plain object.');
    if (typeof block.id !== 'string' || !block.id.trim() || block.id.length > 120) {
      fail('INVALID_BLOCK_ID', 'Every block needs a short stable identifier.');
    }
    if (blockIds.has(block.id)) fail('DUPLICATE_BLOCK_ID', 'Document block identifiers must be unique.');
    blockIds.add(block.id);
    if (!ALLOWED_KINDS.has(block.kind)) fail('INVALID_BLOCK_KIND', 'Document block kind is not supported.');
    if (typeof block.text !== 'string') fail('INVALID_BLOCK_TEXT', 'Block text must be a string.');
    if (block.text.length > limits.maxTextPerBlock) fail('BLOCK_TEXT_LIMIT', 'A document block exceeds the text limit.');
    totalText += block.text.length;
    if (totalText > limits.maxTotalText) fail('TOTAL_TEXT_LIMIT', 'Extracted document text exceeds the total limit.');
    if (!safeIndex(block.order)) fail('INVALID_BLOCK_ORDER', 'Block order must be a non-negative integer.');
    if (blockOrders.has(block.order)) fail('DUPLICATE_BLOCK_ORDER', 'Document block order values must be unique.');
    blockOrders.add(block.order);
    if (block.confidence !== undefined &&
        (typeof block.confidence !== 'number' || !Number.isFinite(block.confidence) ||
         block.confidence < 0 || block.confidence > 1)) {
      fail('INVALID_CONFIDENCE', 'Block confidence must be between 0 and 1.');
    }
    if (block.warnings !== undefined &&
        (!Array.isArray(block.warnings) || block.warnings.length > limits.maxWarningsPerBlock ||
         block.warnings.some(item => typeof item !== 'string' || item.length > 300))) {
      fail('INVALID_WARNINGS', 'Block warnings must be a bounded list of short strings.');
    }
    validateLocation(block.location);
    validateHeaderFooterMetadata(block);
    validateStructuralMetadata(block);
    if (block.location && block.location.sectionIndex !== undefined &&
        block.sectionIndex !== undefined && block.location.sectionIndex !== block.sectionIndex) {
      fail('SECTION_INDEX_MISMATCH', 'Block location and section metadata must agree.');
    }
  }
  if (model.warnings !== undefined &&
      (!Array.isArray(model.warnings) || model.warnings.length > 200 ||
       model.warnings.some(item => typeof item !== 'string' || item.length > 300))) {
    fail('INVALID_WARNINGS', 'Document warnings must be a bounded list of short strings.');
  }
  return true;
}

module.exports = { validateDocxModel, DEFAULT_LIMITS };
