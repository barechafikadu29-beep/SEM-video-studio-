'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('malicious imported IDs cannot execute when plan and approval controls are clicked', async () => {
  const sessionFenceScript = fs.readFileSync(path.join(__dirname, '..', 'sync-session-fence.cjs'), 'utf8');
  const server = http.createServer((req, res) => {
    if (req.url === '/sync-session-fence.cjs') {
      res.writeHead(200, { 'content-type': 'application/javascript; charset=utf-8' });
      res.end(sessionFenceScript);
      return;
    }
    if (req.url === '/' || req.url.startsWith('/?')) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Not found');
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
      window.__semActionCalls = [];
      window.__semClickTargets = [];
      const originalRemovePlan = removePlan;
      removePlan = async id => {
        window.__semActionCalls.push(['removePlan', id]);
        return originalRemovePlan(id);
      };
      const originalSetStatus = setStatus;
      setStatus = (id, status) => {
        window.__semActionCalls.push(['setStatus', id, status]);
        return originalSetStatus(id, status);
      };
      document.addEventListener('click', event => {
        window.__semClickTargets.push({
          tag: event.target && event.target.tagName,
          action: event.target && event.target.closest
            ? event.target.closest('button[data-action][data-id]')?.dataset.action || null
            : null
        });
      });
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

    await page.evaluate(() => {
      document.getElementById('authGate').style.display = 'none';
      go('planner');
    });
    await page.locator('button[data-action="remove-plan"]').click();
    await page.evaluate(() => go('approval'));
    await page.locator('button[data-action="set-status"][data-status="Approved"]').click();

    const state = await page.evaluate(() => ({
      xss: window.__semXssTriggered,
      remainingPlans: data.plans.length,
      episodeStatus: data.episodes[0]?.status,
      actionCalls: window.__semActionCalls,
      clickTargets: window.__semClickTargets
    }));

    assert.deepEqual(state, {
      xss: 0,
      remainingPlans: 0,
      episodeStatus: 'Approved',
      actionCalls: [
        ['removePlan', "record');window.__semXssTriggered=1;//"],
        ['setStatus', "record');window.__semXssTriggered=1;//", 'Approved']
      ],
      clickTargets: [
        { tag: 'BUTTON', action: 'remove-plan' },
        { tag: 'BUTTON', action: 'set-status' }
      ]
    }, JSON.stringify({ state, pageErrors }));
    assert.deepEqual(pageErrors, []);
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});
