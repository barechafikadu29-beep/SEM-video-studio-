'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
let server, browser, baseUrl;

function staticServer() {
  return http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    const file = path.resolve(root, '.' + pathname);
    if (file !== root && !file.startsWith(root + path.sep)) return res.writeHead(403).end('Forbidden');
    fs.readFile(file, (error, data) => {
      if (error) return res.writeHead(404).end('Not found');
      const type = file.endsWith('.js') ? 'text/javascript; charset=utf-8'
        : file.endsWith('.json') ? 'application/json; charset=utf-8'
        : file.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream';
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }).end(data);
    });
  });
}

test.before(async () => {
  server = staticServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({ headless: true });
});

test.after(async () => {
  if (browser) await browser.close();
  if (server) await new Promise(resolve => server.close(resolve));
});

test('template adaptation can be completed and reviewed using keyboard navigation alone', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  try {
    await page.goto(baseUrl + '/index.html');
    const launcher = page.getByRole('button', { name: 'Adapt my template' });
    await launcher.focus();
    await page.keyboard.press('Enter');

    const picker = page.getByLabel('Choose lesson-plan template');
    await picker.waitFor({ state: 'visible' });
    assert.equal(await page.evaluate(() => document.activeElement.id), 'templateFile',
      'opening the importer must place keyboard focus on its file picker');

    const status = page.locator('#templateImportStatus');
    assert.equal(await status.getAttribute('role'), 'status');
    assert.equal(await status.getAttribute('aria-live'), 'polite');

    await picker.setInputFiles({
      name: 'keyboard-plan.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ title: 'Keyboard-safe fractions lesson' }), 'utf8')
    });
    await page.locator('#templateMappingStage').waitFor({ state: 'visible' });
    await page.waitForFunction(() => document.activeElement.id === 'templateImportStatus');

    await page.keyboard.press('Tab');
    const mapping = page.getByLabel('Map section "title" to');
    assert.equal(await mapping.evaluate(element => element === document.activeElement),
      true, 'Tab from the status announcement must reach the labelled mapping control');
    await mapping.selectOption('title');

    await page.keyboard.press('Tab');
    const preview = page.getByRole('button', { name: 'Preview mapped fields' });
    assert.equal(await preview.evaluate(element => element === document.activeElement),
      true, 'the preview action must follow the mapping control in keyboard order');
    await page.keyboard.press('Enter');

    const back = page.getByRole('button', { name: 'Back to mapping' });
    await page.waitForFunction(() => document.activeElement.id === 'backToTemplateMappingButton');
    assert.equal(await page.locator('#templatePreviewStage').isVisible(), true);

    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.activeElement.id === 'previewTemplateButton');
    assert.equal(await page.locator('#templateMappingStage').isVisible(), true);

    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.activeElement.id === 'backToTemplateMappingButton');
    await page.keyboard.press('Tab');
    const apply = page.getByRole('button', { name: 'Apply to new draft' });
    assert.equal(await apply.evaluate(element => element === document.activeElement),
      true, 'the apply action must be reachable after the back-to-mapping action');
    assert.equal(await apply.isEnabled(), true);
    await page.keyboard.press('Enter');

    await page.waitForFunction(() => document.activeElement.id === 'title');
    assert.equal(await page.locator('#title').inputValue(), 'Keyboard-safe fractions lesson');
    assert.equal(await page.locator('#templateImportPanel').isVisible(), true,
      'the confirmation remains available for review and explicit close');
    assert.match(await status.innerText(), /new unsaved draft/i);
    assert.equal(await page.evaluate(() => localStorage.getItem('sem_teacher_plans_mvp_v1')), null,
      'keyboard application must not save the teacher draft');
  } finally {
    await context.close();
  }
});
