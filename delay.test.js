import test from 'node:test';
import assert from 'node:assert/strict';
import {analyze,captureIssues,historyTimeline,HOUR,DAY} from './engine.js';
import {homeState} from './status.js';
const at=Date.UTC(2026,10,30,13,30);
const dose=(i,offset=0)=>({id:'d'+i,type:'dose',at:at+i*DAY+offset*HOUR,count:i===0?2:1,start:i===0});
const dailyRun=Array.from({length:6},(_,i)=>dose(i));
test('seven-day on-demand continuation recovers a two-hour delay and removes obsolete saved alerts',()=>{
 const late=dose(6,2+13/60),old={id:'old',type:'anomaly',source:'d0:old 25h warning',at:late.at,message:'Assunzione singola dopo un’interruzione di almeno 25 ore: verifica lo schema con il centro PrEP.'};
 const d={events:[...dailyRun,late,old]},fixed=captureIssues(d,late.at);
 const a=analyze(fixed,late.at);
 assert.equal(a.mode,'demand');assert.equal(a.kind,'active');assert.equal(a.issues.length,0);
 assert.equal(homeState(a,late.at).state,'protected');
 assert.ok(!fixed.events.some(e=>e.id==='old'));
 assert.ok(historyTimeline(fixed,late.at).some(e=>e.informational&&e.id==='timing-d6'));
 const tomorrow={events:[...fixed.events,dose(7)]};assert.equal(analyze(tomorrow,at+7*DAY).issues.length,0);
});
test('small timing variations produce neither history notices nor schema errors',()=>{
 for(const minutes of [-2,0,5,10,30,60]){
  const d={events:[dose(0),dose(1,minutes/60)]},a=analyze(d,at+DAY+minutes*60000);
  assert.equal(a.issues.length,0);assert.equal(a.notices.length,0);
 }
});
test('regular continuation stays yellow while the dose is due, not automatically red at 25h',()=>{
 const events=[...dailyRun,{id:'recent-sex',type:'sex',at:dailyRun.at(-1).at+3*HOUR}];
 for(const hours of [24,25,26,35.9]){
  const now=dailyRun.at(-1).at+hours*HOUR,a=analyze({events},now);
  assert.equal(homeState(a,now).state,'due');
 }
 const now=dailyRun.at(-1).at+36*HOUR;assert.equal(homeState(analyze({events},now),now).state,'review');
});
test('twelve hours is not a blanket exception for interrupted or short event-based courses',()=>{
 for(const events of [[dose(0),dose(2)], [dose(0),dose(1,3)]]){
  assert.equal(analyze({events},events.at(-1).at).kind,'review');
 }
 const missing=[...dailyRun.filter((_,i)=>i!==4),dose(6,3)];assert.equal(analyze({events:missing},at+6*DAY+3*HOUR).kind,'review');
});
test('real initial wait and dose quantity errors remain visible, despite otherwise regular later intake',()=>{
 const events=[...dailyRun,{id:'sex',type:'sex',at:at+HOUR},dose(6,2)];
 const a=analyze({events},at+6*DAY+2*HOUR);assert.equal(a.kind,'review');
 const wrong={...dose(6,2),count:2};assert.equal(analyze({events:[...dailyRun,wrong]},wrong.at).kind,'review');
});

test('informational timing history survives a later new cycle without blocking its new countdown',()=>{
 const events=[dose(0),dose(1,90/60),{...dose(4),id:'restart',count:2,start:true}];
 const d=captureIssues({events},at+4*DAY+HOUR);
 assert.equal(analyze(d,at+4*DAY+HOUR).kind,'waiting');
 assert.ok(historyTimeline(d,at+4*DAY+HOUR).some(e=>e.id==='timing-d1'));
});

test('history warning uses the preceding actual dose, so a shifted routine is not flagged every day',()=>{
 const events=[dose(0),dose(1,1.5),dose(2,1.5-2/60),dose(3,1.5-2/60)];
 const a=analyze({events},events.at(-1).at);
 assert.equal(a.notices.length,1);assert.equal(a.notices[0].id,'timing-d1');
 assert.ok(a.notices[0].message.includes('90 minuti'));
 assert.equal(a.issues.length,0);
});
test('only the single delayed event is noted during a sustained routine, even after a later restart',()=>{
 const late=dose(6,2+13/60),next=dose(7,2+11/60),events=[...dailyRun,late,next];
 const a=analyze({events},next.at);assert.equal(a.notices.length,1);assert.equal(a.notices[0].id,'timing-d6');
 assert.equal(a.issues.length,0);
});
