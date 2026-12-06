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

    await page.locator('#timeAllocation').fill('Opening: 5\nModeling: 10\nGuided practice: 15\nAssessment: 10');
    await page.locator('#lessonForm button[type="submit"]').click();
    assert.equal(await page.locator('#timeAllocationError').textContent(), '');
    assert.equal(await page.locator('#count').textContent(), '1 saved');
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('sem_teacher_plans_mvp_v1')));
    assert.equal(saved.length, 1);
    assert.equal(saved[0].timeAllocation, 'Opening: 5\nModeling: 10\nGuided practice: 15\nAssessment: 10');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});
