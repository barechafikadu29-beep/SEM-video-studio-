'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateObjectiveAlignment } = require('../objective-alignment-validator');
const { validateDifferentiation } = require('../differentiation-validator');

function expectError(run, code, params, legacyMessage) {
  assert.throws(run, error => {
    assert.ok(error instanceof TypeError);
    assert.equal(error.name, 'TypeError');
    if (legacyMessage) assert.equal(error.message, legacyMessage);
    assert.equal(error.code, code);
    assert.deepEqual(error.params, params);
    return true;
  });
}

function alignment(overrides = {}) {
  return {
    version: 1,
    objectives: [{ id: 'o1', text: 'Compare fractions' }],
    activities: [],
    assessments: [],
    ...overrides
  };
}

test('objective-alignment validator assigns explicit codes at major failure sites', () => {
  expectError(
    () => validateObjectiveAlignment(alignment({ objectives: [{ id: 'o1', text: '' }] })),
    'SEM_VALIDATION_REQUIRED_FIELD', { path: 'objectives[0].text' }, 'objectives[0].text is required.'
  );
  expectError(
    () => validateObjectiveAlignment(alignment({ objectives: 'not-an-array' })),
    'SEM_VALIDATION_INVALID_TYPE', { path: 'objectives', expected: 'an array' }
  );
  expectError(
    () => validateObjectiveAlignment(alignment({ objectives: [{ id: 'o1', text: 'x'.repeat(501) }] })),
    'SEM_VALIDATION_TEXT_LIMIT', { path: 'objectives[0].text', limit: 500 }
  );
  expectError(
    () => validateObjectiveAlignment(alignment({ extraField: true })),
    'SEM_VALIDATION_UNSUPPORTED_FIELD', { path: 'objectiveAlignment' }
  );
  expectError(
    () => validateObjectiveAlignment(alignment({ version: 2 })),
    'SEM_VALIDATION_UNSUPPORTED_VERSION', { path: 'objectiveAlignment.version' }
  );
  expectError(
    () => validateObjectiveAlignment(alignment({ activities: [{ id: 'a1', title: 'Pair work', objectiveIds: ['private-id'] }] })),
    'SEM_VALIDATION_UNKNOWN_OBJECTIVE_REFERENCE', { path: 'activities[0]' }
  );
  expectError(
    () => validateObjectiveAlignment(alignment({ objectives: [{ id: 'o1', text: 'One' }, { id: 'o1', text: 'Two' }] })),
    'SEM_VALIDATION_DUPLICATE_REFERENCE', { path: 'objectives', kind: 'ID' }
  );
  expectError(
    () => validateObjectiveAlignment(alignment({ activities: [{ id: 'a1', title: 'Pair work', objectiveIds: ['o1', 'o1'] }] })),
    'SEM_VALIDATION_DUPLICATE_REFERENCE', { path: 'activities[0]', kind: 'objective link' }
  );
  expectError(
    () => validateObjectiveAlignment(alignment({
      assessments: [{ id: 'as1', title: 'Exit ticket', evidenceType: 'written', objectiveIds: ['o1'] }],
      notAssessed: [{ objectiveId: 'o1', reason: 'Evidence will be collected later' }]
    })),
    'SEM_VALIDATION_CONFLICTING_EVIDENCE', { path: 'notAssessed[0]' }
  );
  expectError(
    () => validateObjectiveAlignment(alignment({
      notAssessed: [
        { objectiveId: 'o1', reason: 'First reason' },
        { objectiveId: 'o1', reason: 'Second reason' }
      ]
    })),
    'SEM_VALIDATION_DUPLICATE_REFERENCE', { path: 'notAssessed', kind: 'objective' }
  );
});

test('differentiation validator assigns explicit codes at major failure sites', () => {
  expectError(
    () => validateDifferentiation({ version: 1, variants: [] }),
    'SEM_VALIDATION_MINIMUM_ITEMS', { path: 'variants', min: 1 },
    'variants must contain at least one teacher-authored variant.'
  );
  expectError(
    () => validateDifferentiation({ version: 1, variants: 'not-an-array' }),
    'SEM_VALIDATION_INVALID_TYPE', { path: 'variants', expected: 'an array' }
  );
  expectError(
    () => validateDifferentiation({ version: 2, variants: [{ id: 'v1', label: 'Core', activity: 'Task', objectiveIds: [] }] }),
    'SEM_VALIDATION_UNSUPPORTED_VERSION', { path: 'differentiation.version' }
  );
  expectError(
    () => validateDifferentiation({ version: 1, variants: [{ id: 'v1', label: 4, activity: 'Task', objectiveIds: [] }] }),
    'SEM_VALIDATION_INVALID_TYPE', { path: 'variants[0].label', expected: 'text' }
  );
  expectError(
    () => validateDifferentiation({ version: 1, variants: [{ id: 'v1', label: 'Core', activity: 'Task', objectiveIds: ['unknown'] }] }, ['o1']),
    'SEM_VALIDATION_UNKNOWN_OBJECTIVE_REFERENCE', { path: 'variants[0]' }
  );
  expectError(
    () => validateDifferentiation({ version: 1, variants: [{ id: 'v1', label: 'Core', activity: 'Task', objectiveIds: ['o1', 'o1'] }] }, ['o1']),
    'SEM_VALIDATION_DUPLICATE_REFERENCE', { path: 'variants[0]', kind: 'objective link' }
  );
});

test('diagnostic parameters do not contain authored lesson text or private identifiers', () => {
  assert.throws(
    () => validateObjectiveAlignment(alignment({
      activities: [{ id: 'activity-private-id', title: 'Teacher-authored lesson text', objectiveIds: ['learner-private-id'] }]
    })),
    error => error.code === 'SEM_VALIDATION_UNKNOWN_OBJECTIVE_REFERENCE'
      && !JSON.stringify(error.params).includes('learner-private-id')
      && !JSON.stringify(error.params).includes('Teacher-authored lesson text')
  );
});


test('validation error parameters are deeply immutable and codes cannot be overwritten', () => {
  const { createValidationError } = require('../validation-error');
  const error = createValidationError('Invalid.', 'SEM_VALIDATION_INVALID_INPUT', {
    details: { path: 'variants[0]', indexes: [0, 1] }
  });
  assert.equal(Object.isFrozen(error.params.details), true);
  assert.equal(Object.isFrozen(error.params.details.indexes), true);
  assert.throws(() => { error.params.details.path = 'changed'; }, TypeError);
  assert.throws(() => { error.code = 'SEM_CHANGED'; }, TypeError);
  assert.equal(error.code, 'SEM_VALIDATION_INVALID_INPUT');
});
