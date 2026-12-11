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



test('preserves Afaan Oromoo, Amharic and Tigrigna lesson text after save and reload', async () => {
  const samples = [
    {
      language: 'Afaan Oromoo',
      title: 'Barnoota Afaan Oromoo',
      objective: 'Barattoonni hiika jechootaa ibsu; sagalee fi qubee adda baasu.'
    },
    {
      language: 'Amharic',
      title: 'የአማርኛ ትምህርት',
      objective: 'ተማሪዎች የቃላትን ትርጉም ይገልጻሉ።'
    },
    {
      language: 'Tigrigna',
      title: 'ትምህርቲ ትግርኛ',
      objective: 'ተማሃሮ ትርጉም ቃላት ይገልጹ።'
    }
  ];

  for (const sample of samples) {
    const { context, page } = await newPlannerPage();
    try {
      await page.locator('#title').fill(sample.title);
      await page.locator('#language').selectOption({ label: sample.language });
      await page.locator('#objectives').fill(sample.objective);
      await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();

      const stored = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY);
      assert.equal(stored.length, 1);
      assert.equal(stored[0].title, sample.title);
      assert.equal(stored[0].language, sample.language);
      assert.equal(stored[0].objectives, sample.objective);

      await page.reload();
      await page.locator('#savedList button[data-action="open"]').first().click();
      assert.equal(await page.locator('#title').inputValue(), sample.title);
      assert.equal(await page.locator('#language').inputValue(), sample.language);
      assert.equal(await page.locator('#objectives').inputValue(), sample.objective);
    } finally {
      await context.close();
    }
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
    assert.equal((await page.evaluate(() => document.activeElement.textContent || '')).trim(), 'Adapt my template');

    await page.keyboard.press('Tab');
    assert.equal((await page.evaluate(() => document.activeElement.textContent || '')).trim(), 'Print plan');

    // The newly added interface-language control follows the existing header actions.
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'interfaceLocale');

    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'title');

    // Explicit label associations provide accessible names without relying on placeholders.
    assert.equal(await page.getByLabel('Plan title', { exact: true }).count(), 1);
    assert.equal(await page.getByLabel('Content language', { exact: true }).count(), 1);
    assert.equal(await page.getByLabel('Interface language', { exact: true }).count(), 1);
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


test('preserves saved plans when backup import storage writes fail and allows a safe retry', async () => {
  const { context, page } = await newPlannerPage();
  try {
    await createPlan(page, 'Existing teacher lesson');
    const before = await page.evaluate(key => localStorage.getItem(key), KEY);
    const backup = [{
      id: 'recovery-import-plan',
      title: 'Imported lesson after storage recovery',
      objectives: 'Explain the new concept.',
      duration: '40',
      language: 'English',
      sourceLanguage: '',
      status: 'Draft'
    }];
    await page.evaluate(key => {
      const original = Storage.prototype.setItem;
      window.__restoreImportStorage = () => { Storage.prototype.setItem = original; };
      Storage.prototype.setItem = function (name, value) {
        if (name === key) throw new DOMException('Quota exceeded', 'QuotaExceededError');
        return original.call(this, name, value);
      };
    }, KEY);

    const confirmFailure = page.waitForEvent('dialog');
    await page.locator('#importFile').setInputFiles({
      name: 'retryable-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(backup), 'utf8')
    });
    const confirm = await confirmFailure;
    assert.equal(confirm.type(), 'confirm');
    const alertFailure = page.waitForEvent('dialog');
    await confirm.accept();
    const failure = await alertFailure;
    assert.equal(failure.type(), 'alert');
    assert.match(failure.message(), /Quota exceeded/);
    await failure.accept();

    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), before,
      'a failed import write must leave the original saved bytes unchanged');
    assert.match(await page.locator('#savedList').innerText(), /Existing teacher lesson/);
    assert.doesNotMatch(await page.locator('#savedList').innerText(), /Imported lesson after storage recovery/);

    await page.evaluate(() => window.__restoreImportStorage());
    const confirmRetry = page.waitForEvent('dialog');
    await page.locator('#importFile').setInputFiles({
      name: 'retryable-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(backup), 'utf8')
    });
    const retry = await confirmRetry;
    assert.equal(retry.type(), 'confirm');
    const successAlert = page.waitForEvent('dialog');
    await retry.accept();
    const success = await successAlert;
    assert.equal(success.type(), 'alert');
    assert.match(success.message(), /merged successfully/i);
    await success.accept();

    const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY);
    assert.deepEqual(saved.map(plan => plan.title).sort(), [
      'Existing teacher lesson',
      'Imported lesson after storage recovery'
    ]);
  } finally {
    await context.close();
  }
});


test('recovers saved plans after a one-time storage read failure and blocks writes until reload', async () => {
  const { context, page } = await newPlannerPage();
  try {
    await createPlan(page, 'Lesson preserved through read recovery');
    const before = await page.evaluate(key => localStorage.getItem(key), KEY);
    await page.addInitScript(key => {
      if (sessionStorage.getItem('__sem_read_failure_used') === 'yes') return;
      sessionStorage.setItem('__sem_read_failure_used', 'yes');
      const originalGet = Storage.prototype.getItem;
      const originalSet = Storage.prototype.setItem;
      window.__semWriteAttempts = 0;
      Storage.prototype.getItem = function (name) {
        if (name === key) {
          Storage.prototype.getItem = originalGet;
          throw new DOMException('Temporary storage read failure', 'SecurityError');
        }
        return originalGet.call(this, name);
      };
      Storage.prototype.setItem = function (name, value) {
        if (name === key) window.__semWriteAttempts += 1;
        return originalSet.call(this, name, value);
      };
    }, KEY);

    await page.reload();
    await page.locator('#storageRecoveryNotice').waitFor({ state: 'visible' });
    assert.match(await page.locator('#storageRecoveryNotice').innerText(), /could not be read/i);
    assert.equal(await page.locator('#exportBackupButton').isDisabled(), true);
    await page.locator('#title').fill('Must not replace inaccessible lesson');
    await page.locator('#objectives').fill('A replacement objective');
    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();
    assert.equal(await page.evaluate(() => window.__semWriteAttempts), 0,
      'no saved-data write may be attempted while the initial read is unverified');
    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), before,
      'temporary read failure must not alter the original stored bytes');

    await page.reload();
    await page.locator('#storageRecoveryNotice').waitFor({ state: 'hidden' });
    assert.match(await page.locator('#savedList').innerText(), /Lesson preserved through read recovery/);
    assert.doesNotMatch(await page.locator('#savedList').innerText(), /Must not replace inaccessible lesson/);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), before,
      'reload after storage access recovers the exact saved lesson data');
  } finally {
    await context.close();
  }
});


test('keeps saved plans intact and offers a safe retry when backup export fails', async () => {
  const { context, page } = await newPlannerPage();
  let backupPath;
  try {
    await createPlan(page, 'Saved lesson survives export failure');
    const before = await page.evaluate(key => localStorage.getItem(key), KEY);
    await page.evaluate(() => {
      const original = URL.createObjectURL;
      window.__restoreCreateObjectURL = () => { URL.createObjectURL = original; };
      URL.createObjectURL = () => { throw new DOMException('Temporary export storage failure', 'QuotaExceededError'); };
    });

    await page.getByRole('button', { name: 'Export backup', exact: true }).click();
    await page.locator('#backupExportNotice').waitFor({ state: 'visible' });
    assert.match(await page.locator('#backupExportNotice').innerText(), /could not be prepared or downloaded/i);
    assert.match(await page.locator('#backupExportNotice').innerText(), /saved lesson plans have not been changed/i);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), before,
      'failed export must not modify the original saved bytes');
    assert.match(await page.locator('#savedList').innerText(), /Saved lesson survives export failure/);

    await page.evaluate(() => window.__restoreCreateObjectURL());
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export backup', exact: true }).click();
    const download = await downloadPromise;
    backupPath = await download.path();
    assert.ok(backupPath, 'retry should produce a downloadable backup');
    const exported = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
    assert.equal(exported.length, 1);
    assert.equal(exported[0].title, 'Saved lesson survives export failure');
    await page.locator('#backupExportNotice').waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), before,
      'successful retry must also leave saved lesson bytes unchanged');
  } finally {
    await context.close();
    if (backupPath && fs.existsSync(backupPath)) fs.unlinkSync(backupPath);
  }
});


test('restores a new unsaved lesson form after reload without saving it automatically', async () => {
  const { context, page } = await newPlannerPage();
  try {
    await page.locator('#title').fill('Unsaved lesson recovered after reload');
    await page.locator('#language').selectOption('Afaan Oromoo');
    await page.locator('#sourceLanguage').selectOption('Amharic');
    await page.locator('#grade').fill('Grade 6');
    await page.locator('#context').fill('Mixed prior knowledge; no learner names.');
    await page.locator('#objectives').fill('Compare equivalent fractions using visual models.');
    await page.locator('#alignmentObjectives').fill('Compare equivalent fractions using visual models.');
    await page.locator('#alignmentActivities').fill('Teacher model | 1');
    await page.locator('#alignmentAssessments').fill('Exit ticket | written | 1');
    await page.locator('#differentiationVariants').fill('Support | Fraction strips and guided prompts | 1 | Allow extra practice');
    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), null,
      'typing must not save a lesson automatically');

    await page.reload();
    await page.locator('#unsavedDraftRecoveryNotice').waitFor({ state: 'visible' });
    assert.match(await page.locator('#unsavedDraftRecoveryNotice').innerText(), /not been added to your saved plans/i);
    assert.equal(await page.locator('#title').inputValue(), 'Unsaved lesson recovered after reload');
    assert.equal(await page.locator('#language').inputValue(), 'Afaan Oromoo');
    assert.equal(await page.locator('#sourceLanguage').inputValue(), 'Amharic');
    assert.equal(await page.locator('#grade').inputValue(), 'Grade 6');
    assert.equal(await page.locator('#context').inputValue(), 'Mixed prior knowledge; no learner names.');
    assert.equal(await page.locator('#alignmentObjectives').inputValue(), 'Compare equivalent fractions using visual models.');
    assert.equal(await page.locator('#alignmentActivities').inputValue(), 'Teacher model | 1');
    assert.equal(await page.locator('#alignmentAssessments').inputValue(), 'Exit ticket | written | 1');
    assert.equal(await page.locator('#differentiationVariants').inputValue(), 'Support | Fraction strips and guided prompts | 1 | Allow extra practice');
    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), null,
      'restoring temporary form content must not write to saved lesson storage');

    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();
    const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY);
    assert.equal(saved.length, 1);
    assert.equal(saved[0].title, 'Unsaved lesson recovered after reload');
    assert.equal(saved[0].language, 'Afaan Oromoo');
    assert.equal(saved[0].sourceLanguage, 'Amharic');
    assert.equal(await page.locator('#unsavedDraftRecoveryNotice').isHidden(), true);
    assert.equal(await page.evaluate(() => sessionStorage.getItem('sem_teacher_unsaved_form_v1')), null);
  } finally { await context.close(); }
});

test('restores unsaved edits to an existing lesson without changing its saved version', async () => {
  const { context, page } = await newPlannerPage();
  try {
    await createPlan(page, 'Previously saved teacher lesson');
    const original = await page.evaluate(key => localStorage.getItem(key), KEY);
    await page.locator('#savedList button[data-action="open"]').first().click();
    await page.locator('#title').fill('Unsaved revised teacher lesson');
    await page.locator('#reflection').fill('Add a reflective exit discussion.');
    await page.reload();

    await page.locator('#unsavedDraftRecoveryNotice').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#title').inputValue(), 'Unsaved revised teacher lesson');
    assert.equal(await page.locator('#reflection').inputValue(), 'Add a reflective exit discussion.');
    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), original);

    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();
    const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY);
    assert.equal(saved.length, 1);
    assert.equal(saved[0].title, 'Unsaved revised teacher lesson');
    assert.equal(saved[0].reflection, 'Add a reflective exit discussion.');
  } finally { await context.close(); }
});


test('discards a corrupted temporary draft without changing saved lesson data', async () => {
  const { context, page } = await newPlannerPage();
  try {
    await createPlan(page, 'Saved lesson survives corrupted recovery data');
    const savedBefore = await page.evaluate(key => localStorage.getItem(key), KEY);
    await page.evaluate(() => sessionStorage.setItem('sem_teacher_unsaved_form_v1', '{not valid JSON'));
    await page.reload();

    await page.locator('#unsavedDraftRecoveryNotice').waitFor({ state: 'visible' });
    assert.match(await page.locator('#unsavedDraftRecoveryNotice').innerText(), /could not be safely restored and was discarded/i);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), savedBefore,
      'discarding corrupt temporary data must not rewrite saved lesson bytes');
    assert.equal(await page.evaluate(() => sessionStorage.getItem('sem_teacher_unsaved_form_v1')), null,
      'corrupted temporary data should be cleared');
    assert.match(await page.locator('#savedList').innerText(), /Saved lesson survives corrupted recovery data/);
    assert.equal(await page.locator('#title').inputValue(), '',
      'corrupt recovery content must not be injected into the form');
  } finally {
    await context.close();
  }
});

test('discards a temporary edit whose saved lesson no longer exists', async () => {
  const { context, page } = await newPlannerPage();
  try {
    await createPlan(page, 'Only remaining saved lesson');
    const savedBefore = await page.evaluate(key => localStorage.getItem(key), KEY);
    await page.evaluate(() => sessionStorage.setItem('sem_teacher_unsaved_form_v1', JSON.stringify({
      version: 1,
      editingId: 'deleted-or-unavailable-lesson-id',
      values: {
        title: 'Must not replace another lesson',
        objectives: 'This stale draft must not be restored.'
      },
      savedAt: Date.now()
    })));
    await page.reload();

    await page.locator('#unsavedDraftRecoveryNotice').waitFor({ state: 'visible' });
    assert.match(await page.locator('#unsavedDraftRecoveryNotice').innerText(), /could not be safely restored and was discarded/i);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), savedBefore,
      'stale editing context must not change any saved lesson');
    assert.equal(await page.evaluate(() => sessionStorage.getItem('sem_teacher_unsaved_form_v1')), null,
      'stale temporary draft should be cleared');
    assert.match(await page.locator('#savedList').innerText(), /Only remaining saved lesson/);
    assert.doesNotMatch(await page.locator('#savedList').innerText(), /Must not replace another lesson/);
    assert.equal(await page.locator('#title').inputValue(), '',
      'stale edit content must not be restored over a different lesson');
  } finally {
    await context.close();
  }
});


test('keeps temporary unsaved lesson drafts isolated between browser tabs', async () => {
  const { context, page: firstTab } = await newPlannerPage();
  try {
    await firstTab.locator('#title').fill('Private unsaved work in first tab');
    await firstTab.locator('#objectives').fill('First-tab objective only.');
    assert.ok(await firstTab.evaluate(() => sessionStorage.getItem('sem_teacher_unsaved_form_v1')),
      'first tab should have its own temporary recovery snapshot');
    assert.equal(await firstTab.evaluate(key => localStorage.getItem(key), KEY), null,
      'temporary work must not be written to saved lesson storage');

    const secondTab = await context.newPage();
    await secondTab.goto(baseUrl + '/index.html');
    assert.equal(await secondTab.locator('#title').inputValue(), '',
      'a new tab must not display another tab’s unsaved title');
    assert.equal(await secondTab.locator('#objectives').inputValue(), '',
      'a new tab must not display another tab’s unsaved objectives');
    assert.equal(await secondTab.evaluate(() => sessionStorage.getItem('sem_teacher_unsaved_form_v1')), null,
      'a new tab must not inherit the first tab’s sessionStorage draft');

    await secondTab.locator('#title').fill('Separate unsaved work in second tab');
    await secondTab.locator('#objectives').fill('Second-tab objective only.');
    assert.equal(await secondTab.evaluate(() => JSON.parse(sessionStorage.getItem('sem_teacher_unsaved_form_v1')).values.title),
      'Separate unsaved work in second tab');
    assert.equal(await firstTab.evaluate(() => JSON.parse(sessionStorage.getItem('sem_teacher_unsaved_form_v1')).values.title),
      'Private unsaved work in first tab',
      'typing in the second tab must not replace the first tab recovery snapshot');

    await firstTab.reload();
    await firstTab.locator('#unsavedDraftRecoveryNotice').waitFor({ state: 'visible' });
    assert.equal(await firstTab.locator('#title').inputValue(), 'Private unsaved work in first tab',
      'first tab should recover only its own unsaved work');
    assert.equal(await firstTab.locator('#objectives').inputValue(), 'First-tab objective only.');

    await secondTab.reload();
    await secondTab.locator('#unsavedDraftRecoveryNotice').waitFor({ state: 'visible' });
    assert.equal(await secondTab.locator('#title').inputValue(), 'Separate unsaved work in second tab',
      'second tab should recover only its own unsaved work');
    assert.equal(await secondTab.locator('#objectives').inputValue(), 'Second-tab objective only.');
    assert.equal(await firstTab.evaluate(key => localStorage.getItem(key), KEY), null,
      'neither tab should autosave temporary work');
  } finally {
    await context.close();
  }
});
