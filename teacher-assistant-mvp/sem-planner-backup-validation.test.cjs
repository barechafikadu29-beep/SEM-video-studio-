'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync(require('node:path').join(__dirname, 'index.html'), 'utf8');
const match = html.match(/\/\/ BACKUP_VALIDATION_START([\s\S]*?)\/\/ BACKUP_VALIDATION_END/);
assert.ok(match, 'backup validation block exists');
const sandbox = { fields: ['title','language','curriculum','grade','subject','topic','duration','status','context','objectives','prior','materials','approach','activities','differentiate','assessment','reflection'], MAX_PLANS: 1000, MAX_FIELD_LENGTH: 12000 };
vm.runInNewContext(match[1] + '\nglobalThis.parseBackup = parseBackup;', sandbox);
const parseBackup = sandbox.parseBackup;
const iso = '2026-12-06T09:00:00.000Z';
const valid = (id='plan_1') => ({id,updatedAt:iso,title:'Fractions',duration:'40',status:'Draft'});
const envelope = plans => ({schemaVersion:1,exportedAt:iso,plans});
const tests = [
  ['accepts legacy arrays and normalizes allowlisted fields', () => { const r=parseBackup([valid()]); assert.equal(r.length,1); assert.equal(r[0].title,'Fractions'); }],
  ['accepts a valid versioned envelope', () => assert.equal(parseBackup(envelope([valid()])).length,1)],
  ['rejects unsupported schema versions and invalid roots', () => { assert.throws(()=>parseBackup({schemaVersion:2,plans:[]})); assert.throws(()=>parseBackup('[]')); }],
  ['rejects extra envelope properties', () => assert.throws(()=>parseBackup({...envelope([]),owner:'someone'}))],
  ['rejects invalid or missing export timestamps', () => { assert.throws(()=>parseBackup({schemaVersion:1,plans:[]})); assert.throws(()=>parseBackup(envelope([]) && {...envelope([]),exportedAt:'not-a-date'})); }],
  ['rejects hostile and malformed IDs', () => { for(const id of ['<img>','a b','x'.repeat(101),'']) assert.throws(()=>parseBackup([valid(id)])); }],
  ['rejects duplicate imported IDs', () => assert.throws(()=>parseBackup([valid(),valid()]))],
  ['rejects unknown plan fields', () => assert.throws(()=>parseBackup([{...valid(),isAdmin:true}]))],
  ['rejects invalid updatedAt rather than silently blanking it', () => assert.throws(()=>parseBackup([{...valid(),updatedAt:'bad'}]))],
  ['rejects invalid types, oversized fields, duration and status', () => { assert.throws(()=>parseBackup([{...valid(),title:{x:1}}])); assert.throws(()=>parseBackup([{...valid(),title:'x'.repeat(12001)}])); assert.throws(()=>parseBackup([{...valid(),duration:'999'}])); assert.throws(()=>parseBackup([{...valid(),status:'Published'}])); }],
  ['rejects more than 1,000 records', () => assert.throws(()=>parseBackup(Array.from({length:1001},(_,i)=>valid('p'+i))))],
  ['accepts numeric field values and optional updatedAt omission', () => { const r=parseBackup([{id:'p2',duration:40}]); assert.equal(r[0].duration,'40'); assert.equal(r[0].updatedAt,''); }]
];
let failed=0;
for (const [name,fn] of tests) { try { fn(); process.stdout.write('PASS '+name+'\n'); } catch (error) { failed++; process.stderr.write('FAIL '+name+': '+error.message+'\n'); } }
process.stdout.write(tests.length+' tests; '+(tests.length-failed)+' passed; '+failed+' failed\n');
if (failed) process.exitCode=1;
