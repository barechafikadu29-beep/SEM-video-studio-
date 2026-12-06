'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { validateObjectiveAlignment } = require('../objective-alignment-validator');

const base = () => ({
  version: 1,
  objectives: [{ id: 'obj-1', text: 'Introduce the concept' }],
  activities: [{ id: 'act-1', title: 'Guided exploration', objectiveIds: ['obj-1'] }],
  assessments: []
});

test('accepts an intentional non-assessment reason linked to a known objective', () => {
  const input = base();
  input.notAssessed = [{ objectiveId: 'obj-1', reason: 'Evidence will be gathered in the next lesson.' }];
  const result = validateObjectiveAlignment(input);
  assert.deepEqual(result.notAssessed, input.notAssessed);
});

test('legacy alignment objects without notAssessed remain valid', () => {
  const result = validateObjectiveAlignment(base());
  assert.deepEqual(result.notAssessed, []);
});

test('rejects missing, unknown, duplicate and oversized intentional-gap reasons', () => {
  const missing = base(); missing.notAssessed = [{ objectiveId: 'obj-1', reason: '  ' }];
  assert.throws(() => validateObjectiveAlignment(missing), /reason is required/);
  const unknown = base(); unknown.notAssessed = [{ objectiveId: 'missing', reason: 'Later' }];
  assert.throws(() => validateObjectiveAlignment(unknown), /unknown objective/);
  const duplicate = base(); duplicate.notAssessed = [{ objectiveId: 'obj-1', reason: 'Later' }, { objectiveId: 'obj-1', reason: 'Another time' }];
  assert.throws(() => validateObjectiveAlignment(duplicate), /duplicate objective/);
  const oversized = base(); oversized.notAssessed = [{ objectiveId: 'obj-1', reason: 'x'.repeat(501) }];
  assert.throws(() => validateObjectiveAlignment(oversized), /exceeds 500 characters/);
});

test('rejects conflicting assessment evidence and intentional non-assessment', () => {
  const input = base();
  input.assessments = [{ id: 'assess-1', title: 'Exit ticket', evidenceType: 'written', objectiveIds: ['obj-1'] }];
  input.notAssessed = [{ objectiveId: 'obj-1', reason: 'Not assessed' }];
  assert.throws(() => validateObjectiveAlignment(input), /conflicts with linked assessment evidence/);
});

test('rejects unsupported fields and prototype-sensitive keys in intentional-gap records', () => {
  const input = base();
  input.notAssessed = [{ objectiveId: 'obj-1', reason: 'Later', constructor: { prototype: {} } }];
  assert.throws(() => validateObjectiveAlignment(input), /unsupported field/);
});
