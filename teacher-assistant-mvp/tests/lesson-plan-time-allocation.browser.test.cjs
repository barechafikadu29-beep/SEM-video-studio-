const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('lesson plan rejects mismatched activity minutes and saves a matching allocation', async () => {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(html);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('http://127.0.0.1:' + server.address().port + '/');
    await page.locator('#title').fill('Fractions lesson');
    await page.locator('#objectives').fill('Learners compare simple fractions.');
    await page.locator('#duration').fill('40');
    await page.locator('#timeAllocation').fill('Opening: 5\nModeling: 10');
    await page.locator('#lessonForm button[type="submit"]').click();
    assert.match(await page.locator('#timeAllocationError').textContent(), /totals 15 minutes/);
    assert.equal(await page.locator('#count').textContent(), '0 saved');
    assert.equal(await page.evaluate(() => localStorage.getItem('sem_teacher_plans_mvp_v1')), null);

    // Zero-minute activities are invalid; malformed allocations must not save.
    await page.locator('#timeAllocation').fill('Opening: 0\nModeling: 40');
    await page.locator('#lessonForm button[type="submit"]').click();
    assert.match(await page.locator('#timeAllocationError').textContent(), /Use one activity per line/);
    assert.equal(await page.locator('#count').textContent(), '0 saved');

    // Decimal minutes are rejected because allocations use whole minutes.
    await page.locator('#timeAllocation').fill('Opening: 2.5\nPractice: 37.5');
    await page.locator('#lessonForm button[type="submit"]').click();
    assert.match(await page.locator('#timeAllocationError').textContent(), /Use one activity per line/);
    assert.equal(await page.locator('#count').textContent(), '0 saved');

    // Non-empty malformed lines must not be silently ignored.
    await page.locator('#timeAllocation').fill('Opening: 10\nthis line has no duration\nClosing: 30');
    await page.locator('#lessonForm button[type="submit"]').click();
    assert.match(await page.locator('#timeAllocationError').textContent(), /Use one activity per line/);
    assert.equal(await page.locator('#count').textContent(), '0 saved');

    await page.locator('#timeAllocation').fill('Opening: 5\nModeling: 10\nGuided practice: 15\nAssessment: 10');
    await page.locator('#lessonForm button[type="submit"]').click();
    assert.equal(await page.locator('#timeAllocationError').textContent(), '');
    assert.equal(await page.locator('#count').textContent(), '1 saved');
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('sem_teacher_plans_mvp_v1')));
    assert.equal(saved.length, 1);
    assert.equal(saved[0].timeAllocation, 'Opening: 5\nModeling: 10\nGuided practice: 15\nAssessment: 10');

    // Start a distinct plan; otherwise the editor correctly updates the existing plan.
    await page.getByRole('button', { name: 'New plan' }).click();

    // Time allocation is optional; an empty allocation should remain valid.
    await page.locator('#title').fill('Quick review lesson');
    await page.locator('#objectives').fill('Learners recall key ideas.');
    await page.locator('#duration').fill('20');
    await page.locator('#timeAllocation').fill('');
    await page.locator('#lessonForm button[type="submit"]').click();
    assert.equal(await page.locator('#timeAllocationError').textContent(), '');
    assert.equal(await page.locator('#count').textContent(), '2 saved');
    const bothSaved = await page.evaluate(() => JSON.parse(localStorage.getItem('sem_teacher_plans_mvp_v1')));
    assert.equal(bothSaved.length, 2);
    assert.equal(bothSaved[0].timeAllocation, '');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});


test('activity time allocation survives backup export and import', async () => {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(html);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ acceptDownloads: true });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('http://127.0.0.1:' + server.address().port + '/');
    await page.locator('#title').fill('Backup allocation lesson');
    await page.locator('#objectives').fill('Learners explain the lesson sequence.');
    await page.locator('#duration').fill('30');
    const allocation = 'Opening: 5\nModeling: 10\nPractice: 10\nReflection: 5';
    await page.locator('#timeAllocation').fill(allocation);
    await page.locator('#lessonForm button[type="submit"]').click();

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export backup' }).click();
    const download = await downloadPromise;
    const backupBuffer = fs.readFileSync(await download.path());
    const exported = JSON.parse(backupBuffer.toString('utf8'));
    assert.equal(exported.length, 1);
    assert.equal(exported[0].timeAllocation, allocation);

    await page.evaluate(() => localStorage.setItem('sem_teacher_plans_mvp_v1', '[]'));
    await page.reload();
    const confirmationPromise = page.waitForEvent('dialog');
    await page.locator('#importFile').setInputFiles({
      name: 'time-allocation-round-trip.json',
      mimeType: 'application/json',
      buffer: backupBuffer
    });
    const confirmation = await confirmationPromise;
    assert.equal(confirmation.type(), 'confirm');
    const successPromise = page.waitForEvent('dialog');
    await confirmation.accept();
    const success = await successPromise;
    assert.equal(success.type(), 'alert');
    assert.match(success.message(), /Backup merged successfully/);
    await success.accept();

    const restored = await page.evaluate(() => JSON.parse(localStorage.getItem('sem_teacher_plans_mvp_v1')));
    assert.equal(restored.length, 1);
    assert.equal(restored[0].timeAllocation, allocation);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});
