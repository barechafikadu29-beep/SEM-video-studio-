'use strict';
const test=require('node:test'); const assert=require('node:assert/strict');
const fs=require('node:fs'); const http=require('node:http'); const path=require('node:path');
const {chromium}=require('playwright'); const root=path.resolve(__dirname,'..');
let server,browser,baseUrl;
function startServer(){return http.createServer((req,res)=>{
 const pathname=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
 const file=path.resolve(root,'.'+pathname);
 if(file!==root&&!file.startsWith(root+path.sep)){res.writeHead(403).end('Forbidden');return;}
 fs.readFile(file,(err,data)=>{if(err)return res.writeHead(404).end('Not found');
 res.writeHead(200,{'content-type':file.endsWith('.cjs')||file.endsWith('.js')?'text/javascript; charset=utf-8':'text/html; charset=utf-8','cache-control':'no-store'});res.end(data);});
});}
test.before(async()=>{server=startServer();await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});baseUrl='http://127.0.0.1:'+server.address().port;browser=await chromium.launch({headless:true});});
test.after(async()=>{if(browser)await browser.close();if(server)await new Promise(resolve=>server.close(resolve));});
test('shared browser modules persist interface locale without changing lesson language or lesson data',async()=>{
 const context=await browser.newContext();const page=await context.newPage();
 try{
  await page.goto(baseUrl+'/tests/fixtures/interface-locale-shared-modules.html');
  const lesson=JSON.stringify([{id:'synthetic-1',title:'Barnoota',language:'Afaan Oromoo'}]);
  await page.evaluate(v=>localStorage.setItem('sem_teacher_plans_mvp_v1',v),lesson);
  const result=await page.evaluate(()=>{
   const api=window.SEMInterfaceLocale;const resolver=window.semTestResolver;
   api.writePreference(localStorage,'OM-ET');
   return {loaded:!!api,normalized:api.normalizeLocale('om-ET'),translated:resolver.translate('am','save'),
    fallback:resolver.translate('om','cancel'),lessonLanguage:document.querySelector('#language').value,
    lessonData:localStorage.getItem('sem_teacher_plans_mvp_v1'),preference:api.readPreference(localStorage)};
  });
  assert.deepEqual(result,{loaded:true,normalized:'om',translated:'አስቀምጥ',fallback:'Cancel',
   lessonLanguage:'English',lessonData:lesson,preference:{locale:'om',storageAvailable:true,usedFallback:false}});
  await page.reload();
  const after=await page.evaluate(()=>({preference:window.SEMInterfaceLocale.readPreference(localStorage),
   lessonLanguage:document.querySelector('#language').value,lessonData:localStorage.getItem('sem_teacher_plans_mvp_v1')}));
  assert.deepEqual(after,{preference:{locale:'om',storageAvailable:true,usedFallback:false},lessonLanguage:'English',lessonData:lesson});
 }finally{await context.close();}
});
test('browser facade exposes the shared APIs after dependencies load',async()=>{
 const page=await browser.newPage();try{await page.goto(baseUrl+'/tests/fixtures/interface-locale-shared-modules.html');
 const loaded=await page.evaluate(()=>[typeof SEMInterfaceLocaleResolver,typeof SEMInterfaceLocalePreference,typeof SEMInterfaceLocale]);
 assert.deepEqual(loaded,['object','object','object']);}finally{await page.close();}
});
test('storage failures fall back safely and never access the lesson-plan key', async () => {
  const page = await browser.newPage();
  try {
    await page.goto(baseUrl + '/tests/fixtures/interface-locale-shared-modules.html');
    const outcome = await page.evaluate(() => {
      const calls = [];
      const failingStorage = {
        getItem(key) {
          calls.push(['get', key]);
          throw new DOMException('blocked', 'SecurityError');
        },
        setItem(key, value) {
          calls.push(['set', key, value]);
          throw new DOMException('quota', 'QuotaExceededError');
        }
      };
      const api = window.SEMInterfaceLocale;
      const read = api.readPreference(failingStorage);
      const write = api.writePreference(failingStorage, 'ti');
      const invalidWrite = api.writePreference({
        setItem(key, value) { calls.push(['invalid-set', key, value]); }
      }, 'fr');
      return { read, write, invalidWrite, calls, preferenceKey: api.PREFERENCE_KEY };
    });
    assert.deepEqual(outcome.read, { locale: 'en', storageAvailable: false, usedFallback: true });
    assert.equal(outcome.write, false);
    assert.equal(outcome.invalidWrite, false);
    assert.deepEqual(outcome.calls, [
      ['get', 'sem_interface_locale_v1'],
      ['set', 'sem_interface_locale_v1', 'ti']
    ]);
    assert.equal(outcome.calls.every(call => call[1] === outcome.preferenceKey), true);
  } finally {
    await page.close();
  }
});
