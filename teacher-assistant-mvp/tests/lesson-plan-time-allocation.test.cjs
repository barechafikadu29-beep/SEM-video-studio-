const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const helper = html.split(/\r?\n/).find(line => line.startsWith('function validateTimeAllocation'));
const submit = html.split(/\r?\n/).find(line => line.startsWith("$('lessonForm').addEventListener"));

test('time allocation is optional but validates line format and exact lesson total', () => {
  assert.ok(helper);
  assert.match(helper, /value\.split/);
  assert.match(helper, /Activity: minutes/);
  assert.match(helper, /total!==Number\(duration\)/);
  assert.match(html, /id="timeAllocation"/);
  assert.match(html, /'duration','timeAllocation','status'/);
});

test('lesson form blocks invalid allocations before saving', () => {
  assert.ok(submit);
  assert.ok(submit.indexOf('validateTimeAllocation(') < submit.indexOf('readForm()'));
  assert.match(submit, /if\(allocationError\)/);
});
