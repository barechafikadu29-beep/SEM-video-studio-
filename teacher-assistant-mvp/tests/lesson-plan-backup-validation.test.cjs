const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const validatorLine = html.split(/\r?\n/).find(line => line.startsWith('function validateBackupImport'));
const importLine = html.split(/\r?\n/).find(line => line.startsWith("$('importFile').addEventListener"));

test('backup validator bounds files, records, fields and text values', () => {
  assert.ok(validatorLine);
  assert.match(validatorLine, /value\.length>500/);
  assert.match(validatorLine, /row\[key\]\.length>20000/);
  assert.match(validatorLine, /Duplicate lesson-plan IDs/);
  assert.match(validatorLine, /Unsupported fields/);
  assert.match(validatorLine, /Number\(p\.duration\)>600/);
  assert.ok(validatorLine.includes(String.raw`/^[1-9]\d{0,2}$/`), 'duration validation must use a digit class, not a literal backslash');
});

test('backup import validates before confirmation and persists before replacing memory', () => {
  assert.ok(importLine);
  assert.ok(importLine.indexOf('validateBackupImport(') < importLine.indexOf('confirm('));
  assert.ok(importLine.indexOf('localStorage.setItem(KEY,JSON.stringify(nextPlans))') < importLine.indexOf('plans=nextPlans'));
  assert.match(importLine, /file\.size>5\*1024\*1024/);
});


test('backup import validates activity time allocation against the lesson duration', () => {
  assert.ok(validatorLine);
  assert.match(validatorLine, /validateTimeAllocation/);
  assert.match(validatorLine, /Invalid activity time allocation/);
});
