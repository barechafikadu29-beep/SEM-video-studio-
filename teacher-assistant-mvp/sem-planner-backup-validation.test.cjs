'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const start = html.indexOf('// BACKUP_VALIDATION_START');
const end = html.indexOf('// BACKUP_VALIDATION_END');
assert.ok(start >= 0 && end > start, 'validation block markers must exist');
const source = html.slice(start + '// BACKUP_VALIDATION_START'.length, end);
const fields = ['title','language','curriculum','grade','subject','topic','duration','status','context','objectives','prior','materials','approach','activities','differentiate','assessment','reflection'];
const context = { fields };
vm.runInNewContext(source + '\nglobalThis.validate = parseBackup;', context);
const valid = { id: 'lesson-123-abc9', title: 'Fractions', duration: '40', status: 'Draft' };

test('accepts legacy arrays and normalizes only approved fields', () => {
  const result = context.validate([valid]);
  assert.equal(result.length, 1);
  assert.equal(result[0].title, 'Fractions');
  assert.equal(result[0].language, '');
  assert.equal(Object.hasOwn(result[0], 'extra'), false);
});

test('accepts the version 1 backup envelope', () => {
  assert.equal(context.validate({ schemaVersion: 1, plans: [valid] }).length, 1);
});

test('rejects hostile or malformed IDs', () => {
  assert.throws(() => context.validate([{ ...valid, id: 'x" onmouseover="alert(1)' }]), /Invalid plan ID/);
});

test('rejects unknown properties and duplicate IDs', () => {
  assert.throws(() => context.validate([{ ...valid, unexpected: true }]), /Unknown field/);
  assert.throws(() => context.validate([valid, valid]), /Duplicate plan ID/);
});

test('rejects oversized fields, invalid duration, and unsupported status', () => {
  assert.throws(() => context.validate([{ ...valid, title: 'x'.repeat(12001) }]), /too long/);
  assert.throws(() => context.validate([{ ...valid, duration: '999' }]), /Invalid duration/);
  assert.throws(() => context.validate([{ ...valid, status: 'Approved by admin' }]), /Invalid status/);
});

test('rejects excessive record counts and unsupported formats', () => {
  assert.throws(() => context.validate(Array(1001).fill(valid)), /1,000-plan limit/);
  assert.throws(() => context.validate({ schemaVersion: 2, plans: [valid] }), /Unsupported backup/);
});
