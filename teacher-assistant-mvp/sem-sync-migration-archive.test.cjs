'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { prepareLegacyArchive } = require('../test-online/SEM-Studio-Online/sync-migration-archive.cjs');

const SOURCE = 'semStudioV1';
const ARCHIVE = 'semStudioV1:legacyArchive:test-account';

function storageWith(initial = {}) {
  const values = new Map(Object.entries(initial));
  const calls = [];
  return {
    values,
    calls,
    getItem(key) {
      calls.push(['getItem', key]);
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) {
      calls.push(['setItem', key]);
      values.set(key, String(value));
    },
    removeItem(key) {
      calls.push(['removeItem', key]);
      values.delete(key);
    }
  };
}

test('copies exact raw legacy bytes and verifies the archive without deleting source', () => {
  const raw = '{ malformed legacy bytes  ';
  const storage = storageWith({ [SOURCE]: raw });
  const result = prepareLegacyArchive(storage, { archiveKey: ARCHIVE });

  assert.equal(result.status, 'archive_copy_verified');
  assert.equal(result.sourcePreserved, true);
  assert.equal(storage.values.get(SOURCE), raw);
  assert.equal(storage.values.get(ARCHIVE), raw);
  assert.equal(storage.calls.some(([name]) => name === 'removeItem'), false);
});

test('quota or setItem failure leaves the original source untouched', () => {
  const raw = '{"episodes":[]}';
  const storage = storageWith({ [SOURCE]: raw });
  storage.setItem = (key) => {
    storage.calls.push(['setItem', key]);
    throw new Error('QuotaExceededError');
  };

  const result = prepareLegacyArchive(storage, { archiveKey: ARCHIVE });
  assert.equal(result.status, 'archive_write_failed');
  assert.equal(storage.values.get(SOURCE), raw);
  assert.equal(storage.values.has(ARCHIVE), false);
  assert.equal(storage.calls.some(([name]) => name === 'removeItem'), false);
});

test('refuses to overwrite an existing archive with different bytes', () => {
  const storage = storageWith({
    [SOURCE]: 'current-source',
    [ARCHIVE]: 'previous-archive'
  });

  const result = prepareLegacyArchive(storage, { archiveKey: ARCHIVE });
  assert.equal(result.status, 'archive_conflict');
  assert.equal(storage.values.get(SOURCE), 'current-source');
  assert.equal(storage.values.get(ARCHIVE), 'previous-archive');
  assert.equal(storage.calls.some(([name]) => name === 'setItem'), false);
});

test('accepts an identical existing archive idempotently without rewriting', () => {
  const raw = '{"same":true}';
  const storage = storageWith({ [SOURCE]: raw, [ARCHIVE]: raw });

  const result = prepareLegacyArchive(storage, { archiveKey: ARCHIVE });
  assert.equal(result.status, 'archive_already_verified');
  assert.equal(result.writesPerformed, false);
  assert.equal(storage.calls.some(([name]) => name === 'setItem'), false);
});

test('read-back mismatch fails closed and preserves source', () => {
  const raw = 'original';
  const storage = storageWith({ [SOURCE]: raw });
  const getItem = storage.getItem.bind(storage);
  let archiveReads = 0;
  storage.getItem = key => {
    if (key === ARCHIVE && ++archiveReads === 1) return null;
    if (key === ARCHIVE) return 'truncated';
    return getItem(key);
  };

  const result = prepareLegacyArchive(storage, { archiveKey: ARCHIVE });
  assert.equal(result.status, 'archive_verification_failed');
  assert.equal(storage.values.get(SOURCE), raw);
  assert.equal(storage.calls.some(([name]) => name === 'removeItem'), false);
});

test('detects source change during preparation and keeps both versions', () => {
  const storage = storageWith({ [SOURCE]: 'before' });
  const getItem = storage.getItem.bind(storage);
  let sourceReads = 0;
  storage.getItem = key => {
    if (key === SOURCE && ++sourceReads === 2) {
      storage.values.set(SOURCE, 'changed-concurrently');
    }
    return getItem(key);
  };

  const result = prepareLegacyArchive(storage, { archiveKey: ARCHIVE });
  assert.equal(result.status, 'source_changed_after_copy');
  assert.equal(storage.values.get(SOURCE), 'changed-concurrently');
  assert.equal(storage.values.get(ARCHIVE), 'before');
  assert.equal(storage.calls.some(([name]) => name === 'removeItem'), false);
});

test('missing source and invalid archive target perform no writes', () => {
  const storage = storageWith();
  assert.equal(
    prepareLegacyArchive(storage, { archiveKey: ARCHIVE }).status,
    'source_missing'
  );
  assert.equal(
    prepareLegacyArchive(storage, { archiveKey: SOURCE }).status,
    'invalid_input_or_storage_failure'
  );
  assert.equal(
    storage.calls.some(([name]) => name === 'setItem' || name === 'removeItem'),
    false
  );
});

test('storage exceptions are sanitized and never echo raw source content', () => {
  const storage = {
    getItem() { throw new Error('private raw source value'); },
    setItem() { throw new Error('private raw source value'); }
  };
  const result = prepareLegacyArchive(storage, { archiveKey: ARCHIVE });
  assert.equal(result.status, 'invalid_input_or_storage_failure');
  assert.equal(JSON.stringify(result).includes('private raw source value'), false);
});


test('archive read failure is sanitized and source remains present', () => {
  const raw = 'preserve-me';
  const storage = storageWith({ [SOURCE]: raw });
  const getItem = storage.getItem.bind(storage);
  storage.getItem = key => {
    if (key === ARCHIVE) throw new Error('archive read failed');
    return getItem(key);
  };

  const result = prepareLegacyArchive(storage, { archiveKey: ARCHIVE });
  assert.equal(result.status, 'invalid_input_or_storage_failure');
  assert.equal(storage.values.get(SOURCE), raw);
  assert.equal(storage.calls.some(([name]) => name === 'removeItem'), false);
});

test('source recheck read failure keeps original and any copied archive', () => {
  const raw = 'preserve-through-recheck-error';
  const storage = storageWith({ [SOURCE]: raw });
  const getItem = storage.getItem.bind(storage);
  let sourceReads = 0;
  storage.getItem = key => {
    if (key === SOURCE && ++sourceReads === 2) throw new Error('source recheck failed');
    return getItem(key);
  };

  const result = prepareLegacyArchive(storage, { archiveKey: ARCHIVE });
  assert.equal(result.status, 'source_recheck_failed');
  assert.equal(storage.values.get(SOURCE), raw);
  assert.equal(storage.values.get(ARCHIVE), raw);
  assert.equal(storage.calls.some(([name]) => name === 'removeItem'), false);
});
