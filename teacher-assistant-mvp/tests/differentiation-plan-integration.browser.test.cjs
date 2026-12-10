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


test('preserves existing saved plans when backup import storage write fails', async () => {
  const { context, page } = await newPlannerPage();
  try {
    await createPlan(page, 'Existing lesson must remain');
    const before = await page.evaluate(key => localStorage.getItem(key), KEY);
    assert.equal(await page.locator('#count').innerText(), '1 saved');

    await page.evaluate(key => {
      const original = Storage.prototype.setItem;
      window.__restoreStorageSetItem = () => { Storage.prototype.setItem = original; };
      Storage.prototype.setItem = function (name, value) {
        if (name === key) throw new DOMException('Quota exceeded', 'QuotaExceededError');
        return original.call(this, name, value);
      };
    }, KEY);

    const importBackup = [{
      id: 'synthetic-import-write-failure',
      title: 'Imported plan must not appear',
      objectives: 'A valid imported objective',
      duration: '40',
      status: 'Draft'
    }];
    const confirmationPromise = page.waitForEvent('dialog');
    await page.locator('#importFile').setInputFiles({
      name: 'valid-import-write-failure.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(importBackup))
    });
    const confirmation = await confirmationPromise;
    assert.equal(confirmation.type(), 'confirm');
    const failurePromise = page.waitForEvent('dialog');
    await confirmation.accept();
    const failure = await failurePromise;
    assert.equal(failure.type(), 'alert');
    assert.match(failure.message(), /Quota exceeded/);
    await failure.accept();

    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), before,
      'failed import must preserve the exact previously saved bytes');
    assert.equal(await page.locator('#count').innerText(), '1 saved',
      'failed import must not change the displayed saved-plan count');
    assert.match(await page.locator('#savedList').innerText(), /Existing lesson must remain/);
    assert.doesNotMatch(await page.locator('#savedList').innerText(), /Imported plan must not appear/);

    await page.evaluate(() => window.__restoreStorageSetItem());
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


test('submits a lesson plan and resets the form using keyboard activation', async () => {
  const { context, page } = await newPlannerPage();
  try {
    await page.locator('#title').fill('Keyboard-submitted lesson');
    await page.locator('#objectives').fill('Learners compare fractions using visual models.');

    // Enter from a required text field invokes the native form submit path.
    await page.locator('#title').focus();
    await page.keyboard.press('Enter');
    await page.locator('#savedList').getByText('Keyboard-submitted lesson', { exact: true }).waitFor();
    assert.equal(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).length, KEY), 1);

    // A focused native button remains operable without a pointer.
    await page.getByRole('button', { name: /New plan/ }).focus();
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('#title').inputValue(), '');
    assert.equal(await page.locator('#formHeading').innerText(), 'Create a lesson plan');
  } finally {
    await context.close();
  }
});

test('supports keyboard navigation and exposes accessible names for core planner controls', async () => {
  const { context, page } = await newPlannerPage();
  try {
    // Verify the real Chromium tab order from the document's initial focus state.
    await page.keyboard.press('Tab');
    assert.match(await page.evaluate(() => document.activeElement.textContent || ''), /New plan/);

    await page.keyboard.press('Tab');
    assert.equal((await page.evaluate(() => document.activeElement.textContent || '')).trim(), 'Export backup');

    await page.keyboard.press('Tab');
    assert.equal((await page.evaluate(() => document.activeElement.textContent || '')).trim(), 'Print plan');

    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'title');

    // Explicit label associations provide accessible names without relying on placeholders.
    assert.equal(await page.getByLabel('Plan title', { exact: true }).count(), 1);
    assert.equal(await page.getByLabel('Working language', { exact: true }).count(), 1);
    assert.equal(await page.getByRole('button', { name: 'Save lesson plan', exact: true }).count(), 1);
    assert.equal(await page.getByRole('button', { name: 'Export backup', exact: true }).count(), 1);

    // Dynamic feedback and recovery notices expose their intended announcement/focus semantics.
    assert.equal(await page.locator('#alignmentSummary').getAttribute('role'), 'status');
    assert.equal(await page.locator('#alignmentSummary').getAttribute('aria-live'), 'polite');
    assert.equal(await page.locator('#alignmentError').getAttribute('role'), 'alert');
    assert.equal(await page.locator('#storageRecoveryNotice').getAttribute('role'), 'alert');
    assert.equal(await page.locator('#storageRecoveryNotice').getAttribute('tabindex'), '-1');
    assert.equal(await page.locator('#storageWriteNotice').getAttribute('role'), 'alert');
    assert.equal(await page.locator('#storageWriteNotice').getAttribute('tabindex'), '-1');
  } finally {
    await context.close();
  }
});


test('recovers from a transient browser storage read failure without losing saved plans', async () => {
  const source = await newPlannerPage();
  let raw;
  try {
    await createPlan(source.page, 'Read recovery preserves this lesson');
    raw = await source.page.evaluate(key => localStorage.getItem(key), KEY);
    assert.ok(raw);
  } finally {
    await source.context.close();
  }

  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await page.addInitScript(({ key, value }) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
      const marker = 'sem-test-storage-read-failed-once';
      if (sessionStorage.getItem(marker) !== '1') {
        sessionStorage.setItem(marker, '1');
        const originalGetItem = Storage.prototype.getItem;
        Storage.prototype.getItem = function (name) {
          if (name === key) {
            Storage.prototype.getItem = originalGetItem;
            throw new DOMException('Temporary storage read failure', 'SecurityError');
          }
          return originalGetItem.call(this, name);
        };
      }
    }, { key: KEY, value: raw });

    await page.goto(baseUrl + '/index.html');
    await page.locator('#storageRecoveryNotice').waitFor({ state: 'visible' });
    assert.match(await page.locator('#storageRecoveryNotice').innerText(), /could not be read/i);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), raw,
      'a failed read must not alter the existing saved bytes');

    await page.reload();
    await page.locator('#savedList button[data-action="open"]').first().waitFor();
    assert.match(await page.locator('#savedList').innerText(), /Read recovery preserves this lesson/);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), raw,
      'reloading after storage access recovers the original saved record unchanged');

    await page.locator('#savedList button[data-action="open"]').first().click();
    await page.locator('#title').fill('Read recovery retry saved successfully');
    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();
    const recovered = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY);
    assert.equal(recovered.length, 1);
    assert.equal(recovered[0].title, 'Read recovery retry saved successfully',
      'normal editing and saving should resume after the teacher restores access and reloads');
  } finally {
    await context.close();
  }
});


test('preserves multiple exact objective links through reload, re-save and backup round-trip', async () => {
  const source = await newPlannerPage();
  const imported = await newPlannerPage();
  let backupPath;
  try {
    await source.page.locator('#title').fill('Multiple objective link lesson');
    await source.page.locator('#objectives').fill('Compare fractions and explain the comparison.');
    await source.page.locator('#alignmentObjectives').fill(
      'Compare two fractions using visual models.\nExplain why one fraction is larger.'
    );
    await source.page.locator('#alignmentActivities').fill(
      'Build fraction strips | 1\nExplain the comparison to a partner | 1,2'
    );
    await source.page.locator('#alignmentAssessments').fill(
      'Fraction strip demonstration | practical demonstration | 1\n' +
      'Oral explanation | oral explanation | 2'
    );
    await source.page.locator('#differentiationVariants').fill(
      'Additional guidance | Use fraction strips and worked examples | 1 | Offer prompts\n' +
      'Extension | Compare a new pair of fractions and justify the result | 1,2 | Invite independent reasoning'
    );
    await source.page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();

    const before = await source.page.evaluate(key => JSON.parse(localStorage.getItem(key))[0], KEY);
    assert.equal(before.objectiveAlignment.objectives.length, 2);
    const objectiveIds = before.objectiveAlignment.objectives.map(objective => objective.id);
    assert.ok(objectiveIds.every(Boolean));
    assert.deepEqual(before.differentiation.variants[0].objectiveIds, [objectiveIds[0]]);
    assert.deepEqual(before.differentiation.variants[1].objectiveIds, objectiveIds);

    await source.page.reload();
    await source.page.locator('#savedList button[data-action="open"]').first().click();
    await source.page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();

    const afterResave = await source.page.evaluate(key => JSON.parse(localStorage.getItem(key))[0], KEY);
    assert.deepEqual(afterResave.objectiveAlignment.objectives.map(objective => objective.id), objectiveIds,
      're-saving must preserve every original objective ID');
    assert.deepEqual(afterResave.differentiation.variants[0].objectiveIds, [objectiveIds[0]]);
    assert.deepEqual(afterResave.differentiation.variants[1].objectiveIds, objectiveIds,
      'a variant linked to multiple objectives must retain both exact references');

    const downloadPromise = source.page.waitForEvent('download');
    await source.page.getByRole('button', { name: 'Export backup' }).click();
    const download = await downloadPromise;
    backupPath = await download.path();
    assert.ok(backupPath);

    const importDialog = imported.page.waitForEvent('dialog');
    await imported.page.locator('#importFile').setInputFiles(backupPath);
    await (await importDialog).accept();
    await imported.page.locator('#savedList button[data-action="open"]').first().waitFor();

    const restored = await imported.page.evaluate(key => JSON.parse(localStorage.getItem(key))[0], KEY);
    assert.deepEqual(restored.objectiveAlignment.objectives.map(objective => objective.id), objectiveIds,
      'backup import must preserve all objective IDs');
    assert.deepEqual(restored.differentiation.variants[0].objectiveIds, [objectiveIds[0]]);
    assert.deepEqual(restored.differentiation.variants[1].objectiveIds, objectiveIds,
      'backup import must preserve the full multi-objective link set');
  } finally {
    await source.context.close();
    await imported.context.close();
    if (backupPath && fs.existsSync(backupPath)) fs.unlinkSync(backupPath);
  }
});
