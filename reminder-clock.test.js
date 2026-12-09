import test from 'node:test';
import assert from 'node:assert/strict';
import {analyze,reminderPlan,futureDoses,HOUR,DAY} from './engine.js';
import {homeState} from './status.js';
const at=Date.parse('2026-12-01T13:12:00+01:00');
const dose=(id,h,start=false)=>({id,type:'dose',at:at+h*HOUR,count:start?2:1,start});
const sex=h=>({id:'s',type:'sex',at:at+h*HOUR});
test('required on-demand dose, home timer, planned history and repeats follow the last real tablet',()=>{
 const events=[dose('start',0,true),sex(3),dose('last',25.5)];
 const now=at+25.6*HOUR,a=analyze({events},now),expected=at+49.5*HOUR;
 assert.equal(a.next,expected);assert.equal(homeState(a,now).reminderAt,expected);
 assert.equal(futureDoses(a)[0].at,expected);
 const plan=reminderPlan(a,{early:true,repeat:true},now);
 assert.equal(plan[0].at,expected-2*HOUR);
 assert.deepEqual(plan.slice(1).map(p=>p.at),[0,15,30,45,60].map(m=>expected+m*60000));
 assert.ok(!plan.some(p=>p.at===at+48*HOUR));
});
test('subsequent real doses renew the clock and completion keeps the optional clock consistent',()=>{
 const events=[dose('start',0,true),sex(3),dose('d1',24.5),dose('d2',49)];
 const a=analyze({events},at+49.1*HOUR);
 assert.equal(a.kind,'complete');assert.equal(a.continuationAt,at+73*HOUR);
 assert.equal(a.scheduledNext,a.continuationAt);
});
test('editing or deleting the last tablet produces a new plan without the obsolete due key',()=>{
 const start=dose('start',0,true),encounter=sex(3),last=dose('last',24.5);
 const plan=events=>reminderPlan(analyze({events},at+24.9*HOUR),{},at+24.9*HOUR);
 const old=plan([start,encounter,last]);const edited=plan([start,encounter,{...last,at:at+24.75*HOUR}]);
 assert.equal(edited[0].at,at+48.75*HOUR);assert.notEqual(edited[0].key,old[0].key);
 const deleted=plan([start,encounter]);assert.ok(deleted.every(p=>p.key!==old[0].key));
});
test('established on-demand use also follows its last actual time, while explicit daily mode retains its usual schedule',()=>{
 const events=Array.from({length:7},(_,i)=>dose('d'+i,i*24+(i===6?2:0),i===0));
 events.push(sex(145));
 const a=analyze({events},at+147*HOUR);
 assert.equal(a.next,at+170*HOUR);assert.equal(a.issues.length,0);
 const daily=analyze({events:[{id:'scheme',type:'scheme',at,mode:'daily'},dose('start',0,true),dose('d',24.5)]},at+24.9*HOUR);
 assert.equal(daily.next,at+48*HOUR);
});
