'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const validator = require('../objective-alignment-validator');

test('browser loads validator before planner code', () => {
  const script = html.indexOf('<script src="objective-alignment-validator.js"></script>');
  const planner = html.indexOf("const KEY='sem_teacher_plans_mvp_v1'");
  assert.notEqual(script, -1);
  assert.ok(planner > script);
});
test('editing preserves validated objective alignment', () => {
  assert.match(html, /function writeForm\(p\).*alignmentNotAssessed/s);
  assert.match(html, /function alignmentFromForm\(\).*SemObjectiveAlignment\.validateObjectiveAlignment/s);
  assert.match(html, /const alignment=alignmentFromForm\(\);if\(alignment\)p\.objectiveAlignment=alignment/);
});
test('backup import allowlists and validates optional objective alignment before confirmation', () => {
  assert.match(html, /'objectiveAlignment'/);
  const validation = html.indexOf('SemObjectiveAlignment.validateObjectiveAlignment(row.objectiveAlignment)');
  const confirmation = html.indexOf("if(!confirm('Merge ");
  assert.ok(validation >= 0 && confirmation > validation);
});
test('legacy backups without alignment remain accepted', () => {
  assert.match(html, /if\(row\.objectiveAlignment!==undefined\)/);
});
test('validated links and multilingual Unicode survive JSON backup round-trip', () => {
  const value = {version:1,objectives:[{id:'o1',text:'Barattoonni haa ibsan — የውሃ ዑደት'}],activities:[{id:'a1',title:'Draw and discuss',objectiveIds:['o1']}],assessments:[],notAssessed:[{objectiveId:'o1',reason:'This is an introduction; evidence will be gathered next lesson.'}]};
  const normalized = validator.validateObjectiveAlignment(JSON.parse(JSON.stringify(value)));
  const backup = JSON.parse(JSON.stringify([{id:'lesson-1',objectiveAlignment:normalized}]));
  assert.deepEqual(validator.validateObjectiveAlignment(backup[0].objectiveAlignment), normalized);
});
test('invalid dangling links are rejected before an import can be accepted', () => {
  const value = {version:1,objectives:[{id:'o1',text:'Objective'}],activities:[{id:'a1',title:'Activity',objectiveIds:['missing']}],assessments:[]};
  assert.throws(() => validator.validateObjectiveAlignment(value), /unknown objective/);
});
