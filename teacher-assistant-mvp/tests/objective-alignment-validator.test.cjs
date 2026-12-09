'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateObjectiveAlignment } = require('../objective-alignment-validator');

const valid = {
  version: 1,
  objectives: [
    { id: 'obj-fractions', text: 'Compare fractions using visual models.' },
    { id: 'obj-explain', text: 'Explain why one fraction is larger.' }
  ],
  activities: [
    { id: 'act-models', title: 'Build fraction strips', objectiveIds: ['obj-fractions'] },
    { id: 'act-explain', title: 'Explain to a partner', objectiveIds: ['obj-explain'] }
  ],
  assessments: [
    { id: 'assess-models', title: 'Fraction strip demonstration', evidenceType: 'practical demonstration', objectiveIds: ['obj-fractions'] }
  ],
  notAssessed: [
    { objectiveId: 'obj-explain', reason: 'Oral explanation will be gathered in the next lesson.' }
  ],
  reviewNotes: 'Teacher review required.'
};

test('accepts valid teacher-authored objective links and returns normalized detached data', () => {
  const result = validateObjectiveAlignment(valid);
  assert.deepEqual(result.objectives.map(row => row.id), ['obj-fractions', 'obj-explain']);
  assert.deepEqual(result.activities[0].objectiveIds, ['obj-fractions']);
  assert.equal(result.notAssessed[0].objectiveId, 'obj-explain');
  result.objectives[0].text = 'Changed only in returned value';
  assert.equal(valid.objectives[0].text, 'Compare fractions using visual models.');
});

test('preserves Afaan Oromoo, Amharic and Tigrigna Unicode in objective text and review notes', () => {
  const multilingual = {
    version: 1,
    objectives: [
      { id: 'om', text: 'Barattoonni walbira qabanii haa ibsan.' },
      { id: 'am', text: 'ተማሪዎች በምሳሌ ያብራሩ።' },
      { id: 'ti', text: 'ተማሃሮ ብኣብነት ይግለጹ።' }
    ],
    activities: [],
    assessments: [],
    notAssessed: [
      { objectiveId: 'om', reason: 'Barnoota itti aanu keessatti.' },
      { objectiveId: 'am', reason: 'በሚቀጥለው ትምህርት ይገመገማል።' },
      { objectiveId: 'ti', reason: 'ኣብ ዝቕጽል ትምህርቲ ክግምገም እዩ።' }
    ],
    reviewNotes: 'Afaan Oromoo • አማርኛ • ትግርኛ'
  };
  const result = validateObjectiveAlignment(JSON.parse(JSON.stringify(multilingual)));
  assert.deepEqual(result.objectives.map(row => row.text), multilingual.objectives.map(row => row.text));
  assert.deepEqual(result.notAssessed.map(row => row.reason), multilingual.notAssessed.map(row => row.reason));
  assert.equal(result.reviewNotes, multilingual.reviewNotes);
});

test('rejects duplicate objective IDs and duplicate activity or assessment IDs', () => {
  assert.throws(() => validateObjectiveAlignment({
    ...valid,
    objectives: [valid.objectives[0], { ...valid.objectives[1], id: 'obj-fractions' }]
  }), /objectives contains duplicate ID/);
  assert.throws(() => validateObjectiveAlignment({
    ...valid,
    activities: [valid.activities[0], { ...valid.activities[1], id: 'act-models' }]
  }), /activities contains duplicate ID/);
  assert.throws(() => validateObjectiveAlignment({
    ...valid,
    assessments: [valid.assessments[0], { ...valid.assessments[0], id: 'assess-models' }]
  }), /assessments contains duplicate ID/);
});

test('rejects unknown and duplicate objective references in activities and assessments', () => {
  assert.throws(() => validateObjectiveAlignment({
    ...valid,
    activities: [{ ...valid.activities[0], objectiveIds: ['missing-objective'] }]
  }), /references unknown objective/);
  assert.throws(() => validateObjectiveAlignment({
    ...valid,
    activities: [{ ...valid.activities[0], objectiveIds: ['obj-fractions', 'obj-fractions'] }]
  }), /duplicate objective link/);
  assert.throws(() => validateObjectiveAlignment({
    ...valid,
    assessments: [{ ...valid.assessments[0], objectiveIds: ['missing-objective'] }]
  }), /references unknown objective/);
});

test('rejects conflicting assessed and intentionally-not-assessed states', () => {
  assert.throws(() => validateObjectiveAlignment({
    ...valid,
    notAssessed: [{ objectiveId: 'obj-fractions', reason: 'Not assessed.' }]
  }), /conflicts with linked assessment evidence/);
});

test('rejects duplicate, unknown and malformed intentional-gap entries', () => {
  assert.throws(() => validateObjectiveAlignment({
    ...valid,
    notAssessed: [
      { objectiveId: 'obj-explain', reason: 'Next lesson.' },
      { objectiveId: 'obj-explain', reason: 'Later.' }
    ]
  }), /duplicate objective/);
  assert.throws(() => validateObjectiveAlignment({
    ...valid,
    notAssessed: [{ objectiveId: 'missing', reason: 'Later.' }]
  }), /references unknown objective/);
  assert.throws(() => validateObjectiveAlignment({
    ...valid,
    notAssessed: [{ objectiveId: 'obj-explain', reason: '   ' }]
  }), /reason is required/);
});

test('rejects unknown fields, unsupported versions and oversized collections', () => {
  assert.throws(() => validateObjectiveAlignment({ ...valid, version: 2 }), /Unsupported/);
  assert.throws(() => validateObjectiveAlignment({ ...valid, learnerIds: ['learner-1'] }), /unsupported field/);
  const tooManyObjectives = Array.from({ length: 51 }, (_, i) => ({ id: 'obj-' + i, text: 'Objective ' + i }));
  assert.throws(() => validateObjectiveAlignment({
    version: 1, objectives: tooManyObjectives, activities: [], assessments: [], notAssessed: []
  }), /limit of 50/);
});
