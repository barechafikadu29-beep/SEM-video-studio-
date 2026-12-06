'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { validateObjectiveAlignment } = require('../objective-alignment-validator');

const valid = () => ({
  version: 1,
  objectives: [{ id: 'obj-1', text: 'Compare two fractions' }, { id: 'obj-2', text: 'Explain the comparison' }],
  activities: [{ id: 'act-1', title: 'Use fraction strips', objectiveIds: ['obj-1', 'obj-2'] }],
  assessments: [{ id: 'assess-1', title: 'Explain which is larger', evidenceType: 'explanation', objectiveIds: ['obj-1'] }],
  reviewNotes: 'Teacher review required'
});

test('accepts valid alignment and multiple objective links', () => {
  const result = validateObjectiveAlignment(valid());
  assert.deepEqual(result.activities[0].objectiveIds, ['obj-1', 'obj-2']);
  assert.equal(result.assessments[0].evidenceType, 'explanation');
});

test('accepts empty collections and optional review notes', () => {
  assert.deepEqual(validateObjectiveAlignment({ version: 1, objectives: [], activities: [], assessments: [] }).reviewNotes, '');
});

test('rejects unsupported versions and unknown properties', () => {
  assert.throws(() => validateObjectiveAlignment({ ...valid(), version: 2 }), /Unsupported/);
  assert.throws(() => validateObjectiveAlignment({ ...valid(), injected: true }), /unsupported field/);
});

test('rejects malformed rows and duplicate IDs', () => {
  const value = valid(); value.objectives.push({ id: 'obj-1', text: 'Duplicate' });
  assert.throws(() => validateObjectiveAlignment(value), /duplicate ID/);
  const malformed = valid(); malformed.activities = [null];
  assert.throws(() => validateObjectiveAlignment(malformed), /plain object/);
});

test('rejects dangling and duplicate objective links', () => {
  const dangling = valid(); dangling.activities[0].objectiveIds.push('missing');
  assert.throws(() => validateObjectiveAlignment(dangling), /unknown objective/);
  const duplicate = valid(); duplicate.activities[0].objectiveIds.push('obj-1');
  assert.throws(() => validateObjectiveAlignment(duplicate), /duplicate objective link/);
});

test('rejects oversized text, IDs and collections', () => {
  const longText = valid(); longText.objectives[0].text = 'x'.repeat(501);
  assert.throws(() => validateObjectiveAlignment(longText), /exceeds 500/);
  const longId = valid(); longId.objectives[0].id = 'x'.repeat(129);
  assert.throws(() => validateObjectiveAlignment(longId), /exceeds 128/);
  const tooMany = valid(); tooMany.objectives = Array.from({ length: 51 }, (_, i) => ({ id: 'o' + i, text: 'Objective ' + i }));
  assert.throws(() => validateObjectiveAlignment(tooMany), /limit of 50/);
});

test('rejects assessment without evidence type and invalid notes', () => {
  const missing = valid(); delete missing.assessments[0].evidenceType;
  assert.throws(() => validateObjectiveAlignment(missing), /evidenceType must be text/);
  const longNotes = valid(); longNotes.reviewNotes = 'x'.repeat(2001);
  assert.throws(() => validateObjectiveAlignment(longNotes), /exceeds 2000/);
});

test('returns detached normalized objects and preserves multilingual Unicode', () => {
  const value = valid();
  value.objectives[0].text = 'Barattoonni walbira qabanii haa madaalan — ክፍል';
  const result = validateObjectiveAlignment(value);
  assert.equal(result.objectives[0].text, value.objectives[0].text);
  assert.notEqual(result, value);
  assert.notEqual(result.objectives, value.objectives);
});
