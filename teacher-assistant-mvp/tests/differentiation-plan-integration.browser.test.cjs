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

test('pauses planner writes when browser storage cannot be read, then recovers after access returns', async () => {
  const context = await browser.newContext();
  try {
    await context.addInitScript(key => {
      if (sessionStorage.getItem('__semStorageReadFailureRestored') === '1') return;
      const originalGet = Storage.prototype.getItem;
      const originalSet = Storage.prototype.setItem;
      window.__restoreStorageAccess = () => {
        Storage.prototype.getItem = originalGet;
        Storage.prototype.setItem = originalSet;
      };
      window.__blockedStorageWrites = 0;
      Storage.prototype.getItem = function (name) {
        if (name === key) throw new DOMException('Synthetic read denial', 'SecurityError');
        return originalGet.call(this, name);
      };
      Storage.prototype.setItem = function (name, value) {
        if (name === key) window.__blockedStorageWrites += 1;
        return originalSet.call(this, name, value);
      };
    }, KEY);

    const page = await context.newPage();
    await page.goto(baseUrl + '/index.html');
    const notice = page.locator('#storageRecoveryNotice');
    await notice.waitFor({ state: 'visible' });
    const message = await notice.innerText();
    assert.match(message, /Browser storage could not be read/);
    assert.match(message, /saving, importing and deleting are paused/i);
    assert.doesNotMatch(message, /Synthetic read denial|private|student/i,
      'raw storage exception details and private content must not leak into the recovery notice');
    assert.equal(await page.locator('#importBackupButton').isDisabled(), true);
    assert.equal(await page.locator('#exportBackupButton').isDisabled(), true,
      'export must not claim to provide a recovery copy when storage could not be read');

    await page.locator('#title').fill('Must not overwrite unreadable storage');
    await page.locator('#objectives').fill('Synthetic objective.');
    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();
    assert.equal(await page.evaluate(() => window.__blockedStorageWrites), 0,
      'the planner must not attempt a write while saved data cannot be read');

    await page.evaluate(() => {
      window.__restoreStorageAccess();
      sessionStorage.setItem('__semStorageReadFailureRestored', '1');
    });
    await page.reload();
    await notice.waitFor({ state: 'hidden' });
    await createPlan(page, 'Storage access recovered safely');
    assert.match(await page.locator('#savedList').innerText(), /Storage access recovered safely/);
  } finally {
    await context.close();
  }
});

test('shows a safe startup recovery message and preserves malformed saved data for export', async () => {
  const context = await browser.newContext({ acceptDownloads: true });
  let backupPath;
  try {
    const raw = '{ "privateStudentNote": "Do not display this private note" ';
    await context.addInitScript(({ key, value }) => localStorage.setItem(key, value), { key: KEY, value: raw });
    const page = await context.newPage();
    await page.goto(baseUrl + '/index.html');
    const notice = page.locator('#storageRecoveryNotice');
    await notice.waitFor({ state: 'visible' });
    const message = await notice.innerText();
    assert.match(message, /Saved lesson data could not be safely loaded/);
    assert.match(message, /original browser data has been preserved/i);
    assert.doesNotMatch(message, /privateStudentNote|Do not display this private note|Unexpected end|JSON/i,
      'startup recovery UI must not expose parser diagnostics or private stored content');
    assert.equal(await page.locator('#importBackupButton').isDisabled(), true);
    assert.equal(await page.locator('#exportBackupButton').isDisabled(), false);
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export backup' }).click();
    const download = await downloadPromise;
    backupPath = await download.path();
    assert.ok(backupPath, 'recovery export should produce a downloadable file');
    assert.equal(fs.readFileSync(backupPath, 'utf8'), raw,
      'recovery export must preserve the exact original stored bytes');
    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), raw,
      'loading and exporting must not alter the original browser data');
  } finally {
    await context.close();
    if (backupPath && fs.existsSync(backupPath)) fs.unlinkSync(backupPath);
  }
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

test('validates every record in a backup before importing any part of the batch', async () => {
  const { context, page } = await newPlannerPage();
  try {
    await createPlan(page, 'Existing lesson remains after invalid batch');
    const before = await page.evaluate(key => localStorage.getItem(key), KEY);
    const batch = [
      {
        id: 'synthetic-valid-first-record',
        title: 'Valid record must not be partially imported',
        objectives: 'Explain a synthetic concept.',
        duration: '40',
        language: 'English',
        status: 'Draft'
      },
      {
        id: 'synthetic-invalid-second-record',
        title: 'Invalid record at end of batch',
        objectives: '',
        duration: '40',
        language: 'English',
        status: 'Draft'
      }
    ];

    const dialogPromise = page.waitForEvent('dialog');
    await page.locator('#importFile').setInputFiles({
      name: 'mixed-valid-invalid-batch.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(batch))
    });
    const dialog = await dialogPromise;
    assert.equal(dialog.type(), 'alert');
    assert.equal(dialog.message(),
      'Could not import this backup. Check that it is a valid SEM lesson-plan backup. Your existing saved plans were not changed.');
    assert.doesNotMatch(dialog.message(), /Invalid record at end|Valid record must not|synthetic-invalid-second-record/);
    await dialog.accept();

    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), before,
      'a later invalid record must prevent the entire batch from being written');
    assert.match(await page.locator('#savedList').innerText(), /Existing lesson remains after invalid batch/);
    assert.doesNotMatch(await page.locator('#savedList').innerText(), /Valid record must not be partially imported/);
    assert.doesNotMatch(await page.locator('#savedList').innerText(), /Invalid record at end of batch/);
  } finally {
    await context.close();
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
    assert.equal(dialog.message(), 'Choose an objective that exists in this lesson plan.');
    assert.doesNotMatch(dialog.message(), /Invalid differentiation|missing-objective-id|Invalid imported lesson/,
      'import diagnostics must not expose internal validator details or imported content');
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

test('keeps teacher lesson content inside the local browser workflow without outbound requests', async () => {
  const { context, page } = await newPlannerPage();
  const externalRequests = [];
  try {
    page.on('request', request => {
      try {
        if (new URL(request.url()).origin !== new URL(baseUrl).origin) {
          externalRequests.push(request.url());
        }
      } catch {
        externalRequests.push(request.url());
      }
    });

    await createPlan(page, 'PRIVATE-SYNTHETIC-LESSON-TITLE');
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export backup' }).click();
    const download = await downloadPromise;
    assert.ok(await download.path(), 'local backup export should complete');

    assert.deepEqual(externalRequests, [],
      'saving and exporting synthetic lesson content must not send browser requests to external origins');
  } finally {
    await context.close();
  }
});

test('prevents saving when a removed objective is still referenced by an activity', async () => {
  const { context, page } = await newPlannerPage();
  try {
    await createPlan(page, 'Prevent orphaned objective links lesson');
    await page.locator('#savedList button[data-action="open"]').first().click();
    await page.locator('#alignmentActivities').fill('Group discussion | 1');
    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();

    const beforeRemoval = await page.evaluate(key => localStorage.getItem(key), KEY);
    await page.locator('#alignmentObjectives').fill('');
    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();

    const error = page.locator('#alignmentError');
    await error.waitFor({ state: 'visible' });
    assert.match(await error.innerText(), /objective reference 1 is not in the objective list/i);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), beforeRemoval,
      'a failed save must preserve the exact previously saved lesson data');
    assert.equal(await page.locator('#alignmentObjectives').inputValue(), '',
      'the teacher must retain the edited objective field to correct the reference');
    assert.equal(await page.locator('#alignmentActivities').inputValue(), 'Group discussion | 1',
      'the teacher must retain the activity that still needs a valid objective link');
    assert.match(await page.locator('#savedList').innerText(), /Prevent orphaned objective links lesson/,
      'the previously saved lesson must remain available');
  } finally {
    await context.close();
  }
});

test('keeps objective links attached to the same objectives when teachers reorder the objective list', async () => {
  const { context, page } = await newPlannerPage();
  try {
    await createPlan(page, 'Objective reorder integrity lesson');
    await page.locator('#savedList button[data-action="open"]').first().click();

    const objectiveA = 'Compare two fractions using visual models.';
    const objectiveB = 'Explain why equivalent fractions have equal value.';
    await page.locator('#alignmentObjectives').fill(objectiveA + '\n' + objectiveB);
    await page.locator('#alignmentActivities').fill(
      'Use visual models | 1\nExplain comparison | 2'
    );
    await page.locator('#alignmentAssessments').fill(
      'Model explanation | Exit ticket | 1\nPeer reasoning | Observation | 2'
    );
    await page.locator('#differentiationVariants').fill(
      'Additional guidance | Use worked examples | 1 | Offer prompts\n' +
      'Extension | Create a new problem | 2 | Invite independent reasoning'
    );
    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();

    const initial = await page.evaluate(key => JSON.parse(localStorage.getItem(key))[0], KEY);
    const idA = initial.objectiveAlignment.objectives.find(item => item.text === objectiveA).id;
    const idB = initial.objectiveAlignment.objectives.find(item => item.text === objectiveB).id;
    assert.deepEqual(initial.objectiveAlignment.activities.map(item => item.objectiveIds[0]), [idA, idB]);
    assert.deepEqual(initial.objectiveAlignment.assessments.map(item => item.objectiveIds[0]), [idA, idB]);
    assert.deepEqual(initial.differentiation.variants.map(item => item.objectiveIds[0]), [idA, idB]);

    await page.reload();
    await page.locator('#savedList button[data-action="open"]').first().click();
    await page.locator('#alignmentObjectives').fill(objectiveB + '\n' + objectiveA);
    await page.locator('#alignmentActivities').fill(
      'Use visual models | 2\nExplain comparison | 1'
    );
    await page.locator('#alignmentAssessments').fill(
      'Model explanation | Exit ticket | 2\nPeer reasoning | Observation | 1'
    );
    await page.locator('#differentiationVariants').fill(
      'Additional guidance | Use worked examples | 2 | Offer prompts\n' +
      'Extension | Create a new problem | 1 | Invite independent reasoning'
    );
    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();

    const reordered = await page.evaluate(key => JSON.parse(localStorage.getItem(key))[0], KEY);
    assert.equal(reordered.objectiveAlignment.objectives.find(item => item.text === objectiveA).id, idA,
      'reordering must not regenerate the original objective A ID');
    assert.equal(reordered.objectiveAlignment.objectives.find(item => item.text === objectiveB).id, idB,
      'reordering must not regenerate the original objective B ID');
    assert.deepEqual(reordered.objectiveAlignment.activities.map(item => item.objectiveIds[0]), [idA, idB],
      'activity links must still refer to the same objective text after reorder');
    assert.deepEqual(reordered.objectiveAlignment.assessments.map(item => item.objectiveIds[0]), [idA, idB],
      'assessment links must still refer to the same objective text after reorder');
    assert.deepEqual(reordered.differentiation.variants.map(item => item.objectiveIds[0]), [idA, idB],
      'differentiation links must still refer to the same objective text after reorder');

    await page.reload();
    await page.locator('#savedList button[data-action="open"]').first().click();
    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();
    const afterReload = await page.evaluate(key => JSON.parse(localStorage.getItem(key))[0], KEY);
    assert.deepEqual(afterReload.objectiveAlignment.objectives.map(item => item.id), [idB, idA]);
    assert.deepEqual(afterReload.objectiveAlignment.activities.map(item => item.objectiveIds[0]), [idA, idB]);
    assert.deepEqual(afterReload.objectiveAlignment.assessments.map(item => item.objectiveIds[0]), [idA, idB]);
    assert.deepEqual(afterReload.differentiation.variants.map(item => item.objectiveIds[0]), [idA, idB]);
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



test('supports keyboard activation of backup export and import controls', async () => {
  const { context, page } = await newPlannerPage();
  let backupPath;
  try {
    await createPlan(page, 'Keyboard backup controls lesson');

    const exportButton = page.getByRole('button', { name: 'Export backup', exact: true });
    await exportButton.focus();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'exportBackupButton');
    const downloadPromise = page.waitForEvent('download');
    await page.keyboard.press('Enter');
    const download = await downloadPromise;
    backupPath = await download.path();
    assert.ok(backupPath, 'keyboard activation should produce an export download');
    const exported = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
    assert.equal(exported[0].title, 'Keyboard backup controls lesson');

    const importButton = page.getByRole('button', { name: 'Import backup', exact: true });
    await importButton.focus();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'importBackupButton');
    const chooserPromise = page.waitForEvent('filechooser');
    await page.keyboard.press('Enter');
    const chooser = await chooserPromise;
    const confirmationPromise = page.waitForEvent('dialog');
    await chooser.setFiles({
      name: 'keyboard-import.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify([{
        title: 'Keyboard imported lesson',
        objectives: 'Describe a synthetic concept.',
        duration: '40',
        language: 'English',
        status: 'Draft'
      }]))
    });

    const confirmation = await confirmationPromise;
    assert.equal(confirmation.type(), 'confirm');
    const successPromise = page.waitForEvent('dialog');
    await confirmation.accept();
    const success = await successPromise;
    assert.equal(success.type(), 'alert');
    assert.equal(success.message(), 'Backup merged successfully.');
    await success.accept();
    assert.match(await page.locator('#savedList').innerText(), /Keyboard imported lesson/);
  } finally {
    await context.close();
    if (backupPath && fs.existsSync(backupPath)) fs.unlinkSync(backupPath);
  }
});


test('shows a visible focus indicator during keyboard navigation', async () => {
  const { context, page } = await newPlannerPage();
  try {
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'exportBackupButton',
      'keyboard navigation should reach the export backup control');

    const exportFocus = await page.locator('#exportBackupButton').evaluate(element => {
      const style = getComputedStyle(element);
      return { outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth, outlineOffset: style.outlineOffset };
    });
    assert.notEqual(exportFocus.outlineStyle, 'none',
      'keyboard-focused export control must have a visible outline');
    assert.ok(parseFloat(exportFocus.outlineWidth) >= 2,
      'keyboard focus outline should be at least two CSS pixels wide');

    let reachedImport = false;
    for (let i = 0; i < 60; i += 1) {
      await page.keyboard.press('Tab');
      if (await page.evaluate(() => document.activeElement.id) === 'importBackupButton') {
        reachedImport = true;
        break;
      }
    }
    assert.equal(reachedImport, true, 'keyboard navigation should reach the import backup control');
    const importFocus = await page.locator('#importBackupButton').evaluate(element => {
      const style = getComputedStyle(element);
      return { outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth };
    });
    assert.notEqual(importFocus.outlineStyle, 'none',
      'keyboard-focused import control must have a visible outline');
    assert.ok(parseFloat(importFocus.outlineWidth) >= 2,
      'keyboard focus outline should be at least two CSS pixels wide');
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


test('backup import context preserves validator error codes and safe parameters', async () => {
  const { context, page } = await newPlannerPage();
  try {
    const result = await page.evaluate(() => {
      const base = {
        title: 'Synthetic import fixture',
        language: 'English',
        duration: '40',
        status: 'Draft',
        objectives: 'A synthetic objective'
      };
      const objectivePlan = {
        ...base,
        objectiveAlignment: {
          version: 1,
          objectives: [{ id: 'obj-1', text: '' }],
          activities: [],
          assessments: []
        }
      };
      let objectiveError;
      try { validateBackupImport([objectivePlan]); }
      catch (error) {
        objectiveError = { name: error.name, message: error.message, code: error.code, params: error.params };
      }

      const differentiationPlan = {
        ...base,
        objectiveAlignment: {
          version: 1,
          objectives: [{ id: 'obj-1', text: 'Compare two fractions' }],
          activities: [],
          assessments: []
        },
        differentiation: {
          version: 1,
          variants: [{
            id: 'v1',
            label: 'Core',
            activity: 'Synthetic teacher-authored activity',
            objectiveIds: ['missing-private-id']
          }]
        }
      };
      let differentiationError;
      try { validateBackupImport([differentiationPlan]); }
      catch (error) {
        differentiationError = { name: error.name, message: error.message, code: error.code, params: error.params };
      }
      return { objectiveError, differentiationError };
    });

    assert.equal(result.objectiveError.name, 'Error');
    assert.match(result.objectiveError.message, /^Invalid objective alignment in lesson plan 1: objectives\[0\]\.text is required\.$/);
    assert.equal(result.objectiveError.code, 'SEM_VALIDATION_REQUIRED_FIELD');
    assert.deepEqual(result.objectiveError.params, { path: 'objectives[0].text' });

    assert.equal(result.differentiationError.name, 'Error');
    assert.match(result.differentiationError.message, /^Invalid differentiation in lesson plan 1: variants\[0\] references unknown objective:/);
    assert.equal(result.differentiationError.code, 'SEM_VALIDATION_UNKNOWN_OBJECTIVE_REFERENCE');
    assert.deepEqual(result.differentiationError.params, { path: 'variants[0]' });
    assert.doesNotMatch(JSON.stringify(result.differentiationError.params), /missing-private-id/);
  } finally {
    await context.close();
  }
});


test('shows safe teacher-facing validation text in the accessible form alert', async () => {
  const { context, page } = await newPlannerPage();
  try {
    await page.locator('#title').fill('Duplicate objective diagnostic');
    await page.locator('#objectives').fill('A synthetic objective for validation.');
    await page.locator('#alignmentObjectives').fill('Explain the concept.');
    await page.locator('#alignmentNotAssessed').fill('1 | First reason\n1 | Second reason');
    const runtime = await page.evaluate(() => {
      const synthetic = SemValidationErrors.createValidationError(
        'private diagnostic', 'SEM_VALIDATION_DUPLICATE_REFERENCE', { kind: 'objective' }
      );
      let formError;
      try { alignmentFromForm(); }
      catch (error) {
        formError = { code: error.code, params: error.params, message: error.message };
      }
      let syntheticMessage = null;
      let resolverError = null;
      try {
        if (globalThis.SemValidationMessages) {
          syntheticMessage = globalThis.SemValidationMessages.resolveValidationMessage(synthetic);
        }
      } catch (error) { resolverError = error && error.message; }
      return {
        resolverLoaded: typeof globalThis.SemValidationMessages,
        validationErrorsLoaded: typeof globalThis.SemValidationErrors,
        syntheticMessage,
        resolverError,
        scriptSource: document.querySelector('script[src="validation-message-resolver.js"]')?.src || null,
        resourceEntries: performance.getEntriesByType('resource')
          .filter(entry => entry.name.includes('validation-message-resolver.js'))
          .map(entry => ({ name: entry.name, duration: entry.duration, transferSize: entry.transferSize })),
        formError
      };
    });
    if (runtime.resolverLoaded !== 'object') { throw new Error('Resolver browser diagnostics: ' + JSON.stringify(runtime)); }
    assert.equal(runtime.validationErrorsLoaded, 'object');
    assert.equal(runtime.syntheticMessage, 'Remove the duplicate objective.');
    assert.equal(runtime.formError.code, 'SEM_VALIDATION_DUPLICATE_REFERENCE');
    assert.deepEqual(runtime.formError.params, { path: 'notAssessed', kind: 'objective' });
    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();

    await page.waitForFunction(() => {
      const node = document.getElementById('alignmentError');
      return Boolean(node && node.textContent.trim());
    });
    const alert = page.locator('#alignmentError');
    assert.equal(await alert.getAttribute('role'), 'alert');
    assert.equal((await alert.innerText()).trim(), 'Remove the duplicate objective.');
    assert.equal(await alert.locator('img, script, iframe').count(), 0,
      'validation output must remain text, not interpreted markup');
    assert.equal(await page.locator('#savedList').innerText().then(text => text.includes('Duplicate objective diagnostic')), false,
      'a failed validation must not save the plan');
  } finally {
    await context.close();
  }
});

test('keeps legacy form-parser guidance for errors without stable validation codes', async () => {
  const { context, page } = await newPlannerPage();
  try {
    await page.locator('#title').fill('Parser guidance regression');
    await page.locator('#objectives').fill('A synthetic objective.');
    await page.locator('#alignmentObjectives').fill('Explain the concept.');
    await page.locator('#alignmentActivities').fill('This line is intentionally malformed');
    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();

    const alert = page.locator('#alignmentError');
    await page.waitForFunction(() => {
      const node = document.getElementById('alignmentError');
      return Boolean(node && node.textContent.includes('Activity line 1 must be'));
    });
    assert.match(await alert.innerText(), /Activity line 1 must be/);
    assert.doesNotMatch(await alert.innerText(), /Check the information and try again/);
  } finally {
    await context.close();
  }
});


test('uses a safe generic message for malformed backup files and preserves existing plans', async () => {
  const { context, page } = await newPlannerPage();
  try {
    await createPlan(page, 'Preserve this lesson after malformed import');
    const before = await page.evaluate(key => localStorage.getItem(key), KEY);
    const dialogPromise = page.waitForEvent('dialog');
    await page.locator('#importFile').setInputFiles({
      name: 'malformed-sem-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{ "privateLessonTitle": "Do not disclose" ')
    });
    const dialog = await dialogPromise;
    assert.equal(dialog.type(), 'alert');
    assert.equal(dialog.message(),
      'Could not import this backup. Check that it is a valid SEM lesson-plan backup. Your existing saved plans were not changed.');
    await dialog.accept();
    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), before,
      'malformed import must leave the exact existing storage value unchanged');
    assert.match(await page.locator('#savedList').innerText(), /Preserve this lesson after malformed import/);
    assert.doesNotMatch(await page.locator('#savedList').innerText(), /Do not disclose/);
  } finally {
    await context.close();
  }
});


test('preserves existing plans when a valid backup import hits a storage write failure and allows retry', async () => {
  const { context, page } = await newPlannerPage();
  try {
    await createPlan(page, 'Existing lesson survives failed import');
    const before = await page.evaluate(key => localStorage.getItem(key), KEY);
    const importFile = {
      name: 'valid-synthetic-import.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify([{
        title: 'Synthetic imported lesson',
        objectives: 'Explain a synthetic concept.',
        duration: '40',
        language: 'English',
        status: 'Draft'
      }]))
    };

    await page.evaluate(key => {
      const original = Storage.prototype.setItem;
      window.__restoreImportStorageSetItem = () => { Storage.prototype.setItem = original; };
      window.__rejectNextPlannerWrite = true;
      Storage.prototype.setItem = function (name, value) {
        if (name === key && window.__rejectNextPlannerWrite) {
          window.__rejectNextPlannerWrite = false;
          throw new DOMException('Synthetic quota failure', 'QuotaExceededError');
        }
        return original.call(this, name, value);
      };
    }, KEY);

    let confirmPromise = page.waitForEvent('dialog');
    await page.locator('#importFile').setInputFiles(importFile);
    const confirm = await confirmPromise;
    assert.equal(confirm.type(), 'confirm');
    const failedAlertPromise = page.waitForEvent('dialog');
    await confirm.accept();

    const failedAlert = await failedAlertPromise;
    assert.equal(failedAlert.type(), 'alert');
    assert.equal(failedAlert.message(),
      'Could not import this backup. Check that it is a valid SEM lesson-plan backup. Your existing saved plans were not changed.');
    assert.doesNotMatch(failedAlert.message(), /QuotaExceeded|Synthetic quota failure/);
    await failedAlert.accept();

    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), before,
      'a failed import write must leave the exact previously saved value unchanged');
    assert.match(await page.locator('#savedList').innerText(), /Existing lesson survives failed import/);
    assert.doesNotMatch(await page.locator('#savedList').innerText(), /Synthetic imported lesson/);

    await page.evaluate(() => window.__restoreImportStorageSetItem());
    confirmPromise = page.waitForEvent('dialog');
    await page.locator('#importFile').setInputFiles(importFile);
    const retryConfirm = await confirmPromise;
    assert.equal(retryConfirm.type(), 'confirm');
    const successAlertPromise = page.waitForEvent('dialog');
    await retryConfirm.accept();

    const successAlert = await successAlertPromise;
    assert.equal(successAlert.type(), 'alert');
    assert.equal(successAlert.message(), 'Backup merged successfully.');
    await successAlert.accept();

    const afterRetry = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY);
    assert.equal(afterRetry.length, 2, 'retry should merge the validated plan after storage recovers');
    assert.equal(afterRetry[0].title, 'Existing lesson survives failed import');
    assert.ok(afterRetry.some(plan => plan.title === 'Synthetic imported lesson'));
  } finally {
    await context.close();
  }
});

test('keeps the lesson planner usable without horizontal overflow on a narrow phone viewport', async () => {
  const { context, page } = await newPlannerPage();
  try {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.reload();

    const layout = await page.evaluate(() => {
      const main = document.querySelector('main');
      const grid = document.querySelector('.layout');
      const form = document.querySelector('#lessonForm');
      const controls = [...document.querySelectorAll('#lessonForm input, #lessonForm select, #lessonForm textarea')];
      return {
        viewportWidth: document.documentElement.clientWidth,
        documentWidth: document.documentElement.scrollWidth,
        mainWidth: main.getBoundingClientRect().width,
        gridColumns: getComputedStyle(grid).gridTemplateColumns.trim().split(/\\s+/).length,
        formWidth: form.getBoundingClientRect().width,
        widestControl: Math.max(...controls.map(control => control.getBoundingClientRect().right)),
        exportVisible: document.querySelector('#exportBackupButton').getBoundingClientRect().width > 0,
        importVisible: document.querySelector('#importBackupButton').getBoundingClientRect().width > 0
      };
    });

    assert.ok(layout.documentWidth <= layout.viewportWidth,
      `the page must not scroll horizontally at 320px: ${JSON.stringify(layout)}`);
    assert.equal(layout.gridColumns, 1,
      'the lesson form and saved-plan panel should stack into one column on a phone');
    assert.ok(layout.formWidth <= layout.mainWidth,
      'the lesson form should fit inside the main content area');
    assert.ok(layout.widestControl <= layout.viewportWidth,
      'form controls should not extend beyond the phone viewport');
    assert.equal(layout.exportVisible, true, 'backup export should remain available on a phone');
    assert.equal(layout.importVisible, true, 'backup import should remain available on a phone');
  } finally {
    await context.close();
  }
});

test('preserves the existing plan and editable form after a save storage failure, then retries safely', async () => {
  const { context, page } = await newPlannerPage();
  try {
    await createPlan(page, 'Existing lesson survives failed save');
    const before = await page.evaluate(key => localStorage.getItem(key), KEY);

    await page.locator('#title').fill('Unsaved edit must remain available');
    await page.locator('#objectives').fill('A revised synthetic objective.');

    await page.evaluate(key => {
      const original = Storage.prototype.setItem;
      window.__restorePlannerStorageWrite = () => { Storage.prototype.setItem = original; };
      window.__rejectPlannerWrite = true;
      Storage.prototype.setItem = function (name, value) {
        if (name === key && window.__rejectPlannerWrite) {
          window.__rejectPlannerWrite = false;
          throw new DOMException('Synthetic quota failure', 'QuotaExceededError');
        }
        return original.call(this, name, value);
      };
    }, KEY);

    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();

    const notice = page.locator('#storageWriteNotice');
    await notice.waitFor({ state: 'visible' });
    assert.equal(await notice.getAttribute('role'), 'alert');
    assert.match(await notice.innerText(), /previously saved plans are unchanged/i);
    assert.match(await page.locator('#title').inputValue(), /Unsaved edit must remain available/,
      'the teacher’s unsaved form values must remain available for retry');
    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), before,
      'failed save must preserve the exact prior storage value');
    assert.match(await page.locator('#savedList').innerText(), /Existing lesson survives failed save/);
    assert.doesNotMatch(await page.locator('#savedList').innerText(), /Unsaved edit must remain available/);

    await page.evaluate(() => window.__restorePlannerStorageWrite());
    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();

    assert.equal(await page.locator('#storageWriteNotice').isVisible(), false,
      'successful retry should clear the storage error alert');
    assert.match(await page.locator('#savedList').innerText(), /Unsaved edit must remain available/);
    const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY);
    assert.equal(saved[0].title, 'Unsaved edit must remain available');
    assert.equal(saved[0].objectives, 'A revised synthetic objective.');
  } finally {
    await context.close();
  }
});


test('canceling a valid backup import leaves saved plans and storage unchanged', async () => {
  const { context, page } = await newPlannerPage();
  try {
    await createPlan(page, 'Existing lesson remains after canceled import');
    const before = await page.evaluate(key => localStorage.getItem(key), KEY);
    const importedPlan = {
      id: 'synthetic-canceled-import',
      title: 'Canceled import must not appear',
      objectives: 'Explain a synthetic concept.',
      duration: '40',
      language: 'English',
      status: 'Draft'
    };

    const dialogPromise = page.waitForEvent('dialog');
    await page.locator('#importFile').setInputFiles({
      name: 'valid-synthetic-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify([importedPlan]))
    });
    const confirm = await dialogPromise;
    assert.equal(confirm.type(), 'confirm');
    assert.match(confirm.message(), /Merge 1 validated lesson plans/);
    await confirm.dismiss();

    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), before,
      'canceling confirmation must not write or modify saved lesson data');
    assert.match(await page.locator('#savedList').innerText(), /Existing lesson remains after canceled import/);
    assert.doesNotMatch(await page.locator('#savedList').innerText(), /Canceled import must not appear/);
    const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY);
    assert.equal(saved.length, 1);
    assert.equal(saved[0].title, 'Existing lesson remains after canceled import');
  } finally {
    await context.close();
  }
});


test('rejects duplicate IDs inside a backup batch before changing existing lessons', async () => {
  const { context, page } = await newPlannerPage();
  try {
    await createPlan(page, 'Existing lesson survives duplicate-ID backup');
    const before = await page.evaluate(key => localStorage.getItem(key), KEY);
    const batch = [
      {
        id: 'synthetic-duplicate-import-id',
        title: 'First record with duplicate ID',
        objectives: 'Explain one synthetic concept.',
        duration: '40',
        language: 'English',
        status: 'Draft'
      },
      {
        id: 'synthetic-duplicate-import-id',
        title: 'Second record repeats duplicate ID',
        objectives: 'Explain another synthetic concept.',
        duration: '40',
        language: 'English',
        status: 'Draft'
      }
    ];

    const dialogPromise = page.waitForEvent('dialog');
    await page.locator('#importFile').setInputFiles({
      name: 'duplicate-id-synthetic-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(batch))
    });
    const dialog = await dialogPromise;
    assert.equal(dialog.type(), 'alert');
    assert.equal(dialog.message(),
      'Could not import this backup. Check that it is a valid SEM lesson-plan backup. Your existing saved plans were not changed.');
    assert.doesNotMatch(dialog.message(), /synthetic-duplicate-import-id|First record|Second record/);
    await dialog.accept();

    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), before,
      'duplicate IDs must reject the complete batch without a partial storage write');
    const visible = await page.locator('#savedList').innerText();
    assert.match(visible, /Existing lesson survives duplicate-ID backup/);
    assert.doesNotMatch(visible, /First record with duplicate ID|Second record repeats duplicate ID/);
  } finally {
    await context.close();
  }
});


test('rejects an oversized backup before parsing or changing saved lessons', async () => {
  const { context, page } = await newPlannerPage();
  try {
    await createPlan(page, 'Existing lesson survives oversized backup');
    const before = await page.evaluate(key => localStorage.getItem(key), KEY);
    const dialogPromise = page.waitForEvent('dialog');
    await page.locator('#importFile').evaluate(input => {
      const oversized = new File(
        [new Uint8Array(5 * 1024 * 1024 + 1).fill(0x20)],
        'oversized-synthetic-backup.json',
        { type: 'application/json' }
      );
      const transfer = new DataTransfer();
      transfer.items.add(oversized);
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const dialog = await dialogPromise;
    assert.equal(dialog.type(), 'alert');
    assert.equal(dialog.message(),
      'Could not import this backup. Check that it is a valid SEM lesson-plan backup. Your existing saved plans were not changed.');
    await dialog.accept();

    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), before,
      'an oversized file must be rejected without modifying saved lesson data');
    assert.match(await page.locator('#savedList').innerText(), /Existing lesson survives oversized backup/);
  } finally {
    await context.close();
  }
});
