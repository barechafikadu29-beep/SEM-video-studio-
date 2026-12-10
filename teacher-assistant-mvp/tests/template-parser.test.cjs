const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync('teacher-assistant-mvp/template-builder.html', 'utf8');
const start = html.indexOf('function parseCsv(text){');
const end = html.indexOf('\nfunction detect(text,ext){', start);
assert.ok(start >= 0 && end > start, 'CSV parser function must exist in the builder');
const parserSource = html.slice(start, end) + '\nparseCsv;';
const parseCsv = vm.runInNewContext(parserSource);

test('parses ordinary CSV and CRLF rows', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(parseCsv('Date,Subject\r\nMonday,Science\r\n'))), [
    ['Date', 'Subject'], ['Monday', 'Science']
  ]);
});

test('supports quoted commas, escaped quotes, and embedded newlines', () => {
  const result = parseCsv('Topic,Description\nScience,"Cells, plants"\nStory,"A ""bright"" day\nfor learning"');
  assert.deepEqual(JSON.parse(JSON.stringify(result)), [
    ['Topic', 'Description'],
    ['Science', 'Cells, plants'],
    ['Story', 'A "bright" day\nfor learning']
  ]);
});

test('rejects unclosed quotation marks', () => {
  assert.throws(() => parseCsv('Topic,Description\nScience,"unfinished'), /unclosed quotation mark/);
});

test('rejects characters after a closing quote', () => {
  assert.throws(() => parseCsv('Topic,Description\nScience,"good"extra'), /extra characters/);
});

test('rejects quotation marks in the middle of an unquoted cell', () => {
  assert.throws(() => parseCsv('Topic,Description\nSci"ence,good'), /invalid position/);
});

test('rejects inconsistent column counts', () => {
  assert.throws(() => parseCsv('A,B\n1,2\n3,4,5'), /row 3 has 3 columns/);
});

test('allows blank lines without changing the header column count', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(parseCsv('A,B\n\n1,2\n'))), [['A', 'B'], ['1', '2']]);
});


test('detects a header-only CSV as a valid teacher-owned template', () => {
  const detectStart = html.indexOf('function detect(text,ext){');
  const detectEnd = html.indexOf('\nfunction renderFields(){', detectStart);
  assert.ok(detectStart >= 0 && detectEnd > detectStart, 'template detector must exist in the builder');
  const detectorSource = html.slice(detectStart, detectEnd) + '\ndetect;';
  const safeStart = html.indexOf('function safeText(v){');
  const safeEnd = html.indexOf('\nfunction setStatus', safeStart);
  const safeTextSource = html.slice(safeStart, safeEnd);
  const detect = vm.runInNewContext(safeTextSource + '; const parseCsv = ' +
    parseCsv.toString() + '; ' + detectorSource);
  assert.deepEqual(JSON.parse(JSON.stringify(detect('Date,Grade,Subject,Learning outcomes', 'csv'))), [
    { id: 'f1', label: 'Date', type: 'Long text', required: false },
    { id: 'f2', label: 'Grade', type: 'Long text', required: false },
    { id: 'f3', label: 'Subject', type: 'Long text', required: false },
    { id: 'f4', label: 'Learning outcomes', type: 'Long text', required: false }
  ]);
});


test('restores a bounded teacher-approved template from local browser storage', () => {
  const restoreStart = html.indexOf('function restoreSavedTemplate(){');
  const restoreEnd = html.indexOf('\nrenderSaved();', restoreStart);
  assert.ok(restoreStart >= 0 && restoreEnd > restoreStart, 'saved template restore function must exist');
  const restoreSource = html.slice(restoreStart, restoreEnd);
  const safeStart = html.indexOf('function safeText(v){');
  const safeEnd = html.indexOf('\nfunction setStatus', safeStart);
  const safeSource = html.slice(safeStart, safeEnd);
  const saved = {
    name: 'My school format',
    language: 'Afaan Oromoo',
    version: 2,
    fields: [
      { id: 'date', label: 'Guyyaa', type: 'Date', required: true },
      { id: 'objective', label: 'Kaayyoo barnootaa', type: 'Long text', required: false }
    ]
  };
  const source = `
    const TEMPLATE_KEY='template-key';
    const allowedTypes=['Long text','Short text','Number','Date','Checkbox'];
    let fields=[],template={};
    const elements={};
    const localStorage={getItem:()=>${JSON.stringify(JSON.stringify(saved))}};
    const $=id=>elements[id]||(elements[id]={textContent:'',classList:{remove(){}}});
    let rendered=false;
    function renderDynamicForm(){rendered=true}
    function setStatus(id,message){elements[id]=elements[id]||{};elements[id].textContent=message}
    ` + safeSource + restoreSource + `
    restoreSavedTemplate();
    ({fields,template,rendered,summary:elements.confirmedSummary.textContent});
  `;
  const result = vm.runInNewContext(source);
  assert.equal(result.rendered, true);
  assert.equal(result.template.name, 'My school format');
  assert.equal(result.template.language, 'Afaan Oromoo');
  assert.equal(result.fields.length, 2);
  assert.equal(result.fields[0].label, 'Guyyaa');
  assert.match(result.summary, /restored saved template/);
});

test('ignores malformed or oversized saved template structures', () => {
  const restoreStart = html.indexOf('function restoreSavedTemplate(){');
  const restoreEnd = html.indexOf('\nrenderSaved();', restoreStart);
  const restoreSource = html.slice(restoreStart, restoreEnd);
  const safeStart = html.indexOf('function safeText(v){');
  const safeEnd = html.indexOf('\nfunction setStatus', safeStart);
  const safeSource = html.slice(safeStart, safeEnd);
  const oversized = { name: 'Too many', fields: Array.from({length:61},(_,i)=>({id:'f'+i,label:'Field '+i})) };
  const source = `
    const TEMPLATE_KEY='template-key';
    const allowedTypes=['Long text','Short text','Number','Date','Checkbox'];
    let fields=[],template={};
    const elements={};
    const localStorage={getItem:()=>${JSON.stringify(JSON.stringify(oversized))}};
    const $=id=>elements[id]||(elements[id]={textContent:'',classList:{remove(){}}});
    let rendered=false;
    function renderDynamicForm(){rendered=true}
    function setStatus(id,message){elements[id]=elements[id]||{};elements[id].textContent=message}
    ` + safeSource + restoreSource + `
    restoreSavedTemplate();
    ({fields,template,rendered});
  `;
  const result = vm.runInNewContext(source);
  assert.equal(result.rendered, false);
  assert.equal(result.fields.length, 0);
});


test('imports a valid SEM template JSON backup with bounded, normalized fields', () => {
  const start = html.indexOf('function parseTemplateJson(source){');
  const end = html.indexOf('\nfunction detect(text,ext){', start);
  assert.ok(start >= 0 && end > start, 'template JSON parser must exist in the builder');
  const safeStart = html.indexOf('function safeText(v){');
  const safeEnd = html.indexOf('\nfunction setStatus', safeStart);
  const safeSource = html.slice(safeStart, safeEnd);
  const parserSource = html.slice(start, end);
  const parseTemplateJson = vm.runInNewContext(safeSource + `
    const allowedTypes=['Long text','Short text','Number','Date','Checkbox'];
    ` + parserSource + '\nparseTemplateJson;');
  const result = parseTemplateJson(JSON.stringify({
    name: 'My school template',
    language: 'Afaan Oromoo',
    version: 3,
    fields: [
      {id:'objective',label:'Kaayyoo barnootaa',type:'Long text',required:true},
      {id:'date',label:'Guyyaa',type:'Date',required:false}
    ]
  }));
  assert.equal(result.name, 'My school template');
  assert.equal(result.language, 'Afaan Oromoo');
  assert.equal(result.version, 3);
  assert.equal(result.fields.length, 2);
  assert.equal(result.fields[0].required, true);
});

test('rejects malformed, oversized, duplicate-ID and unsupported template JSON', () => {
  const start = html.indexOf('function parseTemplateJson(source){');
  const end = html.indexOf('\nfunction detect(text,ext){', start);
  const safeStart = html.indexOf('function safeText(v){');
  const safeEnd = html.indexOf('\nfunction setStatus', safeStart);
  const safeSource = html.slice(safeStart, safeEnd);
  const parserSource = html.slice(start, end);
  const parseTemplateJson = vm.runInNewContext(safeSource + `
    const allowedTypes=['Long text','Short text','Number','Date','Checkbox'];
    ` + parserSource + '\nparseTemplateJson;');
  assert.throws(() => parseTemplateJson('{broken'), /not valid JSON/);
  assert.throws(() => parseTemplateJson('x'.repeat(256*1024+1)), /no larger than 256 KB/);
  assert.throws(() => parseTemplateJson(JSON.stringify({fields:[
    {id:'same',label:'A',type:'Long text',required:false},
    {id:'same',label:'B',type:'Long text',required:false}
  ]})), /unique/);
  assert.throws(() => parseTemplateJson(JSON.stringify({fields:[
    {id:'x',label:'A',type:'Script',required:false}
  ]})), /unsupported answer type/);
  assert.throws(() => parseTemplateJson(JSON.stringify({fields:[
    {id:'x',label:'A',type:'Long text'}
  ]})), /explicitly define/);
});


test('round-trips the exact SEM template backup envelope and multilingual section labels', () => {
  const start = html.indexOf('function parseTemplateJson(source){');
  const end = html.indexOf('\nfunction detect(text,ext){', start);
  const safeStart = html.indexOf('function safeText(v){');
  const safeEnd = html.indexOf('\nfunction setStatus', safeStart);
  const safeSource = html.slice(safeStart, safeEnd);
  const parserSource = html.slice(start, end);
  const parseTemplateJson = vm.runInNewContext(safeSource + `
    const allowedTypes=['Long text','Short text','Number','Date','Checkbox'];
    ` + parserSource + '\nparseTemplateJson;');
  const exported = {
    format: 'SEM-template',
    version: 1,
    name: 'Karoora barnootaa',
    language: 'Afaan Oromoo',
    fields: [
      {id:'kaayyoo',label:'Kaayyoo barnootaa',type:'Long text',required:true},
      {id:'ግብ',label:'የትምህርት ዓላማ',type:'Short text',required:false},
      {id:'objective',label:'Learning objective',type:'Checkbox',required:false}
    ],
    exportedAt: '2026-12-10T00:00:00.000Z'
  };
  const restored = parseTemplateJson(JSON.stringify(exported));
  assert.equal(restored.name, exported.name);
  assert.equal(restored.language, exported.language);
  assert.deepEqual(JSON.parse(JSON.stringify(restored.fields)), exported.fields);
});

test('accepts the documented wrapped template shape without mutating source fields', () => {
  const start = html.indexOf('function parseTemplateJson(source){');
  const end = html.indexOf('\nfunction detect(text,ext){', start);
  const safeStart = html.indexOf('function safeText(v){');
  const safeEnd = html.indexOf('\nfunction setStatus', safeStart);
  const safeSource = html.slice(safeStart, safeEnd);
  const parserSource = html.slice(start, end);
  const parseTemplateJson = vm.runInNewContext(safeSource + `
    const allowedTypes=['Long text','Short text','Number','Date','Checkbox'];
    ` + parserSource + '\nparseTemplateJson;');
  const original = {
    name: 'Amharic format',
    language: 'Amharic',
    version: 4,
    fields: [{id:'lesson',label:'የትምህርት ሂደት',type:'Long text',required:true}]
  };
  const input = {template: original, metadata:{createdBy:'teacher'}};
  const before = JSON.stringify(input);
  const restored = parseTemplateJson(JSON.stringify(input));
  assert.equal(JSON.stringify(input), before);
  assert.equal(restored.name, original.name);
  assert.equal(restored.version, original.version);
  assert.deepEqual(JSON.parse(JSON.stringify(restored.fields)), original.fields);
});

test('rejects empty and over-limit template field collections', () => {
  const start = html.indexOf('function parseTemplateJson(source){');
  const end = html.indexOf('\nfunction detect(text,ext){', start);
  const safeStart = html.indexOf('function safeText(v){');
  const safeEnd = html.indexOf('\nfunction setStatus', safeStart);
  const safeSource = html.slice(safeStart, safeEnd);
  const parserSource = html.slice(start, end);
  const parseTemplateJson = vm.runInNewContext(safeSource + `
    const allowedTypes=['Long text','Short text','Number','Date','Checkbox'];
    ` + parserSource + '\nparseTemplateJson;');
  assert.throws(() => parseTemplateJson(JSON.stringify({fields:[]})), /between 1 and 60/);
  assert.throws(() => parseTemplateJson(JSON.stringify({fields:Array.from({length:61},(_,i)=>({
    id:'f'+i,label:'Field '+i,type:'Long text',required:false
  }))})), /between 1 and 60/);
});


test('defaults a missing legacy template version without changing its language or fields', () => {
  const start = html.indexOf('function parseTemplateJson(source){');
  const end = html.indexOf('\nfunction detect(text,ext){', start);
  const safeStart = html.indexOf('function safeText(v){');
  const safeEnd = html.indexOf('\nfunction setStatus', safeStart);
  const safeSource = html.slice(safeStart, safeEnd);
  const parserSource = html.slice(start, end);
  const parseTemplateJson = vm.runInNewContext(safeSource + `
    const allowedTypes=['Long text','Short text','Number','Date','Checkbox'];
    ` + parserSource + '\\nparseTemplateJson;');
  const legacy = {
    name: 'Tigrigna plan',
    language: 'Tigrigna',
    fields: [{id:'lesson',label:'ትምህርቲ',type:'Long text',required:false}]
  };
  const restored = parseTemplateJson(JSON.stringify(legacy));
  assert.equal(restored.version, 1);
  assert.equal(restored.language, 'Tigrigna');
  assert.deepEqual(JSON.parse(JSON.stringify(restored.fields)), legacy.fields);
});
