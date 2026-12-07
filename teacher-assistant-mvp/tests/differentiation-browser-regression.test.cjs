'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { validateDifferentiation } = require('../differentiation-validator');
const { validateObjectiveAlignment } = require('../objective-alignment-validator');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const scriptStart = html.lastIndexOf('<script>') + '<script>'.length;
const scriptEnd = html.indexOf('</script>', scriptStart);
const inlineScript = scriptEnd >= scriptStart ? html.slice(scriptStart, scriptEnd) : null;
assert.ok(inlineScript, 'planner inline script must be present');

class Element {
  constructor(id) { this.id = id; this.value = ''; this.textContent = ''; this.innerHTML = ''; this.className = ''; this.listeners = {}; this.dataset = {}; this.files = []; }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  async dispatch(type, event = {}) { for (const fn of this.listeners[type] || []) await fn({ target: this, preventDefault() {}, ...event }); }
  focus() {}
  contains() { return true; }
  click() { this.clicked = true; }
  closest() { return null; }
}
function boot(storage = {}) {
  const elements = new Map();
  const blobs = [];
  const anchors = [];
  const alerts = [];
  let confirmCalls = 0;
  const localStorage = {
    getItem(key) { return Object.prototype.hasOwnProperty.call(storage, key) ? storage[key] : null; },
    setItem(key, value) { storage[key] = String(value); }
  };
  const document = {
    getElementById(id) { if (!elements.has(id)) elements.set(id, new Element(id)); return elements.get(id); },
    createElement(tag) { const el = new Element(tag); if (tag === 'a') anchors.push(el); return el; }
  };
  const context = {
    document, localStorage, console, Date, Math, JSON, Set, Map, Array, Object, String, Number, RegExp, Error, TypeError,
    Blob: class extends Blob { constructor(parts, options) { super(parts, options); blobs.push(this); } },
    URL: { createObjectURL(blob) { context.lastExportBlob = blob; return 'blob:sem-test'; }, revokeObjectURL() {} },
    crypto: { randomUUID: () => 'test-uuid-' + Math.random().toString(16).slice(2) },
    SemDifferentiation: { validateDifferentiation: (value, ids) => validateDifferentiation(JSON.parse(JSON.stringify(value)), Array.from(ids || [])) },
    SemObjectiveAlignment: { validateObjectiveAlignment: value => validateObjectiveAlignment(JSON.parse(JSON.stringify(value))) },
    window: { scrollTo() {} },
    confirm() { confirmCalls++; return true; },
    alert(message) { alerts.push(String(message)); }
  };
  vm.runInNewContext(inlineScript, context, { filename: 'teacher-assistant-inline.js' });
  return { context, elements, storage, alerts, anchors, get confirmCalls() { return confirmCalls; }, blobs };
}
function el(app, id) { return app.context.document.getElementById(id); }
function fillValidPlan(app) {
  const $ = id => el(app, id);
  $('title').value = 'Differentiation regression plan';
  $('objectives').value = 'Explain the concept using an example.';
  $('duration').value = '40';
  $('status').value = 'Draft';
  $('differentiationVariants').value = 'Teacher choice | Use a locally relevant example || Keep teacher judgement';
}
function savedPlans(app) { return JSON.parse(app.storage.sem_teacher_plans_mvp_v1 || '[]'); }

test('save and reload retain teacher-authored differentiation and restore editor text', async () => {
  const app = boot();
  fillValidPlan(app);
  await el(app, 'lessonForm').dispatch('submit');
  const saved = savedPlans(app);
  assert.equal(saved.length, 1, 'save handler should persist a valid plan; validation message: ' + el(app, 'alignmentError').textContent + '; time error: ' + el(app, 'timeAllocationError').textContent);
  assert.equal(saved[0].differentiation.variants[0].label, 'Teacher choice');

  const reloaded = boot(app.storage);
  assert.equal(savedPlans(reloaded).length, 1);
  reloaded.context.editPlan(saved[0].id);
  assert.equal(el(reloaded, 'differentiationVariants').value,
    'Teacher choice | Use a locally relevant example |  | Keep teacher judgement');
});

test('export contains the saved differentiation data and import round-trips it', async () => {
  const app = boot();
  fillValidPlan(app);
  await el(app, 'lessonForm').dispatch('submit');
  app.context.exportPlans();
  const exported = JSON.parse(await app.context.lastExportBlob.text());
  assert.equal(exported[0].differentiation.variants[0].activity, 'Use a locally relevant example');

  const target = boot({});
  el(target, 'importFile').files = [{
    size: 100,
    async text() { return JSON.stringify(exported); }
  }];
  await el(target, 'importFile').dispatch('change');
  const roundTripped = savedPlans(target);
  assert.equal(roundTripped.length, 1);
  assert.deepEqual(roundTripped[0].differentiation.variants[0].objectiveIds, []);
  assert.equal(roundTripped[0].differentiation.variants[0].teacherNote, 'Keep teacher judgement');
});

test('linked differentiation variants retain the exact saved objective ID', async () => {
  const app = boot();
  fillValidPlan(app);
  el(app, 'alignmentObjectives').value = 'Explain the concept using an example.';
  el(app, 'differentiationVariants').value =
    'Guided support | Use a worked example | 1 | Offer prompts';
  await el(app, 'lessonForm').dispatch('submit');

  const saved = savedPlans(app)[0];
  const objectiveId = saved.objectiveAlignment.objectives[0].id;
  assert.deepEqual(saved.differentiation.variants[0].objectiveIds, [objectiveId]);
  assert.doesNotThrow(() => validateDifferentiation(
    saved.differentiation,
    saved.objectiveAlignment.objectives.map(objective => objective.id)
  ));

  const reloaded = boot(app.storage);
  reloaded.context.editPlan(saved.id);
  await el(reloaded, 'lessonForm').dispatch('submit');
  const edited = savedPlans(reloaded)[0];
  assert.deepEqual(edited.differentiation.variants[0].objectiveIds, [objectiveId]);
});

test('invalid differentiation import preserves existing browser data and skips confirmation', async () => {
  const app = boot();
  fillValidPlan(app);
  await el(app, 'lessonForm').dispatch('submit');
  const before = app.storage.sem_teacher_plans_mvp_v1;
  const invalid = [{
    title: 'Invalid imported plan',
    objectives: 'One objective',
    duration: '40',
    status: 'Draft',
    objectiveAlignment: {
      version: 1,
      objectives: [{ id: 'obj-1', text: 'One objective' }],
      activities: [], assessments: [], notAssessed: [], reviewNotes: ''
    },
    differentiation: {
      version: 1,
      variants: [{ id: 'v1', label: 'Option', activity: 'Task', objectiveIds: ['missing-objective'] }]
    }
  }];
  el(app, 'importFile').files = [{
    size: 100,
    async text() { return JSON.stringify(invalid); }
  }];
  await el(app, 'importFile').dispatch('change');
  assert.equal(app.storage.sem_teacher_plans_mvp_v1, before, 'failed validation must not write to localStorage');
  assert.equal(app.confirmCalls, 0, 'invalid data must be rejected before merge confirmation');
  assert.match(app.alerts.join(' '), /Invalid differentiation/);
});
