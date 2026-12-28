import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {test} from 'node:test';
const appdata=fs.mkdtempSync(path.join(os.tmpdir(),'anim-work-test-'));process.env.APPDATA=appdata;
const cfg=path.join(appdata,'astra','astra','config'),root=path.join(cfg,'companion','pack'),log=path.join(cfg,'logs','daemon.log');
fs.mkdirSync(path.dirname(log),{recursive:true});fs.writeFileSync(log,'');
const require=createRequire(import.meta.url),{internals:I}=require('./.build/plugin.cjs');
const native=`[animpack]\nkind = "vrm"\nname = "Work fixture"\n\n[[clips]]\nname = "idle_clip"\nfile = "builtin:nayu-anims/idle.vrma"\n\n[[clips]]\nname = "typing_clip"\nfile = "builtin:nayu-anims/typing.vrma"\n\n[states.idle]\nclip = "idle_clip"\nloop = true\n\n[states.dance_work]\n[[states.dance_work.variants]]\nclip = "typing_clip"\n\n[states.greet]\nclip = "idle_clip"\n\n[interactions]\ndefault = "none"\n\n[interactions.none]\n[[interactions.none.transitions]]\non = "petting_start"\nto = "petted"\n\n[interactions.petted]\nclip = "pet_hearts"\n\n[effects.pet_hearts]\nkind = "emit"\nprop = "heart"\n\n[[props]]\nname = "heart"\nfile = "builtin:nayu-anims/heart.png"\n`;
const custom={id:'reading',title:'Reading papers',kind:'vrma',file:'reading.vrma',enabled:true,base:true};
const conf={files:'as_reading'};
test('no native work interaction still builds distinct body and panel states; imported clip selectable',()=>{
 assert.equal(I.workHub(native),'');
 const t=I.withBaseFx(native,[custom],'',{},['files','code'],false,conf);
 assert.match(t,/\[states\.as_work_files\]\nclip = "asb_reading"\nloop = true/);
 assert.match(t,/\[states\.as_work_code\]\nclip = "typing_clip"\nloop = true/);
 assert.match(t,/\[effects\.as_work_files\]\nkind = "contacts"/);assert.match(t,/\[effects\.as_studio_hub\]\nwith = \["as_work_files", "as_work_code"\]/);
 assert.ok(t.includes('[interactions.petted]\nclip = "pet_hearts"\n\n[effects.pet_hearts]'));
 assert.equal(I.withBaseFx(t,[custom],'',{},['files','code'],false,conf),t);
 assert.deepEqual(I.workBody('code',t,{code:'missing'}),{state:'dance_work',clip:'typing_clip',requested:'missing',source:'native',requestedMissing:true});
 assert.equal(I.workKindOf('mcp__github_fetch_file','{}'),'code');assert.equal(I.workKindOf('read_file','{"path":"notes.py"}'),'code');
 fs.writeFileSync('/tmp/anim-work-valid-pack.toml',t);
});
test('real local pack, pending diagnostic then applied, tool event triggers direct fallback, confirmed/ended/drag lifecycle',async()=>{
 const pack=path.join(root,'animpacks','local-vrm'),char=path.join(root,'characters','local-vrm');fs.mkdirSync(pack,{recursive:true});fs.mkdirSync(char,{recursive:true});
 const file=path.join(pack,'animpack.toml');fs.writeFileSync(file,native);
 fs.writeFileSync(path.join(char,'character.toml'),'[character]\nkind = "vrm"\nmodel = "avatar.vrm"\nanimpack = "local-vrm"\naddons = ["anim-studio"]\n');
 fs.writeFileSync(path.join(root,'companion.toml'),'character = "local-vrm"\n');
 const db=I.loadDb();db.work.on=true;db.work.animations=conf;db.sleep.on=false;db.walk.on=false;db.anims=[custom];
 const studio=path.join(root,'animpacks','anim-studio','clips');fs.mkdirSync(studio,{recursive:true});fs.writeFileSync(path.join(studio,'reading.vrma'),Buffer.from('fixture clip bytes only for copy test'));I.saveDb(db);
 const calls=[];const ctx={activeTriggers:['plugin__anim_studio__anim_play'],fireTrigger:async(t,p)=>{calls.push(p.state);}};
 assert.equal(I.workDiagnostic(db,ctx).status,'pending');await assert.rejects(()=>I.cueWorkTest(ctx,'files'),/pending/);
 I.writePack(db);const check=I.workDiagnostic(db,ctx);assert.equal(check.status,'ready');assert.equal(check.body.files.source,'custom');assert.equal(check.body.files.panel,true);assert.equal(check.body.code.clip,'typing_clip');assert.ok(check.states.includes('as_work_code'));
 assert.equal(I.workDiagnostic(db,{activeTriggers:[]}).status,'no_command');
 const copied=path.join(pack,'clips','anim-studio','reading.vrma');const bytes=fs.readFileSync(copied);fs.unlinkSync(copied);const missing=I.workDiagnostic(db,ctx);assert.equal(missing.status,'pending');assert.equal(missing.body.files.requestedMissing,true);assert.equal(missing.choices.some(x=>x.state==='as_reading'),false);fs.writeFileSync(copied,bytes);
 fs.appendFileSync(log,'Executing tool: stale_file with args: {}\n');await I.workTick(ctx);assert.equal(calls.length,0,'historical log not replayed');
 fs.appendFileSync(log,'Executing tool: read_file with args: {"path":"readme.py"}\n');await I.workTick(ctx);assert.deepEqual(calls,['as_work_code']);
 let marker=JSON.parse(fs.readFileSync(I.WORK_STATUS_FILE));assert.equal(marker.phase,'requested');assert.equal(marker.character,'local-vrm');assert.equal(marker.state,'as_work_code');
 fs.appendFileSync(log,'[anim] cue : idle -> as_work_code\n');await I.workTick(ctx);marker=JSON.parse(fs.readFileSync(I.WORK_STATUS_FILE));assert.equal(marker.phase,'confirmed');
 fs.appendFileSync(log,'[anim] action_end : as_work_code -> idle\n');await I.workTick(ctx);assert.deepEqual(calls,['as_work_code']);assert.equal(fs.existsSync(I.WORK_STATUS_FILE),false,'native action_end already left state');
 fs.appendFileSync(log,'Executing tool: list_directory with args: {}\n');await I.workTick(ctx);assert.deepEqual(calls,['as_work_code','as_work_files']);
 fs.appendFileSync(log,'[anim] cue : idle -> as_work_files\n');await I.workTick(ctx);assert.equal(JSON.parse(fs.readFileSync(I.WORK_STATUS_FILE)).phase,'confirmed');
 fs.appendFileSync(log,'[anim] dragged : as_work_files -> drag\n');await I.workTick(ctx);assert.equal(fs.existsSync(I.WORK_STATUS_FILE),false);assert.deepEqual(calls,['as_work_code','as_work_files'],'never cue idle or work over drag');
 fs.appendFileSync(log,'[anim] released : drag -> idle\n');await I.workTick(ctx);
 const result=await I.cueWorkTest(ctx,'code');assert.equal(result.status,'dispatched');assert.equal(result.state,'as_work_code');assert.equal(JSON.parse(fs.readFileSync(I.WORK_STATUS_FILE)).phase,'requested');
 fs.appendFileSync(log,'[anim] cue : idle -> as_work_code\n');await I.workTick(ctx);assert.equal(JSON.parse(fs.readFileSync(I.WORK_STATUS_FILE)).phase,'confirmed');
 const realNow=Date.now;try{Date.now=()=>realNow()+9000;await I.workTick(ctx);}finally{Date.now=realNow;}
 assert.equal(calls.at(-1),'idle','manual preview releases only confirmed state');assert.equal(fs.existsSync(I.WORK_STATUS_FILE),false);
});
test('fragmented genuine log lines not double dispatched; pure reducer handles action end',()=>{
 const config={kinds:{files:true,code:true}};let w=I.freshWork();w=I.reduceWorkChunk(w,'Executing tool: read_file with ar',config,1000);assert.equal(w.active,false);w=I.reduceWorkChunk(w,'gs: {"path":"a.py"}\n',config,2000);assert.equal(w.kind,'code');assert.equal(w.expiresAt,47000);w=I.reduceWorkChunk(w,'[anim] action_end : as_work_code -> idle\n',config,3000);assert.equal(w.active,false);assert.equal(w.expiresAt,3000);w=I.reduceWorkChunk(w,'[interaction] action_start : none -> typing\n',config,4000);assert.equal(w.active,true);assert.equal(w.observed,'idle','interaction target never becomes body state');w=I.reduceWorkChunk(w,'[interaction] action_end : typing -> none\n',config,5000);assert.equal(w.active,false);
});
