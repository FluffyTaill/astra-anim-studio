import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {test} from 'node:test';
const appdata=fs.mkdtempSync(path.join(os.tmpdir(),'anim-166-regression-'));
process.env.APPDATA=appdata;
const root=path.join(appdata,'astra','astra','config','companion','pack');
const studio=path.join(root,'animpacks','anim-studio');
const require=createRequire(import.meta.url);
const {internals:I,app}=require('./.build/plugin.cjs');
const cfg={on:true,from:23,to:6,after:5};
const asleep={on:true,scheduled:true,manualUntil:0,started:1000,character:'test',state:'as_sleep'};
const signal={now:10000,hour:1,idleSec:0,directAt:0};
const protectedSleep={...cfg,ignoreGlobalInput:true};
test('background sleep defaults off, old global wake remains unchanged',()=>{
 assert.equal(I.loadDb().sleep.ignoreGlobalInput,false);
 assert.equal(I.sleepWakeReason(cfg,asleep,signal),'input');
 assert.equal(I.sleepWakeReason(cfg,asleep,{...signal,idleSec:12}),'');
 assert.equal(I.sleepWakeReason(cfg,{...asleep,manualUntil:20000},signal),'');
 assert.equal(I.sleepWakeReason(protectedSleep,asleep,signal),'','desktop keyboard or pointer never wakes in opt-in mode');
 assert.equal(I.sleepWakeReason(protectedSleep,asleep,{...signal,directAt:900}),'','stale direct input before sleep ignored');
});
test('background sleep wakes for explicit interaction, real work, end of schedule or disabled setting',()=>{
 assert.equal(I.sleepWakeReason(protectedSleep,asleep,{...signal,directAt:9000}),'direct');
 assert.equal(I.sleepWakeReason(protectedSleep,asleep,{...signal,nativeDirect:true}),'direct');
 assert.equal(I.sleepWakeReason(protectedSleep,asleep,{...signal,hour:6,idleSec:200}),'schedule');
 assert.equal(I.sleepWakeReason({...protectedSleep,on:false},asleep,{...signal,idleSec:200}),'off');
 assert.equal(I.sleepWakeReason(protectedSleep,asleep,{...signal,work:true}),'work');
 assert.equal(I.sleepWakeReason(protectedSleep,{...asleep,scheduled:false},{...signal,hour:16,idleSec:1000}),'','manual sleep outside schedule awaits direct action');
 assert.equal(I.sleepWakeReason(protectedSleep,{...asleep,manualUntil:9000},{...signal,directAt:2000}),'','manual test click is not replayed as wake');
 assert.ok(I.directEngineWake('[interaction] petting_start : none -> petted\n'));
 assert.ok(I.directEngineWake('[anim] action_start : as_sleep -> as_work\n'));
 assert.ok(I.directEngineWake('[anim] dragged : as_sleep -> drag\n'));
 assert.equal(I.directEngineWake('[anim] music_mid : idle -> dance_mid\nOther: action_start\n'),false);
});
const A=(id,base,fx)=>({id,title:id,kind:'vrma',file:id+'.vrma',enabled:true,base,fx,duration:3,inplace:false});
const pack=`[animpack]
kind = "vrm"
name = "regression"
[[clips]]
name = "idle"
file = "builtin:nayu-anims/idle.vrma"
[states.idle]
clip = "idle"
loop = true
[states.drag]
clip = "idle"
[interactions]
default = "none"
[interactions.none]
clip = "ambient"
[[interactions.none.transitions]]
on = "petting_start"
to = "petted"
[interactions.petted]
clip = "native_hearts"
[effects.ambient]
kind = "emit"
prop = "native_ambient"
with = ["as_fx_native", "native_hearts"]
[effects.as_fx_native]
kind = "emit"
prop = "native_ambient"
pet_states = ["other"]
[effects.native_hearts]
kind = "emit"
prop = "native_heart"
[effects.native_hearts.emit]
bone = "head"
size = [0.123, 0.234]
rate = [2.0, 3.0]
[[props]]
name = "native_heart"
file = "builtin:nayu-anims/heart.png"
[[props]]
name = "native_ambient"
file = "builtin:nayu-anims/heart.png"
`;
const nativeHeart=pack.slice(pack.indexOf('[effects.native_hearts]'));
const walk={walks:[],peek:.6,peekSource:'peek'};
test('private peek never captures the imported as_peek state or its sparkle effects (base and add-on)',()=>{
 for(const base of [true,false]){
  const anims=[A('peek',base,'sparkle')];
  const t=I.withBaseFx(pack,anims,'',walk,[],false);
  assert.equal(I.peekStateOf(t,'peek'),'as_animstudio_walk_peek');
  assert.equal(I.peekStateOf(t,'changed'),'');
  assert.match(t,/pet_states = \["as_peek"\]/);
  assert.doesNotMatch(t,/pet_states = \["as_animstudio_walk_peek"\]/);
  assert.match(t,/file = "clips\/anim-studio\/_animstudio_walk_peek.vrma"/);
  assert.equal((t.match(/^\[states\.as_peek\]/gm)||[]).length,base?1:0);
  assert.ok(t.includes(nativeHeart),'native heart sizes, image and effect preserved intact');
  assert.match(t,/with = \["as_fx_native", "native_hearts", "as_fx_peek"\]/);
  assert.equal(I.withBaseFx(t,anims,'',walk,[],false),t,'stable repeat Apply');
  const after=I.withBaseFx(t,[],'',{},[],false);
  assert.equal(I.peekStateOf(after,'peek'),'');
  assert.ok(after.includes(nativeHeart));
  assert.match(after,/with = \["as_fx_native", "native_hearts"\]/,'native as_fx_* survives removing studio effect');
 }
});
test('private peek allocates around native and add-on-owned names, refuses duplicate generated states',()=>{
 const native=pack+'\n[states.as_animstudio_walk_peek]\nclip = "idle"\n';
 const anims=[A('peek',true,'sparkle'),A('animstudio_walk_peek_auto',false)];
 const out=I.withBaseFx(native,anims,'',walk,[],false);
 assert.equal(I.peekStateOf(out,'peek'),'as_animstudio_walk_peek_auto_auto');
 assert.throws(()=>I.withBaseFx(pack+'\n[states.as_peek]\nclip="idle"\n',[A('peek',true)],'',walk,[],false),/Duplicate generated states/);
});
test('legacy overwritten peek.vrma is restored from original; new generated peek has separate file',()=>{
 const orig=path.join(studio,'clips','orig');fs.mkdirSync(orig,{recursive:true});
 const bytes=fs.readFileSync(path.resolve('assets/starter/hello.vrma'));
 fs.writeFileSync(path.join(orig,'peek.vrma'),bytes);
 fs.writeFileSync(path.join(studio,'clips','peek.vrma'),Buffer.from('old derived bytes'));
 const db=I.loadDb();db.anims=[A('peek',true,'sparkle')];db.work.on=false;db.sleep.on=false;db.walk={...db.walk,on:true,peek:'peek',styles:[]};
 assert.equal(I.migratePeekClip(db),true);
 assert.deepEqual(fs.readFileSync(path.join(studio,'clips','peek.vrma')),bytes);
 assert.equal(fs.readFileSync(path.join(orig,'peek.vrma.before-1.6.6'),'utf8'),'old derived bytes');
 assert.equal(I.migratePeekClip(db),false);
 const made=I.writeWalkClips(db);
 assert.equal(made.peekSource,'peek');assert.ok(fs.existsSync(path.join(studio,'clips','_animstudio_walk_peek.vrma')));
 assert.deepEqual(fs.readFileSync(path.join(studio,'clips','peek.vrma')),bytes);
 const t=I.withBaseFx(pack,db.anims,'',made,[],false);
 assert.equal(I.peekStateOf(t,'peek'),'as_animstudio_walk_peek');
 const own=path.join(root,'animpacks','my');fs.mkdirSync(own,{recursive:true});fs.writeFileSync(path.join(own,'animpack.toml'),pack);
 const char=path.join(root,'characters','my');fs.mkdirSync(char,{recursive:true});fs.writeFileSync(path.join(char,'character.toml'),'[character]\nkind="vrm"\nmodel="avatar.vrm"\nanimpack="my"\naddons=["anim-studio"]\n');fs.writeFileSync(path.join(root,'companion.toml'),'character = "my"\n');
 I.saveDb(db);I.writePack(db);
 const installed=fs.readFileSync(path.join(own,'animpack.toml'),'utf8');assert.equal(I.peekStateOf(installed,'peek'),'as_animstudio_walk_peek');
 assert.deepEqual(fs.readFileSync(path.join(own,'clips','anim-studio','peek.vrma')),bytes);
 assert.ok(fs.existsSync(path.join(own,'clips','anim-studio','_animstudio_walk_peek.vrma')));
 assert.equal(I.appliedPeekState(db),'as_animstudio_walk_peek');
 assert.equal(I.appliedPeekState({...db,walk:{...db.walk,peek:'new'}}),'');
});
test('new sleep flag stores strict boolean and survives load',async()=>{
 const {Harness}=require('astra-plugin-sdk/testing');
 const h=await Harness.create(app).withLanguage('ru').start();
 const r=await h.callFromUi('setSleep',{patch:{ignoreGlobalInput:true}});assert.equal(r.error,'');
 assert.equal(I.loadDb().sleep.ignoreGlobalInput,true);
 await h.callFromUi('setSleep',{patch:{ignoreGlobalInput:'false'}});
 assert.equal(I.loadDb().sleep.ignoreGlobalInput,false);
});

test('Astra 0.2.9 native sleep, hiding, waiting and interaction cannot be treated as idle',()=>{
 const now=Date.now();
 for(const state of ['sleep','sleep_in','sleeping','peek','hide','hiding','hidden','wait','waiting_user','away','afk','walk','drag','sit_on_window','petting','action_start','star','follow','as_animstudio_walk_peek','as_sleep','as_stretch','native_sleep']){
  assert.equal(I.standing({state,at:now-200000,music:0},now),false,state);
 }
 assert.equal(I.standing({state:'idle',at:now,music:0},now),true);
 const native=pack+'\n[states.sleep]\nclip = "idle"\n[states.hide]\nclip = "idle"\n[states.wait]\nclip = "idle"\n';
 const generated=I.withBaseFx(native,[A('peek',true,'sparkle')],'',walk,[],false);
 assert.ok(generated.includes('[states.sleep]\nclip = "idle"\n[states.hide]\nclip = "idle"\n[states.wait]\nclip = "idle"'));
 assert.ok(generated.includes(nativeHeart));
});
