import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {createRequire} from 'node:module';
import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {VRMLoaderPlugin} from '@pixiv/three-vrm';
import {VRMAnimationLoaderPlugin,createVRMAnimationClip} from '@pixiv/three-vrm-animation';
import {STANDARD_FACE_NAMES,isCustomFaceName,validExpressionName,MAX_EXPRESSIONS,MAX_CUSTOM_EXPRESSIONS,expressionChannelCount} from '../src/expression-names.mjs';
import {neutralPose,interpolate} from '../src/editor/pose-core.mjs';
import {tracksFromKeys,cloneTracks,interpolateTracks,changedChannels,recordTracks,overlayFaceTracks,fullKeysFromTracks,compileTracks,trackRows,copyTrackRefs,pasteTrackRefs} from '../src/editor/pose-tracks.mjs';
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'anim-custom-expression-'));process.env.APPDATA=tmp;
after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
const require=createRequire(import.meta.url),{internals:I,app}=require('./.build/plugin.cjs'),H=app.definition.ui.onCall;
const root=path.join(tmp,'astra','astra','config','companion','pack'),studio=path.join(root,'animpacks','anim-studio'),original=path.join(studio,'clips','orig');
const faceNames=['Smile Left','笑顔','Happy & sad'],identity=[0,0,0,1],q=[0,0,Math.SQRT1_2,Math.SQRT1_2];
const near=(x,y,tol=1e-5)=>Math.abs(x-y)<tol;
const motion={title:'Exact custom expressions',duration:3,keys:[
 {time:0,bones:{hips:identity,leftUpperArm:identity},face:{happy:0,...Object.fromEntries(faceNames.map(x=>[x,0]))}},
 {time:1,bones:{hips:identity,leftUpperArm:q},face:{happy:.5,'Smile Left':.9,'笑顔':.2,'Happy & sad':.6}},
 {time:3,bones:{hips:identity,leftUpperArm:identity},face:{happy:0,'Smile Left':0,'笑顔':0,'Happy & sad':0}}
]};
async function decode(bytes,Plugin){
 const loader=new GLTFLoader();loader.register(p=>new Plugin(p));
 return loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
}
test('exact custom names validated and bounded, preset collisions/gaze and unsafe binding paths rejected',()=>{
 for(const n of [...STANDARD_FACE_NAMES])assert(validExpressionName(n)&&!isCustomFaceName(n));
 for(const n of [...faceNames,'Радость_2','Blush (L)','Custom-Mouth'])assert(validExpressionName(n)&&isCustomFaceName(n));
 for(const n of ['neutral','lookUp','lookDown','lookLeft','lookRight','__proto__','constructor','prototype','toString','foo.bar','foo:bar','foo/bar','foo\\bar','foo[x]','<>','"abc"',"A'B",'\u202EA','\u0000',' A','A ','x'.repeat(81)]){
  assert(!validExpressionName(n),n);
  assert.throws(()=>I.poseToVrma({...motion,keys:[motion.keys[0],{...motion.keys[2],face:{[n]:1}}]}),/Unsupported facial expression/);
 }
 const names=Array.from({length:MAX_EXPRESSIONS+1},(_,i)=>'Custom-'+i);
 assert.throws(()=>I.poseToVrma({...motion,keys:[{time:0,bones:{head:identity},face:Object.fromEntries(names.map(n=>[n,0]))},{time:3,bones:{head:q}}]}),/64 facial/);
 const split=[{time:0,bones:{head:identity},face:Object.fromEntries(names.slice(0,40).map(n=>[n,0]))},{time:3,bones:{head:q},face:Object.fromEntries(names.slice(40).map(n=>[n,1]))}];
 assert.throws(()=>I.poseToVrma({...motion,keys:split}),/64 facial/);
 const custom=Object.fromEntries(Array.from({length:MAX_CUSTOM_EXPRESSIONS},(_,i)=>['Exact '+i,0]));
 assert.equal(expressionChannelCount(Object.keys(custom)),MAX_EXPRESSIONS);
 const max={title:'51 custom expression channels',duration:3,keys:[{time:0,bones:{},face:custom},{time:3,bones:{},face:{...custom,'Exact 0':1}}]};
 assert.doesNotThrow(()=>I.poseToVrma(max));
 const overflow={...custom,'One too many':0};
 assert.throws(()=>I.poseToVrma({...max,keys:[{time:0,bones:{},face:overflow},max.keys[1]]}),/51 custom/);
 assert.throws(()=>tracksFromKeys([{time:0,bones:{},face:overflow},max.keys[1]]),/Invalid expression/);
});
test('custom tracks and presets persist, missing expression is zero, dynamic face timeline grouping/partial reset works',async()=>{
 const base=neutralPose(['head'],[...STANDARD_FACE_NAMES,'Smile Left']);
 assert.equal(base.face['Smile Left'],0);
 const moved=interpolate([{time:0,bones:{},face:{'Smile Left':1}},{time:3,bones:{},face:{}}],1.5);
 assert.equal(moved.face['Smile Left'],.5);assert.equal(moved.face.blink,0);
 assert.deepEqual(changedChannels({bones:{},face:{'Smile Left':.7}},{bones:{},face:{}}),['face:Smile Left']);
 let tracks=tracksFromKeys(motion.keys);assert(trackRows(tracks).find(r=>r.group==='face').keys[1].refs.some(r=>r.channel==='face:笑顔'));
 tracks=recordTracks(tracks,1,{bones:{},face:{}},['face:Smile Left']);assert.equal(interpolateTracks(tracks,1).face['Smile Left'],0);
 tracks=overlayFaceTracks(tracks,{weights:{'Smile Left':.6,'新しい':.3},start:.2,duration:1.6,fade:.3},3);
 const project={title:'Saved custom tracks',duration:3,at:1,tracks,keys:fullKeysFromTracks(tracks),draft:interpolateTracks(tracks,1)};
 const saved=(await H.poseProjectSave({project})).item,reopened=(await H.poseProjectGet({id:saved.id})).item;
 assert.deepEqual(reopened.tracks,tracks);assert.deepEqual(reopened.keys,project.keys);
 const preset=(await H.posePresetSave({preset:{title:'Custom face only',kind:'partial',pose:{bones:{},face:{'Smile Left':.6,'新しい':.3}}}})).item;
 assert.deepEqual((await H.posePresetGet({id:preset.id})).item.pose.face,{'Smile Left':.6,'新しい':.3});
 await assert.rejects(H.posePresetSave({preset:{title:'Unsafe',kind:'partial',pose:{bones:{},face:{'custom.bad':1}}}}),/Invalid/);
 const bad=cloneTracks(tracks);bad['face:Smile Left'][0].easeRange=[.5,.4];bad['face:Smile Left'][0].ease='smooth';
 await assert.rejects(H.poseProjectSave({id:saved.id,project:{...project,tracks:bad}}),/Invalid/);
 assert.deepEqual((await H.poseProjectGet({id:saved.id})).item.tracks,tracks);
});
// Synthetic real model fixture: each expression is a named VRM bind to a
// separate morph target. No raw target-index animation is authored by us.
function modelBytes(version,available){
 const {json:clip}=I.readGlb(I.poseToVrma(motion)),x=clip.extensions.VRMC_vrm_animation;
 const nodes=clip.nodes.map(n=>({name:n.name,translation:n.translation,children:n.children})),human=x.humanoid.humanBones;
 // Expression clip contains standalone expression nodes; exclude those.
 const last=Math.max(...Object.values(human).map(n=>n.node))+1;nodes.length=last;
 const meshNode=nodes.length;nodes.push({name:'Face fixture mesh',mesh:0});
 const j={asset:{version:'2.0'},scene:0,scenes:[{nodes:[human.hips.node,meshNode]}],nodes,meshes:[{name:'fixture',primitives:[{attributes:{},targets:[]}],weights:available.map(()=>0)}]};
 const g=I.glbAdder(j,Buffer.alloc(0)),pr=j.meshes[0].primitives[0];
 pr.attributes.POSITION=g.add([[0,0,0],[.1,0,0],[0,.1,0]],'VEC3',true);
 for(let i=0;i<available.length;i++)pr.targets.push({POSITION:g.add([[0,0,.001*(i+1)],[0,0,.001*(i+1)],[0,0,.001*(i+1)]],'VEC3',true)});
 if(version==='1'){
  j.extensionsUsed=['VRMC_vrm'];const preset={},custom={};
  available.forEach((name,index)=>(STANDARD_FACE_NAMES.includes(name)?preset:custom)[name]={morphTargetBinds:[{node:meshNode,index,weight:1}]});
  j.extensions={VRMC_vrm:{specVersion:'1.0',meta:{name:'Expression fixture',authors:['Test'],licenseUrl:'https://vrm.dev/licenses/1.0/'},humanoid:{humanBones:human},expressions:{preset,custom}}};
 }else{
  j.extensionsUsed=['VRM'];const required=['hips','spine','chest','neck','head','leftUpperArm','leftLowerArm','leftHand','rightUpperArm','rightLowerArm','rightHand','leftUpperLeg','leftLowerLeg','leftFoot','rightUpperLeg','rightLowerLeg','rightFoot'];
  j.extensions={VRM:{specVersion:'0.0',meta:{title:'Expression fixture',author:'Test',licenseName:'CC0',allowedUserName:'Everyone',violentUssageName:'Allow',sexualUssageName:'Allow',commercialUssageName:'Allow'},humanoid:{humanBones:required.map(bone=>({bone,node:human[bone].node}))},blendShapeMaster:{blendShapeGroups:available.map((name,index)=>({name,presetName:name==='happy'?'joy':'unknown',binds:[{mesh:0,index,weight:100}],materialValues:[],isBinary:false}))}}};
 }
 return I.writeGlb(j,g.bin());
}
test('real VRM0 and VRM1 GLTFLoader models bind exact names to actual morphs; unavailable names skipped and standard remains preset',async()=>{
 const bytes=I.poseToVrma(motion),{json}=I.readGlb(bytes),ext=json.extensions.VRMC_vrm_animation.expressions;
 assert.deepEqual(Object.keys(ext.preset),['happy']);assert.deepEqual(Object.keys(ext.custom),faceNames);
 assert.equal(json.meshes,undefined);assert.equal(json.images,undefined);
 const anim=(await decode(bytes,VRMAnimationLoaderPlugin)).userData.vrmAnimations[0];
 assert.deepEqual([...anim.expressionTracks.custom.keys()],faceNames);
 for(const version of ['0','1']){
  const available=version==='0'?['Smile Left','笑顔','happy']:['Smile Left','Happy & sad','happy'];
  const gltf=await decode(modelBytes(version,available),VRMLoaderPlugin),vrm=gltf.userData.vrm;
  assert.equal(vrm.meta.metaVersion,version);
  for(const name of available)assert(vrm.expressionManager.getExpression(name),version+' '+name);
  const clip=createVRMAnimationClip(anim,vrm),mixer=new THREE.AnimationMixer(vrm.scene);
  assert.equal(clip.tracks.filter(t=>t.name.endsWith('.weight')).length,available.length);
  mixer.clipAction(clip).play();mixer.setTime(1);vrm.update(0);
  let mesh;vrm.scene.traverse(o=>{if(o.isMesh&&o.morphTargetInfluences)mesh=o;});assert(mesh);
  for(let i=0;i<available.length;i++){
   const name=available[i],wanted=motion.keys[1].face[name];
   assert.ok(near(vrm.expressionManager.getValue(name),wanted),version+' '+name+' manager');
   assert.ok(near(mesh.morphTargetInfluences[i],wanted),version+' '+name+' morph');
  }
  mixer.setTime(2);vrm.update(0);assert(near(vrm.expressionManager.getValue('Smile Left'),.45));
 }
});
test('actual VRMA import/export via library bridge retains exact custom channels and does not alter original',async()=>{
 const item=(await H.editorCreate(motion)).added[0],source=fs.readFileSync(path.join(original,item.file));
 const imp=await H.poseImport({id:item.id});
 assert.equal(imp.diagnostics.unsupportedTracks,0);
 const mid=imp.keys.find(k=>k.time===1);
 for(const n of faceNames)assert.ok(near(mid.face[n],motion.keys[1].face[n]));
 const copy=(await H.editorCreate({title:'Copy custom expressions',duration:imp.duration,keys:imp.keys})).added[0];
 const a=(await decode(source,VRMAnimationLoaderPlugin)).userData.vrmAnimations[0],b=(await decode(fs.readFileSync(path.join(original,copy.file)),VRMAnimationLoaderPlugin)).userData.vrmAnimations[0];
 for(const n of faceNames)assert.deepEqual(Array.from(a.expressionTracks.custom.get(n).values),Array.from(b.expressionTracks.custom.get(n).values));
 assert.deepEqual(fs.readFileSync(path.join(original,item.file)),source);
});
test('editorCreate in-place effective clip never freezes expression X weights, even when custom name ends in root',async()=>{
 const input={title:'Custom face root name',duration:3,keys:[{time:0,bones:{head:identity},face:{'Face_root':0}},{time:1,bones:{head:q},face:{'Face_root':.75}},{time:3,bones:{head:identity},face:{'Face_root':.1}}]};
 const item=(await H.editorCreate(input)).added[0];assert.equal(item.inplace,true);
 const source=fs.readFileSync(path.join(original,item.file)),effective=fs.readFileSync(path.join(studio,'clips',item.clipFile||item.file));
 const a=(await decode(source,VRMAnimationLoaderPlugin)).userData.vrmAnimations[0],b=(await decode(effective,VRMAnimationLoaderPlugin)).userData.vrmAnimations[0];
 assert.deepEqual(Array.from(a.expressionTracks.custom.get('Face_root').values),Array.from(b.expressionTracks.custom.get('Face_root').values));
 assert.ok(near(b.expressionTracks.custom.get('Face_root').values[1],.75));
});

test('51 custom names exhaust the reserved 64-lane project budget and still roundtrip; 52nd is rejected before saving',async()=>{
 const names=Array.from({length:MAX_CUSTOM_EXPRESSIONS},(_,i)=>'Budget custom '+i),face=Object.fromEntries(names.map(n=>[n,0])),end={...face,[names[0]]:1};
 const input={title:'Maximum reopenable custom project',duration:3,keys:[{time:0,bones:{},face},{time:3,bones:{},face:end}]};
 const item=(await H.editorCreate(input)).added[0],imp=await H.poseImport({id:item.id});
 const tracks=tracksFromKeys(imp.keys);
 assert.equal(Object.keys(tracks).filter(c=>c.startsWith('face:')).length,MAX_EXPRESSIONS);
 assert.ok(names.every(n=>Object.hasOwn(imp.keys[0].face,n)));
 const project={title:'Maximum reopenable custom project',duration:3,keys:fullKeysFromTracks(tracks),tracks,at:0};
 assert((await H.poseProjectSave({project})).item.id);
 await assert.rejects(H.posePresetSave({preset:{title:'Too many',kind:'partial',pose:{bones:{},face:{...face,Overflow:0}}}}),/Invalid/);
 assert.throws(()=>overlayFaceTracks(tracks,{weights:{Overflow:1},start:.5,duration:1,fade:.25},3),/Invalid expression/);
});
