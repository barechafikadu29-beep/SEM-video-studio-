'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const SemObjectiveAlignment = require('../objective-alignment-validator');

function buildAlignment(values, editing = null, plans = []) {
  const start = html.indexOf('function alignmentFromForm()');
  const end = html.indexOf('\nfunction readForm()', start);
  assert.ok(start >= 0 && end > start, 'alignment builder must be present');
  const source = html.slice(start, end);
  const get = id => ({ value: values[id] || '' });
  return new Function('SemObjectiveAlignment', '$', 'editing', 'plans', source + '; return alignmentFromForm;')(
    SemObjectiveAlignment, get, editing, plans
  )();
}

test('teacher-facing fields build a validated objective, activity and evidence graph', () => {
  const result = buildAlignment({
    alignmentObjectives: 'Compare two fractions\nExplain the comparison',
    alignmentActivities: 'Fraction strips | 1,2\nPair discussion | 2',
    alignmentAssessments: 'Explain which is larger | oral explanation | 1,2',
    alignmentNotes: 'Review learner explanations'
  });
  assert.equal(result.objectives.length, 2);
  assert.equal(result.activities[0].objectiveIds.length, 2);
  assert.deepEqual(result.activities[1].objectiveIds, [result.objectives[1].id]);
  assert.deepEqual(result.assessments[0].objectiveIds, result.objectives.map(x => x.id));
  assert.equal(result.reviewNotes, 'Review learner explanations');
});

test('multilingual objective text is preserved exactly', () => {
  const text = 'Barattoonni walbira qabanii haa ibsan — የውሃ ዑደት';
  const result = buildAlignment({ alignmentObjectives: text });
  assert.equal(result.objectives[0].text, text);
});

test('invalid objective references and malformed lines fail before save', () => {
  assert.throws(() => buildAlignment({
    alignmentObjectives: 'One objective',
    alignmentActivities: 'Group work | 2'
  }), /not in the objective list/);
  assert.throws(() => buildAlignment({
    alignmentObjectives: 'One objective',
    alignmentActivities: 'Malformed activity row'
  }), /must be:/);
  assert.throws(() => buildAlignment({
    alignmentObjectives: 'One objective',
    alignmentAssessments: 'Exit ticket | 1'
  }), /must be:/);
});

test('editing preserves stable IDs when labels remain unchanged', () => {
  const previous = { id: 'lesson-1', objectiveAlignment: {
    version: 1,
    objectives: [{ id: 'objective-stable', text: 'Compare fractions' }],
    activities: [{ id: 'activity-stable', title: 'Use fraction strips', objectiveIds: ['objective-stable'] }],
    assessments: [{ id: 'evidence-stable', title: 'Explain comparison', evidenceType: 'oral', objectiveIds: ['objective-stable'] }]
  }};
  const result = buildAlignment({
    alignmentObjectives: 'Compare fractions',
    alignmentActivities: 'Use fraction strips | 1',
    alignmentAssessments: 'Explain comparison | oral | 1'
  }, 'lesson-1', [previous]);
  assert.equal(result.objectives[0].id, 'objective-stable');
  assert.equal(result.activities[0].id, 'activity-stable');
  assert.equal(result.assessments[0].id, 'evidence-stable');
});

test('empty optional alignment fields do not create alignment metadata', () => {
  assert.equal(buildAlignment({}), null);
});

function buildGapMessages(values) {
  const start = html.indexOf('function alignmentGapMessages()');
  const end = html.indexOf('function updateAlignmentSummary()', start);
  assert.ok(start >= 0 && end > start, 'gap prompt function must be present');
  const source = html.slice(start, end);
  const get = id => ({ value: values[id] || '' });
  return new Function('$', source + '; return alignmentGapMessages;')(get)();
}

test('shows missing activity and assessment prompts per objective', () => {
  const messages = buildGapMessages({ alignmentObjectives: 'Objective one\nObjective two' });
  assert.ok(messages.includes('Objective 1 has no linked activity yet.'));
  assert.ok(messages.some(x => x.includes('Objective 2 has no assessment evidence linked yet')));
});

test('recognizes links independently and does not claim learner mastery', () => {
  const messages = buildGapMessages({
    alignmentObjectives: 'Objective one\nObjective two',
    alignmentActivities: 'Group work | 1',
    alignmentAssessments: 'Exit ticket | written | 2'
  });
  assert.ok(messages.includes('Objective 2 has no linked activity yet.'));
  assert.ok(messages.some(x => x.includes('Objective 1 has no assessment evidence linked yet')));
  assert.equal(messages.some(x => /mastery|grade|score/i.test(x)), false);
});

test('flags malformed or out-of-range references without inventing links', () => {
  const messages = buildGapMessages({
    alignmentObjectives: 'Objective one',
    alignmentActivities: 'Group work | 9',
    alignmentAssessments: 'Malformed'
  });
  assert.ok(messages.some(x => /invalid objective reference/.test(x)));
  assert.ok(messages.some(x => /needs a title/.test(x)));
});

test('prompts for objectives when activities are entered first', () => {
  const messages = buildGapMessages({ alignmentActivities: 'Discussion | 1' });
  assert.deepEqual(messages, ['Add learning objectives before linking activities or assessment evidence.']);
});

test('intentional non-assessment requires a reason and a valid objective reference', () => {
  const result = buildAlignment({
    alignmentObjectives: 'Introduce equivalent fractions',
    alignmentNotAssessed: '1 | This lesson introduces the concept; evidence is collected next lesson'
  });
  assert.equal(result.notAssessed.length, 1);
  assert.equal(result.notAssessed[0].objectiveId, result.objectives[0].id);
  assert.match(result.notAssessed[0].reason, /next lesson/);
  assert.throws(() => buildAlignment({alignmentObjectives:'Objective one',alignmentNotAssessed:'1 | '}), /must be: objective number/);
  assert.throws(() => buildAlignment({alignmentObjectives:'Objective one',alignmentNotAssessed:'2 | Not in this lesson'}), /not in the objective list/);
});
test('intentional non-assessment cannot contradict linked evidence', () => {
  assert.throws(() => buildAlignment({alignmentObjectives:'Objective one',alignmentAssessments:'Exit ticket | written | 1',alignmentNotAssessed:'1 | We will not assess this'}), /conflicts with linked assessment evidence/);
});
test('gap prompts accept a documented intentional reason without claiming mastery', () => {
  const messages = buildGapMessages({alignmentObjectives:'Objective one',alignmentActivities:'Guided practice | 1',alignmentNotAssessed:'1 | This is an introduction; evidence next lesson'});
  assert.equal(messages.some(x => /no assessment evidence linked/.test(x)), false);
  assert.equal(messages.some(x => /mastery|grade|score/i.test(x)), false);
});
test('gap prompts reject malformed intentional non-assessment reasons', () => {
  const messages = buildGapMessages({alignmentObjectives:'Objective one',alignmentNotAssessed:'1 | '});
  assert.ok(messages.some(x => /needs an objective number and a reason/.test(x)));
});
