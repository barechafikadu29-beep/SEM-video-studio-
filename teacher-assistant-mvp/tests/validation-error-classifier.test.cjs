'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  classifyValidationFailure,
  createValidationError
} = require('../validation-error');

test('classifies every current objective-alignment and differentiation failure family', () => {
  const cases = [
    ['objectives[0].text is required.', 'SEM_VALIDATION_REQUIRED_FIELD', { path: 'objectives[0].text' }],
    ['activities must be an array.', 'SEM_VALIDATION_INVALID_TYPE', { path: 'activities', expected: 'an array' }],
    ['objectives[0].text exceeds 500 characters.', 'SEM_VALIDATION_TEXT_LIMIT', { path: 'objectives[0].text', limit: 500 }],
    ['variants exceeds the limit of 12.', 'SEM_VALIDATION_COLLECTION_LIMIT', { path: 'variants', limit: 12 }],
    ['variants[0] contains unsupported field: learnerIds', 'SEM_VALIDATION_UNSUPPORTED_FIELD', { path: 'variants[0]' }],
    ['Unsupported differentiation version.', 'SEM_VALIDATION_UNSUPPORTED_VERSION', { path: 'differentiation.version' }],
    ['activities[0] references unknown objective: private-id', 'SEM_VALIDATION_UNKNOWN_OBJECTIVE_REFERENCE', { path: 'activities[0]' }],
    ['objectives contains duplicate ID: private-id', 'SEM_VALIDATION_DUPLICATE_REFERENCE', { path: 'objectives', kind: 'ID' }],
    ['activities[0] contains duplicate objective link: private-id', 'SEM_VALIDATION_DUPLICATE_REFERENCE', { path: 'activities[0]', kind: 'objective link' }],
    ['notAssessed[0] conflicts with linked assessment evidence for objective: private-id', 'SEM_VALIDATION_CONFLICTING_EVIDENCE', { path: 'notAssessed[0]' }],
    ['variants must contain at least one teacher-authored variant.', 'SEM_VALIDATION_MINIMUM_ITEMS', { path: 'variants', min: 1 }]
  ];
  for (const [message, code, params] of cases) {
    const result = classifyValidationFailure(message);
    assert.equal(result.code, code, message);
    assert.deepEqual(result.params, params, message);
  }
  assert.equal(classifyValidationFailure('An unfamiliar future validator message.').code, 'SEM_VALIDATION_INVALID_INPUT');
});

test('deep-freezes nested diagnostic metadata and prevents error-code replacement', () => {
  const error = createValidationError('Invalid.', 'SEM_VALIDATION_INVALID_INPUT', {
    details: { path: 'variants[0]', indexes: [0, 1] }
  });
  assert.equal(Object.isFrozen(error.params.details), true);
  assert.equal(Object.isFrozen(error.params.details.indexes), true);
  assert.throws(() => { error.params.details.path = 'changed'; }, TypeError);
  assert.throws(() => { error.code = 'SEM_CHANGED'; }, TypeError);
  assert.equal(error.code, 'SEM_VALIDATION_INVALID_INPUT');
});
