const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('malicious imported lesson-plan IDs cannot execute through Open or Delete controls', async () => {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(html);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    page.on('dialog', dialog => dialog.accept());
    await page.addInitScript(() => {
      window.__semPlannerXss = 0;
      const attackId = "lesson');window.__semPlannerXss=1;//";
      localStorage.setItem('sem_teacher_plans_mvp_v1', JSON.stringify([{
        id: attackId,
        title: 'Imported lesson',
        grade: 'Grade 5',
        subject: 'Mathematics',
        language: 'English',
        status: 'Draft',
        objectives: 'Test objective'
      }]));
    });
    await page.goto('http://127.0.0.1:' + address.port + '/', { waitUntil: 'domcontentloaded' });
    await page.locator('button[data-action="open"]').click();
    const headingAfterOpen = await page.locator('#formHeading').textContent();
    await page.locator('button[data-action="delete"]').click();
    const state = await page.evaluate(() => ({
      xss: window.__semPlannerXss,
      heading: document.getElementById('formHeading').textContent,
      savedCount: document.getElementById('count').textContent,
      storedPlans: JSON.parse(localStorage.getItem('sem_teacher_plans_mvp_v1') || '[]').length
    }));
    assert.equal(headingAfterOpen, 'Edit lesson plan');
    assert.deepEqual(state, {
      xss: 0,
      heading: 'Create a lesson plan',
      savedCount: '0 saved',
      storedPlans: 0
    });
    assert.deepEqual(pageErrors, []);
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});
