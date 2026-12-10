'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const KEY = 'sem_teacher_plans_mvp_v1';
let server;
let browser;
let baseUrl;

function startStaticServer() {
  return http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    const filePath = path.resolve(root, '.' + pathname);
    if (filePath !== root && !filePath.startsWith(root + path.sep)) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    fs.readFile(filePath, (error, data) => {
      if (error) {
        res.writeHead(404).end('Not found');
        return;
      }
      const type = filePath.endsWith('.js') ? 'text/javascript; charset=utf-8'
        : filePath.endsWith('.html') ? 'text/html; charset=utf-8'
        : 'application/octet-stream';
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' });
      res.end(data);
    });
  });
}

async function newPlannerPage() {
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  await page.goto(baseUrl + '/index.html');
  return { context, page };
}

async function createPlan(page, title = 'Differentiated fractions lesson') {
  await page.locator('#title').fill(title);
  await page.locator('#objectives').fill('Compare two fractions using visual models.');
  await page.locator('#alignmentObjectives').fill('Compare two fractions using visual models.');
  await page.locator('#differentiationVariants').fill(
    'Additional guidance | Use worked examples and guided practice | 1 | Offer prompts and extra time\n' +
    'Extension | Create a new problem and compare methods | 1 | Invite independent explanation'
  );
  const form = page.locator('#lessonForm');
  await form.waitFor({ state: 'visible', timeout: 5000 }).catch(async error => {
    const body = await page.locator('body').innerText().catch(() => '<no body>');
    throw new Error('Lesson form did not render. Page content: ' + body.slice(0, 1200) + '. Original: ' + error.message);
  });
  await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();
  await page.locator('#savedList button[data-action="open"]').first().waitFor({ timeout: 5000 });
}

test.before(async () => {
  server = startStaticServer();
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

test('saves, reloads and restores teacher-authored differentiation variants', async () => {
  const { context, page } = await newPlannerPage();
  try {
    await createPlan(page);
    const stored = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY);
    assert.equal(stored.length, 1);
    assert.equal(stored[0].differentiation.variants.length, 2);
    assert.deepEqual(stored[0].differentiation.variants[0].objectiveIds, [stored[0].objectiveAlignment.objectives[0].id]);

    await page.reload();
    await page.locator('#savedList button[data-action="open"]').first().click();
    const restored = await page.locator('#differentiationVariants').inputValue();
    assert.match(restored, /Additional guidance \| Use worked examples and guided practice \| 1 \|/);
    assert.match(restored, /Extension \| Create a new problem and compare methods/);
  } finally {
    await context.close();
  }
});

test('exports and imports a differentiation backup without losing variant content', async () => {
  const source = await newPlannerPage();
  const imported = await newPlannerPage();
  let backupPath;
  try {
    await createPlan(source.page, 'Backup round-trip lesson');
    const downloadPromise = source.page.waitForEvent('download');
    await source.page.getByRole('button', { name: 'Export backup' }).click();
    const download = await downloadPromise;
    backupPath = await download.path();
    assert.ok(backupPath, 'export should produce a downloadable backup');

    const exported = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
    assert.equal(exported[0].differentiation.variants.length, 2);

    const importDialog = imported.page.waitForEvent('dialog');
    await imported.page.locator('#importFile').setInputFiles(backupPath);
    await (await importDialog).accept();
    await imported.page.locator('#savedList button[data-action="open"]').first().waitFor();
    assert.match(await imported.page.locator('#savedList').innerText(), /Backup round-trip lesson/);

    await imported.page.locator('#savedList button[data-action="open"]').first().click();
    const restored = await imported.page.locator('#differentiationVariants').inputValue();
    assert.match(restored, /Additional guidance/);
    assert.match(restored, /Extension/);
  } finally {
    await source.context.close();
    await imported.context.close();
    if (backupPath && fs.existsSync(backupPath)) fs.unlinkSync(backupPath);
  }
});

test('rejects invalid differentiation imports without changing existing saved plans', async () => {
  const { context, page } = await newPlannerPage();
  try {
    await createPlan(page, 'Keep this existing lesson');
    const before = await page.evaluate(key => localStorage.getItem(key), KEY);
    const invalidBackup = [{
      title: 'Invalid imported lesson',
      objectives: 'A valid objective',
      duration: '40',
      status: 'Draft',
      differentiation: {
        version: 1,
        variants: [{
          id: 'variant-invalid',
          label: 'Extension',
          activity: 'Reference an objective that does not exist',
          objectiveIds: ['missing-objective-id'],
          teacherNote: ''
        }]
      }
    }];

    const dialogPromise = page.waitForEvent('dialog');
    await page.locator('#importFile').setInputFiles({
      name: 'invalid-differentiation-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(invalidBackup))
    });
    const dialog = await dialogPromise;
    assert.equal(dialog.type(), 'alert');
    assert.match(dialog.message(), /Invalid differentiation/);
    await dialog.accept();

    const after = await page.evaluate(key => localStorage.getItem(key), KEY);
    assert.equal(after, before, 'invalid import must not modify localStorage');
    assert.match(await page.locator('#savedList').innerText(), /Keep this existing lesson/);
    assert.doesNotMatch(await page.locator('#savedList').innerText(), /Invalid imported lesson/);
  } finally {
    await context.close();
  }
});


test('recognizes multiple intentionally not-assessed objective lines', async () => {
  const { context, page } = await newPlannerPage();
  try {
    await page.locator('#alignmentObjectives').fill('Objective one\nObjective two');
    await page.locator('#alignmentActivities').fill('Activity one | 1\nActivity two | 2');
    await page.locator('#alignmentNotAssessed').fill('1 | Introduced only\n2 | Evidence gathered next lesson');
    const messages = await page.evaluate(() => alignmentGapMessages());
    assert.deepEqual(messages, [], 'both intentional non-assessment reasons should be recognized');
  } finally {
    await context.close();
  }
});


test('preserves malformed local storage and blocks writes while offering an exact raw backup', async () => {
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  const raw = '[null]';
  try {
    await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), { key: KEY, value: raw });
    await page.goto(baseUrl + '/index.html');
    await page.locator('#storageRecoveryNotice').waitFor({ state: 'visible' });
    assert.match(await page.locator('#storageRecoveryNotice').innerText(), /original browser data has been preserved/i);
    assert.equal(await page.locator('#count').innerText(), '0 saved');

    await page.locator('#title').fill('Attempted replacement');
    await page.locator('#objectives').fill('A valid objective');
    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();
    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), raw,
      'blocked save must leave the original invalid value untouched');

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export backup' }).click();
    const download = await downloadPromise;
    const filePath = await download.path();
    assert.ok(filePath);
    assert.equal(fs.readFileSync(filePath, 'utf8'), raw,
      'recovery export must preserve the exact original stored value');
    fs.unlinkSync(filePath);
  } finally {
    await context.close();
  }
});

test('preserves the last saved plan when browser storage rejects an edit or deletion', async () => {
  const { context, page } = await newPlannerPage();
  try {
    await createPlan(page, 'Original saved lesson');
    const before = await page.evaluate(key => localStorage.getItem(key), KEY);
    await page.evaluate(key => {
      const original = Storage.prototype.setItem;
      window.__restoreStorageSetItem = () => { Storage.prototype.setItem = original; };
      Storage.prototype.setItem = function (name, value) {
        if (name === key) throw new DOMException('Quota exceeded', 'QuotaExceededError');
        return original.call(this, name, value);
      };
    }, KEY);

    await page.locator('#savedList button[data-action="open"]').first().click();
    await page.locator('#title').fill('Unsaved replacement');
    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();
    await page.locator('#storageWriteNotice').waitFor({ state: 'visible' });
    assert.match(await page.locator('#storageWriteNotice').innerText(), /previously saved plans are unchanged/i);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), before);
    assert.match(await page.locator('#savedList').innerText(), /Original saved lesson/);
    assert.doesNotMatch(await page.locator('#savedList').innerText(), /Unsaved replacement/);

    const deleteDialog = page.waitForEvent('dialog').then(dialog => dialog.accept());
    await Promise.all([
      deleteDialog,
      page.locator('#savedList button[data-action="delete"]').first().click()
    ]);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), before,
      'failed deletion must not change the persisted record');
    assert.match(await page.locator('#savedList').innerText(), /Original saved lesson/);

    await page.evaluate(() => window.__restoreStorageSetItem());
    await page.locator('#title').fill('Successfully saved replacement');
    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();
    const afterRetry = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY);
    assert.equal(afterRetry[0].title, 'Successfully saved replacement',
      'teacher can retry after storage becomes available');
  } finally {
    await context.close();
  }
});

test('handles unavailable browser storage without pretending a recovery export exists', async () => {
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  try {
    await page.addInitScript(key => {
      const originalGet = Storage.prototype.getItem;
      const originalSet = Storage.prototype.setItem;
      window.__writeAttempted = false;
      Storage.prototype.getItem = function (name) {
        if (name === key) throw new DOMException('Storage access denied', 'SecurityError');
        return originalGet.call(this, name);
      };
      Storage.prototype.setItem = function (name, value) {
        if (name === key) window.__writeAttempted = true;
        return originalSet.call(this, name, value);
      };
    }, KEY);
    await page.goto(baseUrl + '/index.html');
    await page.locator('#storageRecoveryNotice').waitFor({ state: 'visible' });
    assert.match(await page.locator('#storageRecoveryNotice').innerText(), /could not be read/i);
    assert.equal(await page.locator('#count').innerText(), '0 saved');
    assert.equal(await page.locator('#exportBackupButton').isDisabled(), true);
    assert.equal(await page.locator('#importBackupButton').isDisabled(), true);

    await page.locator('#title').fill('Must not overwrite inaccessible storage');
    await page.locator('#objectives').fill('A valid objective');
    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();
    assert.equal(await page.evaluate(() => window.__writeAttempted), false,
      'planner must not attempt a write when saved data could not be read');
  } finally {
    await context.close();
  }
});



test('recovers saved plans after a temporary storage read failure and reload', async () => {
  const { context, page } = await newPlannerPage();
  try {
    await createPlan(page, 'Recover after temporary read failure');
    const before = await page.evaluate(key => localStorage.getItem(key), KEY);
    assert.ok(before, 'the teacher plan must be saved before simulating the read failure');

    await page.addInitScript(key => {
      if (window.name === 'sem-storage-read-failed-once') return;
      const originalGet = Storage.prototype.getItem;
      const originalSet = Storage.prototype.setItem;
      window.__originalPlannerGet = originalGet;
      window.__plannerWriteAttempted = false;
      Storage.prototype.getItem = function (name) {
        if (name === key) {
          window.name = 'sem-storage-read-failed-once';
          throw new DOMException('Temporary storage read failure', 'SecurityError');
        }
        return originalGet.call(this, name);
      };
      Storage.prototype.setItem = function (name, value) {
        if (name === key) window.__plannerWriteAttempted = true;
        return originalSet.call(this, name, value);
      };
    }, KEY);

    await page.reload();
    await page.locator('#storageRecoveryNotice').waitFor({ state: 'visible' });
    assert.match(await page.locator('#storageRecoveryNotice').innerText(), /could not be read/i);
    assert.equal(await page.evaluate(() => window.__plannerWriteAttempted), false,
      'the planner must not write while it cannot verify saved data');
    assert.equal(await page.evaluate(key => window.__originalPlannerGet.call(localStorage, key), KEY), before,
      'the exact saved value must remain intact during the temporary failure');

    await page.reload();
    await page.locator('#savedList button[data-action="open"]').first().waitFor();
    assert.match(await page.locator('#savedList').innerText(), /Recover after temporary read failure/);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), before,
      'recovery after reload must preserve the original saved record byte-for-byte');

    await page.locator('#savedList button[data-action="open"]').first().click();
    assert.equal(await page.locator('#title').inputValue(), 'Recover after temporary read failure');
  } finally {
    await context.close();
  }
});

test('preserves exact linked objective IDs after browser reload and re-save', async () => {
  const { context, page } = await newPlannerPage();
  try {
    await createPlan(page, 'Objective link re-save lesson');
    const before = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY);
    const objectiveId = before[0].objectiveAlignment.objectives[0].id;
    assert.ok(objectiveId);
    assert.deepEqual(before[0].differentiation.variants[0].objectiveIds, [objectiveId]);

    await page.reload();
    await page.locator('#savedList button[data-action="open"]').first().click();
    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();

    const after = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY);
    assert.equal(after.length, 1);
    assert.equal(after[0].objectiveAlignment.objectives[0].id, objectiveId,
      're-saving a restored plan must not regenerate its objective ID');
    assert.deepEqual(after[0].differentiation.variants[0].objectiveIds, [objectiveId],
      'the variant must continue pointing to the exact persisted objective ID');
    assert.deepEqual(after[0].differentiation.variants[1].objectiveIds, [objectiveId],
      'all linked variants must retain their objective references');
  } finally {
    await context.close();
  }
});

test('preserves exact objective links through browser backup export and import', async () => {
  const source = await newPlannerPage();
  const imported = await newPlannerPage();
  let backupPath;
  try {
    await createPlan(source.page, 'Objective link backup lesson');
    const sourcePlan = await source.page.evaluate(key => JSON.parse(localStorage.getItem(key))[0], KEY);
    const expectedObjectiveId = sourcePlan.objectiveAlignment.objectives[0].id;
    assert.deepEqual(sourcePlan.differentiation.variants[0].objectiveIds, [expectedObjectiveId]);

    const downloadPromise = source.page.waitForEvent('download');
    await source.page.getByRole('button', { name: 'Export backup' }).click();
    const download = await downloadPromise;
    backupPath = await download.path();
    assert.ok(backupPath, 'export should produce a downloadable backup');

    const importDialog = imported.page.waitForEvent('dialog');
    await imported.page.locator('#importFile').setInputFiles(backupPath);
    await (await importDialog).accept();
    await imported.page.locator('#savedList button[data-action="open"]').first().waitFor();

    const importedPlan = await imported.page.evaluate(key => JSON.parse(localStorage.getItem(key))[0], KEY);
    assert.equal(importedPlan.objectiveAlignment.objectives[0].id, expectedObjectiveId);
    assert.deepEqual(importedPlan.differentiation.variants[0].objectiveIds, [expectedObjectiveId],
      'backup import must preserve the exact objective link, not just its display text');
    assert.deepEqual(importedPlan.differentiation.variants[1].objectiveIds, [expectedObjectiveId]);
  } finally {
    await source.context.close();
    await imported.context.close();
    if (backupPath && fs.existsSync(backupPath)) fs.unlinkSync(backupPath);
  }
});


test('keeps planner controls labelled and supports keyboard-only plan creation', async () => {
  const { context, page } = await newPlannerPage();
  try {
    const controls = await page.evaluate(() => [...document.querySelectorAll(
      '#lessonForm input:not([type="hidden"]), #lessonForm select, #lessonForm textarea'
    )].filter(element => element.getClientRects().length).map(element => ({
      id: element.id,
      label: element.labels?.[0]?.textContent?.trim() || ''
    })));
    assert.ok(controls.length > 0, 'the lesson form should expose visible controls');
    assert.ok(controls.every(control => control.id && control.label),
      'every visible lesson field must have a stable ID and an associated label: ' +
      JSON.stringify(controls.filter(control => !control.id || !control.label)));

    const unnamedButtons = await page.locator('button:visible').evaluateAll(buttons =>
      buttons.filter(button => !(
        button.innerText.trim() ||
        button.getAttribute('aria-label') ||
        button.getAttribute('aria-labelledby') ||
        button.getAttribute('title')
      )).map(button => button.outerHTML)
    );
    assert.deepEqual(unnamedButtons, [], 'every visible button must have an accessible name');

    await page.locator('#title').focus();
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'language',
      'Tab from the plan title should move to the working-language control');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'curriculum',
      'Tab should continue in the visible form order');

    await page.locator('#title').fill('Keyboard-only lesson plan');
    await page.locator('#objectives').fill('Explain the main idea in their own words.');
    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).focus();
    await page.keyboard.press('Enter');
    await page.locator('#savedList button[data-action="open"]').first().waitFor();
    assert.match(await page.locator('#savedList').innerText(), /Keyboard-only lesson plan/);
  } finally {
    await context.close();
  }
});


test('exposes planner landmarks, heading hierarchy and announced status messages', async () => {
  const { context, page } = await newPlannerPage();
  try {
    const semantics = await page.evaluate(() => ({
      mainCount: document.querySelectorAll('main').length,
      primaryHeadingCount: document.querySelectorAll('h1').length,
      primaryHeading: document.querySelector('h1')?.textContent?.trim() || '',
      sectionHeadings: [...document.querySelectorAll('main h2')].map(node => node.textContent.trim()),
      storageRecoveryRole: document.querySelector('#storageRecoveryNotice')?.getAttribute('role'),
      storageWriteRole: document.querySelector('#storageWriteNotice')?.getAttribute('role'),
      alignmentStatusRole: document.querySelector('#alignmentSummary')?.getAttribute('role'),
      alignmentStatusLive: document.querySelector('#alignmentSummary')?.getAttribute('aria-live')
    }));
    assert.equal(semantics.mainCount, 1, 'the planner should expose one main landmark');
    assert.equal(semantics.primaryHeadingCount, 1, 'the planner should expose one primary heading');
    assert.equal(semantics.primaryHeading, 'Teacher Assistant');
    assert.ok(semantics.sectionHeadings.includes('Create a lesson plan'));
    assert.ok(semantics.sectionHeadings.includes('My lesson plans'));
    assert.equal(semantics.storageRecoveryRole, 'alert',
      'storage recovery errors should be announced as alerts');
    assert.equal(semantics.storageWriteRole, 'alert',
      'storage write errors should be announced as alerts');
    assert.equal(semantics.alignmentStatusRole, 'status',
      'objective alignment feedback should expose status semantics');
    assert.equal(semantics.alignmentStatusLive, 'polite',
      'objective alignment updates should be announced politely');
  } finally {
    await context.close();
  }
});


test('keeps the planner usable without horizontal overflow on phone and tablet viewports', async () => {
  const { context, page } = await newPlannerPage();
  try {
    for (const width of [320, 360, 390, 768]) {
      await page.setViewportSize({ width, height: 844 });
      await page.waitForTimeout(30);
      const layout = await page.evaluate(() => {
        const title = document.querySelector('#title');
        const titleRect = title.getBoundingClientRect();
        return {
          viewportWidth: document.documentElement.clientWidth,
          documentWidth: document.documentElement.scrollWidth,
          bodyWidth: document.body.scrollWidth,
          titleLeft: titleRect.left,
          titleRight: titleRect.right,
          outOfBoundsControls: [...document.querySelectorAll('#lessonForm input:not([type="file"]), #lessonForm select, #lessonForm textarea, #lessonForm button')]
            .filter(control => {
              const style = getComputedStyle(control);
              const rect = control.getBoundingClientRect();
              return style.display !== 'none' && style.visibility !== 'hidden' &&
                (rect.width > 0 || rect.height > 0) &&
                (rect.left < -1 || rect.right > document.documentElement.clientWidth + 1);
            })
            .map(control => ({
              id: control.id || control.getAttribute('type') || control.tagName.toLowerCase(),
              left: Math.round(control.getBoundingClientRect().left),
              right: Math.round(control.getBoundingClientRect().right)
            }))
        };
      });
      const save = page.getByRole('button', { name: 'Save lesson plan', exact: true });
      await save.waitFor({ state: 'visible' });
      const saveBox = await save.boundingBox();
      layout.saveLeft = saveBox?.x ?? -1;
      layout.saveRight = saveBox ? saveBox.x + saveBox.width : -1;
      layout.saveVisible = Boolean(saveBox);
      assert.ok(layout.documentWidth <= layout.viewportWidth + 1,
        width + 'px viewport must not cause document horizontal scrolling: ' + JSON.stringify(layout));
      assert.ok(layout.bodyWidth <= layout.viewportWidth + 1,
        width + 'px viewport must not cause body horizontal scrolling: ' + JSON.stringify(layout));
      assert.deepEqual(layout.outOfBoundsControls, [],
        'all visible lesson form controls must remain inside the viewport at ' + width + 'px: ' + JSON.stringify(layout.outOfBoundsControls));
      assert.ok(layout.titleLeft >= 0 && layout.titleRight <= layout.viewportWidth + 1,
        'the plan title field must remain inside the viewport at ' + width + 'px: ' + JSON.stringify(layout));
      assert.ok(layout.saveVisible && layout.saveLeft >= 0 && layout.saveRight <= layout.viewportWidth + 1,
        'the save action must remain visible and inside the viewport at ' + width + 'px: ' + JSON.stringify(layout));
    }

    await page.setViewportSize({ width: 360, height: 800 });
    await createPlan(page, 'Phone viewport saved lesson');
    assert.match(await page.locator('#savedList').innerText(), /Phone viewport saved lesson/);
    await page.reload();
    assert.match(await page.locator('#savedList').innerText(), /Phone viewport saved lesson/,
      'a plan saved at a phone viewport must still be available after reload');
  } finally {
    await context.close();
  }
});
