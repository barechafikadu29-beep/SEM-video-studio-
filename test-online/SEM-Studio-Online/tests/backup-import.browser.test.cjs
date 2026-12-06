const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const appDir = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(appDir, 'index.html'), 'utf8');
const validator = fs.readFileSync(path.join(appDir, 'sync-backup-validator.js'), 'utf8');

test('rejects malformed backup without changing in-memory or persisted workspace data', async () => {
  const server = http.createServer((req, res) => {
    if (req.url === '/sync-backup-validator.js') {
      res.writeHead(200, { 'content-type': 'application/javascript; charset=utf-8' });
      res.end(validator);
      return;
    }
    if (req.url === '/' || req.url.startsWith('/?')) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }
    res.writeHead(404).end('Not found');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const dialogs = [];
    page.on('dialog', async dialog => { dialogs.push({ type: dialog.type(), message: dialog.message() }); await dialog.accept(); });
    await page.route('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2', route => route.abort());
    await page.goto('http://127.0.0.1:' + server.address().port + '/', { waitUntil: 'domcontentloaded' });
    const before = await page.evaluate(() => ({ data: JSON.stringify(data), stored: localStorage.getItem(activeStorageKey) }));
    const malformed = {
      episodes: [{ id: 'safe-1', title: 'Valid title', constructor: { prototype: { polluted: true } } }],
      plans: [],
      media: []
    };
    await page.locator('#importFile').setInputFiles({
      name: 'malformed-sem-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(malformed))
    });
    const after = await page.evaluate(() => ({ data: JSON.stringify(data), stored: localStorage.getItem(activeStorageKey) }));
    assert.deepEqual(after, before);
    assert.equal(dialogs.length, 1);
    assert.match(dialogs[0].message, /prohibited field name/);
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('rejects duplicate IDs before asking to merge or changing workspace data', async () => {
  const server = http.createServer((req, res) => {
    if (req.url === '/sync-backup-validator.js') {
      res.writeHead(200, { 'content-type': 'application/javascript; charset=utf-8' });
      res.end(validator);
      return;
    }
    if (req.url === '/' || req.url.startsWith('/?')) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }
    res.writeHead(404).end('Not found');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const dialogs = [];
    page.on('dialog', async dialog => { dialogs.push({ type: dialog.type(), message: dialog.message() }); await dialog.accept(); });
    await page.route('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2', route => route.abort());
    await page.goto('http://127.0.0.1:' + server.address().port + '/', { waitUntil: 'domcontentloaded' });
    const before = await page.evaluate(() => ({ data: JSON.stringify(data), stored: localStorage.getItem(activeStorageKey) }));
    const duplicate = {
      episodes: [{ id: 'same-id', title: 'First' }, { id: 'same-id', title: 'Second' }],
      plans: [],
      media: []
    };
    await page.locator('#importFile').setInputFiles({
      name: 'duplicate-sem-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(duplicate))
    });
    const after = await page.evaluate(() => ({ data: JSON.stringify(data), stored: localStorage.getItem(activeStorageKey) }));
    assert.deepEqual(after, before);
    assert.equal(dialogs.length, 1);
    assert.match(dialogs[0].message, /Duplicate record ID/);
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('accepts a legacy backup without IDs and assigns IDs only after user confirmation', async () => {
  const server = http.createServer((req, res) => {
    if (req.url === '/sync-backup-validator.js') {
      res.writeHead(200, { 'content-type': 'application/javascript; charset=utf-8' });
      res.end(validator);
      return;
    }
    if (req.url === '/' || req.url.startsWith('/?')) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }
    res.writeHead(404).end('Not found');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const dialogs = [];
    page.on('dialog', async dialog => { dialogs.push(dialog.type()); await dialog.accept(); });
    await page.route('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2', route => route.abort());
    await page.goto('http://127.0.0.1:' + server.address().port + '/', { waitUntil: 'domcontentloaded' });
    const legacy = {
      episodes: [{ title: 'Imported legacy lesson', category: 'Education', language: 'English', body: 'A safe legacy record' }],
      plans: [{ title: 'Legacy plan', date: '2026-12-07', platform: 'TikTok' }],
      media: [{ title: 'Legacy image', type: 'Image' }]
    };
    await page.locator('#importFile').setInputFiles({
      name: 'legacy-sem-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(legacy))
    });
    const result = await page.evaluate(() => ({
      episode: data.episodes.find(row => row.title === 'Imported legacy lesson'),
      plan: data.plans.find(row => row.title === 'Legacy plan'),
      media: data.media.find(row => row.title === 'Legacy image'),
      stored: JSON.parse(localStorage.getItem(activeStorageKey))
    }));
    assert.deepEqual(dialogs, ['confirm', 'alert']);
    assert.ok(result.episode && result.episode.id);
    assert.ok(result.plan && result.plan.id);
    assert.ok(result.media && result.media.id);
    assert.ok(result.stored.episodes.some(row => row.id === result.episode.id));
    assert.ok(result.stored.plans.some(row => row.id === result.plan.id));
    assert.ok(result.stored.media.some(row => row.id === result.media.id));
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('keeps the validated local import when cloud sync fails', async () => {
  const server = http.createServer((req, res) => {
    if (req.url === '/sync-backup-validator.js') {
      res.writeHead(200, { 'content-type': 'application/javascript; charset=utf-8' });
      res.end(validator);
      return;
    }
    if (req.url === '/' || req.url.startsWith('/?')) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }
    res.writeHead(404).end('Not found');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    page.on('dialog', dialog => dialog.accept());
    await page.route('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2', route => route.abort());
    await page.goto('http://127.0.0.1:' + server.address().port + '/', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => {
      currentUser = { id: '00000000-0000-4000-8000-000000000001' };
      supabaseClient = { from: () => ({ upsert: async () => ({ error: { message: 'simulated offline failure' } }) }) };
    });
    const backup = {
      episodes: [{ id: 'SEM-import-episode', title: 'Local-first lesson', body: 'Persist before sync' }],
      plans: [],
      media: []
    };
    await page.locator('#importFile').setInputFiles({
      name: 'local-first-sem-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(backup))
    });
    const state = await page.evaluate(() => ({
      inMemory: data.episodes.some(row => row.title === 'Local-first lesson'),
      stored: JSON.parse(localStorage.getItem(activeStorageKey)).episodes.some(row => row.title === 'Local-first lesson'),
      cloudStatus: document.getElementById('cloudStatus').textContent,
      syncBusy
    }));
    assert.equal(state.inMemory, true);
    assert.equal(state.stored, true);
    assert.equal(state.cloudStatus, 'Sync issue');
    assert.equal(state.syncBusy, false);
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});
