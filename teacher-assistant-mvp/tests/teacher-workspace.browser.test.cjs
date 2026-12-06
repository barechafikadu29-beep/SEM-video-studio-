'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const root = path.join(__dirname, '..');
const plannerHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const templateHtml = fs.readFileSync(path.join(root, 'template-builder.html'), 'utf8');
const materialHtml = fs.readFileSync(path.join(root, 'material-workspace.html'), 'utf8');

async function withBrowser(run) {
  const server = http.createServer((req, res) => {
    if (req.url === '/planner' || req.url === '/planner/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(plannerHtml);
      return;
    }
    if (req.url === '/template' || req.url === '/template/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(templateHtml);
      return;
    }
    if (req.url === '/materials' || req.url === '/materials/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(materialHtml);
      return;
    }
    res.writeHead(404).end('Not found');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ headless: true });
  try {
    await run(browser, 'http://127.0.0.1:' + server.address().port);
  } finally {
    await browser.close();
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

test('lesson planner creates, reloads, edits and deletes a plan without losing local data', async () => {
  await withBrowser(async (browser, origin) => {
    const page = await browser.newPage();
    page.on('dialog', dialog => dialog.accept());
    await page.goto(origin + '/planner');
    await page.locator('#title').fill('Understanding fractions');
    await page.locator('#language').selectOption('Afaan Oromoo');
    await page.locator('#grade').fill('Grade 5');
    await page.locator('#subject').fill('Mathematics');
    await page.locator('#objectives').fill('Represent simple fractions using visual models.');
    await page.locator('#status').selectOption('Ready for review');
    await page.getByRole('button', { name: 'Save lesson plan' }).click();

    let saved = await page.evaluate(() => JSON.parse(localStorage.getItem('sem_teacher_plans_mvp_v1')));
    assert.equal(saved.length, 1);
    assert.equal(saved[0].title, 'Understanding fractions');
    assert.equal(saved[0].language, 'Afaan Oromoo');
    assert.equal(saved[0].status, 'Ready for review');
    assert.equal(await page.locator('#count').textContent(), '1 saved');

    await page.reload();
    await page.locator('#savedList button[data-action="open"]').click();
    assert.equal(await page.locator('#title').inputValue(), 'Understanding fractions');
    await page.locator('#title').fill('Fractions with local objects');
    await page.getByRole('button', { name: 'Save lesson plan' }).click();
    saved = await page.evaluate(() => JSON.parse(localStorage.getItem('sem_teacher_plans_mvp_v1')));
    assert.equal(saved.length, 1, 'editing must update the existing plan rather than duplicate it');
    assert.equal(saved[0].title, 'Fractions with local objects');

    await page.locator('#savedList button[data-action="delete"]').click();
    saved = await page.evaluate(() => JSON.parse(localStorage.getItem('sem_teacher_plans_mvp_v1')));
    assert.equal(saved.length, 0);
    assert.equal(await page.locator('#count').textContent(), '0 saved');
  });
});

test('lesson planner rejects malformed backups without mutating saved plans and merges a valid backup only after confirmation', async () => {
  await withBrowser(async (browser, origin) => {
    const page = await browser.newPage();
    await page.goto(origin + '/planner');
    await page.locator('#title').fill('Existing teacher plan');
    await page.locator('#objectives').fill('Keep this plan unchanged when an invalid backup is selected.');
    await page.getByRole('button', { name: 'Save lesson plan' }).click();

    const before = await page.evaluate(() => localStorage.getItem('sem_teacher_plans_mvp_v1'));
    const malformedDialogPromise = page.waitForEvent('dialog');
    await page.locator('#importFile').setInputFiles({
      name: 'malformed-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ not: 'an array' }))
    });
    const malformedDialog = await malformedDialogPromise;
    assert.equal(malformedDialog.type(), 'alert');
    assert.match(malformedDialog.message(), /Invalid lesson-plan backup/);
    await malformedDialog.accept();
    await page.waitForFunction(() => document.querySelector('#importFile').value === '');
    assert.equal(await page.evaluate(() => localStorage.getItem('sem_teacher_plans_mvp_v1')), before);

    const confirmDialogPromise = page.waitForEvent('dialog');
    await page.locator('#importFile').setInputFiles({
      name: 'valid-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify([{
        id: 'imported-plan-1',
        title: 'Imported teacher plan',
        language: 'Afaan Oromoo',
        grade: 'Grade 4',
        subject: 'Science',
        status: 'Draft'
      }]))
    });
    const confirmDialog = await confirmDialogPromise;
    assert.equal(confirmDialog.type(), 'confirm');
    assert.match(confirmDialog.message(), /Merge imported plans/);
    await confirmDialog.accept();
    await page.waitForFunction(() => {
      const saved = JSON.parse(localStorage.getItem('sem_teacher_plans_mvp_v1') || '[]');
      return saved.length === 2 && saved.some(p => p.title === 'Imported teacher plan');
    });
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('sem_teacher_plans_mvp_v1')));
    assert.equal(saved.some(p => p.title === 'Existing teacher plan'), true);
    assert.equal(saved.some(p => p.title === 'Imported teacher plan'), true);
  });
});

test('lesson planner renders teacher-entered titles as text, not executable markup', async () => {
  await withBrowser(async (browser, origin) => {
    const page = await browser.newPage();
    await page.goto(origin + '/planner');
    await page.locator('#title').fill('<img src=x onerror="window.__semInjected=1">');
    await page.locator('#objectives').fill('Explain why the title is displayed as text.');
    await page.getByRole('button', { name: 'Save lesson plan' }).click();

    assert.equal(await page.locator('#savedList img').count(), 0);
    assert.equal(await page.evaluate(() => window.__semInjected || 0), 0);
    assert.match(await page.locator('#savedList').innerText(), /<img src=x onerror=/);
  });
});

test('teacher template builder confirms a teacher-defined format, saves a plan and restores it after reload', async () => {
  await withBrowser(async (browser, origin) => {
    const page = await browser.newPage();
    await page.goto(origin + '/template');
    await page.locator('#permission').check();
    await page.locator('#sampleBtn').click();
    await page.locator('#reviewCard').waitFor({ state: 'visible' });
    await page.locator('#detectedTitle').fill('My school lesson format');
    await page.locator('#confirmBtn').click();
    await page.locator('#builderCard').waitFor({ state: 'visible' });

    for (let i = 0; i < 5; i++) {
      await page.locator('#answer-' + i).fill('Teacher-approved sample content ' + i);
    }
    await page.locator('#savePlanBtn').click();
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('sem_template_builder_plans_v1')));
    assert.equal(saved.length, 1);
    assert.equal(saved[0].templateName, 'My school lesson format');
    assert.equal(saved[0].fields.length, 11);
    assert.equal(saved[0].values.f1, 'Teacher-approved sample content 0');

    await page.reload();
    await page.locator('#builderCard').waitFor({ state: 'visible' });
    assert.match(await page.locator('#confirmedSummary').textContent(), /restored saved template/);
    await page.locator('#savedPlans button').click();
    await page.locator('#builderCard').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#answer-0').inputValue(), 'Teacher-approved sample content 0');
    assert.match(await page.locator('#planStatus').textContent(), /Saved plan opened/);
  });
});


test('lesson planner exposes save feedback to assistive technology and visible keyboard focus', async () => {
  await withBrowser(async (browser, origin) => {
    const page = await browser.newPage();
    await page.goto(origin + '/planner');
    assert.equal(await page.locator('#count').getAttribute('aria-live'), 'polite');
    assert.equal(await page.locator('#savedList').getAttribute('aria-live'), 'polite');
    assert.equal(await page.locator('#savedList').getAttribute('role'), 'region');
    assert.equal(await page.locator('#savedList').getAttribute('aria-label'), 'Saved lesson plans');

    await page.keyboard.press('Tab');
    const firstControl = page.locator(':focus');
    assert.equal(await firstControl.evaluate(el => el.matches(':focus-visible')), true);
    assert.notEqual(await firstControl.evaluate(el => getComputedStyle(el).outlineStyle), 'none');
  });
});


test('complete lesson-cycle fields persist when a teacher reopens a saved plan', async () => {
  await withBrowser(async (browser, origin) => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(origin + '/planner');
    const values = {
      title: 'Inclusive Grade 5 Science',
      grade: 'Grade 5',
      subject: 'Science',
      topic: 'States of matter',
      context: 'Mixed readiness; limited classroom materials',
      objectives: 'Learners classify solids, liquids and gases',
      prior: 'Learners know examples of solids; some confuse gas with air only',
      materials: 'Water, stones, transparent containers and drawings',
      approach: 'Teacher-selected demonstration and peer discussion',
      activities: 'Observe, predict, discuss, classify and explain',
      differentiate: 'Use picture cards and peer support; offer extension explanations',
      assessment: 'Ask learners to classify a new example and explain why',
      reflection: 'Record which misconception remained after the activity'
    };
    for (const [id, value] of Object.entries(values)) {
      await page.locator('#' + id).fill(value);
    }
    await page.getByRole('button', { name: 'Save lesson plan' }).click();
    await page.getByRole('button', { name: 'Open' }).click();
    for (const [id, value] of Object.entries(values)) {
      assert.equal(await page.locator('#' + id).inputValue().catch(async () => page.locator('#' + id).inputValue()), value);
    }
    await page.reload();
    await page.getByRole('button', { name: 'Open' }).click();
    for (const [id, value] of Object.entries(values)) {
      assert.equal(await page.locator('#' + id).inputValue(), value);
    }
    assert.equal(await page.locator('body').evaluate(el => el.scrollWidth <= window.innerWidth), true);
  });
});


test('lesson planner produces a clean A4 print layout without controls or side panel', async () => {
  await withBrowser(async (browser, origin) => {
    const page = await browser.newPage();
    await page.goto(origin + '/planner');
    await page.locator('#title').fill('Print-ready Grade 5 lesson');
    await page.locator('#objectives').fill('Learners explain the water cycle.');
    await page.emulateMedia({ media: 'print' });

    const printState = await page.evaluate(() => ({
      bodyBackground: getComputedStyle(document.body).backgroundColor,
      bodyColor: getComputedStyle(document.body).color,
      sideDisplay: getComputedStyle(document.querySelector('.side')).display,
      actionDisplay: getComputedStyle(document.querySelector('.top .actions')).display,
      layoutDisplay: getComputedStyle(document.querySelector('.layout')).display,
      fieldBreak: getComputedStyle(document.querySelector('.field')).breakInside,
      inputBackground: getComputedStyle(document.querySelector('#title')).backgroundColor,
      inputColor: getComputedStyle(document.querySelector('#title')).color
    }));

    assert.equal(printState.bodyBackground, 'rgb(255, 255, 255)');
    assert.equal(printState.bodyColor, 'rgb(17, 17, 17)');
    assert.equal(printState.sideDisplay, 'none');
    assert.equal(printState.actionDisplay, 'none');
    assert.equal(printState.layoutDisplay, 'block');
    assert.equal(printState.fieldBreak, 'avoid');
    assert.equal(printState.inputBackground, 'rgba(0, 0, 0, 0)');
    assert.equal(printState.inputColor, 'rgb(17, 17, 17)');
  });
});


test('teacher can duplicate a lesson plan without changing the original', async () => {
  await withBrowser(async (browser, origin) => {
    const page = await browser.newPage();
    await page.goto(origin + '/planner');
    await page.locator('#title').fill('Original Grade 6 lesson');
    await page.locator('#grade').fill('Grade 6');
    await page.locator('#subject').fill('Science');
    await page.locator('#objectives').fill('Explain a scientific concept with evidence.');
    await page.locator('#activities').fill('Observe, discuss and explain.');
    await page.getByRole('button', { name: 'Save lesson plan' }).click();

    const original = await page.evaluate(() => JSON.parse(localStorage.getItem('sem_teacher_plans_mvp_v1'))[0]);
    await page.locator('#savedList button[data-action="duplicate"]').click();
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('sem_teacher_plans_mvp_v1')));
    assert.equal(saved.length, 2);
    const duplicate = saved[0];
    const preserved = saved.find(plan => plan.id === original.id);
    assert.notEqual(duplicate.id, original.id);
    assert.equal(duplicate.title, 'Copy of Original Grade 6 lesson');
    assert.equal(duplicate.status, 'Draft');
    assert.equal(duplicate.objectives, original.objectives);
    assert.equal(duplicate.activities, original.activities);
    assert.deepEqual(preserved, original);
    assert.equal(await page.locator('#title').inputValue(), duplicate.title);

    await page.locator('#title').fill('Adapted Grade 6 lesson');
    await page.getByRole('button', { name: 'Save lesson plan' }).click();
    const afterEdit = await page.evaluate(() => JSON.parse(localStorage.getItem('sem_teacher_plans_mvp_v1')));
    assert.equal(afterEdit.find(plan => plan.id === original.id).title, original.title);
    assert.equal(afterEdit.find(plan => plan.id === duplicate.id).title, 'Adapted Grade 6 lesson');
  });
});


test('lesson planner preserves Afaan Oromoo and Ethiopic-script lesson content through save, reload and print', async () => {
  await withBrowser(async (browser, origin) => {
    const page = await browser.newPage();
    await page.goto(origin + '/planner');
    const title = 'Marsaa bishaanii • የውሃ ዑደት • ዑደት ማይ';
    const objectives = 'Barattoonni marsaa bishaanii ibsu. ተማሪዎች የውሃ ዑደትን ያብራራሉ። ተማሃሮ ዑደት ማይ ይገልጹ።';
    await page.locator('#title').fill(title);
    await page.locator('#language').selectOption('Other / multilingual');
    await page.locator('#objectives').fill(objectives);
    await page.getByRole('button', { name: 'Save lesson plan' }).click();

    let saved = await page.evaluate(() => JSON.parse(localStorage.getItem('sem_teacher_plans_mvp_v1')));
    assert.equal(saved[0].title, title);
    assert.equal(saved[0].objectives, objectives);
    assert.match(saved[0].objectives, /ተማሪዎች/);
    assert.match(saved[0].objectives, /ተማሃሮ/);

    await page.reload();
    await page.getByRole('button', { name: 'Open' }).click();
    assert.equal(await page.locator('#title').inputValue(), title);
    assert.equal(await page.locator('#objectives').inputValue(), objectives);
    await page.emulateMedia({ media: 'print' });
    const printText = await page.locator('#objectives').inputValue();
    assert.equal(printText, objectives);
  });
});


test('teacher can explicitly mark a lesson as mixed-language without implying automatic translation', async () => {
  await withBrowser(async (browser, origin) => {
    const page = await browser.newPage();
    await page.goto(origin + '/planner');
    const language = page.locator('#language');
    assert.equal(await page.getByLabel('Lesson content language(s)').count(), 1);
    assert.equal(await language.locator('option').allTextContents().then(items => items.includes('Multiple languages / mixed')), true);
    assert.match(await page.locator('.field:has(#language) small').innerText(), /does not translate content/i);

    await page.locator('#title').fill('Afaan Oromoo and Amharic science lesson');
    await language.selectOption('Multiple languages / mixed');
    await page.locator('#objectives').fill('Barattoonni bishaan ibsu. ተማሪዎች ውሃን ያብራራሉ።');
    await page.getByRole('button', { name: 'Save lesson plan' }).click();

    let saved = await page.evaluate(() => JSON.parse(localStorage.getItem('sem_teacher_plans_mvp_v1')));
    assert.equal(saved[0].language, 'Multiple languages / mixed');
    assert.match(saved[0].objectives, /Barattoonni/);
    assert.match(saved[0].objectives, /ተማሪዎች/);

    await page.reload();
    await page.getByRole('button', { name: 'Open' }).click();
    assert.equal(await language.inputValue(), 'Multiple languages / mixed');
    assert.equal(await page.locator('#objectives').inputValue(), 'Barattoonni bishaan ibsu. ተማሪዎች ውሃን ያብራራሉ።');
  });
});


test('source material language is stored separately from lesson content language', async () => {
  await withBrowser(async (browser, origin) => {
    const page = await browser.newPage();
    await page.goto(origin + '/planner');
    await page.locator('#title').fill('Multilingual source-based lesson');
    await page.locator('#language').selectOption('Afaan Oromoo');
    await page.locator('#sourceLanguage').selectOption('Amharic');
    await page.locator('#objectives').fill('Barattoonni yaada ijoo ibsu.');
    await page.getByRole('button', { name: 'Save lesson plan' }).click();

    let saved = await page.evaluate(() => JSON.parse(localStorage.getItem('sem_teacher_plans_mvp_v1')));
    assert.equal(saved[0].language, 'Afaan Oromoo');
    assert.equal(saved[0].sourceLanguage, 'Amharic');

    await page.reload();
    await page.getByRole('button', { name: 'Open' }).click();
    assert.equal(await page.locator('#language').inputValue(), 'Afaan Oromoo');
    assert.equal(await page.locator('#sourceLanguage').inputValue(), 'Amharic');
  });
});

test('older saved lesson plans without source language remain editable', async () => {
  await withBrowser(async (browser, origin) => {
    const page = await browser.newPage();
    await page.goto(origin + '/planner');
    await page.evaluate(() => localStorage.setItem('sem_teacher_plans_mvp_v1', JSON.stringify([{
      id: 'legacy-plan', title: 'Older lesson', language: 'English', grade: 'Grade 3',
      subject: 'Science', objectives: 'Describe a plant.', duration: '40', status: 'Draft'
    }])));
    await page.reload();
    await page.getByRole('button', { name: 'Open' }).click();
    assert.equal(await page.locator('#title').inputValue(), 'Older lesson');
    assert.equal(await page.locator('#sourceLanguage').inputValue(), '');
    await page.locator('#sourceLanguage').selectOption('Afaan Oromoo');
    await page.getByRole('button', { name: 'Save lesson plan' }).click();
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('sem_teacher_plans_mvp_v1')));
    assert.equal(saved[0].sourceLanguage, 'Afaan Oromoo');
    assert.equal(saved[0].title, 'Older lesson');
  });
});


test('material workspace preserves the original multilingual source separately from editable lesson outputs across reload', async () => {
  await withBrowser(async (browser, origin) => {
    const page = await browser.newPage();
    page.on('dialog', dialog => dialog.accept());
    await page.goto(origin + '/materials');
    await page.locator('#sourceTitle').fill('Science: water cycle');
    await page.locator('#sourceLanguage').selectOption('Afaan Oromoo');
    await page.locator('#lessonLanguage').selectOption('Multiple languages / mixed');
    await page.locator('#grade').fill('Grade 5');
    await page.locator('#subject').fill('Science');
    await page.locator('#sourceText').fill('Bishaan marsaa uumamaa keessa socho’a. ውሃ በተፈጥሮ ዑደት ውስጥ ይንቀሳቀሳል.');
    await page.locator('#permission').check();
    await page.locator('#createBtn').click();

    const original = 'Bishaan marsaa uumamaa keessa socho’a. ውሃ በተፈጥሮ ዑደት ውስጥ ይንቀሳቀሳል.';
    await page.locator('#objectives').fill('Explain the stages of the water cycle.');
    await page.locator('#mediaBrief').fill('Draw a labelled water-cycle diagram.');
    await page.locator('#saveBtn').click();

    let stored = await page.evaluate(() => JSON.parse(localStorage.getItem('sem_material_packages_v1')));
    assert.equal(stored.length, 1);
    assert.equal(stored[0].source.sourceText, original);
    assert.equal(stored[0].source.sourceLanguage, 'Afaan Oromoo');
    assert.equal(stored[0].source.lessonLanguage, 'Multiple languages / mixed');
    assert.equal(stored[0].outputs.objectives, 'Explain the stages of the water cycle.');

    await page.reload();
    await page.locator('#savedList').getByRole('button', { name: 'Open' }).click();
    assert.equal(await page.locator('#sourcePreview').textContent(), original);
    assert.equal(await page.locator('#objectives').inputValue(), 'Explain the stages of the water cycle.');
    assert.equal(await page.locator('#mediaBrief').inputValue(), 'Draw a labelled water-cycle diagram.');
  });
});

test('material workspace requires source permission and safely renders hostile source titles as text', async () => {
  await withBrowser(async (browser, origin) => {
    const page = await browser.newPage();
    await page.goto(origin + '/materials');
    await page.locator('#sourceTitle').fill('<img src=x onerror="window.__semSourceInjected=1">');
    await page.locator('#sourceText').fill('A teacher-authored source passage.');
    let permissionMessage = '';
    page.once('dialog', async dialog => {
      permissionMessage = dialog.message();
      await dialog.accept();
    });
    await page.locator('#createBtn').click();
    assert.match(permissionMessage, /authorized to use/);
    assert.equal(await page.evaluate(() => window.__semSourceInjected || 0), 0);

    await page.locator('#permission').check();
    await page.locator('#createBtn').click();
    assert.equal(await page.locator('#savedList img').count(), 0);
    assert.match(await page.locator('#savedList').innerText(), /<img src=x onerror=/);
    assert.equal(await page.evaluate(() => window.__semSourceInjected || 0), 0);
  });
});


test('material backup import validates and restores multilingual packages without changing source text', async () => {
  await withBrowser(async (browser, origin) => {
    const page = await browser.newPage();
    page.on('dialog', dialog => dialog.accept());
    await page.goto(origin + '/materials');
    const backup = { format: 'sem-material-packages', version: 1, packages: [{
      id: 'backup-package-1', createdAt: '2026-12-06T10:00:00.000Z', updatedAt: '2026-12-06T10:10:00.000Z', reviewStatus: 'Draft',
      source: { title: 'Afaan Oromoo source', sourceType: 'Teacher-written notes', sourceLanguage: 'Afaan Oromoo', lessonLanguage: 'Multiple languages / mixed', grade: 'Grade 4', subject: 'Science', topic: 'Water', duration: 40, sourceText: 'Bishaan marsaa qaba. ውሃ ዑደት አለው።' },
      outputs: { keyIdeas: '', objectives: 'Explain the water cycle.', vocabulary: '', lessonFlow: '', differentiation: '', assessment: '', mediaBrief: 'Create a labelled visual.', reflection: '' }
    }] };
    await page.evaluate(() => localStorage.setItem('sem_material_packages_v1', JSON.stringify([])));
    await page.locator('#importFile').setInputFiles({ name: 'sem-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('sem_material_packages_v1')));
    assert.equal(stored.length, 1);
    assert.equal(stored[0].source.sourceText, 'Bishaan marsaa qaba. ውሃ ዑደት አለው።');
    assert.equal(stored[0].source.sourceLanguage, 'Afaan Oromoo');
    assert.equal(stored[0].source.lessonLanguage, 'Multiple languages / mixed');
    assert.equal(stored[0].outputs.objectives, 'Explain the water cycle.');
    assert.match(await page.locator('#savedList').innerText(), /Afaan Oromoo source/);
  });
});

test('invalid material backup is rejected and leaves existing packages unchanged', async () => {
  await withBrowser(async (browser, origin) => {
    const page = await browser.newPage();
    await page.goto(origin + '/materials');
    await page.evaluate(() => localStorage.setItem('sem_material_packages_v1', JSON.stringify([{ id: 'keep-me', source: { title: 'Existing safe package', sourceText: 'Keep this.' }, outputs: {} }])));
    const invalid = { format: 'sem-material-packages', version: 1, packages: [{ id: 'duplicate', createdAt: '2026-12-06T10:00:00Z', updatedAt: '2026-12-06T10:00:00Z', reviewStatus: 'Draft', source: {}, outputs: {} }] };
    const invalidDialogPromise = page.waitForEvent('dialog');
    await page.locator('#importFile').setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(invalid)) });
    const invalidDialog = await invalidDialogPromise;
    const message = invalidDialog.message();
    await invalidDialog.accept();
    assert.match(message, /source has an unsupported structure/);
    const after = await page.evaluate(() => JSON.parse(localStorage.getItem('sem_material_packages_v1')));
    assert.equal(after[0].id, 'keep-me');
  });
});

test('cancelled material backup replacement preserves the current package list', async () => {
  await withBrowser(async (browser, origin) => {
    const page = await browser.newPage();
    await page.goto(origin + '/materials');
    const existing = [{ id: 'current-package', source: { title: 'Current', sourceText: 'Current source' }, outputs: {} }];
    await page.evaluate(value => localStorage.setItem('sem_material_packages_v1', JSON.stringify(value)), existing);
    const backup = { format: 'sem-material-packages', version: 1, packages: [] };
    page.once('dialog', async dialog => dialog.dismiss());
    await page.locator('#importFile').setInputFiles({ name: 'empty-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
    const after = await page.evaluate(() => JSON.parse(localStorage.getItem('sem_material_packages_v1')));
    assert.equal(after[0].id, 'current-package');
  });
});

test('material backup rejects prototype-pollution keys before confirmation', async () => {
  await withBrowser(async (browser, origin) => {
    const page = await browser.newPage();
    await page.goto(origin + '/materials');
    const malicious = '{"format":"sem-material-packages","version":1,"packages":[],"__proto__":{"polluted":true}}';
    const hostileDialogPromise = page.waitForEvent('dialog');
    await page.locator('#importFile').setInputFiles({ name: 'hostile.json', mimeType: 'application/json', buffer: Buffer.from(malicious) });
    const hostileDialog = await hostileDialogPromise;
    const message = hostileDialog.message();
    await hostileDialog.accept();
    assert.match(message, /prohibited object key/);
    assert.equal(await page.evaluate(() => ({}).polluted || false), false);
    assert.equal(await page.evaluate(() => localStorage.getItem('sem_material_packages_v1')), null);
  });
});

function validMaterialBackupPackage(id = 'valid-package') {
  return {
    id,
    createdAt: '2026-12-06T10:00:00.000Z',
    updatedAt: '2026-12-06T10:10:00.000Z',
    reviewStatus: 'Draft',
    source: {
      title: 'Teacher science notes',
      sourceType: 'Teacher-written notes',
      sourceLanguage: 'English',
      lessonLanguage: 'Afaan Oromoo',
      grade: 'Grade 5',
      subject: 'Science',
      topic: 'Water cycle',
      duration: 40,
      sourceText: 'Water moves through evaporation, condensation and precipitation.'
    },
    outputs: {
      keyIdeas: 'Water changes state.',
      objectives: 'Explain the water cycle.',
      vocabulary: '',
      lessonFlow: '',
      differentiation: '',
      assessment: '',
      mediaBrief: '',
      reflection: ''
    }
  };
}

test('material backup rejects files larger than 2 MB without replacing saved packages', async () => {
  await withBrowser(async (browser, origin) => {
    const page = await browser.newPage();
    await page.goto(origin + '/materials');
    await page.evaluate(() => localStorage.setItem('sem_material_packages_v1', JSON.stringify([
      { id: 'keep-after-large-file', source: { title: 'Existing', sourceText: 'Keep.' }, outputs: {} }
    ])));
    const alertPromise = page.waitForEvent('dialog');
    await page.evaluate(() => {
      const input = document.querySelector('#importFile');
      const oversized = new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'oversized.json', { type: 'application/json' });
      const transfer = new DataTransfer();
      transfer.items.add(oversized);
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const alert = await alertPromise;
    assert.match(alert.message(), /too large.*2 MB/i);
    await alert.accept();
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('sem_material_packages_v1')));
    assert.equal(saved[0].id, 'keep-after-large-file');
  });
});

test('material backup rejects duplicate package IDs before asking to replace saved data', async () => {
  await withBrowser(async (browser, origin) => {
    const page = await browser.newPage();
    await page.goto(origin + '/materials');
    const duplicate = validMaterialBackupPackage('duplicate-id');
    const backup = { format: 'sem-material-packages', version: 1, packages: [duplicate, { ...duplicate }] };
    const alertPromise = page.waitForEvent('dialog');
    await page.locator('#importFile').setInputFiles({
      name: 'duplicate-ids.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(backup))
    });
    const alert = await alertPromise;
    assert.match(alert.message(), /duplicate identifiers/i);
    await alert.accept();
    assert.equal(await page.evaluate(() => localStorage.getItem('sem_material_packages_v1')), null);
  });
});

test('material backup rejects malformed source metadata before changing local packages', async () => {
  await withBrowser(async (browser, origin) => {
    const page = await browser.newPage();
    await page.goto(origin + '/materials');
    await page.evaluate(() => localStorage.setItem('sem_material_packages_v1', JSON.stringify([
      { id: 'preserve-malformed', source: { title: 'Existing', sourceText: 'Keep.' }, outputs: {} }
    ])));
    const invalid = validMaterialBackupPackage('bad-source');
    invalid.source.title = 42;
    const backup = { format: 'sem-material-packages', version: 1, packages: [invalid] };
    const alertPromise = page.waitForEvent('dialog');
    await page.locator('#importFile').setInputFiles({
      name: 'malformed-source.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(backup))
    });
    const alert = await alertPromise;
    assert.match(alert.message(), /source field is invalid or too long: title/i);
    await alert.accept();
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('sem_material_packages_v1')));
    assert.equal(saved[0].id, 'preserve-malformed');
  });
});

test('material backup export can be imported again without losing source text or teacher outputs', async () => {
  await withBrowser(async (browser, origin) => {
    const page = await browser.newPage();
    page.on('dialog', dialog => dialog.accept());
    await page.goto(origin + '/materials');
    await page.locator('#sourceTitle').fill('Round-trip water lesson');
    await page.locator('#sourceLanguage').selectOption('Afaan Oromoo');
    await page.locator('#lessonLanguage').selectOption('English');
    await page.locator('#grade').fill('Grade 5');
    await page.locator('#subject').fill('Science');
    await page.locator('#sourceText').fill('Bishaan ni hurka; booda duumessa ta’a.');
    await page.locator('#permission').check();
    await page.locator('#createBtn').click();
    await page.locator('#objectives').fill('Explain evaporation and condensation.');
    await page.locator('#assessment').fill('Ask learners to describe the stages.');
    await page.locator('#saveBtn').click();

    const downloadPromise = page.waitForEvent('download');
    await page.locator('#exportBtn').click();
    const download = await downloadPromise;
    const backupBuffer = fs.readFileSync(await download.path());
    const exported = JSON.parse(backupBuffer.toString('utf8'));
    assert.equal(exported.format, 'sem-material-packages');
    assert.equal(exported.version, 1);
    assert.equal(exported.packages.length, 1);

    await page.evaluate(() => localStorage.setItem('sem_material_packages_v1', '[]'));
    await page.locator('#importFile').setInputFiles({
      name: 'round-trip.json',
      mimeType: 'application/json',
      buffer: backupBuffer
    });
    await page.waitForFunction(() => {
      const saved = JSON.parse(localStorage.getItem('sem_material_packages_v1') || '[]');
      return saved.length === 1 && saved[0].source?.sourceText === 'Bishaan ni hurka; booda duumessa ta’a.';
    });
    const restored = await page.evaluate(() => JSON.parse(localStorage.getItem('sem_material_packages_v1')));
    assert.equal(restored.length, 1);
    assert.equal(restored[0].source.sourceText, 'Bishaan ni hurka; booda duumessa ta’a.');
    assert.equal(restored[0].source.sourceLanguage, 'Afaan Oromoo');
    assert.equal(restored[0].source.lessonLanguage, 'English');
    assert.equal(restored[0].outputs.objectives, 'Explain evaporation and condensation.');
    assert.equal(restored[0].outputs.assessment, 'Ask learners to describe the stages.');
  });
});

test('a confirmed empty material backup intentionally clears the local package list', async () => {
  await withBrowser(async (browser, origin) => {
    const page = await browser.newPage();
    await page.addInitScript(() => localStorage.setItem('sem_material_packages_v1', JSON.stringify([
      { id: 'existing-before-empty-restore', createdAt: '2026-12-06T10:00:00.000Z', updatedAt: '2026-12-06T10:00:00.000Z', reviewStatus: 'Draft',
        source: { title: 'Existing', sourceType: 'Teacher-written notes', sourceLanguage: 'English', lessonLanguage: 'English', grade: '', subject: '', topic: '', duration: 40, sourceText: 'Keep until confirmed.' },
        outputs: { keyIdeas: '', objectives: '', vocabulary: '', lessonFlow: '', differentiation: '', assessment: '', mediaBrief: '', reflection: '' } }
    ])));
    await page.goto(origin + '/materials');
    const confirmPromise = page.waitForEvent('dialog');
    await page.locator('#importFile').setInputFiles({
      name: 'empty-sem-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ format: 'sem-material-packages', version: 1, packages: [] }))
    });
    const confirmation = await confirmPromise;
    assert.equal(confirmation.type(), 'confirm');
    assert.match(confirmation.message(), /Replace all 1 currently saved local package/);
    await confirmation.accept();
    await page.waitForFunction(() => localStorage.getItem('sem_material_packages_v1') === '[]');
    assert.equal(await page.locator('#count').textContent(), '0 saved');
  });
});



test('material backup storage failure preserves the previous package list in memory and on disk', async () => {
  await withBrowser(async (browser, origin) => {
    const page = await browser.newPage();
    const existing = validMaterialBackupPackage('keep-on-quota-error');
    existing.source.title = 'Existing teacher material';
    await page.addInitScript((packageRecord) => {
      localStorage.setItem('sem_material_packages_v1', JSON.stringify([packageRecord]));
    }, existing);
    await page.goto(origin + '/materials');

    await page.evaluate(() => {
      const originalSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'sem_material_packages_v1') {
          throw new DOMException('Simulated storage quota exceeded', 'QuotaExceededError');
        }
        return originalSetItem.call(this, key, value);
      };
    });

    const replacement = validMaterialBackupPackage('replacement-package');
    replacement.source.title = 'Replacement that must not be saved';
    const backup = { format: 'sem-material-packages', version: 1, packages: [replacement] };
    const confirmPromise = page.waitForEvent('dialog');
    await page.locator('#importFile').setInputFiles({
      name: 'quota-failure.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(backup))
    });
    const confirmation = await confirmPromise;
    assert.equal(confirmation.type(), 'confirm');
    await confirmation.accept();

    const alertPromise = page.waitForEvent('dialog');
    const alert = await alertPromise;
    assert.match(alert.message(), /could not be saved.*previous package list has been retained in memory/i);
    await alert.accept();

    assert.equal(await page.locator('#count').textContent(), '1 saved');
    assert.match(await page.locator('#savedList').textContent(), /Existing teacher material/);
    assert.doesNotMatch(await page.locator('#savedList').textContent(), /Replacement that must not be saved/);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('sem_material_packages_v1'))[0].id), 'keep-on-quota-error');
  });
});

test('material backup enforces the 1,000-package limit before asking to replace saved data', async () => {
  await withBrowser(async (browser, origin) => {
    const page = await browser.newPage();
    await page.goto(origin + '/materials');
    const packages = Array.from({ length: 1001 }, (_, index) =>
      validMaterialBackupPackage('package-' + String(index).padStart(4, '0'))
    );
    const backup = { format: 'sem-material-packages', version: 1, packages };
    const alertPromise = page.waitForEvent('dialog');
    await page.locator('#importFile').setInputFiles({
      name: 'over-limit-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(backup))
    });
    const alert = await alertPromise;
    assert.equal(alert.type(), 'alert');
    assert.match(alert.message(), /not a supported SEM material backup/i);
    await alert.accept();
    assert.equal(await page.evaluate(() => localStorage.getItem('sem_material_packages_v1')), null);
  });
});
