'use strict';

const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const appPath = path.join(__dirname, '..', 'index.html');
const html = fs.readFileSync(appPath, 'utf8');
const lines = html.split(/\r?\n/);
const planLine = lines.find(line => line.startsWith('plans.innerHTML='));
const approvalLine = lines.find(line => line.startsWith('let q=es.filter'));
const delegatedLine = lines.find(line => line.startsWith("document.addEventListener('click'"));

test('dynamic plan controls do not interpolate record IDs into inline JavaScript', () => {
  assert.ok(planLine, 'plan renderer exists');
  assert.doesNotMatch(planLine, /onclick\s*=/i);
  assert.match(planLine, /data-action="remove-plan"/);
  assert.match(planLine, /data-id="'\+safe\(p\.id\)\+'"/);
});

test('dynamic approval controls use escaped data attributes, not inline handlers', () => {
  assert.ok(approvalLine, 'approval renderer exists');
  assert.doesNotMatch(approvalLine, /onclick\s*=/i);
  assert.match(approvalLine, /data-action="set-status"/);
  assert.match(approvalLine, /data-status="Approved" data-id="'\+safe\(e\.id\)\+'"/);
  assert.match(approvalLine, /data-status="Draft" data-id="'\+safe\(e\.id\)\+'"/);
});

test('delegated click handler dispatches only supported actions and statuses', () => {
  assert.ok(delegatedLine, 'delegated click handler exists');
  assert.match(delegatedLine, /closest\('button\[data-action\]\[data-id\]'\)/);
  assert.match(delegatedLine, /b\.dataset\.action==='remove-plan'/);
  assert.match(delegatedLine, /b\.dataset\.action==='set-status'/);
  assert.match(delegatedLine, /status==='Approved'\|\|status==='Draft'/);
});

test('attribute escaping covers HTML delimiters, quotes and ampersands', () => {
  const safeLine = lines.find(line => line.startsWith('function safe('));
  assert.ok(safeLine, 'HTML escaping helper exists');
  for (const token of ['&amp;', '&lt;', '&gt;', '&#39;']) {
    assert.ok(safeLine.includes(token), 'escaping helper includes ' + token);
  }
});
