const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

async function importFileAndHandleDialogs(page, name, payload) {
  const firstDialogPromise = page.waitForEvent('dialog');
  await page.locator('#importFile').setInputFiles({
    name,
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(payload))
  });
  const first = await firstDialogPromise;
  const messages = [first.message()];
  if (first.type() === 'confirm') {
    const secondDialogPromise = page.waitForEvent('dialog');
    await first.accept();
    const second = await secondDialogPromise;
    messages.push(second.message());
    await second.accept();
  } else {
    await first.accept();
  }
  await page.waitForFunction(() => document.getElementById('importFile').value === '');
  return messages;
}

test('invalid backup import leaves saved plans unchanged; storage failure is atomic; valid legacy backup imports', async () => {
  const root = path.resolve(__dirname, '..');
  const server = http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    const file = path.resolve(root, '.' + pathname);
    if (file !== root && !file.startsWith(root + path.sep)) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    fs.readFile(file, (error, data) => {
      if (error) return res.writeHead(404).end('Not found');
      const type = file.endsWith('.js') ? 'text/javascript; charset=utf-8'
        : file.endsWith('.json') ? 'application/json; charset=utf-8'
        : file.endsWith('.html') ? 'text/html; charset=utf-8'
        : 'application/octet-stream';
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' });
      res.end(data);
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    await page.addInitScript(() => {
      localStorage.setItem('sem_teacher_plans_mvp_v1', JSON.stringify([{
        id: 'existing-1', title: 'Existing plan', objectives: 'Existing objective',
        duration: '40', language: 'English', status: 'Draft'
      }]));
    });
    await page.goto('http://127.0.0.1:' + server.address().port + '/index.html');
    const before = await page.evaluate(() => localStorage.getItem('sem_teacher_plans_mvp_v1'));

    const duplicate = [
      { id: 'duplicate', title: 'One', objectives: 'Objective' },
      { id: 'duplicate', title: 'Two', objectives: 'Objective' }
    ];
    const invalidDialogs = await importFileAndHandleDialogs(page, 'duplicate-backup.json', duplicate);
    assert.ok(invalidDialogs[0].includes('Duplicate lesson-plan IDs'), invalidDialogs.join(' | '));
    const afterInvalid = await page.evaluate(() => localStorage.getItem('sem_teacher_plans_mvp_v1'));
    assert.equal(afterInvalid, before);

    const mismatchedAllocation = [{
      id: 'bad-time-allocation',
      title: 'Invalid imported allocation',
      objectives: 'This backup must be rejected before merge.',
      duration: '40',
      timeAllocation: 'Opening: 5',
      status: 'Draft'
    }];
    const allocationDialogs = await importFileAndHandleDialogs(page, 'invalid-time-allocation.json', mismatchedAllocation);
    assert.ok(allocationDialogs[0].includes('Invalid activity time allocation'), allocationDialogs.join(' | '));
    assert.equal(await page.evaluate(() => localStorage.getItem('sem_teacher_plans_mvp_v1')), before);

    const storageFailurePlan = [{ title: 'Storage failure plan', objectives: 'This must not be saved' }];
    await page.evaluate(() => {
      window.__nativeSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key, value) {
        if (key === 'sem_teacher_plans_mvp_v1') throw new DOMException('Storage quota exceeded', 'QuotaExceededError');
        return window.__nativeSetItem.call(this, key, value);
      };
    });
    const storageDialogs = await importFileAndHandleDialogs(page, 'storage-failure.json', storageFailurePlan);
    assert.ok(storageDialogs.some(message => message.includes('Storage quota exceeded')), storageDialogs.join(' | '));
    const afterStorageFailure = await page.evaluate(() => ({
      stored: localStorage.getItem('sem_teacher_plans_mvp_v1'),
      count: document.getElementById('count').textContent
    }));
    assert.equal(afterStorageFailure.stored, before);
    assert.equal(afterStorageFailure.count, '1 saved');
    await page.evaluate(() => { Storage.prototype.setItem = window.__nativeSetItem; });

    const legacy = [{ title: 'Imported legacy plan', objectives: 'Learners explain the idea' }];
    const validDialogs = await importFileAndHandleDialogs(page, 'legacy-backup.json', legacy);
    assert.ok(validDialogs.some(message => message === 'Backup merged successfully.'), validDialogs.join(' | '));
    const result = await page.evaluate(() => ({
      plans: JSON.parse(localStorage.getItem('sem_teacher_plans_mvp_v1')),
      count: document.getElementById('count').textContent
    }));
    assert.equal(result.plans.length, 2);
    assert.equal(result.plans[1].title, 'Imported legacy plan');
    assert.match(result.plans[1].id, /^import-/);
    assert.equal(result.count, '2 saved');
    assert.deepEqual(pageErrors, []);
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});
