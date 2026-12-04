const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

let browser;
const builderUrl = pathToFileURL(path.resolve(__dirname, '../template-builder.html')).href;

before(async () => {
  browser = await chromium.launch({ headless: true });
});

after(async () => {
  if (browser) await browser.close();
});

async function openBuilder(viewport = { width: 1280, height: 900 }) {
  const page = await browser.newPage({ viewport });
  await page.goto(builderUrl);
  return page;
}

test('teacher can review and approve the sample template in the selected language', async () => {
  const page = await openBuilder({ width: 390, height: 844 });
  await page.locator('#permission').check();
  await page.locator('#templateLanguage').selectOption('Afaan Oromoo');
  await page.locator('#sampleBtn').click();
  assert.equal(await page.locator('#templateLanguage').inputValue(), 'Afaan Oromoo');
  assert.match(await page.locator('#reviewSummary').innerText(), /Language: Afaan Oromoo/);
  await page.locator('#reviewedStructure').check();
  assert.equal(await page.locator('#confirmBtn').isDisabled(), false);
  await page.locator('#confirmBtn').click();
  await page.locator('#builderCard').waitFor({ state: 'visible' });
  assert.match(await page.locator('#confirmedSummary').innerText(), /Afaan Oromoo/);
  await page.close();
});

test('changing the title or language after acknowledgement requires another review', async () => {
  const page = await openBuilder();
  await page.locator('#permission').check();
  await page.locator('#sampleBtn').click();
  await page.locator('#reviewedStructure').check();
  await page.locator('#detectedTitle').fill('Updated teacher template');
  assert.equal(await page.locator('#confirmBtn').isDisabled(), true);
  await page.locator('#reviewedStructure').check();
  await page.locator('#templateLanguage').selectOption('Amharic');
  assert.equal(await page.locator('#confirmBtn').isDisabled(), true);
  assert.match(await page.locator('#reviewSummary').innerText(), /Language: Amharic/);
  await page.close();
});

test('JSON import preserves an additional teacher language choice through approval', async () => {
  const page = await openBuilder();
  const backup = {
    format: 'SEM-template', version: 1, name: 'Oromo science plan',
    language: 'Sidama', fields: [
      { id: 'objective', label: 'Lesson objective', type: 'Long text', required: true }
    ]
  };
  await page.locator('#permission').check();
  await page.locator('#templateJsonFile').setInputFiles({
    name: 'teacher-template.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup))
  });
  await page.locator('#importTemplateBtn').click();
  await page.waitForFunction(() => document.querySelector('#templateLanguage').value === 'Sidama');
  assert.equal(await page.locator('#templateLanguage').inputValue(), 'Sidama');
  assert.match(await page.locator('#reviewSummary').innerText(), /Language: Sidama/);
  await page.locator('#reviewedStructure').check();
  await page.locator('#confirmBtn').click();
  await page.locator('#builderCard').waitFor({ state: 'visible' });
  assert.match(await page.locator('#confirmedSummary').innerText(), /Sidama/);
  await page.close();
});

test('imported JSON metadata, guidance and table headings remain inert text', async () => {
  const page = await openBuilder();
  await page.evaluate(() => { window.__SEM_IMPORT_XSS__ = 0; });
  const attack = '<img src=x onerror="window.__SEM_IMPORT_XSS__=1">';
  const backup = {
    format: 'SEM-template',
    version: 1,
    name: attack,
    language: 'English',
    fields: [{
      id: 'safe-table',
      label: attack,
      type: 'Table (repeatable rows)',
      required: false,
      helpText: '<svg onload="window.__SEM_IMPORT_XSS__=1">',
      exampleText: '<script>window.__SEM_IMPORT_XSS__=1</script>',
      tableColumns: [attack, 'Learner activity']
    }]
  };
  await page.locator('#permission').check();
  await page.locator('#templateJsonFile').setInputFiles({
    name: 'inert-content.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup))
  });
  await page.locator('#importTemplateBtn').click();
  await page.waitForFunction(expected => document.querySelector('#detectedTitle').value === expected, attack);
  assert.equal(await page.locator('#detectedTitle').inputValue(), attack);
  await page.locator('#reviewedStructure').check();
  await page.locator('#confirmBtn').click();
  await page.locator('#builderCard').waitFor({ state: 'visible' });
  assert.equal(await page.locator('#answer-0 thead th').first().innerText(), attack);
  assert.equal(await page.locator('#dynamicForm img, #dynamicForm svg, #dynamicForm script, #dynamicForm iframe').count(), 0);
  assert.equal(await page.evaluate(() => window.__SEM_IMPORT_XSS__), 0);
  await page.close();
});

test('uploaded text is previewed as text, not interpreted as executable HTML', async () => {
  const page = await openBuilder();
  await page.locator('#permission').check();
  await page.locator('#templateFile').setInputFiles({
    name: 'lesson-plan.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('# Objectives\n- <img src=x onerror=alert(1)>\n')
  });
  await page.locator('#analyzeBtn').click();
  const preview = page.locator('#sourcePreview');
  await preview.waitFor({ state: 'visible' });
  assert.equal(await preview.locator('img').count(), 0);
  assert.match(await preview.innerText(), /<img src=x onerror=alert\(1\)>/);
  await page.close();
});


test('browser detects nested and multilingual lesson-plan headings while preserving outline numbering', async () => {
  const page = await openBuilder({ width: 390, height: 844 });
  await page.locator('#permission').check();
  await page.locator('#templateFile').setInputFiles({
    name: 'lesson-plan.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from([
      '# 1. Qophii barnootaa',
      '## 1.1 Kaayyoo barnootaa',
      '## 1.2 Meeshaalee barnootaa',
      '## 2. Gochaalee barattootaa',
      '## 3. የትምህርቱ ዓላማ',
      '| Guyyaa | Barnoota | Madaallii |',
      '| --- | --- | --- |',
      '| Monday | Science | Questions |'
    ].join(String.fromCharCode(10)))
  });
  const uploadedText = await page.locator('#templateFile').evaluate(input => input.files[0].text());
  assert.ok(uploadedText.includes(String.fromCharCode(10) + '## 1.1 Kaayyoo barnootaa'));
  await page.locator('#analyzeBtn').click();
  await page.locator('#reviewCard').waitFor({ state: 'visible' });
  const labels = await page.locator('#fieldList input[id^="template-field-"]:not([type="checkbox"])').evaluateAll(nodes => nodes.map(node => node.value));
  assert.deepEqual(labels, [
    '1. Qophii barnootaa',
    '1.1 Kaayyoo barnootaa',
    '1.2 Meeshaalee barnootaa',
    '2. Gochaalee barattootaa',
    '3. የትምህርቱ ዓላማ',
    'Guyyaa',
    'Barnoota',
    'Madaallii'
  ]);
  assert.match(await page.locator('#reviewSummary').innerText(), /8 sections/);
  await page.close();
});


test('teacher review controls expose accessible labels and support keyboard approval', async () => {
  const page = await openBuilder();
  await page.locator('#permission').check();
  await page.locator('#sampleBtn').click();
  const summary = page.locator('#reviewSummary');
  assert.equal(await summary.getAttribute('role'), 'status');
  assert.equal(await summary.getAttribute('aria-live'), 'polite');
  const labelChecks = await page.locator('#reviewCard label[for]').evaluateAll(labels =>
    labels.map(label => {
      const target = document.getElementById(label.htmlFor);
      return Boolean(target) && (label.contains(target) || target.id === label.htmlFor);
    })
  );
  assert.ok(labelChecks.length > 0 && labelChecks.every(Boolean));
  const reorderNames = await page.locator('#fieldList button[aria-label^="Move "]').evaluateAll(buttons =>
    buttons.map(button => button.getAttribute('aria-label'))
  );
  assert.ok(reorderNames.length > 0 && reorderNames.every(name => name && name.trim().length > 0));
  const removeNames = await page.locator('#fieldList button[aria-label^="Remove "]').evaluateAll(buttons =>
    buttons.map(button => button.getAttribute('aria-label'))
  );
  assert.ok(removeNames.length > 0 && removeNames.every(name => name && name.trim().length > 'Remove '.length));
  assert.equal(await page.locator('#confirmBtn').isDisabled(), true);
  await page.locator('#reviewedStructure').focus();
  await page.keyboard.press('Space');
  assert.equal(await page.locator('#confirmBtn').isDisabled(), false);
  await page.locator('#template-field-0').fill('Changed section title');
  assert.equal(await page.locator('#confirmBtn').isDisabled(), true);
  await page.close();
});


test('keyboard focus stays on section controls after reorder and moves to a nearby field after removal', async () => {
  const page = await openBuilder();
  await page.locator('#permission').check();
  await page.locator('#sampleBtn').click();

  const moveDown = page.locator('#fieldList button[aria-label^="Move "]').filter({ hasText: '↓' }).nth(0);
  const focusKey = await moveDown.getAttribute('data-focus-key');
  await moveDown.click();
  assert.equal(await page.evaluate(() => document.activeElement?.dataset?.focusKey || ''), focusKey);

  const nextLabelAfterMove = await page.locator('#template-field-1').inputValue();
  const remove = page.locator('#fieldList button[aria-label^="Remove "]').first();
  await remove.click();
  assert.equal(await page.locator('#template-field-0').inputValue(), nextLabelAfterMove);
  assert.equal(await page.evaluate(() => document.activeElement?.id || ''), 'template-field-0');
  await page.close();
});

test('review layout remains usable without horizontal overflow on a narrow phone screen', async () => {
  const page = await openBuilder({ width: 320, height: 740 });
  await page.locator('#permission').check();
  await page.locator('#sampleBtn').click();
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
    reviewCard: document.querySelector('#reviewCard').getBoundingClientRect().width,
    confirmVisible: document.querySelector('#confirmBtn').getBoundingClientRect().width > 0
  }));
  assert.ok(dimensions.reviewCard <= dimensions.viewport);
  assert.ok(dimensions.document <= dimensions.viewport + 1);
  assert.equal(dimensions.confirmVisible, true);
  await page.close();
});


test('teacher guidance survives review, approval and local restore, then appears beside the response field', async () => {
  const page = await openBuilder({ width: 390, height: 844 });
  await page.locator('#permission').check();
  await page.locator('#sampleBtn').click();
  await page.locator('#template-field-help-0').fill('Use measurable verbs and describe what learners will demonstrate.');
  await page.locator('#reviewedStructure').check();
  await page.locator('#confirmBtn').click();
  await page.locator('#builderCard').waitFor({ state: 'visible' });
  assert.match(await page.locator('#dynamicForm').innerText(), /Use measurable verbs and describe what learners will demonstrate\./);
  await page.reload();
  await page.locator('#builderCard').waitFor({ state: 'visible' });
  assert.match(await page.locator('#dynamicForm').innerText(), /Use measurable verbs and describe what learners will demonstrate\./);
  await page.close();
});


test('teacher can correct a detected section outline level before confirming', async () => {
  const page=await openBuilder({width:390,height:844});
  await page.locator('#permission').check();
  await page.locator('#sampleBtn').click();
  const level=page.locator('#template-field-level-0');
  await level.selectOption('2');
  assert.equal(await level.inputValue(),'2');
  assert.match(await page.locator('#fieldList .field-card').first().getAttribute('style'),/margin-inline-start:\s*28px/);
  await page.locator('#reviewedStructure').check();
  await page.locator('#confirmBtn').click();
  await page.locator('#builderCard').waitFor({state:'visible'});
  assert.match(await page.locator('#dynamicForm .field').first().getAttribute('style'),/margin-inline-start:\s*28px/);
  await page.close();
});


test('teacher-authored example responses appear in the form and survive local restore', async () => {
  const page = await openBuilder({ width: 390, height: 844 });
  await page.locator('#permission').check();
  await page.locator('#sampleBtn').click();
  await page.locator('#template-field-example-0').fill('Learners identify three measurable outcomes.');
  await page.locator('#reviewedStructure').check();
  await page.locator('#confirmBtn').click();
  await page.locator('#builderCard').waitFor({ state: 'visible' });
  assert.match(await page.locator('#dynamicForm').innerText(), /Example response: Learners identify three measurable outcomes\./);
  await page.reload();
  await page.locator('#builderCard').waitFor({ state: 'visible' });
  assert.match(await page.locator('#dynamicForm').innerText(), /Example response: Learners identify three measurable outcomes\./);
  await page.close();
});


test('example responses remain attached to saved plans when reopened', async () => {
  const page = await openBuilder();
  await page.locator('#permission').check();
  await page.locator('#sampleBtn').click();
  await page.locator('#template-field-example-0').fill('Learners identify three measurable outcomes.');
  await page.locator('#reviewedStructure').check();
  await page.locator('#confirmBtn').click();
  await page.locator('#builderCard').waitFor({ state: 'visible' });
  const requiredFields = page.locator('#dynamicForm [required]');
  for (let i = 0; i < await requiredFields.count(); i++) await requiredFields.nth(i).fill('Completed for this test.');
  await page.locator('#savePlanBtn').click();
  await page.reload();
  await page.locator('#savedPlans button').first().waitFor({ state: 'visible' });
  await page.locator('#savedPlans button').first().click();
  assert.match(await page.locator('#dynamicForm').innerText(), /Example response: Learners identify three measurable outcomes\./);
  await page.close();
});


test('teacher-configured repeatable activity tables save and reopen with all rows', async () => {
  const page=await openBuilder({width:390,height:844});
  await page.locator('#permission').check();
  await page.locator('#sampleBtn').click();
  await page.locator('#template-field-type-0').selectOption({label:'Table (repeatable rows)'});
  const columns=page.locator('#template-field-columns-0');
  await columns.fill('Time\nTeacher activity\nLearner activity\nAssessment');
  await page.locator('#reviewedStructure').check();
  await page.locator('#confirmBtn').click();
  await page.locator('#builderCard').waitFor({state:'visible'});
  assert.deepEqual(await page.locator('#answer-0 thead th').allTextContents(),['Time','Teacher activity','Learner activity','Assessment','Row actions']);
  await page.locator('input[aria-label="Time row 1"]').fill('10 minutes');
  await page.locator('input[aria-label="Teacher activity row 1"]').fill('Demonstrates the experiment');
  await page.locator('input[aria-label="Learner activity row 1"]').fill('Observe and record');
  await page.locator('input[aria-label="Assessment row 1"]').fill('Oral questions');
  await page.locator('#dynamicForm button:has-text("＋ Add row")').click();
  await page.locator('input[aria-label="Time row 2"]').fill('15 minutes');
  await page.locator('input[aria-label="Teacher activity row 2"]').fill('Guides group work');
  await page.locator('input[aria-label="Learner activity row 2"]').fill('Complete a worksheet');
  await page.locator('input[aria-label="Assessment row 2"]').fill('Review responses');
  const otherRequired=page.locator('#dynamicForm input[required], #dynamicForm textarea[required]');
  for(let i=0;i<await otherRequired.count();i++)await otherRequired.nth(i).fill('Completed for this test.');
  await page.locator('#savePlanBtn').click();
  assert.match(await page.locator('#planStatus').innerText(),/Plan saved/);
  await page.reload();
  await page.locator('#savedPlans button').first().waitFor({state:'visible'});
  await page.locator('#savedPlans button').first().click();
  assert.equal(await page.locator('input[aria-label="Teacher activity row 2"]').inputValue(),'Guides group work');
  assert.equal(await page.locator('input[aria-label="Assessment row 1"]').inputValue(),'Oral questions');
  await page.close();
});

test('required repeatable table sections cannot be saved without a completed cell', async () => {
  const page=await openBuilder();
  await page.locator('#permission').check();
  await page.locator('#sampleBtn').click();
  await page.locator('#template-field-type-0').selectOption({label:'Table (repeatable rows)'});
  await page.locator('#reviewedStructure').check();
  await page.locator('#confirmBtn').click();
  await page.locator('#builderCard').waitFor({state:'visible'});
  const otherRequired=page.locator('#dynamicForm input[required], #dynamicForm textarea[required]');
  for(let i=0;i<await otherRequired.count();i++)await otherRequired.nth(i).fill('Completed for this test.');
  await page.locator('#savePlanBtn').click();
  assert.match(await page.locator('#planStatus').innerText(),/complete at least one cell/);
  assert.equal(await page.locator('#savedPlans button').count(),0);
  await page.close();
});


test('repeatable table column definitions are included in portable template backups', async () => {
  const page=await openBuilder();
  await page.locator('#permission').check();
  await page.locator('#sampleBtn').click();
  await page.locator('#template-field-type-0').selectOption({label:'Table (repeatable rows)'});
  await page.locator('#template-field-columns-0').fill('Phase\nTeacher role\nLearner role');
  await page.locator('#reviewedStructure').check();
  await page.locator('#confirmBtn').click();
  await page.locator('#builderCard').waitFor({state:'visible'});
  const downloadPromise=page.waitForEvent('download');
  await page.locator('#exportTemplateBtn').click();
  const download=await downloadPromise;
  const downloadedPath=await download.path();
  const backup=JSON.parse(fs.readFileSync(downloadedPath,'utf8'));
  assert.deepEqual(backup.fields[0].tableColumns,['Phase','Teacher role','Learner role']);
  assert.equal(backup.fields[0].type,'Table (repeatable rows)');
  await page.close();
});


test('repeatable table controls keep accessible names unique after removing and adding rows', async () => {
  const page=await openBuilder();
  await page.locator('#permission').check();
  await page.locator('#sampleBtn').click();
  await page.locator('#template-field-type-0').selectOption({label:'Table (repeatable rows)'});
  await page.locator('#reviewedStructure').check();
  await page.locator('#confirmBtn').click();
  await page.locator('#builderCard').waitFor({state:'visible'});
  const table=page.locator('#answer-0');
  const labelId=await table.getAttribute('aria-labelledby');
  assert.equal(await page.locator('#'+labelId).innerText(),'Date *');
  await page.locator('#dynamicForm button:has-text("＋ Add row")').click();
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label') || ''),'Activity row 2');
  await page.locator('button[aria-label="Remove row 1 from Date"]').click();
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label') || ''),'Activity row 2');
  await page.locator('#dynamicForm button:has-text("＋ Add row")').click();
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label') || ''),'Activity row 3');
  assert.equal(await page.locator('input[aria-label="Activity row 2"]').count(),1);
  assert.equal(await page.locator('input[aria-label="Activity row 3"]').count(),1);
  await page.locator('button[aria-label="Remove row 3 from Date"]').click();
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label') || ''),'Activity row 2');
  await page.locator('button[aria-label="Remove row 2 from Date"]').click();
  assert.equal(await page.evaluate(() => document.activeElement?.textContent || ''),'＋ Add row');
  await page.close();
});


test('JSON template import restores teacher-configured repeating table columns', async () => {
  const page=await openBuilder();
  const backup={format:'SEM-template',version:1,name:'Weekly activity plan',language:'English',fields:[
    {id:'activities',label:'Weekly activities',type:'Table (repeatable rows)',required:false,tableColumns:['Day','Teacher activity','Learner activity']}
  ]};
  await page.locator('#permission').check();
  await page.locator('#templateJsonFile').setInputFiles({name:'table-template.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))});
  await page.locator('#importTemplateBtn').click();
  await page.locator('#reviewedStructure').check();
  await page.locator('#confirmBtn').click();
  await page.locator('#builderCard').waitFor({state:'visible'});
  assert.deepEqual(await page.locator('#answer-0 thead th').allTextContents(),['Day','Teacher activity','Learner activity','Row actions']);
  await page.close();
});


test('repeatable tables stay inside a horizontally scrollable region on a 320px phone screen', async () => {
  const page = await openBuilder({ width: 320, height: 740 });
  await page.locator('#permission').check();
  await page.locator('#sampleBtn').click();
  await page.locator('#template-field-type-0').selectOption({ label: 'Table (repeatable rows)' });
  await page.locator('#template-field-columns-0').fill([
    'Time or phase',
    'Teacher preparation and demonstration',
    'Learner participation and group task',
    'Learning materials and resources',
    'Differentiation and inclusion',
    'Assessment evidence and feedback',
    'Classroom management notes',
    'Follow-up and reflection'
  ].join('\n'));
  await page.locator('#reviewedStructure').check();
  await page.locator('#confirmBtn').click();
  await page.locator('#builderCard').waitFor({ state: 'visible' });
  const layout = await page.locator('#answer-0').evaluate(table => ({
    viewportWidth: window.innerWidth,
    pageWidth: document.documentElement.scrollWidth,
    wrapperWidth: table.parentElement.clientWidth,
    tableWidth: table.scrollWidth,
    overflowX: getComputedStyle(table.parentElement).overflowX
  }));
  assert.equal(layout.overflowX, 'auto');
  assert.ok(layout.pageWidth <= layout.viewportWidth, JSON.stringify(layout));
  assert.ok(layout.tableWidth >= layout.wrapperWidth, JSON.stringify(layout));
  await page.close();
});

test('lesson-plan JSON export includes repeatable table row values', async () => {
  const page=await openBuilder();
  await page.locator('#permission').check();
  await page.locator('#sampleBtn').click();
  await page.locator('#template-field-type-0').selectOption({label:'Table (repeatable rows)'});
  await page.locator('#reviewedStructure').check();
  await page.locator('#confirmBtn').click();
  await page.locator('#builderCard').waitFor({state:'visible'});
  await page.locator('input[aria-label="Activity row 1"]').fill('20 minutes');
  await page.locator('input[aria-label="Teacher activity row 1"]').fill('Explains the task');
  await page.locator('input[aria-label="Learner activity row 1"]').fill('Work in pairs');
  await page.locator('input[aria-label="Assessment row 1"]').fill('Peer feedback');
  const required=page.locator('#dynamicForm input[required], #dynamicForm textarea[required]');
  for(let i=0;i<await required.count();i++)await required.nth(i).fill('Completed for this test.');
  const downloadPromise=page.waitForEvent('download');
  await page.locator('#exportPlanBtn').click();
  const download=await downloadPromise;
  const data=JSON.parse(fs.readFileSync(await download.path(),'utf8'));
  assert.deepEqual(data.plan.values.f1,[['20 minutes','Explains the task','Work in pairs','Peer feedback']]);
  await page.close();
});


test('heading-only sections render semantically and never create response values', async () => {
  const page = await openBuilder({ width: 390, height: 844 });
  const backup = {
    format: 'SEM-template', version: 1, name: 'Structured lesson plan',
    language: 'English', fields: [
      { id: 'preparation', label: 'A. Lesson preparation', type: 'Section heading', required: false, level: 0 },
      { id: 'objectives', label: 'A.1 Learning objectives', type: 'Section heading', required: false, level: 1 },
      { id: 'outcomes', label: 'Expected learning outcomes', type: 'Long text', required: true, level: 2 }
    ]
  };
  await page.locator('#permission').check();
  await page.locator('#templateJsonFile').setInputFiles({
    name: 'structured-template.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup))
  });
  await page.locator('#importTemplateBtn').click();
  await page.waitForFunction(() => document.querySelector('#reviewCard')?.classList.contains('hidden') === false);
  assert.match(await page.locator('#reviewSummary').innerText(), /3 sections \(1 response fields, 2 headings\)/);
  assert.equal(await page.locator('#template-field-required-0').isDisabled(), true);
  assert.equal(await page.locator('#template-field-required-0').isChecked(), false);
  await page.locator('#reviewedStructure').check();
  await page.locator('#confirmBtn').click();
  await page.locator('#builderCard').waitFor({ state: 'visible' });
  assert.equal(await page.locator('#dynamicForm h3').innerText(), 'A. Lesson preparation');
  assert.equal(await page.locator('#dynamicForm h4').innerText(), 'A.1 Learning objectives');
  assert.equal(await page.locator('#dynamicForm input, #dynamicForm textarea, #dynamicForm select').count(), 1);
  await page.locator('#answer-2').fill('Learners explain the lesson objective.');
  await page.locator('#savePlanBtn').click();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('sem_template_builder_plans_v1')));
  assert.equal(saved.length, 1);
  assert.deepEqual(Object.keys(saved[0].values), ['outcomes']);
  assert.equal(saved[0].fields[0].type, 'Section heading');
  await page.close();
});
