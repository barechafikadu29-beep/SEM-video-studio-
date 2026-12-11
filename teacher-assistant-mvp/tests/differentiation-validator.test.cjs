'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { validateDifferentiation } = require('../differentiation-validator');

const objectives = ['obj-1', 'obj-2'];
const valid = {
  version: 1,
  variants: [
    { id: 'v1', label: 'Additional support', activity: 'Use concrete objects and guided examples', objectiveIds: ['obj-1'], teacherNote: 'Offer more time if useful.' },
    { id: 'v2', label: 'Challenge', activity: 'Create a new problem and explain two solutions', objectiveIds: ['obj-1', 'obj-2'] }
  ]
};

test('accepts flexible teacher-authored variants linked to existing objectives', () => {
  const result = validateDifferentiation(valid, objectives);
  assert.equal(result.variants[0].label, 'Additional support');
  assert.deepEqual(result.variants[1].objectiveIds, ['obj-1', 'obj-2']);
});

test('does not impose fixed pathway labels or teaching methods', () => {
  const custom = { version: 1, variants: [{ id: 'v', label: 'My local approach', activity: 'Use a community example', objectiveIds: [] }] };
  assert.equal(validateDifferentiation(custom).variants[0].label, 'My local approach');
});

test('preserves multilingual Unicode text', () => {
  const value = { version: 1, variants: [{ id: 'v', label: 'Afaan Oromoo', activity: 'Barattoonni fakkeenya haa ibsan — የቡድን ስራ', objectiveIds: [] }] };
  assert.equal(validateDifferentiation(JSON.parse(JSON.stringify(value))).variants[0].activity, value.variants[0].activity);
});

test('returns a detached normalized copy', () => {
  const result = validateDifferentiation(valid, objectives);
  result.variants[0].label = 'changed';
  assert.equal(valid.variants[0].label, 'Additional support');
});

test('rejects unsupported version and unknown fields', () => {
  assert.throws(() => validateDifferentiation({ ...valid, version: 2 }, objectives), /Unsupported/);
  assert.throws(() => validateDifferentiation({ ...valid, learnerIds: ['student-1'] }, objectives), /unsupported field/);
});

test('rejects malformed rows and duplicate variant IDs', () => {
  assert.throws(() => validateDifferentiation({ version: 1, variants: [null] }), /plain object/);
  assert.throws(() => validateDifferentiation({ version: 1, variants: [valid.variants[0], { ...valid.variants[1], id: 'v1' }] }, objectives), /duplicate ID/);
});

test('rejects missing labels, activities and malformed objective lists', () => {
  assert.throws(() => validateDifferentiation({ version: 1, variants: [{ id: 'v', label: '', activity: 'Task', objectiveIds: [] }] }), /label is required/);
  assert.throws(() => validateDifferentiation({ version: 1, variants: [{ id: 'v', label: 'Core', activity: ' ', objectiveIds: [] }] }), /activity is required/);
  assert.throws(() => validateDifferentiation({ version: 1, variants: [{ id: 'v', label: 'Core', activity: 'Task', objectiveIds: 'obj-1' }] }), /must be an array/);
});

test('rejects dangling and duplicate objective references', () => {
  assert.throws(() => validateDifferentiation({ version: 1, variants: [{ id: 'v', label: 'Core', activity: 'Task', objectiveIds: ['missing'] }] }, objectives), /unknown objective/);
  assert.throws(() => validateDifferentiation({ version: 1, variants: [{ id: 'v', label: 'Core', activity: 'Task', objectiveIds: ['obj-1', 'obj-1'] }] }, objectives), /duplicate objective link/);
});

test('enforces collection, ID and text bounds', () => {
  const many = Array.from({ length: 13 }, (_, i) => ({ id: 'v' + i, label: 'Group', activity: 'Task', objectiveIds: [] }));
  assert.throws(() => validateDifferentiation({ version: 1, variants: many }), /limit of 12/);
  assert.throws(() => validateDifferentiation({ version: 1, variants: [{ id: 'x'.repeat(129), label: 'Core', activity: 'Task', objectiveIds: [] }] }), /id exceeds 128/);
  assert.throws(() => validateDifferentiation({ version: 1, variants: [{ id: 'v', label: 'x'.repeat(501), activity: 'Task', objectiveIds: [] }] }), /label exceeds/);
});

test('does not infer, assign or accept learner identities', () => {
  assert.throws(() => validateDifferentiation({ version: 1, variants: [{ id: 'v', label: 'Group', activity: 'Task', objectiveIds: [], learnerIds: ['child-1'] }] }), /unsupported field/);
});


test('exposes stable locale-neutral codes and metadata while preserving legacy messages', () => {
  assert.throws(
    () => validateDifferentiation({ version: 1, variants: [{ id: 'v', label: '', activity: 'Task', objectiveIds: [] }] }),
    error => error instanceof TypeError
      && error.message === 'variants[0].label is required.'
      && error.code === 'SEM_VALIDATION_REQUIRED_FIELD'
      && error.params.path === 'variants[0].label'
  );
});

test('does not place teacher-authored activity text in validation parameters', () => {
  assert.throws(
    () => validateDifferentiation({ version: 1, variants: [{ id: 'v', label: 'Core', activity: 'Task', objectiveIds: ['private-teacher-text'] }] }, objectives),
    error => error.code === 'SEM_VALIDATION_UNKNOWN_OBJECTIVE_REFERENCE'
      && error.params.path === 'variants[0]'
      && !JSON.stringify(error.params).includes('private-teacher-text')
  );
});
