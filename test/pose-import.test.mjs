import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {createRequire} from 'node:module';import {test} from 'node:test';
import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {VRMAnimationLoaderPlugin} from '@pixiv/three-vrm-animation';
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'anim-pose-import-test-'));process.env.APPDATA=tmp;
const root=path.join(tmp,'astra','astra','config','companion','pack'),studio=path.join(root,'animpacks','anim-studio'),clips=path.join(studio,'clips'),orig=path.join(clips,'orig');
fs.mkdirSync(orig,{recursive:true});
const require=createRequire(import.meta.url),{internals:I,app}=require('./.build/plugin.cjs'),H=app.definition.ui.onCall;
const identity=[0,0,0,1],q=deg=>[0,0,Math.sin(deg*Math.PI/360),Math.cos(deg*Math.PI/360)];
const src={title:'Arms, hips and face',duration:3,keys:[
 {time:0,bones:{hips:identity,leftUpperArm:q(-60)},face:{happy:0},hipsOffset:[0,0,0]},
 {time:1,bones:{hips:q(12),leftUpperArm:q(30)},face:{happy:.6},hipsOffset:[.15,-.3,0]},
 {time:3,bones:{hips:identity,leftUpperArm:q(-60)},face:{happy:0},hipsOffset:[0,0,0]}]};
const same=(a,b,tol=1e-5)=>assert.ok(a.every((v,i)=>Math.abs(v-b[i])<tol),`${a} vs ${b}`);
const qsame=(a,b)=>assert.ok(Math.abs(a.reduce((s,v,i)=>s+v*b[i],0))>1-1e-6,`${a} vs ${b}`);
async function decode(bytes){const l=new GLTFLoader();l.register(p=>new VRMAnimationLoaderPlugin(p));return (await l.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')).userData.vrmAnimations[0];}
function register(id,bytes,opts={}){
 const file=id+'.vrma';fs.writeFileSync(path.join(orig,file),bytes);fs.writeFileSync(path.join(clips,file),bytes);
 const db=I.loadDb();db.anims.push({id,title:id,kind:'vrma',file,clipFile:file,duration:I.vrmaInfo(bytes).duration,inplace:false,enabled:true,speed:1,...opts});I.saveDb(db);return file;
}
function make(id,times,angles,extra=[]){
 const j={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{name:'hips',translation:[0,.9,0]}],extensionsUsed:['VRMC_vrm_animation'],extensions:{VRMC_vrm_animation:{specVersion:'1.0',humanoid:{humanBones:{hips:{node:0}}}}},animations:[{name:id,samplers:[],channels:[]}]};
 const g=I.glbAdder(j,Buffer.alloc(0)),a=j.animations[0],push=(node,p,ts,vals,type,mode='LINEAR')=>{a.samplers.push({input:g.add(ts,'SCALAR',true),output:g.add(vals,type),interpolation:mode});a.channels.push({sampler:a.samplers.length-1,target:{node,path:p}});};
 push(0,'rotation',times,angles.map(q),'VEC4');
 for(const e of extra){const node=j.nodes.length;j.nodes.push({name:e.name});j.scenes[0].nodes.push(node);const x=j.extensions.VRMC_vrm_animation;if(e.lookAt)x.lookAt={node};else {x.expressions??={};(x.expressions[e.kind??'preset']??={})[e.name]={node};}push(node,e.path??'translation',e.times,e.values,e.type??'VEC3',e.mode??'LINEAR');}
 return I.writeGlb(j,g.bin());
}
test('real library bridge read-only import -> editable project save -> new independent animation export',async()=>{
 const added=(await H.editorCreate(src)).added[0],file=added.file,source=fs.readFileSync(path.join(orig,file)),effective=fs.readFileSync(path.join(clips,file)),dbBefore=JSON.stringify(I.loadDb());
 const list=await H.poseImportList();assert(list.items.some(a=>a.id===added.id));assert(!JSON.stringify(list).includes(tmp));
 const project=await H.poseImport({id:added.id});
 assert.equal(project.duration,3);assert.equal(project.keys.length,3);assert.equal(project.diagnostics.budgetLimited,false);assert(project.diagnostics.rotationErrorDeg<.01);
 const mid=project.keys.find(k=>k.time===1);qsame(mid.bones.leftUpperArm,q(30));same(mid.hipsOffset,[.15,-.3,0]);assert(Math.abs(mid.face.happy-.6)<1e-5);same(mid.bones.rightUpperArm,identity);
 assert.equal(JSON.stringify(I.loadDb()),dbBefore);assert.deepEqual(fs.readFileSync(path.join(orig,file)),source);assert.deepEqual(fs.readFileSync(path.join(clips,file)),effective);
 const saved=await H.poseProjectSave({project:{title:'Imported project',duration:project.duration,keys:project.keys,at:1,draft:mid&&{bones:mid.bones,face:mid.face,hipsOffset:mid.hipsOffset},draftDirty:false}});
 assert(saved.item.id);const reopened=(await H.poseProjectGet({id:saved.item.id})).item;assert.deepEqual(reopened.keys,project.keys);
 const exported=(await H.editorCreate({title:'Different copy',duration:project.duration,keys:project.keys})).added[0];assert.notEqual(exported.file,file);
 const a=await decode(source),b=await decode(fs.readFileSync(path.join(orig,exported.file)));
 for(const name of ['hips','leftUpperArm'])same(Array.from(a.humanoidTracks.rotation.get(name).values),Array.from(b.humanoidTracks.rotation.get(name).values));
 same(Array.from(a.humanoidTracks.translation.get('hips').values),Array.from(b.humanoidTracks.translation.get('hips').values));
 same(Array.from(a.expressionTracks.preset.get('happy').values),Array.from(b.expressionTracks.preset.get('happy').values));
 assert.deepEqual(fs.readFileSync(path.join(orig,file)),source);
});
test('normalized rotated rest and transformed hip parent reproduce actual VRMAnimationLoaderPlugin data',async()=>{
 const {json,bin}=I.readGlb(I.poseToVrma(src));const bones=json.extensions.VRMC_vrm_animation.humanoid.humanBones,hips=bones.hips.node,arm=bones.leftUpperArm.node;
 json.nodes[hips].rotation=new THREE.Quaternion().setFromEuler(new THREE.Euler(.1,.2,0)).toArray();
 json.nodes[arm].rotation=new THREE.Quaternion().setFromEuler(new THREE.Euler(.3,0,-.2)).toArray();
 const parent=json.nodes.length;json.nodes.push({name:'source non-humanoid root',translation:[.1,.2,0],scale:[1.4,1.4,1.4],rotation:new THREE.Quaternion().setFromEuler(new THREE.Euler(0,.15,0)).toArray(),children:[hips]});
 json.scenes[0].nodes=json.scenes[0].nodes.map(n=>n===hips?parent:n);
 const bytes=I.writeGlb(json,bin);register('rotated-source',bytes);const imp=await H.poseImport({id:'rotated-source'}),a=await decode(bytes);
 for(const k of imp.keys){
  // Key times are exactly the originals for this piecewise-linear source.
  const ti=[0,1,3].indexOf(k.time);assert(ti>=0);
  for(const name of ['hips','leftUpperArm'])qsame(k.bones[name],Array.from(a.humanoidTracks.rotation.get(name).values.slice(ti*4,ti*4+4)));
  const v=Array.from(a.humanoidTracks.translation.get('hips').values.slice(ti*3,ti*3+3)).map(x=>x/a.restHipsPosition.y);
  same(k.hipsOffset,[v[0],v[1]-1,v[2]]);
 }
});
test('adaptive key reduction detects motion and bounds measured error; range and minimum duration explicit',async()=>{
 const times=Array.from({length:301},(_,i)=>i/100),angles=times.map(t=>55*Math.sin(t*Math.PI*4));
 const bytes=make('dense',times,angles);register('dense',bytes);
 const low=await H.poseImport({id:'dense',maxKeys:2});assert(low.diagnostics.budgetLimited);assert(low.diagnostics.rotationErrorDeg>50);assert.equal(low.keys.length,2);
 const high=await H.poseImport({id:'dense',maxKeys:120});assert(high.keys.length>2&&high.keys.length<120);assert.equal(high.diagnostics.budgetLimited,false);assert(high.diagnostics.rotationErrorDeg<=2.00001);
 const cut=await H.poseImport({id:'dense',start:.5,end:1.75,maxKeys:40});assert.equal(cut.duration,3);assert.equal(cut.diagnostics.sourceStart,.5);assert(cut.keys.some(k=>k.time===1.25));qsame(cut.keys.at(-1).bones.hips,cut.keys.find(k=>k.time===1.25).bones.hips);
 const long=make('long',[0,30,70],[0,20,0]);register('long',long);await assert.rejects(H.poseImport({id:'long'}),/60 seconds/);assert.equal((await H.poseImport({id:'long',start:10,end:70})).duration,60);
});
test('STEP and cubic source sampling is explicit; custom tracks preserved, gaze warning and no source mutation',async()=>{
 const t=[0,1.5,3],bytes=make('mixed',t,[0,20,0],[
  {name:'happy',times:t,values:[[0,0,0],[1,0,0],[0,0,0]],mode:'STEP'},
  {name:'sad',times:[0,3],values:[[0,0,0],[0,0,0],[1,0,0],[-1,0,0],[0,0,0],[0,0,0]],mode:'CUBICSPLINE'},
  {name:'customThing',kind:'custom',times:t,values:[[0,0,0],[1,0,0],[0,0,0]]},
  {name:'gaze',lookAt:true,path:'rotation',type:'VEC4',times:t,values:[identity,q(20),identity]}
 ]);
 const f=register('mixed',bytes),r=await H.poseImport({id:'mixed',maxKeys:40});
 assert.equal(r.diagnostics.unsupportedTracks,1);assert(r.keys.some(k=>k.face.customThing===1));
 assert(r.diagnostics.warnings.some(w=>w.includes('gaze'))&&r.diagnostics.warnings.some(w=>w.includes('CUBICSPLINE')));
 assert(r.keys.some(k=>k.face.sad>.2));assert(r.keys.some(k=>k.face.happy===1));assert(r.keys.some(k=>k.time===1.49));
 assert.deepEqual(fs.readFileSync(path.join(clips,f)),bytes);
});
test('effective clip is used, not stale original; path injection, symlink, invalid input and malformed VRMA fail closed',async()=>{
 const a=make('test',[0,3],[0,0]),b=make('edited',[0,3],[0,75]);const f=register('stored-effective',a,{inplace:true,speed:2});
 fs.writeFileSync(path.join(clips,f),b);
 const p=await H.poseImport({id:'stored-effective'});qsame(p.keys.at(-1).bones.hips,q(75));assert(p.diagnostics.warnings.some(w=>w.includes('speed')));
 assert.deepEqual(fs.readFileSync(path.join(orig,f)),a);
 await assert.rejects(H.poseImport({id:'stored-effective',path:'../../evil.vrma'}),/Invalid pose import/);
 await assert.rejects(H.poseImport({id:'stored-effective',maxKeys:121}),/budget/);
 await assert.rejects(H.poseImport({id:'stored-effective',start:4,end:3}),/range/);
 await assert.rejects(H.poseImport({id:'../../evil'}),/unavailable/);
 const db=I.loadDb();db.anims.push({id:'unsafe',kind:'vrma',file:'../evil.vrma',clipFile:'../evil.vrma',title:'unsafe',duration:3});
 db.anims.push({id:'bad-bin',kind:'vrma',file:'bad-bin.vrma',clipFile:'bad-bin.vrma',title:'bad-bin',duration:3});
 I.saveDb(db);fs.writeFileSync(path.join(clips,'bad-bin.vrma'),Buffer.alloc(100));
 assert(!(await H.poseImportList()).items.some(x=>x.id==='unsafe'));
 await assert.rejects(H.poseImport({id:'bad-bin'}),/invalid/);
 fs.unlinkSync(path.join(clips,f));fs.symlinkSync(path.join(orig,f),path.join(clips,f));
 await assert.rejects(H.poseImport({id:'stored-effective'}),/unavailable/);
});
