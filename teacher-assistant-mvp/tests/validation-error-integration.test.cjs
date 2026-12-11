'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateObjectiveAlignment } = require('../objective-alignment-validator');
const { validateDifferentiation } = require('../differentiation-validator');

test('objective alignment errors retain stable codes, safe parameters and legacy English messages', () => {
  assert.throws(
    () => validateObjectiveAlignment({
      version: 1,
      objectives: [{ id: 'obj-1', text: '' }],
      activities: [],
      assessments: []
    }),
    error => error instanceof TypeError
      && error.message === 'objectives[0].text is required.'
      && error.code === 'SEM_VALIDATION_REQUIRED_FIELD'
      && error.params.path === 'objectives[0].text'
  );
});

test('objective reference diagnostics do not expose authored objective IDs in parameters', () => {
  assert.throws(
    () => validateObjectiveAlignment({
      version: 1,
      objectives: [{ id: 'obj-1', text: 'Compare fractions' }],
      activities: [{ id: 'act-1', title: 'Pair work', objectiveIds: ['private-objective-id'] }],
      assessments: []
    }),
    error => error.code === 'SEM_VALIDATION_UNKNOWN_OBJECTIVE_REFERENCE'
      && error.params.path === 'activities[0]'
      && !JSON.stringify(error.params).includes('private-objective-id')
  );
});

test('differentiation validator emits stable error metadata for unsupported fields', () => {
  assert.throws(
    () => validateDifferentiation({
      version: 1,
      variants: [{ id: 'v1', label: 'Core', activity: 'Teacher-authored activity', objectiveIds: [], learnerIds: ['child-1'] }]
    }),
    error => error.code === 'SEM_VALIDATION_UNSUPPORTED_FIELD'
      && error.params.path === 'variants[0]'
      && !Object.hasOwn(error.params, 'field')
      && !JSON.stringify(error.params).includes('child-1')
  );
});
