import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {createRequire} from 'node:module';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {VRMAnimationLoaderPlugin} from '@pixiv/three-vrm-animation';
import {tracksFromKeys,cloneTracks,recordTracks,setTrackEase,overlayFaceTracks,interpolateTracks,compileTracks,fullKeysFromTracks,trackTimes,copyTrackRefs,pasteTrackRefs} from '../src/editor/pose-tracks.mjs';
import {neutralPose,interpolate} from '../src/editor/pose-core.mjs';
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'anim-face-overlay-'));process.env.APPDATA=tmp;
after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
const require=createRequire(import.meta.url),{internals:I,app}=require('./.build/plugin.cjs'),H=app.definition.ui.onCall;
const q=a=>[0,0,Math.sin(a/2)||0,Math.cos(a/2)],near=(a,b,tol=1e-8)=>Math.abs(a-b)<tol;
const base=neutralPose(['hips','head','leftUpperArm','rightUpperArm'],['happy','sad','Smile Left']);
const p=(angle,face)=>({...base,bones:{...base.bones,leftUpperArm:q(angle),rightUpperArm:q(-angle)},face:{happy:face,sad:.35,'Smile Left':face*.7}});
const original=tracksFromKeys([{time:0,...p(0,0),ease:'smooth'},{time:2,...p(1,1),ease:'hold'},{time:4,...p(0,.2)}]);
function identicalUnrelated(a,b,targets){for(const [channel,keys] of Object.entries(a))if(!targets.includes(channel))assert.deepEqual(b[channel],keys,channel);}
test('overlay preserves unrelated body and face tracks verbatim and exact targeted outside smooth/hold segments',()=>{
 const snapshot=JSON.stringify(original),r=overlayFaceTracks(original,{weights:{happy:.8,'Smile Left':.65,新規:.4},start:.75,duration:2.5,fade:.5},4);
 assert.equal(JSON.stringify(original),snapshot,'source immutability');
 identicalUnrelated(original,r,['face:happy','face:Smile Left']);
 assert.ok(!original['face:新規']);assert.ok(r['face:新規']);
 assert.deepEqual(r['face:happy'][0].easeRange,[0,.375]);
 for(let t=0;t<=4;t+=.011){
  const before=interpolateTracks(original,t),after=interpolateTracks(r,t);
  assert.deepEqual(after.bones,before.bones);assert.equal(after.face.sad,before.face.sad);
  if(t<.75||t>3.25){assert.ok(near(after.face.happy,before.face.happy));assert.ok(near(after.face['Smile Left'],before.face['Smile Left']));assert.equal(after.face.新規,0);}
 }
 assert.ok(near(interpolateTracks(r,.75).face.happy,interpolateTracks(original,.75).face.happy));
 assert.ok(near(interpolateTracks(r,3.25).face.happy,interpolateTracks(original,3.25).face.happy));
 assert.equal(interpolateTracks(r,1.25).face.happy,.8);assert.equal(interpolateTracks(r,2.75).face['Smile Left'],.65);
 assert.ok(near(interpolateTracks(r,1).face.新規,.2));
 // Cut an already sliced smooth segment a second time; phase is still exact.
 const second=overlayFaceTracks(r,{weights:{happy:.2},start:.2,duration:.3,fade:.1},4);
 for(const t of [.01,.1,.19,.51,.6,.74,1,2.7,3.9])assert.ok(near(interpolateTracks(second,t).face.happy,interpolateTracks(r,t).face.happy),String(t));
});
test('fade=0 preserves boundary with float32 instant transition, half-duration fade has one peak, invalid overlays are atomic',()=>{
 const zero=overlayFaceTracks(original,{weights:{happy:.6},start:.3,duration:.4,fade:0},4),series=zero['face:happy'];
 const a=series.findIndex(k=>near(k.time,.3));
 assert.ok(a>=0&&Math.fround(series[a+1].time)>Math.fround(series[a].time));
 assert.ok(near(interpolateTracks(zero,.3).face.happy,interpolateTracks(original,.3).face.happy));
 assert.equal(series[a+1].value,.6);assert.ok(near(interpolateTracks(zero,.7).face.happy,interpolateTracks(original,.7).face.happy));
 const single=overlayFaceTracks(original,{weights:{happy:.4},start:1,duration:2,fade:1},4);
 assert.equal(single['face:happy'].filter(k=>k.time===2).length,1);assert.equal(interpolateTracks(single,2).face.happy,.4);
 const before=JSON.stringify(original);
 for(const opts of [{weights:{happy:2},start:1,duration:1,fade:.2},{weights:{lookUp:1},start:1,duration:1,fade:.2},{weights:{},start:1,duration:1,fade:.2},{weights:{happy:1},start:-1,duration:1,fade:.2},{weights:{happy:1},start:3,duration:2,fade:.2},{weights:{happy:1},start:1,duration:1,fade:.6},{weights:{happy:1},start:1,duration:.000000001,fade:0}])assert.throws(()=>overlayFaceTracks(original,opts,4),/Invalid|collision|short/);
 assert.equal(JSON.stringify(original),before);
 // Existing 120 distinct authored times must not be silently reduced.
 const dense=tracksFromKeys(Array.from({length:120},(_,i)=>({time:i===119?4:i*4/119,...p(0,0)})));
 assert.throws(()=>overlayFaceTracks(dense,{weights:{happy:.8},start:.001,duration:.5,fade:.1},4),/120 distinct/);
 assert.equal(trackTimes(dense).length,120);
});
test('smooth-sliced expression keys survive project save and copy/paste metadata, while changing ease explicitly replaces slice',async()=>{
 const tr=overlayFaceTracks(original,{weights:{happy:.8},start:.5,duration:1,fade:.3},4);
 const project={title:'Slice overlay',duration:4,at:.1,tracks:tr,keys:fullKeysFromTracks(tr),draft:interpolateTracks(tr,.1)};
 const record=(await H.poseProjectSave({project})).item,reopen=(await H.poseProjectGet({id:record.id})).item;
 assert.deepEqual(reopen.tracks,tr);assert.ok(near(interpolateTracks(reopen.tracks,.1).face.happy,interpolateTracks(original,.1).face.happy));
 const clip=copyTrackRefs(tr,[{channel:'face:happy',time:0}]);
 assert.deepEqual(clip.keys[0].easeRange,[0,.25]);
 // Paste into an empty interval and verify the curve metadata survives.
 const pasted=pasteTrackRefs(tr,clip,3.71);
 assert.deepEqual(pasted.tracks['face:happy'].find(k=>k.time===3.71).easeRange,[0,.25]);
 const eased=setTrackEase(tr,[{channel:'face:happy',time:0}],'smooth');
 assert.equal(eased['face:happy'][0].easeRange,undefined);
});
test('true combined VRMA preserves body rotations from the same compiled preview; custom overlay exported separately',async()=>{
 const tr=overlayFaceTracks(original,{weights:{'Smile Left':.95,新規:.65},start:.5,duration:2.5,fade:.5},4);
 const compiled=compileTracks(tr);
 assert.equal(compiled.warnings.length,0);
 const bytes=I.poseToVrma({title:'Overlay exported with body motion',duration:4,keys:compiled.keys});
 const loader=new GLTFLoader();loader.register(c=>new VRMAnimationLoaderPlugin(c));
 const gltf=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
 const anim=gltf.userData.vrmAnimations[0],arm=anim.humanoidTracks.rotation.get('leftUpperArm');
 assert(arm&&anim.expressionTracks.custom.has('Smile Left')&&anim.expressionTracks.custom.has('新規'));
 for(const [i,t] of arm.times.entries()){
  const wanted=interpolate(compiled.keys,t).bones.leftUpperArm,actual=Array.from(arm.values.slice(i*4,i*4+4));
  assert.ok(Math.abs(wanted.reduce((s,v,j)=>s+v*actual[j],0))>1-1e-6);
  // New shared sample times only split the original authored body curve.
  const sourcePose=interpolateTracks(original,t).bones.leftUpperArm;
  assert.ok(Math.abs(sourcePose.reduce((s,v,j)=>s+v*actual[j],0))>1-1e-6);
 }
 const face=anim.expressionTracks.custom.get('新規');assert.ok(Array.from(face.values).some(v=>near(v,.65,1e-6)));
});
