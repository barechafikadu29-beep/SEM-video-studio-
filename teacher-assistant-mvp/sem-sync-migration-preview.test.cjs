'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { previewWorkspaceMigration, KEYS } = require('../test-online/SEM-Studio-Online/sync-migration-preview.cjs');

const uuidA = '123e4567-e89b-42d3-a456-426614174000';
const uuidB = '123e4567-e89b-42d3-a456-426614174001';
function workspace(overrides = {}) {
  return {
    episodes: [{ id: uuidA, title: 'Episode', category: 'Education', language: 'English', format: '9:16', status: 'Draft', body: 'Script', created: '2026-12-06' }],
    plans: [{ id: 'p1730000000000', title: 'Plan', date: '2026-12-07', platform: 'TikTok', language: 'English' }],
    media: [{ id: 'm1730000000000', title: 'Video', url: '', language: 'English', type: 'Video' }],
    ...overrides
  };
}
function entry(key, value = workspace()) { return { key, value: JSON.stringify(value) }; }
function run(storageEntries, extra = {}) {
  return previewWorkspaceMigration({ storageEntries, policyVersion: '1.0.0', ...extra });
}

test('is deterministic and explicitly read-only', () => {
  const input = [entry(KEYS.global)];
  const before = JSON.stringify(input);
  const first = run(input);
  const second = run(input);
  assert.deepEqual(first, second);
  assert.equal(first.previewOnly, true);
  assert.equal(first.notice, 'Preview only — no data has been moved or changed.');
  assert.deepEqual(first.sideEffects, { localStorageWrites: 0, indexedDbWrites: 0, networkRequests: 0 });
  assert.equal(JSON.stringify(input), before);
});

test('global legacy workspace is unclaimed and never assigned to active account', () => {
  const report = run([entry(KEYS.global)], { activeAccountId: 'account-A' });
  assert.equal(report.sources[0].ownership.kind, 'unclaimed_legacy');
  assert.equal(report.sources[0].ownership.verified, false);
  assert.equal(report.migrationReadiness, 'review_required');
});

test('account-scoped keys are candidates only and other accounts remain separate', () => {
  const report = run([entry(KEYS.scopedPrefix + 'account-A'), entry(KEYS.scopedPrefix + 'account-B')], { activeAccountId: 'account-A' });
  assert.equal(report.sources[0].ownership.kind, 'account_scoped_candidate');
  assert.equal(report.sources[1].ownership.kind, 'other_account_candidate');
  assert.equal(report.sources.every(s => s.ownership.verified === false), true);
  assert.equal(report.migrationReadiness, 'review_required');
});

test('legacy archive remains a separate candidate', () => {
  const report = run([entry(KEYS.archivePrefix + 'account-A')], { activeAccountId: 'account-A' });
  assert.equal(report.sources.length, 1, 'archive key must be reported exactly once');
  assert.equal(report.sources[0].ownership.kind, 'archived_candidate');
  assert.equal(report.migrationReadiness, 'review_required');
});

test('owner marker is reported as an unverified claim', () => {
  const report = run([{ key: KEYS.owner, value: 'account-A' }, entry(KEYS.global)], { activeAccountId: 'account-A' });
  assert.equal(report.warnings[0].code, 'owner_marker_unverified');
  assert.equal(report.sources[0].ownership.kind, 'owner_marker');
  assert.equal(report.sources[1].ownership.kind, 'unclaimed_legacy');
});

test('conflicting owner marker blocks the global workspace', () => {
  const report = run([{ key: KEYS.owner, value: 'account-B' }, entry(KEYS.global)], { activeAccountId: 'account-A' });
  assert.equal(report.sources[1].ownership.kind, 'ownership_ambiguous');
  assert.equal(report.migrationReadiness, 'blocked');
});

test('unparseable JSON is blocked and reported without leaking raw value', () => {
  const report = run([{ key: KEYS.global, value: '{bad secret text' }]);
  assert.equal(report.sources[0].status, 'unparseable_json');
  assert.equal(report.sources[0].issues[0].message, 'Stored value is not valid JSON');
  assert.equal(JSON.stringify(report).includes('bad secret text'), false);
  assert.equal(report.migrationReadiness, 'blocked');
});

test('missing and malformed collection arrays are blocked distinctly', () => {
  const missing = run([entry(KEYS.global, { episodes: [], plans: [] })]);
  const malformed = run([entry(KEYS.global, { episodes: [], plans: {}, media: [] })]);
  assert.ok(missing.sources[0].issues.some(x => x.code === 'missing_collection' && x.collection === 'media'));
  assert.ok(malformed.sources[0].issues.some(x => x.code === 'invalid_collection_shape' && x.collection === 'plans'));
  assert.equal(missing.migrationReadiness, 'blocked');
  assert.equal(malformed.migrationReadiness, 'blocked');
});

test('required fields and unknown fields are distinguished', () => {
  const data = workspace();
  data.episodes[0].extraField = 'preserve';
  delete data.plans[0].date;
  data.media[0].url = 42;
  const report = run([entry(KEYS.global, data)]);
  const episode = report.records.find(r => r.collection === 'episodes');
  const plan = report.records.find(r => r.collection === 'plans');
  const media = report.records.find(r => r.collection === 'media');
  assert.equal(episode.validation, 'valid_with_unknown_fields');
  assert.deepEqual(episode.unknownFields, ['extraField']);
  assert.equal(plan.validation, 'missing_required_fields');
  assert.deepEqual(plan.missingFields, ['date']);
  assert.equal(media.validation, 'invalid_field_type');
  assert.equal(report.migrationReadiness, 'review_required');
});

test('legacy IDs are classified without being rewritten', () => {
  const data = workspace();
  data.episodes[0].id = 'SEM001';
  const original = JSON.stringify(data);
  const report = run([entry(KEYS.global, data)]);
  assert.equal(report.records[0].idType, 'legacy_sem_id');
  assert.equal(JSON.stringify(data), original);
  assert.equal(report.migrationReadiness, 'review_required');
});

test('duplicate IDs within a collection are reported and never deduplicated', () => {
  const data = workspace();
  data.episodes.push({ ...data.episodes[0] });
  const report = run([entry(KEYS.global, data)]);
  assert.ok(report.records[0].duplicateGroup);
  assert.equal(report.sources[0].issues.some(x => x.code === 'duplicate_id_within_collection'), true);
  assert.equal(report.records.filter(r => r.collection === 'episodes').length, 2);
});

test('cross-collection collisions are detected', () => {
  const data = workspace();
  data.plans[0].id = uuidA;
  const report = run([entry(KEYS.global, data)]);
  assert.ok(report.records.filter(r => r.id === uuidA).every(r => r.duplicateGroup));
  assert.equal(report.migrationReadiness, 'review_required');
});

test('cloud matching compares stable UUIDs and preserves missing cloud snapshot state', () => {
  const data = workspace();
  const notChecked = run([entry(KEYS.global, data)]);
  assert.equal(notChecked.records[0].cloudMatch, 'not_checked');
  const localEpisode = data.episodes[0];
  const same = run([entry(KEYS.global, data)], {
    cloudSnapshot: { sem_scripts: [{
      id: localEpisode.id, title: localEpisode.title, category: localEpisode.category,
      language: localEpisode.language, format: localEpisode.format,
      script_text: localEpisode.body, status: localEpisode.status,
      user_id: 'server-owned-user', created_at: '2026-12-06T00:00:00Z'
    }], sem_content_plans: [], sem_media_assets: [] }
  });
  assert.equal(same.records.find(r => r.collection === 'episodes').cloudMatch, 'same_id_same_payload');
  assert.equal(same.records.find(r => r.collection === 'plans').cloudMatch, 'invalid_identity');
});

test('local plan and media fields are compared using their actual cloud column names', () => {
  const data = workspace({
    plans: [{ id: uuidB, title: 'Plan', date: '2026-12-07', platform: 'TikTok', language: 'English', status: 'Idea', notes: '' }],
    media: [{ id: '123e4567-e89b-42d3-a456-426614174002', title: 'Video', url: 'clip.mp4', language: 'English', type: 'Video', notes: '' }]
  });
  const report = run([entry(KEYS.global, data)], {
    cloudSnapshot: {
      sem_scripts: [],
      sem_content_plans: [{ id: uuidB, title: 'Plan', platform: 'TikTok', language: 'English',
        planned_date: '2026-12-07', status: 'Idea', notes: '', user_id: 'server-owned-user' }],
      sem_media_assets: [{ id: '123e4567-e89b-42d3-a456-426614174002', title: 'Video',
        file_url: 'clip.mp4', language: 'English', media_type: 'Video', notes: '' }]
    }
  });
  assert.equal(report.records.find(r => r.collection === 'plans').cloudMatch, 'same_id_same_payload');
  assert.equal(report.records.find(r => r.collection === 'media').cloudMatch, 'same_id_same_payload');
});

test('missing cloud fields remain distinct from explicit null values', () => {
  const data = workspace({ episodes: [{ id: uuidA, title: 'Lesson', body: 'Text' }], plans: [], media: [] });
  const report = run([entry(KEYS.global, data)], {
    cloudSnapshot: { sem_scripts: [{ id: uuidA, title: 'Lesson', language: 'English',
      format: '9:16', script_text: 'Text', status: 'Draft' }], sem_content_plans: [], sem_media_assets: [] }
  });
  assert.equal(report.records[0].cloudMatch, 'same_id_different_payload');
});

test('same UUID with changed cloud payload is a conflict candidate, not a merge', () => {
  const data = workspace();
  const localEpisode = data.episodes[0];
  const remote = {
    id: localEpisode.id, title: 'Remote edit', category: localEpisode.category,
    language: localEpisode.language, format: localEpisode.format,
    script_text: localEpisode.body, status: localEpisode.status
  };
  const report = run([entry(KEYS.global, data)], { cloudSnapshot: { sem_scripts: [remote], sem_content_plans: [], sem_media_assets: [] } });
  assert.equal(report.records.find(r => r.collection === 'episodes').cloudMatch, 'same_id_different_payload');
  assert.ok(report.warnings.some(x => x.code === 'cloud_payload_conflicts_require_human_review'));
});

test('cloud-only rows are reported and never treated as local deletions', () => {
  const report = run([entry(KEYS.global, workspace({ episodes: [], plans: [], media: [] }))], {
    cloudSnapshot: { sem_scripts: [{ id: uuidB, title: 'Remote only' }], sem_content_plans: [], sem_media_assets: [] }
  });
  assert.equal(report.records[0].cloudMatch, 'cloud_only');
  assert.equal(report.records[0].validation, 'cloud_only');
});

test('rejects duplicate storage keys and malformed storage entries', () => {
  assert.throws(() => run([entry(KEYS.global), entry(KEYS.global)]), /duplicate storage key/);
  assert.throws(() => run([{ key: KEYS.global, value: 42 }]), /string key and value/);
});

test('rejects accessors without invoking getters and rejects sparse arrays', () => {
  let called = false;
  const storage = [];
  Object.defineProperty(storage, '0', { enumerable: true, get() { called = true; return {}; } });
  storage.length = 1;
  assert.throws(() => run(storage), /dense data arrays/);
  assert.equal(called, false);
});

test('rejects cycles, symbol keys, undefined and non-finite values in inputs', () => {
  const cyclic = [];
  cyclic.push(cyclic);
  assert.throws(() => run(cyclic), /cycle/);
  const symbol = { key: KEYS.global, value: '{}' };
  symbol[Symbol('private')] = true;
  assert.throws(() => run([symbol]), /symbol keys/);
  assert.throws(() => run([{ key: KEYS.global, value: undefined }]), /undefined/);
  assert.throws(() => run([], {
    cloudSnapshot: { sem_scripts: [{ id: uuidA, unsafe: NaN }], sem_content_plans: [], sem_media_assets: [] }
  }), /non-finite/);
});

test('empty input produces a safe preview-only report with no migration authorization', () => {
  const report = run([]);
  assert.equal(report.migrationReadiness, 'preview_only');
  assert.equal(report.previewOnly, true);
  assert.equal(report.warnings[0].code, 'cloud_snapshot_not_supplied');
});


test('UUID case variants are flagged as potential duplicate identities', () => {
  const data = workspace();
  data.episodes.push({ ...data.episodes[0], id: uuidA.toUpperCase() });
  const report = run([entry(KEYS.global, data)]);
  const matches = report.records.filter(r => r.collection === 'episodes');
  assert.equal(matches.length, 2);
  assert.ok(matches.every(r => r.duplicateGroup));
});

test('cloud comparison requires all three explicitly supplied collection arrays', () => {
  assert.throws(
    () => run([entry(KEYS.global)], { cloudSnapshot: { sem_scripts: [] } }),
    /must include an array for sem_content_plans/
  );
});

test('numeric IDs are malformed rather than treated as missing', () => {
  const data = workspace();
  data.episodes[0].id = 123;
  const report = run([entry(KEYS.global, data)]);
  assert.equal(report.records[0].idType, 'malformed');
});


test('invalid active account context is rejected rather than coerced', () => {
  assert.throws(() => run([], { activeAccountId: { toString: () => 'account-A' } }), /non-empty string/);
  assert.throws(() => run([], { activeAccountId: '   ' }), /non-empty string/);
});

test('unrecognized localStorage keys are counted but their values are not exposed', () => {
  const report = run([
    entry(KEYS.global),
    { key: 'unrelated.application.secret', value: 'private-value' }
  ]);
  assert.equal(report.ignoredStorageKeyCount, 1);
  assert.equal(JSON.stringify(report).includes('private-value'), false);
});

test('malformed archive key blocks ownership classification', () => {
  const report = run([entry(KEYS.archivePrefix)]);
  assert.equal(report.sources[0].ownership.kind, 'ownership_ambiguous');
  assert.equal(report.migrationReadiness, 'blocked');
});


test('missing, null, and empty required fields are reported distinctly', () => {
  const data = workspace();
  delete data.episodes[0].body;
  data.plans[0].date = null;
  data.media[0].url = '';
  const report = run([entry(KEYS.global, data)]);
  const episode = report.records.find(r => r.collection === 'episodes');
  const plan = report.records.find(r => r.collection === 'plans');
  const media = report.records.find(r => r.collection === 'media');
  assert.equal(episode.validation, 'missing_required_fields');
  assert.deepEqual(episode.missingFields, ['body']);
  assert.equal(plan.validation, 'invalid_field_type');
  assert.deepEqual(plan.invalidFields, ['date']);
  assert.equal(media.validation, 'valid_with_empty_fields');
  assert.deepEqual(media.emptyFields, ['url']);
  assert.equal(report.migrationReadiness, 'review_required');
});


test('account A, account B, and archived records stay source-separated even when IDs collide', () => {
  const shared = workspace({ plans: [], media: [] });
  const report = run([
    entry(KEYS.scopedPrefix + 'account-A', shared),
    entry(KEYS.scopedPrefix + 'account-B', shared),
    entry(KEYS.archivePrefix + 'account-A', shared)
  ], { activeAccountId: 'account-A' });
  assert.deepEqual(report.sources.map(source => source.ownership.kind), [
    'account_scoped_candidate', 'other_account_candidate', 'archived_candidate'
  ]);
  const episodes = report.records.filter(record => record.collection === 'episodes');
  assert.equal(episodes.length, 3, 'no source record may be deduplicated or silently merged');
  assert.deepEqual(new Set(episodes.map(record => record.sourceKey)), new Set([
    KEYS.scopedPrefix + 'account-A',
    KEYS.scopedPrefix + 'account-B',
    KEYS.archivePrefix + 'account-A'
  ]));
  assert.ok(episodes.every(record => record.duplicateGroup), 'cross-source identity collisions require review');
  assert.equal(report.migrationReadiness, 'review_required');
});

test('account-scoped records are ambiguous when no active account is supplied', () => {
  const report = run([entry(KEYS.scopedPrefix + 'account-A')]);
  assert.equal(report.sources[0].ownership.kind, 'ownership_ambiguous');
  assert.equal(report.sources[0].ownership.verified, false);
  assert.equal(report.migrationReadiness, 'blocked');
});
