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
    { id: 'f1', label: 'Date', type: 'Long text', required: false, helpText: '', exampleText: '', level: 0 },
    { id: 'f2', label: 'Grade', type: 'Long text', required: false, helpText: '', exampleText: '', level: 0 },
    { id: 'f3', label: 'Subject', type: 'Long text', required: false, helpText: '', exampleText: '', level: 0 },
    { id: 'f4', label: 'Learning outcomes', type: 'Long text', required: false, helpText: '', exampleText: '', level: 0 }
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
    const allowedTypes=['Long text','Short text','Number','Date','Checkbox','Table (repeatable rows)'];
    const normalizeTableColumns=value=>Array.isArray(value)?value.map(x=>String(x??'').trim().slice(0,80)).filter(Boolean).slice(0,9):[];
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
    const allowedTypes=['Long text','Short text','Number','Date','Checkbox','Table (repeatable rows)'];
    const normalizeTableColumns=value=>Array.isArray(value)?value.map(x=>String(x??'').trim().slice(0,80)).filter(Boolean).slice(0,9):[];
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
    const allowedTypes=['Long text','Short text','Number','Date','Checkbox','Table (repeatable rows)'];
    const normalizeTableColumns=value=>Array.isArray(value)?value.map(x=>String(x??'').trim().slice(0,80)).filter(Boolean).slice(0,9):[];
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
    const allowedTypes=['Long text','Short text','Number','Date','Checkbox','Table (repeatable rows)'];
    const normalizeTableColumns=value=>Array.isArray(value)?value.map(x=>String(x??'').trim().slice(0,80)).filter(Boolean).slice(0,9):[];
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


test('imports a template from a supported template envelope and rejects empty or excessive field lists', () => {
  const start = html.indexOf('function parseTemplateJson(source){');
  const end = html.indexOf('\nfunction detect(text,ext){', start);
  const safeStart = html.indexOf('function safeText(v){');
  const safeEnd = html.indexOf('\nfunction setStatus', safeStart);
  const safeSource = html.slice(safeStart, safeEnd);
  const parserSource = html.slice(start, end);
  const parseTemplateJson = vm.runInNewContext(safeSource + `
    const allowedTypes=['Long text','Short text','Number','Date','Checkbox','Table (repeatable rows)'];
    const normalizeTableColumns=value=>Array.isArray(value)?value.map(x=>String(x??'').trim().slice(0,80)).filter(Boolean).slice(0,9):[];
    ` + parserSource + '\nparseTemplateJson;');
  const nested = parseTemplateJson(JSON.stringify({template:{
    name:'Envelope template',language:'Amharic',fields:[
      {id:'topic',label:'ርዕስ',type:'Short text',required:true}
    ]
  }}));
  assert.equal(nested.name,'Envelope template');
  assert.equal(nested.fields[0].label,'ርዕስ');
  assert.throws(()=>parseTemplateJson(JSON.stringify({fields:[]})),/between 1 and 60/);
  assert.throws(()=>parseTemplateJson(JSON.stringify({fields:Array.from({length:61},(_,i)=>({
    id:'f'+i,label:'Field '+i,type:'Long text',required:false
  }))})),/between 1 and 60/);
});


test('source preview supports structured CSV and Markdown using safe DOM text rendering', () => {
  const start = html.indexOf('function renderSourcePreview(sourceText,format){');
  const end = html.indexOf('\nfunction startReview', start);
  assert.ok(start >= 0 && end > start, 'source preview renderer must exist');
  const renderer = html.slice(start, end);
  assert.match(renderer, /if\(format==='csv'\)/);
  assert.match(renderer, /createElement\('table'\)/);
  assert.match(renderer, /startsWith\('\|'\)/);
  assert.match(renderer, /createElement\('ul'\)/);
  assert.match(renderer, /textContent/);
  assert.doesNotMatch(renderer, /innerHTML|insertAdjacentHTML|outerHTML/);
});


test('template field review controls have explicit accessible label associations', () => {
  const start = html.indexOf('function renderFields(){');
  const end = html.indexOf('\nfunction renderSourcePreview', start);
  assert.ok(start >= 0 && end > start, 'field renderer must exist');
  const renderer = html.slice(start, end);
  assert.match(renderer, /lab\.htmlFor=input\.id/);
  assert.match(renderer, /tl\.htmlFor=select\.id/);
  assert.match(renderer, /req\.htmlFor=cb\.id/);
  assert.match(renderer, /Move '\+safeText\(f\.label\)/);
  assert.match(renderer, /del\.setAttribute\('aria-label','Remove '\+safeText\(f\.label\)\)/);
});


test('renders Markdown previews as DOM text without interpreting uploaded markup', () => {
  const start = html.indexOf('function renderSourcePreview(sourceText,format){');
  const end = html.indexOf('\nfunction startReview', start);
  assert.ok(start >= 0 && end > start, 'source preview renderer must exist');
  const renderer = html.slice(start, end);
  const result = vm.runInNewContext(`
    class Element {
      constructor(tag){this.tagName=tag;this.children=[];this.textContent='';this.childNodes=this.children}
      append(...items){this.children.push(...items)}
      replaceChildren(...items){this.children=items;this.childNodes=this.children;this.textContent=''}
    }
    const host=new Element('div');
    const elements={sourcePreview:host};
    const $=id=>elements[id];
    const document={createElement:tag=>new Element(tag)};
    const safeText=v=>String(v??'').replace(/[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F]/g,'').slice(0,5000);
    const parseCsv=text=>text.split(String.fromCharCode(10)).map(line=>line.split(','));
    ` + renderer + `
    renderSourcePreview('# Objectives\\n- <img src=x onerror=alert(1)>\\n|Part|Value|\\n|---|---|\\n|Time|40 min|','md');
    ({host,renderSourcePreview});
  `);
  const host=result.host;
  const tags = Array.from(host.children,node=>node.tagName);
  assert.equal(tags.join(','),'h3,ul,table');
  const listText=host.children[1].children[0].textContent;
  assert.equal(listText,'<img src=x onerror=alert(1)>');
  assert.equal(host.children[2].children[0].children[0].children[0].textContent,'Part');
  assert.equal(host.children[2].children[1].children[0].children[0].textContent,'Time');
  result.renderSourcePreview('Date,Subject'+String.fromCharCode(10)+'Monday,Science','csv');
  assert.equal(host.children[0].tagName,'table');
  assert.equal(host.children[0].children[0].children[0].children[0].textContent,'Date');
  assert.equal(host.children[0].children[1].children[0].children[0].textContent,'Monday');
});


test('sets the source format before rendering the original teacher template preview', () => {
  assert.match(html,/function startReview\(name,lang,detected,sourceText='',sourceFormat='sample'\)/);
  assert.match(html,/detected,text,ext\);/);
  assert.doesNotMatch(html,/detected,text\);template\.sourceFormat=ext/);
  assert.match(html,/JSON\.stringify\(imported,null,2\),'sem-template-json'\)/);
});


test('warns about blank, duplicate, unsupported and excessive template sections before approval', () => {
  const start=html.indexOf('function validateTemplateFields(candidateFields){');
  const end=html.indexOf('\nfunction renderFields(){',start);
  assert.ok(start>=0&&end>start,'template field validator must exist');
  const safeStart=html.indexOf('function safeText(v){');
  const safeEnd=html.indexOf('\nfunction setStatus',safeStart);
  const source=html.slice(safeStart,safeEnd)+`
    const allowedTypes=['Long text','Short text','Number','Date','Checkbox','Table (repeatable rows)'];
    const normalizeTableColumns=value=>Array.isArray(value)?value.map(x=>String(x??'').trim().slice(0,80)).filter(Boolean).slice(0,9):[];
    `+html.slice(start,end)+'\nvalidateTemplateFields;';
  const validate=vm.runInNewContext(source);
  assert.equal(Array.from(validate([
    {label:'Objectives',type:'Long text'},
    {label:'objectives',type:'Short text'}
  ])).length,1);
  const issues=Array.from(validate([
    {label:'',type:'Long text'},
    {label:'Materials',type:'Script'}
  ]));
  assert.ok(issues.some(x=>x.includes('needs a label')));
  assert.ok(issues.some(x=>x.includes('unsupported answer type')));
  assert.ok(Array.from(validate(Array.from({length:61},(_,i)=>({
    label:'Section '+i,type:'Long text'
  })))).some(x=>x.includes('no more than 60')));
});


test('requires explicit teacher review before template approval and invalidates approval after edits', () => {
  assert.match(html,/id="reviewSummary"[^>]*aria-live="polite"/);
  assert.match(html,/id="reviewedStructure" type="checkbox"/);
  assert.match(html,/id="confirmBtn" type="button" disabled/);
  assert.match(html,/\$\('reviewedStructure'\)\.addEventListener\('change',\(\)=>\{\$\('confirmBtn'\)\.disabled=!\$\('reviewedStructure'\)\.checked\}\)/);
  assert.match(html,/function invalidateStructureReview\(\)\{\s*\$\('reviewedStructure'\)\.checked=false;\$\('confirmBtn'\)\.disabled=true;/);
  assert.match(html,/f\.label=input\.value;invalidateStructureReview\(\);updateReviewSummary\(\)/);
  assert.match(html,/f\.type=select\.value;if\(f\.type==='Section heading'\)f\.required=false;if\(f\.type==='Table \(repeatable rows\)'/);
  assert.match(html,/f\.required=cb\.checked;invalidateStructureReview\(\);updateReviewSummary\(\)/);
  assert.match(html,/Please review the original format and all detected fields before confirming/);
  assert.match(html,/sections \(.*\) • .* required • .* optional/);
});


test('clearly labels the source preview as extracted text and explains heuristic detection limits', () => {
  assert.match(html,/Extracted source-text preview \(temporary, not saved\)/);
  assert.match(html,/Section detection is a suggestion, not a complete document conversion/);
  assert.match(html,/add anything missing, and correct anything that is not a real section/);
  assert.match(html,/aria-label="Temporary extracted source-text preview"/);
});


test('includes template title and language in the review summary and invalidates acknowledgement when either changes', () => {
  assert.match(html,/Template: '\+safeText\(\$\('detectedTitle'\)\.value\)\.trim\(\)\+' • Language: '\+safeText\(\$\('templateLanguage'\)\.value\)/);
  assert.match(html,/\$\('detectedTitle'\)\.addEventListener\('input',\(\)=>\{invalidateStructureReview\(\);updateReviewSummary\(\)\}\)/);
  assert.match(html,/\$\('templateLanguage'\)\.addEventListener\('change',\(\)=>\{invalidateStructureReview\(\);updateReviewSummary\(\)\}\)/);
  assert.match(html,/checked the template title and language, compared the detected sections/);
});


test('keeps the selected or imported template language visible and consistent during review', () => {
  assert.match(html,/const reviewLanguage=safeText\(lang\|\|'English'\)\.trim\(\)\.slice\(0,60\)\|\|'English'/);
  assert.match(html,/Array\.from\(\$\('templateLanguage'\)\.options\)\.some\(option=>option\.value===reviewLanguage\)/);
  assert.match(html,/\$\('templateLanguage'\)\.append\(option\)/);
  assert.match(html,/\$\('templateLanguage'\)\.value=reviewLanguage/);
  assert.match(html,/startReview\('Sample school lesson plan',\$\('templateLanguage'\)\.value/);
});


function loadTemplateDetector() {
  const detectStart = html.indexOf('function detect(text,ext){');
  const detectEnd = html.indexOf('\nfunction validateTemplateFields', detectStart);
  assert.ok(detectStart >= 0 && detectEnd > detectStart, 'template detector must exist');
  const safeStart = html.indexOf('function safeText(v){');
  const safeEnd = html.indexOf('\nfunction setStatus', safeStart);
  const detectorSource = html.slice(detectStart, detectEnd) + '\ndetect;';
  return vm.runInNewContext(html.slice(safeStart, safeEnd) +
    '; const parseCsv = ' + parseCsv.toString() + '; ' + detectorSource);
}

test('detects numbered and nested lesson-plan headings without losing their hierarchy', () => {
  const detect = loadTemplateDetector();
  const result = detect([
    '1. Lesson preparation',
    '1.1 Learning objectives',
    '1.2 Teaching materials',
    '2) Teaching and learning process',
    '2.1 Activities',
    'II. Assessment',
    'A. Reflection'
  ].join('\n'), 'txt');
  assert.deepEqual(JSON.parse(JSON.stringify(result.map(field => field.label))), [
    '1. Lesson preparation',
    '1.1 Learning objectives',
    '1.2 Teaching materials',
    '2) Teaching and learning process',
    '2.1 Activities',
    'II. Assessment',
    'A. Reflection'
  ]);
});

test('detects common Afaan Oromoo and Amharic lesson-plan headings', () => {
  const detect = loadTemplateDetector();
  const result = detect([
    'Kaayyoo barnootaa',
    'Meeshaalee barnootaa:',
    'Gochaalee barattootaa:',
    'Madaallii:',
    'የትምህርቱ ዓላማ',
    'የትምህርት ዝግጅት:',
    'ግምገማ:'
  ].join('\n'), 'txt');
  assert.deepEqual(JSON.parse(JSON.stringify(result.map(field => field.label))), [
    'Kaayyoo barnootaa',
    'Meeshaalee barnootaa',
    'Gochaalee barattootaa',
    'Madaallii',
    'የትምህርቱ ዓላማ',
    'የትምህርት ዝግጅት',
    'ግምገማ'
  ]);
});

test('detects Markdown table column headings and ignores the separator row', () => {
  const detect = loadTemplateDetector();
  const result = detect([
    '| Time | Teacher activity | Student activity | Assessment |',
    '| --- | :---: | ---: | --- |',
    '| 10 min | Explain | Discuss | Questions |'
  ].join('\n'), 'md');
  assert.deepEqual(JSON.parse(JSON.stringify(result.map(field => field.label))), [
    'Time', 'Teacher activity', 'Student activity', 'Assessment'
  ]);
});

test('deduplicates repeated section labels without case differences', () => {
  const detect = loadTemplateDetector();
  const result = detect('## Objectives\n## objectives\n1. Assessment\n1. assessment', 'md');
  assert.deepEqual(JSON.parse(JSON.stringify(result.map(field => field.label))), [
    'Objectives', '1. Assessment'
  ]);
});


test('recognizes recurring week and day headings in English, Afaan Oromoo and Amharic', () => {
  const detect = loadTemplateDetector();
  const result = detect([
    'Week 1',
    'Week 2',
    'Day 1',
    'Day 2',
    'Monday',
    'Torban 1',
    'Guyyaa 1',
    'Wiixata',
    'ሳምንት 1',
    'ቀን 1',
    'ሰኞ'
  ].join('\n'), 'txt');
  assert.deepEqual(JSON.parse(JSON.stringify(result.map(field => field.label))), [
    'Week 1', 'Week 2', 'Day 1', 'Day 2', 'Monday',
    'Torban 1', 'Guyyaa 1', 'Wiixata', 'ሳምንት 1', 'ቀን 1', 'ሰኞ'
  ]);
});

test('deduplicates repeated daily headings while preserving distinct week and day labels', () => {
  const detect = loadTemplateDetector();
  const result = detect('Monday\nMonday\nWeek 1\nWeek 1\nDay 1\nDay 2', 'txt');
  assert.deepEqual(JSON.parse(JSON.stringify(result.map(field => field.label))), [
    'Monday', 'Week 1', 'Day 1', 'Day 2'
  ]);
});


test('imports optional teacher guidance while remaining compatible with older backups', () => {
  const start = html.indexOf('function parseTemplateJson(source){');
  const end = html.indexOf('\nfunction detect(text,ext){', start);
  const safeStart = html.indexOf('function safeText(v){');
  const safeEnd = html.indexOf('\nfunction setStatus', safeStart);
  const parserSource = html.slice(start, end);
  const safeSource = html.slice(safeStart, safeEnd);
  const parseTemplateJson = vm.runInNewContext(safeSource + `
    const allowedTypes=['Long text','Short text','Number','Date','Checkbox','Table (repeatable rows)'];
    const normalizeTableColumns=value=>Array.isArray(value)?value.map(x=>String(x??'').trim().slice(0,80)).filter(Boolean).slice(0,9):[];
    ` + parserSource + '\nparseTemplateJson;');
  const imported = parseTemplateJson(JSON.stringify({fields:[
    {id:'objective',label:'Objectives',type:'Long text',required:true,helpText:'Use observable verbs.'},
    {id:'date',label:'Date',type:'Date',required:false}
  ]}));
  assert.equal(imported.fields[0].helpText,'Use observable verbs.');
  assert.equal(imported.fields[1].helpText,'');
});

test('teacher guidance is editable during review, bounded, exported and rendered as text', () => {
  assert.match(html,/id='template-field-help-'\+i/);
  assert.match(html,/hintInput\.maxLength=300/);
  assert.match(html,/f\.helpText=hintInput\.value\.slice\(0,300\)/);
  assert.match(html,/hint\.textContent=f\.helpText/);
  assert.match(html,/helpText:safeText\(f\.helpText\|\|''\)\.trim\(\)\.slice\(0,300\)/);
  assert.match(html,/fields:fields\.map\(f=>\(\{id:f\.id,label:f\.label,type:f\.type,required:f\.type==='Section heading'\?false:Boolean\(f\.required\),helpText:/);
});


test('detects and preserves nested outline levels for numbered and Markdown headings', () => {
  const detect=loadTemplateDetector();
  const result=detect(['# Main topic','## Objectives','1. Preparation','1.1 Materials','1.1.1 Teacher resources','2. Activities','2.1 Group work','III. Assessment','A. Reflection'].join('\n'),'md');
  assert.deepEqual(JSON.parse(JSON.stringify(result.map(field=>field.level))),[0,1,0,1,2,0,1,1,1]);
});

test('imports outline levels and defaults older template backups to the main level', () => {
  const start=html.indexOf('function parseTemplateJson(source){');
  const end=html.indexOf('\nfunction detect(text,ext){',start);
  const safeStart=html.indexOf('function safeText(v){');
  const safeEnd=html.indexOf('\nfunction setStatus',safeStart);
  const parserSource=html.slice(start,end),safeSource=html.slice(safeStart,safeEnd);
  const parseTemplateJson=vm.runInNewContext(safeSource+`
    const allowedTypes=['Long text','Short text','Number','Date','Checkbox','Table (repeatable rows)'];
    const normalizeTableColumns=value=>Array.isArray(value)?value.map(x=>String(x??'').trim().slice(0,80)).filter(Boolean).slice(0,9):[];
    `+parserSource+'\nparseTemplateJson;');
  const current=parseTemplateJson(JSON.stringify({fields:[{id:'a',label:'A',type:'Long text',required:true,level:2}]}));
  const legacy=parseTemplateJson(JSON.stringify({fields:[{id:'b',label:'B',type:'Long text',required:false}]}));
  assert.equal(current.fields[0].level,2);
  assert.equal(legacy.fields[0].level,0);
  assert.throws(()=>parseTemplateJson(JSON.stringify({fields:[{id:'c',label:'C',type:'Long text',required:false,level:8}]})),/invalid outline level/);
});

test('outline level is editable and visually indented in the section review', () => {
  assert.ok(html.includes('template-field-level-'));
  assert.ok(html.includes("outlineSelect.addEventListener('change'"));
  assert.ok(html.includes('box.style.marginInlineStart'));
});


test('generated lesson-plan response fields retain the approved outline indentation', () => {
  assert.ok(html.includes("wrap.style.marginInlineStart=(Math.max(0,Math.min(5,Number(f.level)||0))*14)+'px'"));
});


test('imports repeatable table schemas and rejects invalid column definitions', () => {
  const start=html.indexOf('function parseTemplateJson(source){');
  const end=html.indexOf('\nfunction detect(text,ext){',start);
  const safeStart=html.indexOf('function safeText(v){');
  const safeEnd=html.indexOf('\nfunction setStatus',safeStart);
  const helpers=vm.runInNewContext(html.slice(safeStart,safeEnd)+`
    const allowedTypes=['Long text','Short text','Number','Date','Checkbox','Table (repeatable rows)'];
    const normalizeTableColumns=value=>Array.isArray(value)?value.map(x=>String(x??'').trim().slice(0,80)).filter(Boolean).slice(0,9):[];
    `+html.slice(start,end)+'\nparseTemplateJson;');
  const imported=helpers(JSON.stringify({fields:[{id:'activities',label:'Activities',type:'Table (repeatable rows)',required:true,tableColumns:['Time','Teacher activity','Learner activity','Assessment']}]}));
  assert.deepEqual(Array.from(imported.fields[0].tableColumns),['Time','Teacher activity','Learner activity','Assessment']);
  assert.throws(()=>helpers(JSON.stringify({fields:[{id:'bad',label:'Bad table',type:'Table (repeatable rows)',required:false,tableColumns:['Activity']}]})),/2 to 8 unique/);
  assert.throws(()=>helpers(JSON.stringify({fields:[{id:'dup',label:'Duplicate table',type:'Table (repeatable rows)',required:false,tableColumns:['Activity','activity']}]})),/2 to 8 unique/);
});

test('validates repeatable table column count and duplicate headings', () => {
  const start=html.indexOf('function validateTemplateFields(candidateFields){');
  const end=html.indexOf('\nfunction renderFields(){',start);
  const safeStart=html.indexOf('function safeText(v){');
  const safeEnd=html.indexOf('\nfunction setStatus',safeStart);
  const validate=vm.runInNewContext(html.slice(safeStart,safeEnd)+`
    const allowedTypes=['Long text','Short text','Number','Date','Checkbox','Table (repeatable rows)'];
    const normalizeTableColumns=value=>Array.isArray(value)?value.map(x=>String(x??'').trim().slice(0,80)).filter(Boolean).slice(0,9):[];
    `+html.slice(start,end)+'\nvalidateTemplateFields;');
  assert.equal(validate([{label:'Activities',type:'Table (repeatable rows)',tableColumns:['Time','Activity']}]).length,0);
  assert.ok(validate([{label:'Activities',type:'Table (repeatable rows)',tableColumns:['Activity']}]).some(x=>/between 2 and 8/.test(x)));
  assert.ok(validate([{label:'Activities',type:'Table (repeatable rows)',tableColumns:['Activity','activity']}]).some(x=>/duplicate/.test(x)));
});


test('caps repeatable table schemas at eight columns and 100 rows with bounded cell text', () => {
  const start=html.indexOf('function normalizeTableRows(value,columnCount){');
  const end=html.indexOf('\nfunction setStatus',start);
  assert.ok(start>=0&&end>start,'table row normalizer must exist');
  const normalizeRows=vm.runInNewContext(html.slice(start,end)+'\nnormalizeTableRows;');
  const normalized=normalizeRows(Array.from({length:120},()=>['x'.repeat(700),'value']),2);
  assert.equal(normalized.length,100);
  assert.equal(normalized[0][0].length,500);
  assert.equal(normalized[0][1],'value');
  const parseStart=html.indexOf('function parseTemplateJson(source){');
  const parseEnd=html.indexOf('\nfunction detect(text,ext){',parseStart);
  const safeStart=html.indexOf('function safeText(v){');
  const safeEnd=html.indexOf('\nfunction setStatus',safeStart);
  const parser=vm.runInNewContext(html.slice(safeStart,safeEnd)+`
    const allowedTypes=['Long text','Short text','Number','Date','Checkbox','Table (repeatable rows)'];
    const normalizeTableColumns=value=>Array.isArray(value)?value.map(x=>String(x??'').trim().slice(0,80)).filter(Boolean).slice(0,9):[];
    `+html.slice(parseStart,parseEnd)+'\nparseTemplateJson;');
  assert.throws(()=>parser(JSON.stringify({fields:[{id:'wide',label:'Wide table',type:'Table (repeatable rows)',required:false,tableColumns:Array.from({length:9},(_,i)=>'Column '+i)}]})),/2 to 8 unique/);
});


test('supports heading-only sections without requiring or collecting an answer', () => {
  const start=html.indexOf('function parseTemplateJson(source){');
  const end=html.indexOf('\nfunction detect(text,ext){',start);
  const safeStart=html.indexOf('function safeText(v){');
  const safeEnd=html.indexOf('\nfunction setStatus',safeStart);
  assert.ok(start>=0&&end>start,'template backup parser must exist');
  const parse=vm.runInNewContext(html.slice(safeStart,safeEnd)+`
    const allowedTypes=['Long text','Short text','Number','Date','Checkbox','Table (repeatable rows)','Section heading'];
    const normalizeTableColumns=value=>Array.isArray(value)?value.map(x=>String(x??'').trim().slice(0,80)).filter(Boolean).slice(0,9):[];
    `+html.slice(start,end)+'\nparseTemplateJson;');
  const imported=parse(JSON.stringify({fields:[
    {id:'part-a',label:'Part A: Preparation',type:'Section heading',required:false,level:0},
    {id:'objective',label:'Learning objective',type:'Long text',required:true,level:1}
  ]}));
  assert.equal(imported.fields[0].type,'Section heading');
  assert.equal(imported.fields[0].required,false);
  assert.equal(imported.fields[1].type,'Long text');
  assert.throws(()=>parse(JSON.stringify({fields:[
    {id:'bad-heading',label:'Invalid heading',type:'Section heading',required:true}
  ]})),/heading and cannot require an answer/);
  assert.match(html,/if\(f\.type==='Section heading'\)return;/);
  assert.match(html,/document\.createElement\('h'\+Math\.min\(6,3\+/);
  assert.match(html,/No response required/);
  assert.match(html,/response fields, '\+headingCount\+' headings/);
});
