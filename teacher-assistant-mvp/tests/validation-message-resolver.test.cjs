'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveValidationMessage } = require('../validation-message-resolver');

test('resolves every implemented validator code to safe English text', () => {
  const cases = [
    ['SEM_VALIDATION_REQUIRED_FIELD', {}, 'Complete the required information.'],
    ['SEM_VALIDATION_INVALID_TYPE', { expected: 'text' }, 'Check the format of this information.'],
    ['SEM_VALIDATION_TEXT_LIMIT', { path: 'objectives[0].text', limit: 500 }, 'Shorten this text to 500 characters or fewer.'],
    ['SEM_VALIDATION_COLLECTION_LIMIT', { path: 'variants', limit: 12 }, 'Reduce the number of items to 12 or fewer.'],
    ['SEM_VALIDATION_UNSUPPORTED_FIELD', { path: 'variants[0]' }, 'This item contains information the planner does not support. Review the item and remove unsupported information.'],
    ['SEM_VALIDATION_UNSUPPORTED_VERSION', { path: 'differentiation.version' }, 'This item uses a version this planner cannot read.'],
    ['SEM_VALIDATION_UNKNOWN_OBJECTIVE_REFERENCE', { path: 'variants[0]' }, 'Choose an objective that exists in this lesson plan.'],
    ['SEM_VALIDATION_DUPLICATE_REFERENCE', { path: 'variants[0]', kind: 'objective link' }, 'Remove the duplicate objective link.'],
    ['SEM_VALIDATION_CONFLICTING_EVIDENCE', { path: 'notAssessed[0]' }, 'Review this objective: it is marked as both assessed and not assessed.'],
    ['SEM_VALIDATION_MINIMUM_ITEMS', { path: 'variants', min: 1 }, 'Add at least 1 teacher-designed variant.']
  ];
  for (const [code, params, expected] of cases) {
    assert.equal(resolveValidationMessage({ code, params }), expected, code);
  }
});

test('uses a generic safe fallback for unknown or malformed errors', () => {
  assert.equal(resolveValidationMessage({ code: 'SEM_FUTURE_PRIVATE_ERROR', message: 'Student name: Aster' }), 'Check the information and try again.');
  assert.equal(resolveValidationMessage(new Error('private lesson text')), 'Check the information and try again.');
  assert.equal(resolveValidationMessage(null), 'Check the information and try again.');
});

test('falls back to English for missing, unsupported or malformed locale catalogues', () => {
  const error = { code: 'SEM_VALIDATION_TEXT_LIMIT', params: { limit: 200 } };
  assert.equal(resolveValidationMessage(error, { locale: 'om' }), 'Shorten this text to 200 characters or fewer.');
  assert.equal(resolveValidationMessage(error, { locale: 'am', catalogues: { am: {} } }), 'Shorten this text to 200 characters or fewer.');
  assert.equal(resolveValidationMessage(error, { locale: 'ti', catalogues: { ti: { SEM_VALIDATION_TEXT_LIMIT: '' } } }), 'Shorten this text to 200 characters or fewer.');
  assert.equal(resolveValidationMessage(error, { locale: '../../bad' }), 'Shorten this text to 200 characters or fewer.');
});

test('uses a supplied locale entry only when its placeholder contract is exact', () => {
  const error = { code: 'SEM_VALIDATION_TEXT_LIMIT', params: { limit: 12 } };
  const catalogues = {
    om: { SEM_VALIDATION_TEXT_LIMIT: 'Barreeffama kana gara {limit} qubee ykn isaa gadiitti gabaabsi.' },
    am: { SEM_VALIDATION_TEXT_LIMIT: 'Shorten this text to {limit} characters or fewer {unexpected}.' }
  };
  assert.equal(resolveValidationMessage(error, { locale: 'om', catalogues }), 'Barreeffama kana gara 12 qubee ykn isaa gadiitti gabaabsi.');
  assert.equal(resolveValidationMessage(error, { locale: 'am', catalogues }), 'Shorten this text to 12 characters or fewer.');
});

test('never interpolates raw paths, IDs, lesson text or unsafe parameter values', () => {
  const error = {
    code: 'SEM_VALIDATION_DUPLICATE_REFERENCE',
    message: 'Private lesson content',
    params: {
      path: 'studentRecords[0].name',
      kind: '<img src=x onerror=alert(1)>',
      objectiveId: 'learner-private-id'
    }
  };
  assert.equal(resolveValidationMessage(error), 'Check the information and try again.');
  assert.doesNotMatch(resolveValidationMessage(error), /studentRecords|learner-private-id|<img|Private lesson/);
  assert.equal(resolveValidationMessage({ code: 'SEM_VALIDATION_TEXT_LIMIT', params: { limit: '500<script>' } }), 'Check the information and try again.');
});

test('does not allow catalogue strings to add unapproved interpolation fields', () => {
  const error = { code: 'SEM_VALIDATION_DUPLICATE_REFERENCE', params: { kind: 'ID' } };
  const catalogues = { om: { SEM_VALIDATION_DUPLICATE_REFERENCE: 'Irra-deebi {kind}: {studentName}' } };
  assert.equal(resolveValidationMessage(error, { locale: 'om', catalogues }), 'Remove the duplicate identifier.');
});

test('preserves multilingual Unicode in supplied catalogue fixtures', () => {
  const catalogues = {
    am: { SEM_VALIDATION_REQUIRED_FIELD: 'እባክዎ አስፈላጊውን መረጃ ያስገቡ።' },
    ti: { SEM_VALIDATION_REQUIRED_FIELD: 'በጃኹም እቲ ዘድሊ ሓበሬታ ኣእትዉ።' }
  };
  assert.equal(resolveValidationMessage({ code: 'SEM_VALIDATION_REQUIRED_FIELD' }, { locale: 'am', catalogues }), 'እባክዎ አስፈላጊውን መረጃ ያስገቡ።');
  assert.equal(resolveValidationMessage({ code: 'SEM_VALIDATION_REQUIRED_FIELD' }, { locale: 'ti', catalogues }), 'በጃኹም እቲ ዘድሊ ሓበሬታ ኣእትዉ።');
});


test('does not invoke accessors on errors, parameters, options or catalogues', () => {
  let invoked = false;
  const params = {};
  Object.defineProperty(params, 'limit', { enumerable: true, get() { invoked = true; return 999; } });
  const error = { code: 'SEM_VALIDATION_TEXT_LIMIT', params };
  assert.equal(resolveValidationMessage(error), 'Check the information and try again.');
  assert.equal(invoked, false);

  const accessorError = {};
  Object.defineProperty(accessorError, 'code', { get() { invoked = true; return 'SEM_VALIDATION_REQUIRED_FIELD'; } });
  assert.equal(resolveValidationMessage(accessorError), 'Check the information and try again.');
  assert.equal(invoked, false);

  const options = {};
  Object.defineProperty(options, 'locale', { get() { invoked = true; return 'om'; } });
  assert.equal(resolveValidationMessage({ code: 'SEM_VALIDATION_REQUIRED_FIELD' }, options), 'Complete the required information.');
  assert.equal(invoked, false);

  const localeCatalogue = {};
  Object.defineProperty(localeCatalogue, 'SEM_VALIDATION_REQUIRED_FIELD', { get() { invoked = true; return 'unsafe'; } });
  const catalogues = { om: localeCatalogue };
  assert.equal(
    resolveValidationMessage({ code: 'SEM_VALIDATION_REQUIRED_FIELD' }, { locale: 'om', catalogues }),
    'Complete the required information.'
  );
  assert.equal(invoked, false);
});
