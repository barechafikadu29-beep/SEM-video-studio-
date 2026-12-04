'use strict';
const { test, expect } = require('@playwright/test');

async function openApp(page, query='') {
  await page.route('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2', route =>
    route.fulfill({ status:200, contentType:'text/javascript', body:"(function(){\n  let session={user:{id:'account-A'}};\n  const reads=[],upserts=[];\n  const holdReads=new URLSearchParams(location.search).has('holdReads');\n  let holdUpserts=false;\n  window.__mock={\n    reads,upserts,signOutCalls:0,\n    resolveReads(rowsByTable){for(const item of reads.splice(0))item.resolve({data:rowsByTable[item.table]||[],error:null});},\n    releaseUpserts(){for(const item of upserts.splice(0))item.resolve({error:null});},\n    setHoldUpserts(value){holdUpserts=value;},\n    setSession(userId){session=userId?{user:{id:userId}}:null;}\n  };\n  window.supabase={createClient(){return {\n    auth:{\n      async getSession(){return {data:{session}};},\n      async signOut(){window.__mock.signOutCalls++;session=null;return {error:null};},\n      async signInWithPassword(){session={user:{id:'account-B'}};return {data:{session},error:null};},\n      async signUp(){session={user:{id:'account-B'}};return {data:{session},error:null};}\n    },\n    from(table){return {\n      select(){return this;},order(){return this;},\n      then(resolve,reject){const promise=new Promise(done=>{if(holdReads)reads.push({table,resolve:done});else done({data:[],error:null});});return promise.then(resolve,reject);},\n      upsert(rows){if(holdUpserts)return new Promise(resolve=>upserts.push({table,rows,resolve}));return Promise.resolve({error:null});}\n    };}\n  };}};\n})();" })
  );
  await page.goto('http://127.0.0.1:4173/sem-studio.html'+query);
}

test('sign-out waits for delayed cloud reads and discards the old account response', async ({ page }) => {
  await openApp(page,'?holdReads=1');
  await page.waitForFunction(() => window.__mock && window.__mock.reads.length===3);
  await page.locator('#signOutBtn').click();
  await page.waitForFunction(() => document.querySelector('#signOutBtn').disabled);
  expect(await page.evaluate(() => window.__mock.signOutCalls)).toBe(0);
  await page.evaluate(() => window.__mock.resolveReads({
    sem_scripts:[{id:'remote-A-only',title:'ACCOUNT-A-PRIVATE-MARKER',script_text:'A secret'}],
    sem_content_plans:[],sem_media_assets:[]
  }));
  await expect.poll(() => page.evaluate(() => window.__mock.signOutCalls)).toBe(1);
  const state=await page.evaluate(() => ({
    user:currentUser,activeKey:activeStorageKey,
    hasA:data.episodes.some(x=>x.title==='ACCOUNT-A-PRIVATE-MARKER'),
    scoped:localStorage.getItem('semStudioV1:account-A')
  }));
  expect(state.user).toBeNull();
  expect(state.activeKey).toBe('semStudioV1');
  expect(state.hasA).toBeFalsy();
  expect(state.scoped||'').not.toContain('ACCOUNT-A-PRIVATE-MARKER');
});

test('sign-out waits for an in-flight upsert before changing auth session', async ({ page }) => {
  await openApp(page);
  await page.waitForFunction(() => document.querySelector('#cloudStatus').textContent==='Cloud synced');
  await page.evaluate(() => {
    window.__mock.setHoldUpserts(true);
    data.episodes.push({id:'local-pending-save',title:'Pending local work',category:'Education',language:'English',format:'9:16',status:'Draft',body:'Must remain local'});
    window.savePromise=save();
  });
  await page.waitForFunction(() => window.__mock.upserts.length===1);
  await page.locator('#signOutBtn').click();
  await expect.poll(() => page.evaluate(() => window.__mock.signOutCalls)).toBe(0);
  const saved=await page.evaluate(() => JSON.parse(localStorage.getItem('semStudioV1:account-A')||'{}'));
  expect(saved.episodes.some(x=>x.title==='Pending local work')).toBeTruthy();
  await page.evaluate(() => window.__mock.releaseUpserts());
  await expect.poll(() => page.evaluate(() => window.__mock.signOutCalls)).toBe(1);
  expect(await page.evaluate(() => currentUser===null)).toBeTruthy();
});
