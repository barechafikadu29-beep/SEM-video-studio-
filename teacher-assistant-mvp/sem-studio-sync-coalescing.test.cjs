'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(path.join(__dirname, '..', 'test-online', 'SEM-Studio-Online', 'index.html'), 'utf8');

function loadSyncHarness(options = {}) {
  const match = html.match(/async function syncCurrentData\(\)\{([\s\S]*?)\n\}\nasync function loadCloud\(\)/);
  assert.ok(match, 'the application syncCurrentData function must exist');
  const calls = [];
  const statuses = [];
  let releaseFirst;
  const firstGate = new Promise(resolve => { releaseFirst = resolve; });
  const context = {
    currentUser: { id: 'user-A' },
    activeStorageKey: 'semStudioV1:user-A',
    syncBusy: false,
    syncRequested: false,
    data: { episodes: [{ id: '11111111-1111-4111-8111-111111111111', title: 'Lesson', body: 'Original snapshot', status: 'Draft' }], plans: [], media: [] },
    isUuid: () => true,
    uuid: () => '22222222-2222-4222-8222-222222222222',
    localStorage: { setItem(key, value) { this[key] = value; } },
    setCloud(message) { statuses.push(message); },
    document: { getElementById() { return { textContent: '' }; } },
    console: { error() {} },
    supabaseClient: {
      from(table) {
        return { upsert(rows) {
          calls.push({ table, rows: structuredClone(rows) });
          if (options.deferFirstScripts && table === 'sem_scripts' && calls.filter(x => x.table === 'sem_scripts').length === 1) return firstGate;
          if (options.failScripts && table === 'sem_scripts') return Promise.resolve({ error: new Error('synthetic network failure') });
          return Promise.resolve({ error: null });
        } };
      }
    }
  };
  const run = vm.runInNewContext('async function syncCurrentData(){' + match[1] + '\n}\nsyncCurrentData', context);
  return { run, context, calls, statuses, releaseFirst };
}

test('a save during an active sync schedules a second pass with the newest snapshot', async () => {
  const h = loadSyncHarness({ deferFirstScripts: true });
  const first = h.run();
  h.context.data.episodes[0].body = 'Latest teacher edit';
  await h.run();
  h.releaseFirst({ error: null });
  await first;
  const scripts = h.calls.filter(x => x.table === 'sem_scripts');
  assert.equal(scripts.length, 2);
  assert.equal(scripts[0].rows[0].script_text, 'Original snapshot');
  assert.equal(scripts[1].rows[0].script_text, 'Latest teacher edit');
  assert.equal(h.statuses.at(-1), 'Cloud synced');
});

test('a failed cloud write never reports a successful sync', async () => {
  const h = loadSyncHarness({ failScripts: true });
  await h.run();
  assert.equal(h.statuses.includes('Cloud synced'), false);
  assert.equal(h.statuses.at(-1), 'Sync issue');
});

test('an account switch pauses the old request and retries only under the new account', async () => {
  const h = loadSyncHarness({ deferFirstScripts: true });
  const first = h.run();
  h.context.currentUser = { id: 'user-B' };
  h.context.activeStorageKey = 'semStudioV1:user-B';
  await h.run();
  h.releaseFirst({ error: null });
  await first;
  await new Promise(resolve => setImmediate(resolve));
  await new Promise(resolve => setImmediate(resolve));
  const scripts = h.calls.filter(x => x.table === 'sem_scripts');
  assert.equal(scripts.length, 2);
  assert.equal(scripts[0].rows[0].user_id, 'user-A');
  assert.equal(scripts[1].rows[0].user_id, 'user-B');
  assert.equal(h.statuses.includes('Account changed; sync paused'), true);
  assert.equal(h.statuses.at(-1), 'Cloud synced');
});
