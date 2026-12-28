import fs from "node:fs";import os from "node:os";import path from "node:path";import assert from "node:assert/strict";import {test} from "node:test";import {createRequire} from "node:module";import {createHash} from "node:crypto";
const root=fs.mkdtempSync(path.join(os.tmpdir(),"as-catalog-"));process.env.APPDATA=root;
const pack=path.join(root,"astra","astra","config","companion","pack"),studio=path.join(pack,"animpacks","anim-studio"),orig=path.join(studio,"clips","orig");
fs.mkdirSync(orig,{recursive:true});
const {internals:I,app}=createRequire(import.meta.url)("./.build/plugin.cjs");
const H=app.definition.ui.onCall,ctx={activeTriggers:[],fireTrigger:async()=>{}};
test("all 8 curated embedded motion-only CC0 clips have matching checksums, finite humanoid tracks and durations",()=>{
 assert.deepEqual(I.STARTER_CATALOG.map(e=>e.id),["fold_arms","no","yes","walk","hello","cheer","neutral_idle","short_dance"]);
 assert(I.STARTER_CATALOG.every(e=>!e.note&&!e.activity.includes("snack")));
 for(const item of I.STARTER_CATALOG){
  const b=Buffer.from(I.STARTER_ASSETS[item.id]);assert.equal(createHash("sha256").update(b).digest("hex"),item.sha256,item.id);
  const {json,bin}=I.readGlb(b),info=I.vrmaInfo(b);
  assert(info.duration>0&&Math.abs(info.duration-item.duration)<.02,item.id);
  assert(info.bones.includes("hips")&&info.bones.includes("leftUpperArm")&&info.bones.includes("rightUpperArm"),item.id);
  assert(!json.meshes?.length,item.id);
  for(const ch of json.animations[0].channels){
   const s=json.animations[0].samplers[ch.sampler],times=I.readAccessor(json,bin,s.input),v=I.readAccessor(json,bin,s.output);
   assert(times.length>0&&times.every(Number.isFinite)&&times.every((x,i)=>i===0||x>times[i-1]),item.id);
   assert(v.flat().every(Number.isFinite),item.id);
  }
 }
});
test("author pages are fixed HTTPS URLs, localized, and never resolve arbitrary input",async()=>{
 assert.equal(I.MOTION_SOURCES.length,14);
 assert(I.MOTION_SOURCES.every(e=>["rest","reaction","daily","dance"].includes(e.type)));
 assert.equal(new Set(I.MOTION_SOURCES.map(e=>e.id)).size,14);
 const db=I.loadDb(),before=JSON.stringify(db);
 for(const source of I.MOTION_SOURCES){
  assert.match(source.url,/^https:\/\/(booth\.pm|3dretarget\.com)\//);
  assert(source.ru&&source.en&&source.descRu&&source.descEn&&source.termsRu&&source.termsEn);
  assert.equal(I.motionSourceUrl(source.id),source.url);
 }
 assert.throws(()=>I.motionSourceUrl("https://example.com"),/Unknown/);
 assert.throws(()=>I.motionSourceUrl("__proto__"),/Unknown/);
 await assert.rejects(H.openMotionSource({id:"x",url:"file:///C:/Windows/system32/cmd.exe"},ctx),/Unknown/);
 if(process.platform!=="win32")assert.deepEqual(await H.openMotionSource({id:"daraten_sit",url:"https://evil.invalid"},ctx),{ok:false,url:I.motionSourceUrl("daraten_sit")});
 assert.deepEqual(I.catalogState(db,{list:[]}).sources,I.MOTION_SOURCES);
 assert.equal(JSON.stringify(I.loadDb()),before);
});
test("legacy metadata migration preserves user order/settings and approximates date from original file",()=>{
 fs.writeFileSync(path.join(orig,"walk.fbx"),"test");
 const a={id:"z",title:"Walk",kind:"fbx",file:"walk.fbx",speed:.9,idle:{on:true,weight:.4},skip:["other"],edit:{mirror:true}},b={id:"a",title:"Поздравление",kind:"vrma",file:"missing.vrma"};
 I.saveDb({anims:[a,b]});const db=I.loadDb();
 assert.deepEqual(db.anims.map(x=>x.id),["z","a"]);assert.equal(db.anims[0].category,"motion");assert.equal(db.anims[0].addedAt,fs.statSync(path.join(orig,"walk.fbx")).mtimeMs);assert.equal(db.anims[1].addedAt,0);
 assert.deepEqual(db.anims[0].idle,a.idle);assert.deepEqual(db.anims[0].skip,a.skip);assert.deepEqual(db.anims[0].edit,a.edit);
 I.catalogMeta({id:"z",favorite:true,category:"fun"});I.catalogView({sort:"title",grouped:false});
 const after=I.loadDb();assert.equal(after.anims[0].favorite,true);assert.equal(after.anims[0].category,"fun");assert.deepEqual(after.catalogView,{sort:"title",grouped:false});assert.equal(after.anims[0].speed,.9);
});
test("read-only sample preview never adds to DB; selected imports are idempotent and preserve flags",async()=>{
 const count=I.loadDb().anims.length;
 const sample=await H.editorOpen({id:"sample:yes"},ctx);assert(sample.raw.size>0&&sample.model===null);assert.equal(I.loadDb().anims.length,count);
 const r=I.importStarter({ids:["yes","fold_arms","hello"],lang:"ru"});assert.equal(r.added.length,3);
 for(const a of r.added){assert(a.addedAt>0&&!a.idle.on&&Object.values(a.music).every(x=>!x));assert(fs.existsSync(path.join(orig,a.file)));}
 assert.equal(I.importStarter({ids:["yes","fold_arms"],lang:"ru"}).added.length,0);
 assert.equal(I.loadDb().anims.length,count+3);assert.throws(()=>I.importStarter({ids:["__proto__"]}),/unknown starter/);
});
test("retired motions remain intact in existing personal libraries but cannot be imported anew",()=>{
 const file="previous_lantern.vrma",asset=Buffer.from(I.STARTER_ASSETS.hello);
 fs.writeFileSync(path.join(orig,file),asset);
 const old={id:"previous_lantern",file,kind:"vrma",title:"Мой фонарь",starterId:"lantern",category:"pose",favorite:true,enabled:true,speed:.75,idle:{on:true,weight:.4}};
 const db=I.loadDb();db.anims.push(old);I.saveDb(db);
 assert.throws(()=>I.importStarter({ids:["lantern"]}),/unknown starter/);
 assert.throws(()=>I.importStarter({ids:["consume"]}),/unknown starter/);
 const saved=I.loadDb().anims.find(a=>a.id===old.id);
 for(const k of Object.keys(old))assert.deepEqual(saved[k],old[k]);
 assert.deepEqual(fs.readFileSync(path.join(orig,file)),asset);
 assert(!I.catalogState(I.loadDb(),{list:[]}).starters.some(e=>["lantern","consume"].includes(e.id)));
});
test("legacy byte-identical starter is not duplicated",()=>{
 const e=I.STARTER_CATALOG.find(x=>x.id==="walk"),file="legacy.vrma";fs.writeFileSync(path.join(orig,file),Buffer.from(I.STARTER_ASSETS[e.id]));
 const db=I.loadDb();db.anims.push({id:"legacy",file,kind:"vrma",title:"my walk",speed:0.8,enabled:true});I.saveDb(db);
 const r=I.importStarter({ids:["walk"]});assert.equal(r.added.length,0);assert.deepEqual(r.existing,["legacy"]);const a=I.loadDb().anims.find(x=>x.id==="legacy");assert.equal(a.title,"my walk");assert.equal(a.speed,.8);assert.equal(a.starterId,"walk");
});
test("Companion states use actual active attached files, not speculative installed entries",()=>{
 fs.mkdirSync(path.join(pack,"characters","a"),{recursive:true});fs.writeFileSync(path.join(pack,"companion.toml"),'character="a"\n');fs.writeFileSync(path.join(pack,"characters","a","character.toml"),'[character]\nkind="vrm"\nname="a"\nanimpack="a-pack"\naddons=["anim-studio"]\n');
 fs.writeFileSync(path.join(studio,"animpack.toml"),'[states.as_starter_yes]\nclip="yes"\n');
 const db=I.loadDb();const state=I.catalogState(db,{list:[{id:"a",name:"a",active:true,attached:true}]});
 assert.equal(state.readiness.starter_yes.status,"declared");assert.equal(state.readiness.starter_hello.status,"pending");
 assert.equal(state.readiness.starter_yes.commandStatus,"no_pack");
 const own=path.join(pack,"animpacks","a-pack");fs.mkdirSync(own,{recursive:true});
 const file=path.join(own,"animpack.toml");
 fs.writeFileSync(file,'[animpack]\nkind="vrm"\n');
 const chars={list:[{id:"a",name:"a",active:true,attached:true}]};
 assert.equal(I.catalogState(db,chars).readiness.starter_yes.commandStatus,"needs_base");
 const selected=db.anims.find(x=>x.id==="starter_yes");selected.base=true;
 assert.equal(I.catalogState(db,chars).readiness.starter_yes.commandStatus,"pending");
 fs.appendFileSync(file,'[states.as_starter_yes]\nclip="yes"\n');
 assert.equal(I.catalogState(db,chars).readiness.starter_yes.commandStatus,"ready");
 selected.base=false;
 assert.equal(I.catalogState(db,chars).readiness.starter_yes.commandStatus,"needs_base");
 selected.base=true;
 const a=db.anims.find(x=>x.id==="starter_yes");a.skip=["a"];assert.equal(I.catalogState(db,{list:[{id:"a",name:"a",active:true,attached:true}]}).readiness.starter_yes.status,"excluded");
});
test("native hearts survive multiline, CRLF and comments; malformed pack refuses edits",()=>{
 const t='[effects.ambient]\r\n  with = [\r\n    "petting_heart", # Native heart\r\n    \'native_wave\',\r\n  ] # keep inline\r\nother = 1\r\n[effects.native_wave]\r\nkind="emit"\r\n';
 const next=I.withNames(t,"ambient",["as_fx_"],["as_fx_test"]);
 assert(next.includes('["petting_heart", "native_wave", "as_fx_test"]'));assert(next.includes('# Native heart'));assert(next.includes('# keep inline'));assert(next.endsWith('[effects.native_wave]\r\nkind="emit"\r\n'));
 assert.equal(I.withNames(next,"ambient",["as_fx_"],["as_fx_test"]),next);
 assert.throws(()=>I.withNames('[effects.ambient]\nwith = ["a"]\nwith = ["b"]\n',"ambient",["as_fx_"],["as_fx_test"]),/Duplicate/);
 assert.throws(()=>I.withNames('[effects.ambient]\nwith = ["a"\n',"ambient",["as_fx_"],["as_fx_test"]),/Malformed|Unclosed/);
 assert.throws(()=>I.withBaseFx('# ── Anim Studio: faces and icons (written by the plugin, rewritten on every Apply) ──\n[effects.native]\n',[]),/incomplete/);
});
test("atomic pack writing preserves first and latest backup, refuses stale text",()=>{
 const f=path.join(root,"safe-test.toml");fs.writeFileSync(f,"old");I.replacePackAtomic(f,"new","old");
 assert.equal(fs.readFileSync(f,"utf8"),"new");assert.equal(fs.readFileSync(f+".before-anim-studio","utf8"),"old");
 assert.throws(()=>I.replacePackAtomic(f,"bad","old"),/changed/);assert.equal(fs.readFileSync(f,"utf8"),"new");
 I.replacePackAtomic(f,"next","new");assert.equal(fs.readFileSync(f+".before-anim-studio","utf8"),"old");assert.equal(fs.readFileSync(f+".before-anim-studio-latest","utf8"),"new");
});
