const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');

const appPath = path.join(__dirname, '..', 'test-online', 'SEM-Studio-Online', 'index.html');
const html = fs.readFileSync(appPath, 'utf8');

function loadStorageHelpers() {
  const legacyMatch = html.match(/function hasUnclaimedLegacyWorkspace\(userId\)\{([\s\S]*?)\}\nfunction activateUserStorage/);
  const activateMatch = html.match(/function activateUserStorage\(userId,importLegacy=false\)\{([\s\S]*?)\}\nasync function save\(\)/);
  assert.ok(legacyMatch, 'the application legacy-workspace detector must exist');
  assert.ok(activateMatch, 'the application activateUserStorage function must exist');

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
  const helpers = vm.runInNewContext(
    'function hasUnclaimedLegacyWorkspace(userId){' + legacyMatch[1] + '}\n' +
    'function activateUserStorage(userId,importLegacy=false){' + activateMatch[1] + '}\n' +
    '({hasUnclaimedLegacyWorkspace,activateUserStorage})',
    context
  );
  return { ...helpers, context, storage, seed };
}

test('declining legacy import starts a fresh account workspace and archives old data privately', () => {
  const { activateUserStorage, context, storage, seed } = loadStorageHelpers();
  const legacy = { episodes: [{ id: 'legacy-1', title: 'Old local draft' }], plans: [], media: [] };
  storage.set('semStudioV1', JSON.stringify(legacy));

  activateUserStorage('user-A', false);

  assert.deepEqual(JSON.parse(JSON.stringify(context.data)), seed);
  assert.equal(storage.get('semStudioV1:owner'), undefined);
  assert.equal(storage.get('semStudioV1'), undefined);
  assert.deepEqual(JSON.parse(storage.get('semStudioV1:legacyArchive:user-A')), legacy);
  assert.deepEqual(JSON.parse(storage.get('semStudioV1:user-A')), seed);
});

test('explicit consent imports valid legacy data and records its account owner', () => {
  const { activateUserStorage, context, storage } = loadStorageHelpers();
  const legacy = { episodes: [{ id: 'legacy-2', title: 'User-approved draft' }], plans: [], media: [] };
  storage.set('semStudioV1', JSON.stringify(legacy));

  activateUserStorage('user-A', true);

  assert.deepEqual(JSON.parse(JSON.stringify(context.data)), legacy);
  assert.equal(storage.get('semStudioV1:owner'), 'user-A');
  assert.deepEqual(JSON.parse(storage.get('semStudioV1:user-A')), legacy);
  assert.equal(storage.get('semStudioV1:legacyArchive:user-A'), undefined);
});

test('invalid legacy data is preserved in the account archive instead of being claimed', () => {
  const { activateUserStorage, context, storage, seed } = loadStorageHelpers();
  const invalid = '{broken legacy JSON';
  storage.set('semStudioV1', invalid);

  activateUserStorage('user-A', true);

  assert.deepEqual(JSON.parse(JSON.stringify(context.data)), seed);
  assert.equal(storage.get('semStudioV1:owner'), undefined);
  assert.equal(storage.get('semStudioV1:legacyArchive:user-A'), invalid);
});

test('a second account receives its own seed workspace, not the first account local data', () => {
  const { activateUserStorage, context, storage, seed } = loadStorageHelpers();
  const accountA = { episodes: [{ id: 'a-1', title: 'Private A draft' }], plans: [], media: [] };
  storage.set('semStudioV1:owner', 'user-A');
  storage.set('semStudioV1:user-A', JSON.stringify(accountA));

  activateUserStorage('user-B', false);

  assert.deepEqual(JSON.parse(JSON.stringify(context.data)), seed);
  assert.deepEqual(JSON.parse(storage.get('semStudioV1:user-B')), seed);
  assert.equal(JSON.stringify(context.data).includes('Private A draft'), false);
});

test('returning to the first account restores its own scoped workspace', () => {
  const { activateUserStorage, context, storage } = loadStorageHelpers();
  const accountA = { episodes: [{ id: 'a-1', title: 'Private A draft' }], plans: [], media: [] };
  const accountB = { episodes: [{ id: 'b-1', title: 'Private B draft' }], plans: [], media: [] };
  storage.set('semStudioV1:owner', 'user-A');
  storage.set('semStudioV1:user-A', JSON.stringify(accountA));
  storage.set('semStudioV1:user-B', JSON.stringify(accountB));

  activateUserStorage('user-B', false);
  assert.deepEqual(JSON.parse(JSON.stringify(context.data)), accountB);

  activateUserStorage('user-A', false);
  assert.deepEqual(JSON.parse(JSON.stringify(context.data)), accountA);
});

test('unclaimed legacy detector only offers import before a user workspace exists', () => {
  const { hasUnclaimedLegacyWorkspace, activateUserStorage, storage } = loadStorageHelpers();
  storage.set('semStudioV1', JSON.stringify({ episodes: [], plans: [], media: [] }));

  assert.equal(hasUnclaimedLegacyWorkspace('user-A'), true);
  activateUserStorage('user-A', false);
  assert.equal(hasUnclaimedLegacyWorkspace('user-A'), false);
  assert.equal(hasUnclaimedLegacyWorkspace('user-B'), false);
});

test('the sign-in flow asks before legacy adoption and provides an account-scoped export', () => {
  assert.match(html, /hasUnclaimedLegacyWorkspace\(currentUser\.id\)&&confirm\(/);
  assert.match(html, /id="legacyExportBtn"/);
  assert.match(html, /localStorage\.getItem\(KEY\+':legacyArchive:'\+currentUser\.id\)/);
});
