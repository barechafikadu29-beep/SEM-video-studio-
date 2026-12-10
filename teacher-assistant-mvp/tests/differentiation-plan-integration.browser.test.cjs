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


test('rejects invalid objective-alignment backup imports without changing existing saved plans', async () => {
  const { context, page } = await newPlannerPage();
  try {
    await createPlan(page, 'Keep objective alignment lesson');
    const before = await page.evaluate(key => localStorage.getItem(key), KEY);
    const invalidBackup = [{
      title: 'Invalid objective alignment lesson',
      objectives: 'A valid lesson objective',
      duration: '40',
      status: 'Draft',
      objectiveAlignment: {
        version: 1,
        objectives: [{ id: 'objective-present', text: 'Compare two fractions.' }],
        activities: [{
          id: 'activity-dangling',
          title: 'Use fraction strips',
          objectiveIds: ['objective-does-not-exist']
        }],
        assessments: [],
        notAssessed: [],
        reviewNotes: ''
      }
    }];

    const dialogPromise = page.waitForEvent('dialog');
    await page.locator('#importFile').setInputFiles({
      name: 'invalid-objective-alignment-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(invalidBackup))
    });
    const dialog = await dialogPromise;
    assert.equal(dialog.type(), 'alert');
    assert.match(dialog.message(), /Invalid objective alignment/);
    assert.match(dialog.message(), /unknown objective/);
    await dialog.accept();

    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), before,
      'invalid objective alignment must not alter the exact saved browser data');
    assert.match(await page.locator('#savedList').innerText(), /Keep objective alignment lesson/);
    assert.doesNotMatch(await page.locator('#savedList').innerText(), /Invalid objective alignment lesson/);
  } finally {
    await context.close();
  }
});


test('preserves objective, activity, assessment and intentional-gap IDs through backup, reload and re-save', async () => {
  const source = await newPlannerPage();
  const imported = await newPlannerPage();
  let backupPath;
  try {
    await source.page.locator('#title').fill('Complete objective alignment backup lesson');
    await source.page.locator('#objectives').fill('A lesson with explicit objective alignment.');
    await source.page.locator('#alignmentObjectives').fill([
      'Compare two fractions using visual models.',
      'Explain the comparison using mathematical language.'
    ].join('\n'));
    await source.page.locator('#alignmentActivities').fill([
      'Build fraction strips | 1',
      'Explain the comparison to a partner | 2'
    ].join('\n'));
    await source.page.locator('#alignmentAssessments').fill(
      'Fraction strip demonstration | practical demonstration | 1'
    );
    await source.page.locator('#alignmentNotAssessed').fill(
      '2 | Introduced in this lesson; evidence will be gathered in the next lesson.'
    );
    await source.page.locator('#alignmentNotes').fill(
      'Teacher review: check that learners can explain the model before moving on.'
    );
    await source.page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();

    const original = await source.page.evaluate(key => JSON.parse(localStorage.getItem(key))[0], KEY);
    const alignment = original.objectiveAlignment;
    assert.equal(alignment.objectives.length, 2);
    assert.equal(alignment.activities.length, 2);
    assert.equal(alignment.assessments.length, 1);
    assert.equal(alignment.notAssessed.length, 1);
    const expected = {
      objectiveIds: alignment.objectives.map(item => item.id),
      activityIds: alignment.activities.map(item => item.id),
      activityLinks: alignment.activities.map(item => item.objectiveIds),
      assessmentIds: alignment.assessments.map(item => item.id),
      assessmentLinks: alignment.assessments.map(item => item.objectiveIds),
      notAssessed: alignment.notAssessed,
      reviewNotes: alignment.reviewNotes
    };
    assert.ok(expected.objectiveIds.every(Boolean));
    assert.ok(expected.activityIds.every(Boolean));
    assert.ok(expected.assessmentIds.every(Boolean));

    await source.page.reload();
    await source.page.locator('#savedList button[data-action="open"]').first().click();
    await source.page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();

    const resaved = await source.page.evaluate(key => JSON.parse(localStorage.getItem(key))[0], KEY);
    assert.deepEqual(resaved.objectiveAlignment.objectives.map(item => item.id), expected.objectiveIds);
    assert.deepEqual(resaved.objectiveAlignment.activities.map(item => item.id), expected.activityIds);
    assert.deepEqual(resaved.objectiveAlignment.activities.map(item => item.objectiveIds), expected.activityLinks);
    assert.deepEqual(resaved.objectiveAlignment.assessments.map(item => item.id), expected.assessmentIds);
    assert.deepEqual(resaved.objectiveAlignment.assessments.map(item => item.objectiveIds), expected.assessmentLinks);
    assert.deepEqual(resaved.objectiveAlignment.notAssessed, expected.notAssessed);
    assert.equal(resaved.objectiveAlignment.reviewNotes, expected.reviewNotes);

    const downloadPromise = source.page.waitForEvent('download');
    await source.page.getByRole('button', { name: 'Export backup' }).click();
    const download = await downloadPromise;
    backupPath = await download.path();
    assert.ok(backupPath, 'valid backup export should produce a file');
    const exported = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
    assert.deepEqual(exported[0].objectiveAlignment, resaved.objectiveAlignment,
      'backup JSON must contain the complete validated objective-alignment structure');

    const importDialog = imported.page.waitForEvent('dialog');
    await imported.page.locator('#importFile').setInputFiles(backupPath);
    await (await importDialog).accept();
    await imported.page.locator('#savedList button[data-action="open"]').first().waitFor();

    const restored = await imported.page.evaluate(key => JSON.parse(localStorage.getItem(key))[0], KEY);
    assert.deepEqual(restored.objectiveAlignment.objectives.map(item => item.id), expected.objectiveIds);
    assert.deepEqual(restored.objectiveAlignment.activities.map(item => item.id), expected.activityIds);
    assert.deepEqual(restored.objectiveAlignment.activities.map(item => item.objectiveIds), expected.activityLinks);
    assert.deepEqual(restored.objectiveAlignment.assessments.map(item => item.id), expected.assessmentIds);
    assert.deepEqual(restored.objectiveAlignment.assessments.map(item => item.objectiveIds), expected.assessmentLinks);
    assert.deepEqual(restored.objectiveAlignment.notAssessed, expected.notAssessed);
    assert.equal(restored.objectiveAlignment.reviewNotes, expected.reviewNotes);

    await imported.page.reload();
    await imported.page.locator('#savedList button[data-action="open"]').first().click();
    await imported.page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();
    const importedResaved = await imported.page.evaluate(key => JSON.parse(localStorage.getItem(key))[0], KEY);
    assert.deepEqual(importedResaved.objectiveAlignment, restored.objectiveAlignment,
      'imported objective alignment must remain unchanged after reload and re-save');
  } finally {
    await source.context.close();
    await imported.context.close();
    if (backupPath && fs.existsSync(backupPath)) fs.unlinkSync(backupPath);
  }
});

test('rejects an invalid objective reference while preserving the exact saved lesson during edit', async () => {
  const { context, page } = await newPlannerPage();
  try {
    await createPlan(page, 'Saved lesson must survive invalid objective edit');
    const before = await page.evaluate(key => localStorage.getItem(key), KEY);
    const original = JSON.parse(before)[0];

    await page.locator('#savedList button[data-action="open"]').first().click();
    await page.locator('#alignmentActivities').fill('Unlinked activity | 2');

    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();

    assert.match(await page.locator('#alignmentError').innerText(),
      /Objective reference 2 is not in the objective list/);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), before,
      'a rejected edit must preserve the exact previously saved browser data');
    assert.equal(await page.locator('#savedList').innerText().then(text => text.includes(original.title)), true,
      'the original saved lesson remains visible after validation rejects the edit');
    assert.equal(await page.locator('#alignmentActivities').inputValue(), 'Unlinked activity | 2',
      'the teacher’s invalid in-progress edit remains available for correction');
  } finally {
    await context.close();
  }
});


test('keeps objective-alignment controls keyboard reachable with explicit accessible labels', async () => {
  const { context, page } = await newPlannerPage();
  try {
    const controls = [
      ['alignmentObjectives', 'Objective alignment (optional)'],
      ['alignmentActivities', 'Activities linked to objectives (optional)'],
      ['alignmentAssessments', 'Assessment evidence linked to objectives (optional)'],
      ['alignmentNotAssessed', 'Objectives intentionally not assessed (optional)'],
      ['differentiationVariants', 'Teacher-designed lesson variants (optional)'],
      ['alignmentNotes', 'Alignment review notes (optional)']
    ];

    for (const [id, accessibleName] of controls) {
      const textbox = page.getByRole('textbox', { name: accessibleName, exact: true });
      assert.equal(await textbox.count(), 1, accessibleName + ' must be exposed as one labelled textbox');
      await textbox.waitFor({ state: 'visible' });
    }

    await page.locator('#alignmentObjectives').focus();
    for (const [expectedId] of controls.slice(1)) {
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement?.id), expectedId,
        'Tab from the previous alignment field should reach ' + expectedId);
    }
  } finally {
    await context.close();
  }
});


test('preserves Afaan Oromoo, Amharic and Tigrigna objective-alignment text through backup round-trip', async () => {
  const source = await newPlannerPage();
  const imported = await newPlannerPage();
  let backupPath;
  const objectives = [
    'Afaan Oromoo: Barattoonni walbira qabanii ibsu.',
    'አማርኛ፡ ተማሪዎች ሁለት ክፍሎችን ያወዳድራሉ።',
    'ትግርኛ፡ ተማሃሮ ክልተ ክፋላት የወዳድሩ።'
  ];
  const activities = [
    'Afaan Oromoo: Shaakala garee | 1',
    'አማርኛ፡ የቡድን ልምምድ | 2',
    'ትግርኛ፡ ናይ ጉጅለ ልምምድ | 3'
  ];
  const assessments = [
    'Afaan Oromoo: Ibsa afaaniin | ragaa afaanii | 1',
    'አማርኛ፡ የቃል ማብራሪያ | የቃል ማስረጃ | 2',
    'ትግርኛ፡ ናይ ኣፍ መብርሂ | ናይ ኣፍ መርትዖ | 3'
  ];
  const variants = [
    'Afaan Oromoo: Deeggarsa dabalataa | Fakkeenya waliin hojjechuu | 1 | Yeroo dabalataa',
    'አማርኛ፡ ተጨማሪ ድጋፍ | ከምሳሌ ጋር መስራት | 2 | ተጨማሪ ጊዜ',
    'ትግርኛ፡ ተወሳኺ ደገፍ | ምስ ኣብነት ምስራሕ | 3 | ተወሳኺ ግዜ'
  ];
  try {
    await source.page.locator('#title').fill('Multilingual objective alignment lesson');
    await source.page.locator('#objectives').fill(objectives.join('\\n'));
    await source.page.locator('#alignmentObjectives').fill(objectives.join('\\n'));
    await source.page.locator('#alignmentActivities').fill(activities.join('\\n'));
    await source.page.locator('#alignmentAssessments').fill(assessments.join('\\n'));
    await source.page.locator('#differentiationVariants').fill(variants.join('\\n'));
    await source.page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();

    const saved = await source.page.evaluate(key => JSON.parse(localStorage.getItem(key))[0], KEY);
    assert.deepEqual(saved.objectiveAlignment.objectives.map(item => item.text), objectives);
    assert.deepEqual(saved.objectiveAlignment.activities.map(item => item.title), activities.map(line => line.split(' | ')[0]));
    assert.deepEqual(saved.objectiveAlignment.assessments.map(item => item.title), assessments.map(line => line.split(' | ')[0]));
    assert.equal(saved.differentiation.variants.length, 3);

    await source.page.reload();
    await source.page.locator('#savedList button[data-action="open"]').first().click();
    assert.equal(await source.page.locator('#alignmentObjectives').inputValue(), objectives.join('\\n'));
    assert.equal(await source.page.locator('#alignmentActivities').inputValue(), activities.join('\\n'));
    assert.equal(await source.page.locator('#alignmentAssessments').inputValue(), assessments.join('\\n'));
    assert.equal(await source.page.locator('#differentiationVariants').inputValue(), variants.join('\\n'));

    const downloadPromise = source.page.waitForEvent('download');
    await source.page.getByRole('button', { name: 'Export backup' }).click();
    backupPath = await (await downloadPromise).path();
    assert.ok(backupPath);

    const importDialog = imported.page.waitForEvent('dialog');
    await imported.page.locator('#importFile').setInputFiles(backupPath);
    await (await importDialog).accept();
    await imported.page.locator('#savedList button[data-action="open"]').first().waitFor();
    const restored = await imported.page.evaluate(key => JSON.parse(localStorage.getItem(key))[0], KEY);
    assert.deepEqual(restored.objectiveAlignment.objectives.map(item => item.text), objectives);
    assert.deepEqual(restored.objectiveAlignment.activities.map(item => item.title), activities.map(line => line.split(' | ')[0]));
    assert.deepEqual(restored.objectiveAlignment.assessments.map(item => item.title), assessments.map(line => line.split(' | ')[0]));
    assert.deepEqual(restored.differentiation.variants.map(item => item.label), variants.map(line => line.split(' | ')[0]));

    await imported.page.reload();
    await imported.page.locator('#savedList button[data-action="open"]').first().click();
    await imported.page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();
    const resaved = await imported.page.evaluate(key => JSON.parse(localStorage.getItem(key))[0], KEY);
    assert.deepEqual(resaved.objectiveAlignment.objectives.map(item => item.text), objectives);
    assert.deepEqual(resaved.objectiveAlignment.activities.map(item => item.title), activities.map(line => line.split(' | ')[0]));
    assert.deepEqual(resaved.objectiveAlignment.assessments.map(item => item.title), assessments.map(line => line.split(' | ')[0]));
    assert.deepEqual(resaved.differentiation.variants.map(item => item.label), variants.map(line => line.split(' | ')[0]));
  } finally {
    await source.context.close();
    await imported.context.close();
    if (backupPath && fs.existsSync(backupPath)) fs.unlinkSync(backupPath);
  }
});
