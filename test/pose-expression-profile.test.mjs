import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
const base=fs.mkdtempSync(path.join(os.tmpdir(),'astra-expression-profile-'));
process.env.APPDATA=base;
const require=createRequire(import.meta.url),{app,internals:I}=require('./.build/plugin.cjs');
const H=app.definition.ui.onCall;
const pack=path.join(base,'astra','astra','config','companion','pack'),studio=path.join(pack,'animpacks','anim-studio'),file=path.join(studio,'pose-expression-profiles-v1.json');
after(()=>fs.rmSync(base,{recursive:true,force:true}));
function fixture(id,extensions){
 const char=path.join(pack,'characters',id);fs.mkdirSync(char,{recursive:true});
 fs.writeFileSync(path.join(char,'character.toml'),'[character]\nname = "Fixture"\nkind = "vrm"\nmodel = "avatar.vrm"\naddons = ["anim-studio"]\n');
 const p=path.join(char,'avatar.vrm'),bytes=I.writeGlb({asset:{version:'2.0'},extensions},Buffer.alloc(0));fs.writeFileSync(p,bytes);
 return {p,bytes};
}
async function active(id){fs.writeFileSync(path.join(pack,'companion.toml'),`character = "${id}"\n`);return (await H.editorCreateInfo({})).model.key;}
const a=fixture('a',{VRMC_vrm:{specVersion:'1.0',expressions:{preset:{happy:{},lookUp:{}},custom:{Smile:{},'Smile Open':{},angry:{}}}}});
const b=fixture('b',{VRM:{blendShapeMaster:{blendShapeGroups:[{presetName:'joy',name:'Joy'},{presetName:'unknown',name:'Teeth'},{presetName:'blink_l',name:'Blink'}]}}});
let akey;
test('actual bridge isolates exact model fingerprint; save no model/clip/config mutation, VRM0/1 names exact',async()=>{
 akey=await active('a');
 const x=await H.poseExpressionProfileGet({editorModelKey:akey});
 assert.equal(x.modelKey,createHash('sha256').update(a.bytes).digest('hex'));
 assert.deepEqual(x.expressions,['Smile','Smile Open','happy']);
 assert.deepEqual(x.profile,{aliases:{},presets:[]});assert.equal(fs.existsSync(file),false);
 const profile={aliases:{angry:'Smile Open'},presets:[{id:'p_1',title:'Smile and happy',weights:{Smile:.4,happy:1}}]};
 const y=await H.poseExpressionProfileSave({editorModelKey:akey,modelKey:x.modelKey,profile});
 assert.deepEqual(y.profile,profile);
 assert.deepEqual((await H.poseExpressionProfileGet({editorModelKey:akey})).profile,profile);
 const baseline=fs.readFileSync(file);
 const bkey=await active('b'),z=await H.poseExpressionProfileGet({editorModelKey:bkey});assert.deepEqual(z.expressions,['Teeth','blinkLeft','happy']);assert.deepEqual(z.profile,{aliases:{},presets:[]});
 await assert.rejects(H.poseExpressionProfileSave({editorModelKey:akey,modelKey:x.modelKey,profile}),/changed/);
 await assert.rejects(H.poseExpressionProfileSave({editorModelKey:bkey,modelKey:x.modelKey,profile}),/another model/);
 assert.deepEqual(fs.readFileSync(file),baseline);
 assert.deepEqual(fs.readFileSync(a.p),a.bytes);assert.deepEqual(fs.readFileSync(b.p),b.bytes);
 assert.deepEqual(fs.readdirSync(studio),['pose-expression-profiles-v1.json']);assert(!baseline.includes(Buffer.from(a.p)));
 // Copy same exact model to another character: profile follows content, not path or descriptor.
 const copy=fixture('copy',{VRMC_vrm:{specVersion:'1.0',expressions:{preset:{happy:{},lookUp:{}},custom:{Smile:{},'Smile Open':{},angry:{}}}}});assert.deepEqual(copy.bytes,a.bytes);
 const ckey=await active('copy');assert.notEqual(ckey,akey);assert.deepEqual((await H.poseExpressionProfileGet({editorModelKey:ckey})).profile,profile);
});
test('bad mappings, invisible control names, weights, duplicate IDs and failed write preserve prior data',async()=>{
 akey=await active('a');const x=await H.poseExpressionProfileGet({editorModelKey:akey}),bytes=fs.readFileSync(file);
 const p=x.profile,saved={editorModelKey:akey,modelKey:x.modelKey};
 for(const profile of [
 {...p,aliases:{happy:'Missing'}},{...p,aliases:{happy:'happy'}},{...p,aliases:{unknown:'Smile'}},
 {...p,presets:[{id:'p',title:'x',weights:{Missing:1}}]},{...p,presets:[{id:'p',title:'x',weights:{Smile:1.1}}]},
 {...p,presets:[{id:'p',title:'x',weights:{Smile:Infinity}}]},{...p,presets:[{id:'../file',title:'x',weights:{Smile:1}}]},
 {...p,presets:[p.presets[0],p.presets[0]]},{...p,presets:[{id:'p',title:'\u0000',weights:{}}]},
 {...p,modelPath:'/secret'},{...p,aliases:JSON.parse('{"__proto__":"Smile"}')}
 ])await assert.rejects(H.poseExpressionProfileSave({...saved,profile}),/Invalid/);
 const orig=fs.renameSync;fs.renameSync=()=>{throw Error('rename failed')};
 try{await assert.rejects(H.poseExpressionProfileSave({...saved,profile:p}),/rename failed/);}finally{fs.renameSync=orig;}
 assert.deepEqual(fs.readFileSync(file),bytes);assert.deepEqual(fs.readdirSync(studio),['pose-expression-profiles-v1.json']);
 fs.writeFileSync(file,'{bad');await assert.rejects(H.poseExpressionProfileSave({...saved,profile:p}));assert.equal(fs.readFileSync(file,'utf8'),'{bad');
 fs.writeFileSync(file,bytes);const other=path.join(base,'other.json');fs.writeFileSync(other,bytes);fs.unlinkSync(file);fs.symlinkSync(other,file);
 await assert.rejects(H.poseExpressionProfileSave({...saved,profile:p}),/regular file/);assert.deepEqual(fs.readFileSync(other),bytes);fs.unlinkSync(file);fs.writeFileSync(file,bytes);
});
test('a replaced active model cannot inherit another model mapping; unsupported binding names excluded',async()=>{
 const names={'Face.One':{},'Face:Two':{},'Face/Three':{},'Face[Four]':{},'Face\u200bFive':{},'Valid 日本語':{}};
 const m=fixture('unsafe',{VRMC_vrm:{specVersion:'1.0',expressions:{custom:names}}});
 const k=await active('unsafe'),x=await H.poseExpressionProfileGet({editorModelKey:k});
 assert.deepEqual(x.expressions,['Valid 日本語']);
 fs.writeFileSync(m.p,a.bytes);
 await assert.rejects(H.poseExpressionProfileGet({editorModelKey:k}),/changed/);
 const n=await active('unsafe'),y=await H.poseExpressionProfileGet({editorModelKey:n});
 assert.equal(y.modelKey,createHash('sha256').update(a.bytes).digest('hex'));
 assert.notEqual(y.modelKey,x.modelKey); // copied exact model bytes share its profile, unrelated bytes never do
 assert.deepEqual(y.profile.aliases,{angry:'Smile Open'});
});
