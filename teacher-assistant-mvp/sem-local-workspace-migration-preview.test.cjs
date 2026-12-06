'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { previewLocalWorkspaceMigration, POLICY_VERSION } =
  require('../test-online/SEM-Studio-Online/local-workspace-migration-preview.cjs');

const UUID_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const UUID_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function episode(id = UUID_A, body = 'private lesson text') {
  return { id, title: 'Lesson', category: 'Education', language: 'English',
    format: '9:16', status: 'Draft', body, created: '2026-12-06T00:00:00.000Z' };
}
function plan(id = UUID_B) {
  return { id, title: 'Post', date: '2026-12-07', platform: 'TikTok',
    language: 'English', status: 'Idea', notes: '' };
}
function media(id = 'm12345') {
  return { id, title: 'Clip', url: 'local-file.mp4', language: 'English',
    type: 'Video', notes: '' };
}
function workspace(overrides = {}) {
  return { episodes: [episode()], plans: [plan()], media: [media()], ...overrides };
}
function preview(entries, extra = {}) {
  return previewLocalWorkspaceMigration({
    policyVersion: POLICY_VERSION,
    storageEntries: entries,
    ...extra
  });
}
function entry(key, value = workspace()) {
  return { key, rawValue: typeof value === 'string' ? value : JSON.stringify(value) };
}

test('identical inputs produce deterministic reports without payload text', () => {
  const input = [entry('semStudioV1', workspace())];
  const first = preview(input);
  const second = preview(input);
  assert.deepEqual(first, second);
  assert.equal(first.previewOnly, true);
  assert.equal(first.writesPerformed, false);
  assert.equal(first.networkRequestsPerformed, false);
  assert.equal(first.idsGenerated, 0);
  assert.equal(first.conflictsAutomaticallyResolved, 0);
  assert.equal(JSON.stringify(first).includes('private lesson text'), false);
});

test('unparseable JSON is reported and the raw source string is unchanged', () => {
  const rawValue = '{"episodes":';
  const result = preview([entry('semStudioV1', rawValue)]);
  assert.equal(result.sources[0].parseStatus, 'unparseable_json');
  assert.equal(result.migrationReadiness, 'blocked');
  assert.equal(result.issues[0].code, 'unparseable_json');
  assert.equal(rawValue, '{"episodes":');
});

test('missing and malformed collection arrays are distinguished', () => {
  const missing = preview([entry('semStudioV1', { episodes: [], plans: [] })]);
  assert.ok(missing.issues.some(issue => issue.code === 'missing_collection' && issue.collection === 'media'));
  assert.equal(missing.migrationReadiness, 'blocked');

  const malformed = preview([entry('semStudioV1', { episodes: [], plans: [], media: {} })]);
  assert.ok(malformed.issues.some(issue => issue.code === 'invalid_collection_shape' && issue.collection === 'media'));
  assert.equal(malformed.migrationReadiness, 'blocked');
});

test('legacy, UUID, missing and malformed IDs are classified without rewriting', () => {
  const data = {
    episodes: [episode('SEM001'), episode('ep12345'), episode(undefined), episode(42)],
    plans: [], media: []
  };
  delete data.episodes[2].id;
  const result = preview([entry('semStudioV1', data)]);
  assert.deepEqual(result.records.map(row => row.idClassification),
    ['legacy_sem_id', 'legacy_timestamp_id', 'missing', 'malformed']);
  assert.deepEqual(data.episodes[0].id, 'SEM001');
  assert.equal(result.idsGenerated, 0);
});

test('duplicate IDs in one collection are reported with stable row references', () => {
  const data = { episodes: [episode(UUID_A), episode(UUID_A, 'different')], plans: [], media: [] };
  const result = preview([entry('semStudioV1', data)]);
  assert.equal(result.records[0].duplicateRefs.length, 1);
  assert.deepEqual(result.records[0].duplicateRefs[0], { sourceIndex: 0, collection: 'episodes', rowIndex: 1 });
  assert.equal(result.migrationReadiness, 'review_required');
});

test('cross-collection identity collisions are reported', () => {
  const data = { episodes: [episode(UUID_A)], plans: [plan(UUID_A)], media: [] };
  const result = preview([entry('semStudioV1', data)]);
  assert.ok(result.issues.some(issue => issue.code === 'cross_collection_id_collision'));
  assert.equal(result.migrationReadiness, 'review_required');
});

test('global, matching account, and other-account keys remain separately classified', () => {
  const result = preview([
    entry('semStudioV1', workspace()),
    entry('semStudioV1:user-A', workspace()),
    entry('semStudioV1:user-B', workspace()),
    entry('semStudioV1:legacyArchive:user-A', workspace())
  ], { activeAccountId: 'user-A' });
  assert.deepEqual(result.sources.map(source => source.accountClassification), [
    'unclaimed_legacy', 'account_scoped_candidate', 'other_account_candidate', 'archived_candidate'
  ]);
  assert.equal(result.migrationReadiness, 'review_required');
});

test('owner marker mismatch blocks an unclaimed workspace', () => {
  const result = preview([
    entry('semStudioV1:owner', 'user-B'),
    entry('semStudioV1', workspace())
  ], { activeAccountId: 'user-A' });
  assert.ok(result.issues.some(issue => issue.code === 'owner_marker_mismatch'));
  assert.equal(result.migrationReadiness, 'blocked');
  assert.equal(result.sources.find(source => source.keyName === 'semStudioV1').accountClassification, 'ownership_ambiguous');
});

test('same UUID and equivalent mapped payload is matched to cloud', () => {
  const cloud = {
    sem_scripts: [{ id: UUID_A, title: 'Lesson', category: 'Education', language: 'English',
      format: '9:16', status: 'Draft', script_text: 'private lesson text', user_id: 'user-A' }],
    sem_content_plans: [], sem_media_assets: []
  };
  const result = preview([entry('semStudioV1', { episodes: [episode()], plans: [], media: [] })], { cloudSnapshot: cloud });
  assert.equal(result.records[0].cloudMatch, 'same_id_same_payload');
});

test('same UUID with divergent content is a conflict, never auto-merged', () => {
  const cloud = {
    sem_scripts: [{ id: UUID_A, title: 'Lesson', category: 'Education', language: 'English',
      format: '9:16', status: 'Draft', script_text: 'different cloud text' }],
    sem_content_plans: [], sem_media_assets: []
  };
  const result = preview([entry('semStudioV1', { episodes: [episode()], plans: [], media: [] })], { cloudSnapshot: cloud });
  assert.equal(result.records[0].cloudMatch, 'same_id_different_payload');
  assert.equal(result.conflictsAutomaticallyResolved, 0);
  assert.equal(result.migrationReadiness, 'review_required');
});

test('cloud-only rows are reported and missing cloud snapshot is not treated as empty', () => {
  const withoutCloud = preview([entry('semStudioV1', { episodes: [episode()], plans: [], media: [] })]);
  assert.equal(withoutCloud.records[0].cloudMatch, 'not_checked');
  assert.deepEqual(withoutCloud.cloudOnly, []);

  const withCloud = preview([entry('semStudioV1', { episodes: [], plans: [], media: [] })], {
    cloudSnapshot: {
      sem_scripts: [{ id: UUID_A, title: 'Cloud only' }],
      sem_content_plans: [], sem_media_assets: []
    }
  });
  assert.deepEqual(withCloud.cloudOnly, [{ collection: 'episodes', id: UUID_A }]);
});

test('unknown fields are named in the preview without returning row payloads', () => {
  const data = { episodes: [{ ...episode(), futureField: 'do not expose this payload' }], plans: [], media: [] };
  const result = preview([entry('semStudioV1', data)]);
  assert.deepEqual(result.records[0].unknownFields, ['futureField']);
  assert.equal(result.records[0].validation, 'valid_with_unknown_fields');
  assert.equal(JSON.stringify(result).includes('do not expose this payload'), false);
});

test('preview leaves frozen input snapshots unchanged', () => {
  const data = workspace();
  Object.freeze(data.episodes[0]);
  Object.freeze(data.plans[0]);
  Object.freeze(data.media[0]);
  Object.freeze(data.episodes);
  Object.freeze(data.plans);
  Object.freeze(data.media);
  Object.freeze(data);
  const rawValue = JSON.stringify(data);
  const inputEntry = Object.freeze({ key: 'semStudioV1', rawValue });
  const storageEntries = Object.freeze([inputEntry]);
  const result = preview(storageEntries);
  assert.equal(result.writesPerformed, false);
  assert.equal(inputEntry.rawValue, rawValue);
});

test('accessor-backed input is rejected without invoking its getter', () => {
  let getterCalled = false;
  const input = { policyVersion: POLICY_VERSION, storageEntries: [] };
  Object.defineProperty(input, 'activeAccountId', {
    enumerable: true,
    get() { getterCalled = true; return 'user-A'; }
  });
  assert.throws(() => previewLocalWorkspaceMigration(input), /accessor/);
  assert.equal(getterCalled, false);
});

test('sparse arrays and invalid cloud snapshots fail closed', () => {
  const sparse = [];
  sparse.length = 1;
  assert.throws(() => previewLocalWorkspaceMigration({
    policyVersion: POLICY_VERSION, storageEntries: sparse
  }), /sparse array/);

  assert.throws(() => preview([entry('semStudioV1', workspace())], {
    cloudSnapshot: { sem_scripts: [], sem_content_plans: [] }
  }), /sem_media_assets must be an array/);
});

test('duplicate storage keys are blocked rather than silently collapsed', () => {
  const same = entry('semStudioV1', workspace());
  const result = preview([same, same]);
  assert.ok(result.issues.some(issue => issue.code === 'duplicate_storage_key'));
  assert.equal(result.migrationReadiness, 'blocked');
});
