'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const scriptStart = html.indexOf('<script>');
const scriptEnd = html.indexOf('</script>', scriptStart);
const script = scriptStart >= 0 && scriptEnd > scriptStart ? html.slice(scriptStart + 8, scriptEnd) : null;
assert.ok(script, 'planner application script exists');

function makeApp(initialPlans = [], opts = {}) {
  const elements = new Map();
  const listeners = {};
  for (const id of ['savedList','count','lessonForm','formHeading','importFile', 'title','language','curriculum','grade','subject','topic','duration','status','context','objectives','prior','materials','approach','activities','differentiate','assessment','reflection']) {
    elements.set(id, {id, value:'', textContent:'', innerHTML:'', className:'', files:[], addEventListener(type,fn){listeners[id+':'+type]=fn;}, click(){}, closest(){return null;}});
  }
  const store = new Map([['sem_teacher_plans_mvp_v1', JSON.stringify(initialPlans)]]);
  const localStorage = {
    getItem(k){return store.has(k)?store.get(k):null;},
    setItem(k,v){if(opts.failStorage) throw new Error('QuotaExceededError');store.set(k,String(v));}
  };
  const alerts=[];
  const confirms=[];
  const sandbox = {
    document:{getElementById:id=>elements.get(id),createElement:()=>({click(){}})},
    localStorage, console, Date, Math, Map, Set, Blob, URL:{createObjectURL:()=>'',revokeObjectURL(){}},
    confirm:()=>opts.confirmResult??true,
    alert:m=>alerts.push(String(m)),
    window:{scrollTo(){}},
  };
  vm.createContext(sandbox);
  vm.runInContext(script,sandbox);
  return {sandbox,elements,listeners,store,alerts,fire:async file=>{
    elements.get('importFile').files=[file];
    await listeners['importFile:change']({target:elements.get('importFile')});
  }};
}
const stamp='2026-12-06T09:00:00.000Z';
const plan=(id,title)=>({id,updatedAt:stamp,title,language:'English',duration:'40',status:'Draft'});
const backup=plans=>JSON.stringify({schemaVersion:1,exportedAt:stamp,plans});
const tests = [
 ['valid backup merges while replacing only matching IDs', async()=>{
   const app=makeApp([plan('keep','Keep me'),plan('same','Old title')]);
   await app.fire({size:100,text:async()=>backup([plan('same','New title'),plan('add','Added')])});
   const rows=JSON.parse(app.store.get('sem_teacher_plans_mvp_v1'));
   assert.deepEqual(rows.map(x=>x.id),['keep','same','add']);
   assert.equal(rows[1].title,'New title'); assert.equal(rows[0].title,'Keep me');
   assert.equal(vm.runInContext('plans.length', app.sandbox),3);
 }],
 ['cancel leaves stored and in-memory plans unchanged', async()=>{
   const app=makeApp([plan('keep','Keep')],{confirmResult:false});
   const before=app.store.get('sem_teacher_plans_mvp_v1');
   await app.fire({size:100,text:async()=>backup([plan('new','New')])});
   assert.equal(app.store.get('sem_teacher_plans_mvp_v1'),before);
   assert.equal(vm.runInContext('plans.length', app.sandbox),1); assert.equal(app.alerts.length,0);
 }],
 ['oversized file is rejected before reading', async()=>{
   const app=makeApp([plan('keep','Keep')]); let read=false;
   await app.fire({size:2*1024*1024+1,text:async()=>{read=true;return backup([])}});
   assert.equal(read,false); assert.equal(vm.runInContext('plans.length', app.sandbox),1);
   assert.match(app.alerts[0],/larger than 2 MB/);
 }],
 ['invalid JSON preserves existing plans', async()=>{
   const app=makeApp([plan('keep','Keep')]); const before=app.store.get('sem_teacher_plans_mvp_v1');
   await app.fire({size:20,text:async()=>'not json'});
   assert.equal(app.store.get('sem_teacher_plans_mvp_v1'),before);
   assert.equal(vm.runInContext('plans.length', app.sandbox),1); assert.match(app.alerts[0],/JSON|Unexpected|position/i);
 }],
 ['storage failure leaves in-memory plans unchanged', async()=>{
   const app=makeApp([plan('keep','Keep')],{failStorage:true});
   await app.fire({size:100,text:async()=>backup([plan('new','New')])});
   assert.equal(vm.runInContext('plans.length', app.sandbox),1); assert.equal(vm.runInContext('plans[0].id', app.sandbox),'keep');
   assert.match(app.alerts[0],/QuotaExceededError/);
 }],
 ['merged collection above 1,000 is rejected without saving', async()=>{
   const existing=Array.from({length:1000},(_,i)=>plan('old'+i,'Existing'));
   const app=makeApp(existing); const before=app.store.get('sem_teacher_plans_mvp_v1');
   await app.fire({size:100,text:async()=>backup([plan('new','New')])});
   assert.equal(app.store.get('sem_teacher_plans_mvp_v1'),before);
   assert.equal(vm.runInContext('plans.length', app.sandbox),1000);
   assert.match(app.alerts[0],/exceed 1,000/);
 }],
 ['duplicate imported IDs are rejected without saving', async()=>{
   const app=makeApp([plan('keep','Keep')]); const before=app.store.get('sem_teacher_plans_mvp_v1');
   await app.fire({size:100,text:async()=>backup([plan('dup','A'),plan('dup','B')])});
   assert.equal(app.store.get('sem_teacher_plans_mvp_v1'),before);
   assert.equal(vm.runInContext('plans.length', app.sandbox),1);
   assert.match(app.alerts[0],/Duplicate plan ID/);
 }]
];
(async()=>{let failed=0;for(const [name,fn] of tests){try{await fn();process.stdout.write('PASS '+name+'\\n')}catch(e){failed++;process.stderr.write('FAIL '+name+': '+e.message+'\\n')}}process.stdout.write(tests.length+' interaction tests; '+(tests.length-failed)+' passed; '+failed+' failed\\n');if(failed)process.exitCode=1;})();
