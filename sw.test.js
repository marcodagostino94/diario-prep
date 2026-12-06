import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('./sw.js',import.meta.url),'utf8');
function worker(responseOK=true,localPreference,remember=false,plan=[{key:'test-reminder',at:Date.now()-1000}]){const handlers={},notifications=[],requests=[],messages=[],saved=[];const context={self:{addEventListener:(name,fn)=>handlers[name]=fn,registration:{scope:'https://example.test/diario/',showNotification:async(...args)=>notifications.push(args)}},clients:{matchAll:async()=>[{postMessage:m=>messages.push(m)}]},fetch:async(url,options)=>{requests.push({url,options});return {ok:responseOK}},URL,Response,Promise};context.indexedDB={open(){const r={};queueMicrotask(()=>{r.result={objectStoreNames:{contains:()=>true},close(){},transaction(){return {objectStore(){return {get(key){const q={};queueMicrotask(()=>{q.result=key==='notificationPlan'?{plan}:{settings:{discreet:localPreference}};q.onsuccess()});return q}}}}}};r.onsuccess()});return r}};if(remember)context.indexedDB={open(){const r={};queueMicrotask(()=>{r.result={objectStoreNames:{contains:()=>true},close(){},transaction(){const tx={objectStore:()=>({put(value,key){saved.push({value,key});queueMicrotask(()=>tx.oncomplete());}})};return tx}};r.onsuccess()});return r}};vm.runInNewContext(source,context);return {notifications,requests,messages,saved,async push(payload){let pending;handlers.push({data:{json:()=>({tag:'test-reminder',...payload})},waitUntil:p=>pending=p});await pending;}};}
test('activation proves subscription ownership without saving diary or token in notification',async()=>{const w=worker();await w.push({kind:'activation',token:'test-device-token',proof:'test-proof'});assert.equal(w.requests.length,1);const r=w.requests[0];assert.equal(r.url,'https://tzgiywfhrxjdfgrhfwyb.supabase.co/functions/v1/reminders');assert.equal(r.options.headers['x-device-token'],'test-device-token');assert.deepEqual(JSON.parse(r.options.body),{action:'confirm',proof:'test-proof'});assert.equal(w.notifications[0][0],'Il tuo promemoria');assert.ok(!JSON.stringify(w.notifications).includes('test-proof'));assert.equal(w.messages[0].ok,true)});
test('failed activation is visibly reported and not marked successful',async()=>{const w=worker(false);await w.push({kind:'activation',token:'t',proof:'p'});assert.equal(w.messages[0].ok,false);assert.match(w.notifications[0][1].body,/verificare/)});
test('discreet reminders omit custom app icon and use generic fallback',async()=>{const w=worker();await w.push({discreet:true});assert.equal(w.requests.length,0);assert.equal(w.notifications[0][0],'Il tuo promemoria');assert.equal(w.notifications[0][1].icon,undefined);assert.ok(!JSON.stringify(w.notifications).includes('PrEP'))});

test('discreet notification strips identifying text even from stale payload',async()=>{const w=worker();await w.push({discreet:true,title:'Diario PrEP',body:'Prossima assunzione PrEP'});assert.equal(w.notifications[0][0],'Il tuo promemoria');assert.ok(!JSON.stringify(w.notifications).includes('PrEP'));assert.equal(w.notifications[0][1].icon,undefined)});

test('local discreet setting overrides previously queued non-discreet push',async()=>{const w=worker(true,true);await w.push({discreet:false,title:'Diario PrEP',body:'Assumi PrEP'});assert.equal(w.notifications[0][0],'Il tuo promemoria');assert.equal(w.notifications[0][1].icon,undefined);assert.ok(!JSON.stringify(w.notifications).includes('PrEP'))});

test('confirmed activation persists its token even if foreground registration is interrupted',async()=>{const w=worker(true,undefined,true);await w.push({kind:'activation',token:'owned-token',proof:'owned-proof'});assert.equal(w.saved.length,1);assert.equal(w.saved[0].key,'push');assert.equal(w.saved[0].value.token,'owned-token');assert.ok(!JSON.stringify(w.saved).includes('owned-proof'));const failed=worker(false,undefined,true);await failed.push({kind:'activation',token:'t',proof:'p'});assert.equal(failed.saved.length,0)});

test('worker upgrade refreshes installed home windows and preserves other pages and local data',async()=>{
 const handlers={},navigated=[],removed=[];
 const windows=[{url:'https://example.test/diario/#home',navigate:async u=>navigated.push(u)},{url:'https://example.test/diario/#health',navigate:async u=>navigated.push(u)},{url:'https://other.test/diario/#home',navigate:async u=>navigated.push(u)}];
 const ctx={URL,Promise,caches:{keys:async()=>['diario-prep-1.15.1','diario-prep-1.16.7','unrelated'],delete:async k=>removed.push(k)},self:{addEventListener:(k,fn)=>handlers[k]=fn,registration:{scope:'https://example.test/diario/'},clients:{claim:async()=>{}}},clients:{matchAll:async()=>windows}};
 vm.runInNewContext(source,ctx);let activation;handlers.activate({waitUntil:p=>activation=p});await activation;
 assert.deepEqual(removed,['diario-prep-1.15.1']);assert.equal(navigated.length,1);
 assert.equal(new URL(navigated[0]).hash,'#home');assert.equal(new URL(navigated[0]).searchParams.get('app_update'),'diario-prep-1.16.7');
});


test('pushes outside the current local plan or outside their delivery window are discarded',async()=>{
 for(const plan of [[],[{key:'other',at:Date.now()-1000}],[{key:'test-reminder',at:Date.now()+60000}],[{key:'test-reminder',at:Date.now()-16*60000}]]){
  const w=worker(true,undefined,false,plan);await w.push({body:'stale or early'});assert.equal(w.notifications.length,0);
 }
 const valid=worker();await valid.push({});assert.equal(valid.notifications.length,1);
});
test('missing saved plan never authorizes an old queue entry',async()=>{
 const w=worker(true,undefined,false,undefined);await w.push({tag:'obsolete-cycle'});assert.equal(w.notifications.length,0);
});
