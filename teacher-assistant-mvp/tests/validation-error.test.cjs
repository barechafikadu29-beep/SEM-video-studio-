'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createValidationError } = require('../validation-error');

test('creates a backward-compatible TypeError with stable code and detached JSON-safe params', () => {
  const params = { path: 'objectives[0].text', limit: 500, actual: 501 };
  const error = createValidationError('objectives[0].text exceeds 500 characters.', 'SEM_VALIDATION_TEXT_LIMIT', params);
  assert.ok(error instanceof TypeError);
  assert.equal(error.name, 'TypeError');
  assert.equal(error.message, 'objectives[0].text exceeds 500 characters.');
  assert.equal(error.code, 'SEM_VALIDATION_TEXT_LIMIT');
  assert.deepEqual(error.params, params);
  params.limit = 999;
  assert.equal(error.params.limit, 500);
  assert.equal(Object.isFrozen(error.params), true);
});

test('preserves Unicode in JSON-safe diagnostic metadata without interpreting it', () => {
  const error = createValidationError('Invalid field.', 'SEM_VALIDATION_INVALID_ROW', { path: 'variants[0]', locale: 'om', label: 'Afaan Oromoo • አማርኛ • ትግርኛ' });
  assert.equal(error.params.label, 'Afaan Oromoo • አማርኛ • ትግርኛ');
});

test('rejects invalid codes, messages, and non-plain or non-JSON parameters', () => {
  assert.throws(() => createValidationError('', 'SEM_VALIDATION_INVALID_ROW'), /message/);
  assert.throws(() => createValidationError('Invalid.', 'invalid-code'), /code/);
  assert.throws(() => createValidationError('Invalid.', 'SEM_VALIDATION_INVALID_ROW', []), /plain object/);
  const circular = {}; circular.self = circular;
  assert.throws(() => createValidationError('Invalid.', 'SEM_VALIDATION_INVALID_ROW', circular), TypeError);
});


test('rejects diagnostic values that JSON would silently discard or rewrite', () => {
  assert.throws(
    () => createValidationError('Invalid.', 'SEM_VALIDATION_INVALID_INPUT', { missing: undefined }),
    /JSON values/
  );
  assert.throws(
    () => createValidationError('Invalid.', 'SEM_VALIDATION_INVALID_INPUT', { value: Number.NaN }),
    /finite JSON numbers/
  );
  const sparse = [];
  sparse.length = 1;
  assert.throws(
    () => createValidationError('Invalid.', 'SEM_VALIDATION_INVALID_INPUT', { indexes: sparse }),
    /sparse arrays/
  );
  const withGetter = {};
  Object.defineProperty(withGetter, 'value', { enumerable: true, get() { return 'secret'; } });
  assert.throws(
    () => createValidationError('Invalid.', 'SEM_VALIDATION_INVALID_INPUT', withGetter),
    /accessor properties/
  );
  const withSymbol = { value: 'ok', [Symbol('hidden')]: 'secret' };
  assert.throws(
    () => createValidationError('Invalid.', 'SEM_VALIDATION_INVALID_INPUT', withSymbol),
    /symbol keys/
  );
});
