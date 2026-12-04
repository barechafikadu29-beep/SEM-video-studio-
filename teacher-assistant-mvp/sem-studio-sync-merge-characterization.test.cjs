const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');

const appPath = path.join(__dirname, '..', 'test-online', 'SEM-Studio-Online', 'index.html');
const html = fs.readFileSync(appPath, 'utf8');

function loadMergeById() {
  const match = html.match(/const mergeById=\(remote,local\)=>\{([\s\S]*?)\};data=\{/);
  assert.ok(match, 'the application mergeById implementation must exist');
  return vm.runInNewContext('(remote, local) => {' + match[1] + '}');
}

test('characterizes the current same-ID merge: cloud value replaces an offline local edit', () => {
  const mergeById = loadMergeById();
  const remote = [{ id: 'record-1', title: 'Older cloud title', body: 'Cloud copy' }];
  const local = [{ id: 'record-1', title: 'Newer offline title', body: 'Local edit not yet synced' }];

  const merged = mergeById(remote, local);

  // This assertion documents the currently observed defect; it is not the desired
  // behavior for the future conflict-safe sync implementation.
  assert.deepEqual(JSON.parse(JSON.stringify(merged)), [
    { id: 'record-1', title: 'Older cloud title', body: 'Cloud copy' }
  ]);
  assert.notEqual(merged[0].title, local[0].title);
});

test('characterizes that local-only records are retained by the current merge', () => {
  const mergeById = loadMergeById();
  const merged = mergeById(
    [{ id: 'cloud-1', title: 'Cloud record' }],
    [{ id: 'local-1', title: 'Offline-created record' }]
  );

  assert.deepEqual(JSON.parse(JSON.stringify(merged)), [
    { id: 'cloud-1', title: 'Cloud record' },
    { id: 'local-1', title: 'Offline-created record' }
  ]);
});

test('characterizes that cloud-only records are retained by the current merge', () => {
  const mergeById = loadMergeById();
  const merged = mergeById(
    [{ id: 'cloud-1', title: 'Cloud record' }],
    []
  );

  assert.deepEqual(JSON.parse(JSON.stringify(merged)), [
    { id: 'cloud-1', title: 'Cloud record' }
  ]);
});
