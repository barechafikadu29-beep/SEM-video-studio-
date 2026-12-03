const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync('teacher-assistant-mvp/template-builder.html', 'utf8');
const safeStart = html.indexOf('function safeText(v){');
const safeEnd = html.indexOf('\nfunction setStatus', safeStart);
const safeSource = html.slice(safeStart, safeEnd);
const parseStart = html.indexOf('function parseTemplateJson(source){');
const parseEnd = html.indexOf('\nfunction detect(text,ext){', parseStart);
const parseSource = html.slice(parseStart, parseEnd);
const validateStart = html.indexOf('function validateTemplateFields(candidateFields){');
const validateEnd = html.indexOf('\nfunction renderFields(){', validateStart);
const validateSource = html.slice(validateStart, validateEnd);
assert.ok(safeStart >= 0 && safeEnd > safeStart);
assert.ok(parseStart >= 0 && parseEnd > parseStart);
assert.ok(validateStart >= 0 && validateEnd > validateStart);

const helpers = vm.runInNewContext(safeSource + `
  const allowedTypes=['Long text','Short text','Number','Date','Checkbox','Table (repeatable rows)'];
  const normalizeTableColumns=value=>Array.isArray(value)?value.map(x=>String(x??'').trim().slice(0,80)).filter(Boolean).slice(0,8):[];
  ` + parseSource + '\n' + validateSource + '\n({parseTemplateJson,validateTemplateFields});');

test('imports and preserves a teacher-authored example response', () => {
  const {parseTemplateJson} = helpers;
  const parsed = parseTemplateJson(JSON.stringify({fields:[
    {id:'objective',label:'Learning objective',type:'Long text',required:true,
      helpText:'Use an observable verb.',exampleText:'Learners classify three local plants.'}
  ]}));
  assert.equal(parsed.fields[0].exampleText, 'Learners classify three local plants.');
});

test('older template backups without examples remain compatible', () => {
  const parsed = helpers.parseTemplateJson(JSON.stringify({fields:[
    {id:'date',label:'Date',type:'Date',required:false}
  ]}));
  assert.equal(parsed.fields[0].exampleText, '');
});

test('rejects example responses longer than the supported limit', () => {
  const parsed = helpers.parseTemplateJson(JSON.stringify({fields:[
    {id:'objective',label:'Objective',type:'Long text',required:false,exampleText:'x'.repeat(301)}
  ]}));
  assert.equal(parsed.fields[0].exampleText.length, 300);
  const issues = helpers.validateTemplateFields([{id:'x',label:'Objective',type:'Long text',required:false,exampleText:'x'.repeat(301)}]);
  assert.ok(issues.some(issue => /example response must be 300 characters or fewer/.test(issue)));
});
