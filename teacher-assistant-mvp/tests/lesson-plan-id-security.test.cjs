const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const renderLine = html.split(/\r?\n/).find(line => line.startsWith('function render()'));
const dispatchLine = html.split(/\r?\n/).find(line => line.startsWith("$('savedList').addEventListener"));

test('lesson plan controls do not interpolate record IDs into inline JavaScript', () => {
  assert.ok(renderLine, 'lesson plan renderer exists');
  assert.doesNotMatch(renderLine, /on(?:click|mouseover|error)\s*=/i);
  assert.match(renderLine, /data-action="open"/);
  assert.match(renderLine, /data-action="delete"/);
  assert.ok(renderLine.includes("data-id=\"'+esc(p.id??'')+'\""));
});

test('lesson plan actions are dispatched through an allowlisted delegated handler', () => {
  assert.ok(dispatchLine, 'delegated handler exists');
  assert.match(dispatchLine, /closest\('button\[data-action\]\[data-id\]'\)/);
  assert.match(dispatchLine, /b\.dataset\.action==='open'/);
  assert.match(dispatchLine, /b\.dataset\.action==='delete'/);
  assert.doesNotMatch(dispatchLine, /eval\s*\(|new Function/);
});
