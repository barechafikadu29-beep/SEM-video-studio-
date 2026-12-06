'use strict';
const { test, expect } = require('@playwright/test');

async function openApp(page, query='') {
  await page.route('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2', route =>
    route.fulfill({ status:200, contentType:'text/javascript', body:"(function(){\n  let session={user:{id:'account-A'}};\n  const reads=[],upserts=[],deletes=[];\n  let holdReads=new URLSearchParams(location.search).has('holdReads');\n  let holdUpserts=false,holdDeletes=false,holdSignOut=false,pendingSignOut=null;\n  window.__mock={\n    reads,upserts,deletes,signOutCalls:0,signInCalls:0,selectCalls:0,upsertCalls:0,\n    resolveReads(rowsByTable){for(const item of reads.splice(0))item.resolve({data:rowsByTable[item.table]||[],error:null});},\n    rejectReads(message){for(const item of reads.splice(0))item.resolve({data:null,error:{message}});},\n    releaseUpserts(){for(const item of upserts.splice(0))item.resolve({error:null});},\n    failUpserts(message){for(const item of upserts.splice(0))item.resolve({error:{message}});},\n    releaseDeletes(){for(const item of deletes.splice(0))item.resolve({error:null});},\n    setHoldUpserts(value){holdUpserts=value;},\n    setHoldDeletes(value){holdDeletes=value;},\n    setHoldReads(value){holdReads=value;},\n    setHoldSignOut(value){holdSignOut=value;},\n    releaseSignOut(){if(pendingSignOut){const finish=pendingSignOut;pendingSignOut=null;finish();}},\n    setSession(userId){session=userId?{user:{id:userId}}:null;},\n    emitAuth(event){if(window.__authCallback)window.__authCallback(event,session);}\n  };\n  window.supabase={createClient(){return {\n    auth:{\n      authCallback:null,\n      onAuthStateChange(callback){window.__authCallback=callback;return {data:{subscription:{unsubscribe(){}}}};},\n      async getSession(){return {data:{session}};},\n      async signOut(){window.__mock.signOutCalls++;if(holdSignOut)return new Promise(resolve=>{pendingSignOut=()=>{session=null;resolve({error:null});};});session=null;return {error:null};},\n      async signInWithPassword(){window.__mock.signInCalls++;session={user:{id:'account-B'}};return {data:{session},error:null};},\n      async signUp(){session={user:{id:'account-B'}};return {data:{session},error:null};}\n    },\n    from(table){return {\n      select(){window.__mock.selectCalls++;return this;},order(){return this;},\n      then(resolve,reject){const promise=new Promise(done=>{if(holdReads)reads.push({table,resolve:done});else done({data:[],error:null});});return promise.then(resolve,reject);},\n      upsert(rows){window.__mock.upsertCalls++;if(holdUpserts)return new Promise(resolve=>upserts.push({table,rows,resolve}));return Promise.resolve({error:null});},\n      delete(){const filters=[];const builder={eq(column,value){filters.push([column,value]);return builder;},then(resolve,reject){const promise=new Promise(done=>{if(holdDeletes)deletes.push({table,filters,resolve:done});else done({error:null});});return promise.then(resolve,reject);}};return builder;}\n    };}\n  };}};\n})();" })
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

test('sign-out drains a pending account-scoped cloud delete', async ({ page }) => {
  await openApp(page);
  await page.waitForFunction(() => document.querySelector('#cloudStatus').textContent==='Cloud synced');
  const planId='11111111-1111-4111-8111-111111111111';
  await page.evaluate(planId => {
    window.__mock.setHoldDeletes(true);
    data.plans.push({id:planId,title:'Account A delete test',date:'2026-12-04',platform:'YouTube',language:'English'});
    localStorage.setItem(activeStorageKey,JSON.stringify(data));
    window.deletePromise=removePlan(planId);
  },planId);
  await page.waitForFunction(() => window.__mock.deletes.length===1);
  await page.locator('#signOutBtn').click();
  await page.waitForFunction(() => document.querySelector('#signOutBtn').disabled);
  expect(await page.evaluate(() => window.__mock.signOutCalls)).toBe(0);
  const before=await page.evaluate(() => JSON.parse(localStorage.getItem('semStudioV1:account-A')||'{}'));
  expect(before.plans.some(x=>x.title==='Account A delete test')).toBeFalsy();
  await page.evaluate(() => window.__mock.releaseDeletes());
  await expect.poll(() => page.evaluate(() => window.__mock.signOutCalls)).toBe(1);
  expect(await page.evaluate(() => currentUser===null)).toBeTruthy();
});

test('account B activates only after account A cloud reads drain', async ({ page }) => {
  await openApp(page,'?holdReads=1');
  await page.waitForFunction(() => window.__mock && window.__mock.reads.length===3);
  await page.evaluate(() => {
    window.__mock.setSession('account-B');
    window.__mock.setHoldReads(false);
    window.switchPromise=startAuth();
  });
  await expect.poll(() => page.evaluate(() => currentUser && currentUser.id)).toBe('account-A');
  await page.evaluate(() => window.__mock.resolveReads({
    sem_scripts:[{id:'remote-A-switch',title:'ACCOUNT-A-SWITCH-MARKER',script_text:'A only'}],
    sem_content_plans:[],sem_media_assets:[]
  }));
  await expect.poll(() => page.evaluate(() => currentUser && currentUser.id)).toBe('account-B');
  await page.waitForFunction(() => activeStorageKey==='semStudioV1:account-B' && !window.syncBusy);
  const state=await page.evaluate(() => ({
    user:currentUser.id,
    activeKey:activeStorageKey,
    hasA:data.episodes.some(x=>x.title==='ACCOUNT-A-SWITCH-MARKER'),
    aStorage:localStorage.getItem('semStudioV1:account-A'),
    bStorage:localStorage.getItem('semStudioV1:account-B')
  }));
  expect(state.user).toBe('account-B');
  expect(state.activeKey).toBe('semStudioV1:account-B');
  expect(state.hasA).toBeFalsy();
  expect(state.aStorage||'').not.toContain('ACCOUNT-A-SWITCH-MARKER');
  expect(state.bStorage||'').not.toContain('ACCOUNT-A-SWITCH-MARKER');
});

test('stale account A cloud-read errors cannot overwrite account B status', async ({ page }) => {
  await openApp(page,'?holdReads=1');
  await page.waitForFunction(() => window.__mock && window.__mock.reads.length===3);
  await page.evaluate(() => {
    window.__mock.setSession('account-B');
    window.__mock.setHoldReads(false);
    window.switchPromise=startAuth();
  });
  await page.evaluate(() => window.__mock.rejectReads('ACCOUNT-A-STALE-ERROR'));
  await expect.poll(() => page.evaluate(() => currentUser && currentUser.id)).toBe('account-B');
  await page.waitForFunction(() => activeStorageKey==='semStudioV1:account-B' && !window.syncBusy);
  const state=await page.evaluate(() => ({
    user:currentUser.id,
    message:document.getElementById('authMessage').textContent,
    cloud:document.getElementById('cloudStatus').textContent
  }));
  expect(state.user).toBe('account-B');
  expect(state.message).not.toContain('ACCOUNT-A-STALE-ERROR');
  expect(state.cloud).not.toContain('ACCOUNT-A-STALE-ERROR');
});

test('account B waits for A upsert drain and stale A failure cannot alter B UI', async ({ page }) => {
  await openApp(page);
  await page.waitForFunction(() => document.querySelector('#cloudStatus').textContent==='Cloud synced');
  await page.evaluate(() => {
    window.__mock.setHoldUpserts(true);
    data.episodes.push({id:'a-switch-pending',title:'ACCOUNT-A-PENDING-UPsert',category:'Education',language:'English',format:'9:16',status:'Draft',body:'A pending upload'});
    window.savePromise=save();
  });
  await page.waitForFunction(() => window.__mock.upserts.length===1);
  await page.evaluate(() => {
    window.oldSessionToken=sessionFence.capture();
    window.__mock.setSession('account-B');
    window.__mock.setHoldUpserts(false);
    window.switchPromise=startAuth();
  });
  await page.waitForFunction(() => !sessionFence.isCurrent(window.oldSessionToken));
  expect(await page.evaluate(() => currentUser && currentUser.id)).toBe('account-A');
  expect(await page.evaluate(() => window.__mock.upserts.length)).toBe(1);
  await page.evaluate(() => window.__mock.failUpserts('ACCOUNT-A-LATE-UPLOAD-ERROR'));
  await expect.poll(() => page.evaluate(() => currentUser && currentUser.id)).toBe('account-B');
  await page.waitForFunction(() => activeStorageKey==='semStudioV1:account-B' && !window.syncBusy);
  const state=await page.evaluate(() => ({
    user:currentUser.id,
    aStorage:localStorage.getItem('semStudioV1:account-A'),
    bStorage:localStorage.getItem('semStudioV1:account-B'),
    hasA:data.episodes.some(x=>x.title==='ACCOUNT-A-PENDING-UPsert'),
    authMessage:document.getElementById('authMessage').textContent,
    cloudStatus:document.getElementById('cloudStatus').textContent
  }));
  expect(state.user).toBe('account-B');
  expect(state.aStorage||'').toContain('ACCOUNT-A-PENDING-UPsert');
  expect(state.bStorage||'').not.toContain('ACCOUNT-A-PENDING-UPsert');
  expect(state.hasA).toBeFalsy();
  expect(state.authMessage).not.toContain('ACCOUNT-A-LATE-UPLOAD-ERROR');
  expect(state.cloudStatus).not.toContain('ACCOUNT-A-LATE-UPLOAD-ERROR');
});

test('local edits made while sign-out drains stay under account A without starting another request', async ({ page }) => {
  await openApp(page);
  await page.waitForFunction(() => document.querySelector('#cloudStatus').textContent==='Cloud synced');
  await page.evaluate(() => {
    window.__mock.setHoldUpserts(true);
    data.episodes.push({id:'a-first-pending',title:'A first pending save',category:'Education',language:'English',format:'9:16',status:'Draft',body:'First'});
    window.firstSavePromise=save();
  });
  await page.waitForFunction(() => window.__mock.upserts.length===1);
  await page.locator('#signOutBtn').click();
  await page.waitForFunction(() => document.querySelector('#signOutBtn').disabled);
  await page.evaluate(() => {
    data.episodes.push({id:'a-local-during-drain',title:'A local edit during drain',category:'Education',language:'English',format:'9:16',status:'Draft',body:'Must remain local'});
    window.secondSavePromise=save();
  });
  const state=await page.evaluate(() => ({
    calls:window.__mock.upserts.length,
    a:JSON.parse(localStorage.getItem('semStudioV1:account-A')||'{}'),
    b:localStorage.getItem('semStudioV1:account-B')
  }));
  expect(state.calls).toBe(1);
  expect(state.a.episodes.some(x=>x.title==='A local edit during drain')).toBeTruthy();
  expect(state.b||'').not.toContain('A local edit during drain');
  await page.evaluate(() => window.__mock.releaseUpserts());
  await expect.poll(() => page.evaluate(() => window.__mock.signOutCalls)).toBe(1);
  expect(await page.evaluate(() => currentUser===null)).toBeTruthy();
});

test('failed account A upsert during sign-out preserves the local unsynced workspace', async ({ page }) => {
  await openApp(page);
  await page.waitForFunction(() => document.querySelector('#cloudStatus').textContent==='Cloud synced');
  await page.evaluate(() => {
    window.__mock.setHoldUpserts(true);
    data.episodes.push({id:'a-failed-pending',title:'A must recover this unsynced item',category:'Education',language:'English',format:'9:16',status:'Draft',body:'Keep locally'});
    window.savePromise=save();
  });
  await page.waitForFunction(() => window.__mock.upserts.length===1);
  await page.locator('#signOutBtn').click();
  await page.waitForFunction(() => document.querySelector('#signOutBtn').disabled);
  await page.evaluate(() => window.__mock.failUpserts('SIMULATED_NETWORK_FAILURE'));
  await expect.poll(() => page.evaluate(() => window.__mock.signOutCalls)).toBe(1);
  const state=await page.evaluate(() => ({
    user:currentUser,
    a:JSON.parse(localStorage.getItem('semStudioV1:account-A')||'{}'),
    b:localStorage.getItem('semStudioV1:account-B')
  }));
  expect(state.user).toBeNull();
  expect(state.a.episodes.some(x=>x.title==='A must recover this unsynced item')).toBeTruthy();
  expect(state.b||'').not.toContain('A must recover this unsynced item');
});

test('double sign-out during a pending request calls Supabase sign-out only once', async ({ page }) => {
  await openApp(page);
  await page.waitForFunction(() => document.querySelector('#cloudStatus').textContent==='Cloud synced');
  await page.evaluate(() => {
    window.__mock.setHoldUpserts(true);
    data.episodes.push({id:'a-double-signout',title:'Double sign-out pending item',category:'Education',language:'English',format:'9:16',status:'Draft',body:'Pending'});
    window.savePromise=save();
  });
  await page.waitForFunction(() => window.__mock.upserts.length===1);
  await page.locator('#signOutBtn').click();
  await page.waitForFunction(() => document.querySelector('#signOutBtn').disabled);
  await page.evaluate(() => document.querySelector('#signOutBtn').dispatchEvent(new MouseEvent('click',{bubbles:true})));
  expect(await page.evaluate(() => window.__mock.signOutCalls)).toBe(0);
  await page.evaluate(() => window.__mock.releaseUpserts());
  await expect.poll(() => page.evaluate(() => window.__mock.signOutCalls)).toBe(1);
  expect(await page.evaluate(() => currentUser===null)).toBeTruthy();
});

test('A-to-B-to-A round trip restores each account workspace without mixing data', async ({ page }) => {
  await openApp(page);
  await page.waitForFunction(() => document.querySelector('#cloudStatus').textContent==='Cloud synced');

  await page.evaluate(() => {
    data.episodes.push({id:'a-roundtrip',title:'ACCOUNT-A-ROUNDTRIP-MARKER',category:'Education',language:'English',format:'9:16',status:'Draft',body:'Private A workspace'});
    localStorage.setItem(activeStorageKey,JSON.stringify(data));
    render();
    window.__mock.setSession('account-B');
    window.roundTripToB=startAuth();
  });

  await expect.poll(() => page.evaluate(() => currentUser && currentUser.id)).toBe('account-B');
  await page.waitForFunction(() => activeStorageKey==='semStudioV1:account-B' && !window.syncBusy);
  await page.evaluate(() => {
    data.episodes.push({id:'b-roundtrip',title:'ACCOUNT-B-ROUNDTRIP-MARKER',category:'Education',language:'English',format:'9:16',status:'Draft',body:'Private B workspace'});
    localStorage.setItem(activeStorageKey,JSON.stringify(data));
    render();
    window.__mock.setSession('account-A');
    window.roundTripToA=startAuth();
  });

  await expect.poll(() => page.evaluate(() => currentUser && currentUser.id)).toBe('account-A');
  await page.waitForFunction(() => activeStorageKey==='semStudioV1:account-A' && !window.syncBusy);
  const state=await page.evaluate(() => ({
    user:currentUser.id,
    activeKey:activeStorageKey,
    aHasA:data.episodes.some(x=>x.title==='ACCOUNT-A-ROUNDTRIP-MARKER'),
    aHasB:data.episodes.some(x=>x.title==='ACCOUNT-B-ROUNDTRIP-MARKER'),
    aStorage:localStorage.getItem('semStudioV1:account-A'),
    bStorage:localStorage.getItem('semStudioV1:account-B')
  }));
  expect(state.user).toBe('account-A');
  expect(state.activeKey).toBe('semStudioV1:account-A');
  expect(state.aHasA).toBeTruthy();
  expect(state.aHasB).toBeFalsy();
  expect(state.aStorage||'').toContain('ACCOUNT-A-ROUNDTRIP-MARKER');
  expect(state.aStorage||'').not.toContain('ACCOUNT-B-ROUNDTRIP-MARKER');
  expect(state.bStorage||'').toContain('ACCOUNT-B-ROUNDTRIP-MARKER');
  expect(state.bStorage||'').not.toContain('ACCOUNT-A-ROUNDTRIP-MARKER');
});

test('external Supabase account change drains the old session and activates the new workspace', async ({ page }) => {
  await openApp(page);
  await page.waitForFunction(() => document.querySelector('#cloudStatus').textContent==='Cloud synced');
  await page.evaluate(() => {
    data.episodes.push({id:'external-a',title:'EXTERNAL-ACCOUNT-A-MARKER',category:'Education',language:'English',format:'9:16',status:'Draft',body:'A local record'});
    localStorage.setItem(activeStorageKey,JSON.stringify(data));
    window.__mock.setSession('account-B');
    window.__mock.emitAuth('SIGNED_IN');
  });
  await expect.poll(() => page.evaluate(() => currentUser && currentUser.id)).toBe('account-B');
  await page.waitForFunction(() => activeStorageKey==='semStudioV1:account-B' && !window.syncBusy);
  const state=await page.evaluate(() => ({
    user:currentUser.id,
    activeKey:activeStorageKey,
    aStorage:localStorage.getItem('semStudioV1:account-A'),
    bStorage:localStorage.getItem('semStudioV1:account-B'),
    hasA:data.episodes.some(x=>x.title==='EXTERNAL-ACCOUNT-A-MARKER')
  }));
  expect(state.user).toBe('account-B');
  expect(state.activeKey).toBe('semStudioV1:account-B');
  expect(state.aStorage||'').toContain('EXTERNAL-ACCOUNT-A-MARKER');
  expect(state.bStorage||'').not.toContain('EXTERNAL-ACCOUNT-A-MARKER');
  expect(state.hasA).toBeFalsy();
});

test('external auth event and app reconciliation share one in-flight session refresh', async ({ page }) => {
  await openApp(page);
  await page.waitForFunction(() => document.querySelector('#cloudStatus').textContent==='Cloud synced');
  expect(await page.evaluate(() => window.__mock.selectCalls)).toBe(3);
  await page.evaluate(() => {
    window.__mock.setSession('account-B');
    window.__mock.emitAuth('SIGNED_IN');
    window.manualStartPromise=startAuth();
  });
  await expect.poll(() => page.evaluate(() => currentUser && currentUser.id)).toBe('account-B');
  await page.waitForFunction(() => activeStorageKey==='semStudioV1:account-B' && !window.syncBusy);
  await page.evaluate(() => window.manualStartPromise);
  expect(await page.evaluate(() => window.__mock.selectCalls)).toBe(6);
});

test('reload after a pending upload restores the same account local workspace', async ({ page }) => {
  await openApp(page);
  await page.waitForFunction(() => document.querySelector('#cloudStatus').textContent==='Cloud synced');
  await page.evaluate(() => {
    window.__mock.setHoldUpserts(true);
    data.episodes.push({id:'reload-pending-a',title:'RELOAD-PRESERVED-ACCOUNT-A',category:'Education',language:'English',format:'9:16',status:'Draft',body:'Persisted before network completion'});
    window.reloadSavePromise=save();
  });
  await page.waitForFunction(() => window.__mock.upserts.length===1);
  const before=await page.evaluate(() => localStorage.getItem('semStudioV1:account-A'));
  expect(before).toContain('RELOAD-PRESERVED-ACCOUNT-A');
  await page.reload();
  await page.waitForFunction(() => currentUser && currentUser.id==='account-A' && document.querySelector('#cloudStatus').textContent==='Cloud synced');
  const after=await page.evaluate(() => ({
    user:currentUser.id,
    key:activeStorageKey,
    marker:data.episodes.some(x=>x.title==='RELOAD-PRESERVED-ACCOUNT-A')
  }));
  expect(after.user).toBe('account-A');
  expect(after.key).toBe('semStudioV1:account-A');
  expect(after.marker).toBeTruthy();
});

test('external Supabase sign-out clears the active account without deleting its local workspace', async ({ page }) => {
  await openApp(page);
  await page.waitForFunction(() => document.querySelector('#cloudStatus').textContent==='Cloud synced');
  await page.evaluate(() => {
    data.episodes.push({id:'external-signout-a',title:'EXTERNAL-SIGNOUT-LOCAL-A',category:'Education',language:'English',format:'9:16',status:'Draft',body:'Keep on device'});
    localStorage.setItem(activeStorageKey,JSON.stringify(data));
    window.__mock.setSession(null);
    window.__mock.emitAuth('SIGNED_OUT');
  });
  await expect.poll(() => page.evaluate(() => currentUser)).toBeNull();
  await page.waitForFunction(() => document.getElementById('authGate').style.display==='flex');
  const state=await page.evaluate(() => ({
    key:activeStorageKey,
    accountA:localStorage.getItem('semStudioV1:account-A'),
    signOutVisible:document.getElementById('signOutBtn').style.display
  }));
  expect(state.key).toBe('semStudioV1');
  expect(state.accountA||'').toContain('EXTERNAL-SIGNOUT-LOCAL-A');
  expect(state.signOutVisible).toBe('none');
});

test('offline edits stay local and sync after the browser returns online', async ({ page, context }) => {
  await openApp(page);
  await page.waitForFunction(() => document.querySelector('#cloudStatus').textContent==='Cloud synced');
  const baselineUpserts=await page.evaluate(() => window.__mock.upsertCalls);
  await context.setOffline(true);
  await page.waitForFunction(() => navigator.onLine===false);
  await page.evaluate(() => {
    data.episodes.push({id:'offline-recovery-a',title:'OFFLINE-RECOVERY-MARKER',category:'Education',language:'English',format:'9:16',status:'Draft',body:'Saved without a connection'});
    window.offlineSavePromise=save();
  });
  await expect.poll(() => page.locator('#cloudStatus').textContent()).toContain('Offline');
  const offline=await page.evaluate(() => ({
    calls:window.__mock.upsertCalls,
    stored:localStorage.getItem('semStudioV1:account-A')
  }));
  expect(offline.calls).toBe(baselineUpserts);
  expect(offline.stored||'').toContain('OFFLINE-RECOVERY-MARKER');
  await context.setOffline(false);
  await expect.poll(() => page.locator('#cloudStatus').textContent()).toBe('Cloud synced');
  await expect.poll(() => page.evaluate(() => window.__mock.upsertCalls)).toBe(baselineUpserts+1);
});

test('a second edit made during an active sync is coalesced into a follow-up upload', async ({ page }) => {
  await openApp(page);
  await page.waitForFunction(() => document.querySelector('#cloudStatus').textContent==='Cloud synced');
  await page.evaluate(() => {
    window.__mock.setHoldUpserts(true);
    data.episodes.push({id:'coalesce-first',title:'COALESCE-FIRST-MARKER',category:'Education',language:'English',format:'9:16',status:'Draft',body:'First write'});
    window.firstSync=save();
  });
  await page.waitForFunction(() => window.__mock.upserts.length===1);
  await page.evaluate(() => {
    data.episodes.push({id:'coalesce-second',title:'COALESCE-SECOND-MARKER',category:'Education',language:'English',format:'9:16',status:'Draft',body:'Second write'});
    window.secondSync=save();
  });
  expect(await page.evaluate(() => window.__mock.upserts.length)).toBe(1);
  await page.evaluate(() => window.__mock.releaseUpserts());
  await page.waitForFunction(() => window.__mock.upserts.length===1);
  const followUp=await page.evaluate(() => window.__mock.upserts[0].rows.map(x=>x.title));
  expect(followUp).toContain('COALESCE-FIRST-MARKER');
  expect(followUp).toContain('COALESCE-SECOND-MARKER');
  await page.evaluate(() => window.__mock.releaseUpserts());
  await expect.poll(() => page.locator('#cloudStatus').textContent()).toBe('Cloud synced');
});

test('sign-in waits for an in-progress sign-out before activating the next account', async ({ page }) => {
  await openApp(page);
  await page.waitForFunction(() => document.querySelector('#cloudStatus').textContent==='Cloud synced');
  await page.evaluate(() => window.__mock.setHoldSignOut(true));
  await page.locator('#signOutBtn').click();
  await expect.poll(() => page.evaluate(() => window.__mock.signOutCalls)).toBe(1);
  await page.evaluate(() => {
    document.getElementById('authEmail').value='account-b@example.test';
    document.getElementById('authPassword').value='example-password';
    window.pendingSignIn=authAction('signin');
  });
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => window.__mock.signInCalls)).toBe(0);
  expect(await page.evaluate(() => currentUser && currentUser.id)).toBe('account-A');
  await page.evaluate(() => window.__mock.releaseSignOut());
  await expect.poll(() => page.evaluate(() => window.__mock.signInCalls)).toBe(1);
  await page.evaluate(() => window.pendingSignIn);
  await expect.poll(() => page.evaluate(() => currentUser && currentUser.id)).toBe('account-B');
  await page.waitForFunction(() => activeStorageKey==='semStudioV1:account-B' && !window.syncBusy);
  expect(await page.evaluate(() => currentUser.id)).toBe('account-B');
});

test('legacy record IDs are normalized in live memory and local storage for every synced collection', async ({ page }) => {
  await openApp(page);
  await page.waitForFunction(() => document.querySelector('#cloudStatus').textContent==='Cloud synced');
  await page.evaluate(() => {
    data.episodes.push({id:'legacy-episode-id',title:'Legacy episode ID test',category:'Education',language:'English',format:'9:16',status:'Draft',body:'Regression'});
    data.plans.push({id:'legacy-plan-id',title:'Legacy plan ID test',date:'2026-12-04',platform:'YouTube',language:'English',status:'Idea',notes:'Regression'});
    data.media.push({id:'legacy-media-id',title:'Legacy media ID test',url:'',language:'English',type:'Video',notes:'Regression'});
    window.legacyIdSave=save();
  });
  await page.evaluate(() => window.legacyIdSave);
  await expect.poll(() => page.locator('#cloudStatus').textContent()).toBe('Cloud synced');
  const state=await page.evaluate(() => {
    const stored=JSON.parse(localStorage.getItem('semStudioV1:account-A')||'{}');
    const pairs=[
      [data.episodes.find(x=>x.title==='Legacy episode ID test')?.id,stored.episodes?.find(x=>x.title==='Legacy episode ID test')?.id],
      [data.plans.find(x=>x.title==='Legacy plan ID test')?.id,stored.plans?.find(x=>x.title==='Legacy plan ID test')?.id],
      [data.media.find(x=>x.title==='Legacy media ID test')?.id,stored.media?.find(x=>x.title==='Legacy media ID test')?.id]
    ];
    return pairs;
  });
  expect(state).toHaveLength(3);
  for (const [liveId,storedId] of state) {
    expect(liveId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    expect(storedId).toBe(liveId);
  }
});
