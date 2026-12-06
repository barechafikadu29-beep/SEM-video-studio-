const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('invalid backup import leaves saved plans unchanged; valid legacy backup imports', async () => {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(html);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const dialogs = [];
    page.on('dialog', async dialog => {
      dialogs.push(dialog.message());
      if (dialog.type() === 'confirm') await dialog.accept();
      else await dialog.accept();
    });
    await page.addInitScript(() => {
      localStorage.setItem('sem_teacher_plans_mvp_v1', JSON.stringify([{
        id: 'existing-1', title: 'Existing plan', objectives: 'Existing objective',
        duration: '40', language: 'English', status: 'Draft'
      }]));
    });
    await page.goto('http://127.0.0.1:' + server.address().port + '/');
    const before = await page.evaluate(() => localStorage.getItem('sem_teacher_plans_mvp_v1'));
    const duplicate = [
      { id: 'duplicate', title: 'One', objectives: 'Objective' },
      { id: 'duplicate', title: 'Two', objectives: 'Objective' }
    ];
    await page.locator('#importFile').setInputFiles({
      name: 'duplicate-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(duplicate))
    });
    await page.waitForFunction(() => document.getElementById('importFile').value === '');
    const afterInvalid = await page.evaluate(() => localStorage.getItem('sem_teacher_plans_mvp_v1'));
    assert.equal(afterInvalid, before);
    assert.ok(dialogs.some(message => message.includes('Duplicate lesson-plan IDs')));
    assert.equal(dialogs.some(message => message.startsWith('Merge ')), false);

    const storageFailurePlan = [{ title: 'Storage failure plan', objectives: 'This must not be saved' }];
    await page.evaluate(() => {
      window.__nativeSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key, value) {
        if (key === 'sem_teacher_plans_mvp_v1') throw new DOMException('Storage quota exceeded', 'QuotaExceededError');
        return window.__nativeSetItem.call(this, key, value);
      };
    });
    await page.locator('#importFile').setInputFiles({
      name: 'storage-failure.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(storageFailurePlan))
    });
    await page.waitForFunction(() => document.getElementById('importFile').value === '');
    const afterStorageFailure = await page.evaluate(() => ({
      stored: localStorage.getItem('sem_teacher_plans_mvp_v1'),
      count: document.getElementById('count').textContent
    }));
    assert.equal(afterStorageFailure.stored, before);
    assert.equal(afterStorageFailure.count, '1 saved');
    assert.ok(dialogs.some(message => message.includes('Storage quota exceeded')));
    await page.evaluate(() => { Storage.prototype.setItem = window.__nativeSetItem; });

    const legacy = [{ title: 'Imported legacy plan', objectives: 'Learners explain the idea' }];
    await page.locator('#importFile').setInputFiles({
      name: 'legacy-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(legacy))
    });
    await page.waitForFunction(() => document.getElementById('importFile').value === '');
    const result = await page.evaluate(() => ({
      plans: JSON.parse(localStorage.getItem('sem_teacher_plans_mvp_v1')),
      count: document.getElementById('count').textContent
    }));
    assert.equal(result.plans.length, 2);
    assert.equal(result.plans[1].title, 'Imported legacy plan');
    assert.match(result.plans[1].id, /^import-/);
    assert.equal(result.count, '2 saved');
    assert.ok(dialogs.some(message => message === 'Backup merged successfully.'));
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});
