'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateBackup } = require('../sync-backup-validator.js');

const valid = () => ({
  episodes: [{ id: 'episode-1', title: 'A lesson', category: 'Education', language: 'English', format: '9:16', status: 'Draft', body: 'Hello', created: '2026-12-06T00:00:00.000Z' }],
  plans: [{ id: 'plan-1', title: 'Publish lesson', date: '2026-12-07', platform: 'TikTok', language: 'English' }],
  media: [{ id: 'media-1', title: 'Lesson image', url: 'https://example.test/image.png', language: 'English', type: 'Image' }]
});

test('accepts a supported SEM backup and returns detached records', () => {
  const input = valid();
  const result = validateBackup(input);
  assert.deepEqual(result, input);
  assert.notEqual(result.episodes[0], input.episodes[0]);
  result.episodes[0].title = 'Changed copy';
  assert.equal(input.episodes[0].title, 'A lesson');
});

test('rejects non-object envelopes and missing collections', () => {
  assert.throws(() => validateBackup(null), /JSON object/);
  assert.throws(() => validateBackup({ episodes: [], plans: [] }), /supported SEM Studio/);
});

test('rejects unknown top-level fields but preserves bounded safe record extensions', () => {
  const extraTop = valid();
  extraTop.credentials = { token: 'never-import' };
  assert.throws(() => validateBackup(extraTop), /supported SEM Studio/);
  const extraRecord = valid();
  extraRecord.episodes[0].customMetadata = { source: 'teacher', tags: ['phonics', 'reading'], priority: 2 };
  const result = validateBackup(extraRecord);
  assert.deepEqual(result.episodes[0].customMetadata, extraRecord.episodes[0].customMetadata);
  assert.notEqual(result.episodes[0].customMetadata, extraRecord.episodes[0].customMetadata);
  const unsafe = valid();
  unsafe.episodes[0].constructor = { prototype: { polluted: true } };
  assert.throws(() => validateBackup(unsafe), /prohibited field name/);
});

test('rejects malformed records and missing titles in every collection', () => {
  for (const group of ['episodes', 'plans', 'media']) {
    const badShape = valid();
    badShape[group].push([]);
    assert.throws(() => validateBackup(badShape), /Invalid .* record/);
    const noTitle = valid();
    noTitle[group][0].title = '  ';
    assert.throws(() => validateBackup(noTitle), /title is required/);
  }
});

test('rejects non-string fields and oversized text fields', () => {
  const wrongType = valid();
  wrongType.episodes[0].status = { approved: true };
  assert.throws(() => validateBackup(wrongType), /must be text/);
  const tooLong = valid();
  tooLong.episodes[0].body = 'x'.repeat(1000001);
  assert.throws(() => validateBackup(tooLong), /too long/);
});

test('rejects empty and duplicate IDs before returning any merged data', () => {
  const empty = valid();
  empty.episodes[0].id = '';
  assert.throws(() => validateBackup(empty), /IDs cannot be empty/);
  const duplicate = valid();
  duplicate.episodes.push({ ...duplicate.episodes[0], title: 'Second' });
  assert.throws(() => validateBackup(duplicate), /Duplicate record ID/);
});

test('allows legacy records without IDs so the importer can assign fresh local IDs', () => {
  const input = valid();
  delete input.episodes[0].id;
  delete input.plans[0].id;
  delete input.media[0].id;
  const result = validateBackup(input);
  assert.equal(Object.hasOwn(result.episodes[0], 'id'), false);
});

test('rejects records with more than 100 top-level fields', () => {
  const input = valid();
  for (let i = 0; i < 101; i += 1) input.episodes[0]['extension' + i] = i;
  assert.throws(() => validateBackup(input), /too many fields/);
});

test('accepts a record at the 100-field boundary', () => {
  const input = valid();
  for (let i = 0; i < 93; i += 1) input.episodes[0]['extension' + i] = i;
  assert.equal(Object.keys(validateBackup(input).episodes[0]).length, 100);
});

test('rejects oversized collections', () => {
  const input = valid();
  input.media = Array.from({ length: 5001 }, (_, i) => ({ id: 'm' + i, title: 'Media ' + i }));
  assert.throws(() => validateBackup(input), /too many media records/);
});
