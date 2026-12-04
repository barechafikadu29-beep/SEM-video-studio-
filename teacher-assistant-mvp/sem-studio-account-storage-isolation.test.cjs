const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');

const appPath = path.join(__dirname, '..', 'test-online', 'SEM-Studio-Online', 'index.html');
const html = fs.readFileSync(appPath, 'utf8');

function loadActivateUserStorage() {
  const match = html.match(/function activateUserStorage\(userId\)\{([\s\S]*?)\}\nasync function save\(\)/);
  assert.ok(match, 'the application activateUserStorage function must exist');
  const storage = new Map();
  const localStorage = {
    getItem(key) { return storage.has(key) ? storage.get(key) : null; },
    setItem(key, value) { storage.set(key, String(value)); },
    removeItem(key) { storage.delete(key); }
  };
  const seed = {
    episodes: [{ id: 'SEM001', title: 'Seed episode' }],
    plans: [],
    media: []
  };
  const context = {
    KEY: 'semStudioV1',
    seed,
    data: null,
    activeStorageKey: 'semStudioV1',
    localStorage
  };
  const activate = vm.runInNewContext(
    'function activateUserStorage(userId){' + match[1] + '}\nactivateUserStorage',
    context
  );
  return { activate, context, storage, seed };
}

test('first signed-in account adopts unowned legacy browser data', () => {
  const { activate, context, storage } = loadActivateUserStorage();
  const legacy = { episodes: [{ id: 'legacy-1', title: 'Old local draft' }], plans: [], media: [] };
  storage.set('semStudioV1', JSON.stringify(legacy));

  activate('user-A');

  assert.deepEqual(JSON.parse(JSON.stringify(context.data)), legacy);
  assert.equal(storage.get('semStudioV1:owner'), 'user-A');
  assert.deepEqual(JSON.parse(storage.get('semStudioV1:user-A')), legacy);
});

test('a second account receives its own seed workspace, not the first account local data', () => {
  const { activate, context, storage, seed } = loadActivateUserStorage();
  const accountA = { episodes: [{ id: 'a-1', title: 'Private A draft' }], plans: [], media: [] };
  storage.set('semStudioV1:owner', 'user-A');
  storage.set('semStudioV1:user-A', JSON.stringify(accountA));

  activate('user-B');

  assert.deepEqual(JSON.parse(JSON.stringify(context.data)), seed);
  assert.deepEqual(JSON.parse(storage.get('semStudioV1:user-B')), seed);
  assert.equal(JSON.stringify(context.data).includes('Private A draft'), false);
});

test('returning to the first account restores its own scoped workspace', () => {
  const { activate, context, storage } = loadActivateUserStorage();
  const accountA = { episodes: [{ id: 'a-1', title: 'Private A draft' }], plans: [], media: [] };
  const accountB = { episodes: [{ id: 'b-1', title: 'Private B draft' }], plans: [], media: [] };
  storage.set('semStudioV1:owner', 'user-A');
  storage.set('semStudioV1:user-A', JSON.stringify(accountA));
  storage.set('semStudioV1:user-B', JSON.stringify(accountB));

  activate('user-B');
  assert.deepEqual(JSON.parse(JSON.stringify(context.data)), accountB);

  activate('user-A');
  assert.deepEqual(JSON.parse(JSON.stringify(context.data)), accountA);
});

test('legacy-data adoption is automatic when no owner marker exists', () => {
  const { activate, context, storage } = loadActivateUserStorage();
  const legacy = { episodes: [{ id: 'legacy-2', title: 'Unclaimed device draft' }], plans: [], media: [] };
  storage.set('semStudioV1', JSON.stringify(legacy));

  activate('first-login-user');

  assert.deepEqual(JSON.parse(JSON.stringify(context.data)), legacy);
  assert.equal(storage.get('semStudioV1:owner'), 'first-login-user');
});
