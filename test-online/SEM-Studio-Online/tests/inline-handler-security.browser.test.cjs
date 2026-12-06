const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const appDir = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(appDir, 'index.html'), 'utf8');
const validator = fs.readFileSync(path.join(appDir, 'sync-backup-validator.js'), 'utf8');

test('malicious imported IDs cannot execute when plan and approval controls are clicked', async () => {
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
  const address = server.address();
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    page.on('dialog', dialog => dialog.accept());
    await page.route('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2', route => route.abort());
    await page.goto('http://127.0.0.1:' + address.port + '/', { waitUntil: 'domcontentloaded' });

    await page.evaluate(() => {
      window.__semXssTriggered = 0;
      const attackId = "record');window.__semXssTriggered=1;//";
      data.plans = [{
        id: attackId,
        title: 'Imported plan',
        date: '2026-12-04',
        platform: 'TikTok',
        language: 'English'
      }];
      data.episodes = [{
        id: attackId,
        title: 'Imported episode',
        category: 'Education',
        language: 'English',
        status: 'Needs review',
        body: 'Test'
      }];
      render();
    });

    await page.evaluate(() => { document.getElementById('authGate').style.display = 'none'; go('planner'); });
    await page.locator('button[data-action="remove-plan"]').click();
    await page.evaluate(() => go('approval'));
    await page.locator('button[data-action="set-status"][data-status="Approved"]').click();

    const state = await page.evaluate(() => ({
      xss: window.__semXssTriggered,
      remainingPlans: data.plans.length,
      episodeStatus: data.episodes[0]?.status
    }));

    assert.deepEqual(state, {
      xss: 0,
      remainingPlans: 0,
      episodeStatus: 'Approved'
    });
    assert.deepEqual(pageErrors, []);
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});
