'use strict';


const validationErrors = typeof module !== 'undefined' && module.exports
  ? require('./validation-error')
  : (typeof globalThis !== 'undefined' ? globalThis.SemValidationErrors : null);


const LIMITS = Object.freeze({ objectives: 50, activities: 100, assessments: 100, notAssessed: 50, id: 128, text: 500, notes: 2000 });

function fail(message, code = 'SEM_VALIDATION_INVALID_INPUT', params = {}) { if (validationErrors) throw validationErrors.createValidationError(message, code, params); throw new TypeError(message); }
function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
function exactKeys(value, allowed, label) {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) fail(label + ' contains unsupported field: ' + key, 'SEM_VALIDATION_UNSUPPORTED_FIELD', { path: label });
  }
}
function boundedText(value, label, required = true, max = LIMITS.text) {
  if (value === undefined || value === null) { if (required) fail(label + ' is required.', 'SEM_VALIDATION_REQUIRED_FIELD', { path: label }); return ''; }
  if (typeof value !== 'string') fail(label + ' must be text.', 'SEM_VALIDATION_INVALID_TYPE', { path: label, expected: 'text' });
  const text = value.trim();
  if (required && !text) fail(label + ' is required.', 'SEM_VALIDATION_REQUIRED_FIELD', { path: label });
  if (text.length > max) fail(label + ' exceeds ' + max + ' characters.', 'SEM_VALIDATION_TEXT_LIMIT', { path: label, limit: max });
  return text;
}
function stableId(value, label) {
  const id = boundedText(value, label, true, LIMITS.id);
  return id;
}
function validateRows(rows, kind, allowedFields, objectiveIds) {
  if (!Array.isArray(rows)) fail(kind + ' must be an array.', 'SEM_VALIDATION_INVALID_TYPE', { path: kind, expected: 'an array' });
  if (rows.length > LIMITS[kind]) fail(kind + ' exceeds the limit of ' + LIMITS[kind] + '.', 'SEM_VALIDATION_COLLECTION_LIMIT', { path: kind, limit: LIMITS[kind] });
  const seen = new Set();
  return rows.map((row, index) => {
    const label = kind + '[' + index + ']';
    if (!isPlainObject(row)) fail(label + ' must be a plain object.', 'SEM_VALIDATION_INVALID_TYPE', { path: label, expected: 'a plain object' });
    exactKeys(row, allowedFields, label);
    const id = stableId(row.id, label + '.id');
    if (seen.has(id)) fail(kind + ' contains duplicate ID: ' + id, 'SEM_VALIDATION_DUPLICATE_REFERENCE', { path: kind, kind: 'ID' });
    seen.add(id);
    const title = boundedText(row.title, label + '.title');
    if (!Array.isArray(row.objectiveIds)) fail(label + '.objectiveIds must be an array.', 'SEM_VALIDATION_INVALID_TYPE', { path: label + '.objectiveIds', expected: 'an array' });
    const linked = new Set();
    const objectiveLinks = row.objectiveIds.map((ref, linkIndex) => {
      const objectiveId = stableId(ref, label + '.objectiveIds[' + linkIndex + ']');
      if (!objectiveIds.has(objectiveId)) fail(label + ' references unknown objective: ' + objectiveId, 'SEM_VALIDATION_UNKNOWN_OBJECTIVE_REFERENCE', { path: label });
      if (linked.has(objectiveId)) fail(label + ' contains duplicate objective link: ' + objectiveId, 'SEM_VALIDATION_DUPLICATE_REFERENCE', { path: label, kind: 'objective link' });
      linked.add(objectiveId);
      return objectiveId;
    });
    const result = { id, title, objectiveIds: objectiveLinks };
    if (kind === 'assessments') result.evidenceType = boundedText(row.evidenceType, label + '.evidenceType');
    return result;
  });
}

function validateObjectiveAlignment(value) {
  if (!isPlainObject(value)) fail('objectiveAlignment must be a plain object.', 'SEM_VALIDATION_INVALID_TYPE', { path: 'objectiveAlignment', expected: 'a plain object' });
  exactKeys(value, ['version', 'objectives', 'activities', 'assessments', 'notAssessed', 'reviewNotes'], 'objectiveAlignment');
  if (value.version !== 1) fail('Unsupported objectiveAlignment version.', 'SEM_VALIDATION_UNSUPPORTED_VERSION', { path: 'objectiveAlignment.version' });
  if (!Array.isArray(value.objectives)) fail('objectives must be an array.', 'SEM_VALIDATION_INVALID_TYPE', { path: 'objectives', expected: 'an array' });
  if (value.objectives.length > LIMITS.objectives) fail('objectives exceeds the limit of ' + LIMITS.objectives + '.', 'SEM_VALIDATION_COLLECTION_LIMIT', { path: 'objectives', limit: LIMITS.objectives });
  const objectiveIds = new Set();
  const objectives = value.objectives.map((row, index) => {
    const label = 'objectives[' + index + ']';
    if (!isPlainObject(row)) fail(label + ' must be a plain object.', 'SEM_VALIDATION_INVALID_TYPE', { path: label, expected: 'a plain object' });
    exactKeys(row, ['id', 'text'], label);
    const id = stableId(row.id, label + '.id');
    if (objectiveIds.has(id)) fail('objectives contains duplicate ID: ' + id, 'SEM_VALIDATION_DUPLICATE_REFERENCE', { path: 'objectives', kind: 'ID' });
    objectiveIds.add(id);
    return { id, text: boundedText(row.text, label + '.text') };
  });
  const activities = validateRows(value.activities, 'activities', ['id', 'title', 'objectiveIds'], objectiveIds);
  const assessments = validateRows(value.assessments, 'assessments', ['id', 'title', 'objectiveIds', 'evidenceType'], objectiveIds);
  const assessedObjectiveIds = new Set();
  assessments.forEach(row => row.objectiveIds.forEach(id => assessedObjectiveIds.add(id)));
  const notAssessedRows = value.notAssessed === undefined ? [] : value.notAssessed;
  if (!Array.isArray(notAssessedRows)) fail('notAssessed must be an array.', 'SEM_VALIDATION_INVALID_TYPE', { path: 'notAssessed', expected: 'an array' });
  if (notAssessedRows.length > LIMITS.notAssessed) fail('notAssessed exceeds the limit of ' + LIMITS.notAssessed + '.', 'SEM_VALIDATION_COLLECTION_LIMIT', { path: 'notAssessed', limit: LIMITS.notAssessed });
  const intentionallyNotAssessed = [];
  const explainedObjectiveIds = new Set();
  notAssessedRows.forEach((row, index) => {
    const label = 'notAssessed[' + index + ']';
    if (!isPlainObject(row)) fail(label + ' must be a plain object.', 'SEM_VALIDATION_INVALID_TYPE', { path: label, expected: 'a plain object' });
    exactKeys(row, ['objectiveId', 'reason'], label);
    const objectiveId = stableId(row.objectiveId, label + '.objectiveId');
    if (!objectiveIds.has(objectiveId)) fail(label + ' references unknown objective: ' + objectiveId, 'SEM_VALIDATION_UNKNOWN_OBJECTIVE_REFERENCE', { path: label });
    if (explainedObjectiveIds.has(objectiveId)) fail('notAssessed contains duplicate objective: ' + objectiveId, 'SEM_VALIDATION_DUPLICATE_REFERENCE', { path: 'notAssessed', kind: 'objective' });
    if (assessedObjectiveIds.has(objectiveId)) fail(label + ' conflicts with linked assessment evidence for objective: ' + objectiveId, 'SEM_VALIDATION_CONFLICTING_EVIDENCE', { path: label });
    explainedObjectiveIds.add(objectiveId);
    intentionallyNotAssessed.push({ objectiveId, reason: boundedText(row.reason, label + '.reason', true, LIMITS.text) });
  });
  const reviewNotes = value.reviewNotes === undefined ? '' : boundedText(value.reviewNotes, 'reviewNotes', false, LIMITS.notes);
  return { version: 1, objectives, activities, assessments, notAssessed: intentionallyNotAssessed, reviewNotes };
}

const objectiveAlignmentApi = { validateObjectiveAlignment, LIMITS };
if (typeof module !== 'undefined' && module.exports) module.exports = objectiveAlignmentApi;
if (typeof globalThis !== 'undefined') globalThis.SemObjectiveAlignment = objectiveAlignmentApi;
