import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Vector3,Quaternion} from 'three';
import {retargetMediaPipe,MOCAP_BODY_BONES} from '../src/editor/mocap-retarget.mjs';
import {IDENTITY} from '../src/editor/pose-core.mjs';
const Q=q=>new Quaternion().fromArray(q),V=v=>new Vector3(...v),rad=Math.PI/180;
const near=(a,b,tol=1e-6)=>Math.abs(a-b)<tol;
function canonical({yaw=0,squat=false,reverse=false,upArm=false,occlude=[],sideLean=false}={}){
 const row=Array.from({length:33},()=>null);
 const set=(i,p)=>{row[i]=V(p);};
 set(23,[.13,0,0]);set(24,[-.13,0,0]);set(11,[.22,.5,0]);set(12,[-.22,.5,0]);
 set(7,[.075,.69,0]);set(8,[-.075,.69,0]);set(0,[0,.69,.085]);
 for(const [s,sign,ids] of [['left',1,[13,15,17,19,25,27,29,31]],['right',-1,[14,16,18,20,26,28,30,32]]]){
  const [el,wr,pk,ix,kn,an,he,to]=ids;
  if(upArm&&s==='left'){
   set(el,[.22,.77,0]);set(wr,[.22,1.02,0]);set(pk,[.21,1.08,-.02]);set(ix,[.23,1.08,.02]);
  }else{
   set(el,[sign*.47,.5,0]);set(wr,[sign*.72,.5,0]);set(pk,[sign*.78,.5,-.02]);set(ix,[sign*.78,.5,.02]);
  }
  if(squat||reverse){set(kn,[sign*.13,-.28,reverse?-.28:.28]);set(an,[sign*.13,-.56,0]);}
  else {set(kn,[sign*.13,-.4,0]);set(an,[sign*.13,-.8,0]);}
  set(he,[sign*.13,row[an].y,-.06]);set(to,[sign*.13,row[an].y,.12]);
 }
 const rot=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),yaw*rad);
 return row.map((p,i)=>{
  if(!p||occlude.includes(i))return {x:0,y:0,z:0,visibility:0};
  const v=p.clone().applyQuaternion(rot);return {x:v.x,y:-v.y,z:-v.z,visibility:1,presence:1};
 });
}
const frame=(time,options={})=>({time,worldLandmarks:canonical(options)});
const photo=(options={},opts={})=>retargetMediaPipe([frame(0,options)],{mode:'photo',...opts});
function finite(result){
 assert(result.keys.length>=2&&result.keys.length<=120);
 assert.equal(result.keys[0].time,0);assert.equal(result.keys.at(-1).time,result.duration);
 for(const [i,k] of result.keys.entries()){
  if(i)assert.ok(Math.fround(k.time)>Math.fround(result.keys[i-1].time),'strict float32 times');
  assert.deepEqual(Object.keys(k.bones).sort(),[...MOCAP_BODY_BONES].sort());
  for(const [name,q] of Object.entries(k.bones)){assert(q.every(Number.isFinite),name);assert.ok(near(Math.hypot(...q),1),name);}
  for(const s of ['left','right']){
   const q=k.bones[s+'LowerLeg'];
   assert.ok(q[0]>=-1e-8&&q[3]>=-1e-8&&Math.abs(q[1])+Math.abs(q[2])<1e-8,'knees retain canonical positive posterior hinge');
   assert.ok(Q(q).angleTo(new Quaternion())<=145*rad+1e-7,'hinge angle bound');
  }
  assert.ok(k.hipsOffset.every(Number.isFinite));assert.equal(k.worldLandmarks,undefined);assert.equal(k.landmarks,undefined);
 }
}
test('frontal T-pose and two repeated endpoints: normalized model-independent rotations, no source proportions',()=>{
 const r=photo();finite(r);
 assert.equal(r.diagnostics.usableFrames,1);
 for(const name of ['hips','spine','chest','upperChest','neck','head','leftUpperArm','leftLowerArm','rightUpperArm','rightLowerArm','leftUpperLeg','leftLowerLeg','rightUpperLeg','rightLowerLeg'])assert.ok(Q(r.keys[0].bones[name]).angleTo(new Quaternion())<1e-6,name);
 assert.deepEqual(r.keys[0].hipsOffset,[0,0,0]);
 const {time:_,...a}=r.keys[0],{time:__,...b}=r.keys[1];assert.deepEqual(a,b);
});
test('squat and impossible reverse measurement both give safe knee flex, valid ankle/leg directions',()=>{
 const squat=photo({squat:true});finite(squat);
 for(const side of ['left','right']){
  const bones=squat.keys[0].bones,upper=Q(bones.hips).multiply(Q(bones[side+'UpperLeg'])),lower=upper.clone().multiply(Q(bones[side+'LowerLeg']));
  const thigh=new Vector3(0,-1,0).applyQuaternion(upper),shin=new Vector3(0,-1,0).applyQuaternion(lower);
  assert.ok(thigh.dot(V([0,-1,1]).normalize())>.9999);assert.ok(shin.dot(V([0,-1,-1]).normalize())>.9999);
  assert.ok(near(Q(bones[side+'LowerLeg']).angleTo(new Quaternion()),90*rad));
 }
 const reverse=photo({reverse:true});finite(reverse);assert.equal(reverse.diagnostics.clamped.reverseKnee,2);
});
test('relative heading zeroes initial yaw, camera mode preserves it, subsequent turning is real rotation',()=>{
 const absolute=photo({yaw:60},{orientation:'camera'});finite(absolute);
 assert.ok(Q(absolute.keys[0].bones.hips).angleTo(new Quaternion().setFromAxisAngle(V([0,1,0]),60*rad))<1e-6);
 const relative=photo({yaw:60});assert.ok(Q(relative.keys[0].bones.hips).angleTo(new Quaternion())<1e-6);
 const turned=retargetMediaPipe([frame(0,{yaw:30}),frame(1,{yaw:120})],{mode:'video',smoothing:false});
 finite(turned);
 assert.ok(Q(turned.keys[1].bones.hips).angleTo(new Quaternion().setFromAxisAngle(V([0,1,0]),90*rad))<1e-6);
 const jump=retargetMediaPipe([frame(0),frame(.05,{yaw:180}),frame(.10)],{mode:'video',smoothing:false});
 assert.ok(jump.diagnostics.warnings.includes('heading-jump-held'));assert.deepEqual(jump.keys[1].bones,jump.keys[0].bones);
});
test('confidence holds: missing frames, upper body only, and failed detection never fake 3D from image points',()=>{
 const r=retargetMediaPipe([{time:0},frame(.1,{upArm:true}),frame(.2,{occlude:[13,15,17,19]}),{time:.3},frame(.5)],{mode:'video'});
 finite(r);assert.equal(r.diagnostics.usableFrames,3);assert.equal(r.diagnostics.heldFrames,2);assert.ok(r.diagnostics.jointHolds.leftUpperArm);
 assert.deepEqual(r.keys[1].bones.leftUpperArm,r.keys[2].bones.leftUpperArm);assert.deepEqual(r.keys[2].bones,r.keys[3].bones);
 assert.ok(r.diagnostics.warnings.includes('leading-gap-held'));
 const upper=photo({occlude:[23,24,25,26,27,28,29,30,31,32]});finite(upper);assert.equal(upper.diagnostics.upperBodyOnlyFrames,1);assert.ok(upper.diagnostics.jointHolds.leftUpperLeg);
 assert.throws(()=>retargetMediaPipe([{time:0,landmarks:canonical()}],{mode:'photo'}),/No reliable body landmarks/);
 assert.throws(()=>retargetMediaPipe([frame(1),frame(1)],{}),/increase strictly/);
});
test('optional hips vertical only, mirror and bounded timing, preserve brief gesture with reduced key budget',()=>{
 const r=retargetMediaPipe([frame(0),frame(.6,{squat:true})],{mode:'video',smoothing:false,hipsMotion:true});
 finite(r);assert.ok(r.keys[1].hipsOffset[1]<-.1);assert.equal(r.keys[1].hipsOffset[0],0);assert.equal(r.keys[1].hipsOffset[2],0);
 const m=photo({upArm:true},{mirror:true});finite(m); // reflection swaps left/right rotations, not camera labels.
 assert.ok(Q(m.keys[0].bones.rightUpperArm).angleTo(new Quaternion())>1);
 assert.ok(Q(m.keys[0].bones.leftUpperArm).angleTo(new Quaternion())<1e-6);
 const frames=Array.from({length:100},(_,i)=>frame(i*.04,{upArm:i===35}));
 const reduced=retargetMediaPipe(frames,{mode:'video',smoothing:false,maxKeys:5});
 finite(reduced);assert.ok(reduced.diagnostics.warnings.includes('keys-reduced'));assert.ok(reduced.keys.some(k=>near(k.time,1.4)));
 const sequence=retargetMediaPipe([frame(0),frame(56,{upArm:true})],{mode:'sequence',duration:60});finite(sequence);assert.equal(sequence.duration,60);assert.ok(sequence.keys.some(k=>k.time===56));
 const truncated=retargetMediaPipe([frame(0),frame(31,{upArm:true})],{mode:'video'});finite(truncated);assert.equal(truncated.duration,30);assert.equal(truncated.diagnostics.skippedFrames,1);
 assert.throws(()=>retargetMediaPipe([frame(0)],{mode:'video',duration:31}),/30 seconds/);
});
test('real MediaPipe CPU-inferred CC0 yoga photo and decoded pan/zoom video landmarks produce finite conservative motion',()=>{
 // This is an actual inference fixture, not synthetic coordinates or an
 // uploaded user image. The video frames pan/zoom a still photo, not a moving actor.
 const data=JSON.parse(fs.readFileSync(new URL('./fixtures/mocap-cc0-landmarks.json',import.meta.url)));
 const r=retargetMediaPipe([{time:0,...data.photo}],{mode:'photo'});finite(r);
 assert.equal(r.diagnostics.usableFrames,1);assert.equal(r.diagnostics.heldFrames,0);
 assert.ok(Q(r.keys[0].bones.rightLowerLeg).angleTo(new Quaternion())>60*rad);
 const video=retargetMediaPipe(data.frames,{mode:'video'});finite(video);
 assert.equal(video.diagnostics.usableFrames,data.frames.length);assert.equal(video.diagnostics.sourceDuration,.5);
});
test('actual moving human video CPU landmarks result in substantial arm and knee motion, not repeated stills',()=>{
 const data=JSON.parse(fs.readFileSync(new URL('./fixtures/mocap-public-domain-movement-landmarks.json',import.meta.url)));
 const result=retargetMediaPipe(data.frames,{mode:'video',hipsMotion:true});
 finite(result);assert.equal(result.diagnostics.inputFrames,16);assert.equal(result.keys.length,16);
 assert.ok(result.diagnostics.usableFrames>=14,'real decoded frames with usable pose');
 const first=Q(result.keys[0].bones.leftUpperArm);
 assert.ok(Math.max(...result.keys.map(k=>first.angleTo(Q(k.bones.leftUpperArm))))>40*rad,'actual arm gesture');
 const knees=result.keys.map(k=>Q(k.bones.leftLowerLeg).angleTo(new Quaternion()));
 assert.ok(Math.max(...knees)-Math.min(...knees)>50*rad,'actual squat bend');
 assert.ok(Math.min(...result.keys.map(k=>k.hipsOffset[1]))<-.15,'optional conservative relative height responds to squat');
 assert.equal(result.diagnostics.sourceDuration,3);
});

function rollFrame(frame,degrees){const q=new Quaternion().setFromAxisAngle(V([0,0,1]),degrees*rad);return {...frame,worldLandmarks:frame.worldLandmarks.map(p=>{const v=V([p.x,-p.y,-p.z]).applyQuaternion(q);return {...p,x:v.x,y:-v.y,z:-v.z};})};}
const worldOf=(key,side)=>Q(key.bones.hips).multiply(Q(key.bones[side+'UpperLeg'])).multiply(Q(key.bones[side+'LowerLeg'])).multiply(Q(key.bones[side+'Foot']));
const torsoOf=k=>Q(k.bones.hips).multiply(Q(k.bones.spine)).multiply(Q(k.bones.chest)).multiply(Q(k.bones.upperChest));
test('rolled input manual +25 clockwise correction restores pelvis, torso and feet; opt-in conservative auto only infers corroborated camera roll',()=>{
 const tilted=rollFrame(frame(0),25),base=photo(),raw=retargetMediaPipe([tilted],{mode:'photo'});
 assert.ok(Q(raw.keys[0].bones.hips).angleTo(new Quaternion())<12*rad);
 assert.ok(torsoOf(raw.keys[0]).angleTo(new Quaternion())>20*rad,'intentional/source tilt remains in torso without explicit correction');
 const manual=retargetMediaPipe([tilted],{mode:'photo',cameraRollDegrees:25});
 const automatic=retargetMediaPipe([tilted],{mode:'photo',autoCameraRoll:true});
 for(const r of [manual,automatic]){finite(r);assert.ok(near(r.diagnostics.cameraRollDegrees,25,1e-6));assert.ok(r.diagnostics.warnings.includes('camera-roll-corrected'));assert.deepEqual(r.support,[{time:0,left:true,right:true},{time:3,left:true,right:true}]);
 for(const name of MOCAP_BODY_BONES)assert.ok(Q(r.keys[0].bones[name]).angleTo(Q(base.keys[0].bones[name]))<1e-6,name);}
 assert.equal(manual.diagnostics.cameraRollSource,'manual');assert.equal(automatic.diagnostics.cameraRollSource,'auto');
 assert.throws(()=>retargetMediaPipe([tilted],{mode:'photo',cameraRollDegrees:181}),/orientation/);
 const lean=frame(0);const center=V([0,0,0]),q=new Quaternion().setFromAxisAngle(V([0,0,1]),25*rad);
 for(const i of [0,7,8,11,12,13,14,15,16,17,18,19,20]){const p=lean.worldLandmarks[i],v=V([p.x,-p.y,-p.z]).sub(center).applyQuaternion(q).add(center);Object.assign(p,{x:v.x,y:-v.y,z:-v.z});}
 const intentional=retargetMediaPipe([lean],{mode:'photo',autoCameraRoll:true});assert.equal(intentional.diagnostics.cameraRollSource,'none');assert.ok(intentional.diagnostics.warnings.includes('camera-roll-unreliable'));assert.ok(Q(intentional.keys[0].bones.hips).angleTo(new Quaternion())<1e-6);assert.ok(torsoOf(intentional.keys[0]).angleTo(new Quaternion())>20*rad);
});
test('flat foot candidates stay world-level through changes to shin and mild noise; raised and occluded feet do not claim support',()=>{
 const a=frame(0),b=frame(.5,{squat:true}),c=frame(1,{squat:true}),d=frame(1.5,{occlude:[29,31]});
 for(const f of [b,c]){f.worldLandmarks[31].y-=.035;f.worldLandmarks[32].y-=.02;}
 // Lift right foot with no change in observed left contact.
 for(const i of [28,30,32])c.worldLandmarks[i].y-=.2;
 const r=retargetMediaPipe([a,b,c,d],{mode:'video',smoothing:true,hipsMotion:true});finite(r);
 assert.deepEqual(r.support.slice(0,4),[{time:0,left:true,right:true},{time:.5,left:true,right:true},{time:1,left:true,right:false},{time:1.5,left:false,right:false}]);
 for(const k of r.keys.slice(0,2))for(const side of ['left','right'])assert.ok(Math.abs(V([0,0,1]).applyQuaternion(worldOf(k,side)).y)<1e-6,'flat support remains horizontal after independent joint smoothing');
 assert.ok(r.diagnostics.stabilizedFeet>=5);assert.ok(r.diagnostics.heldFeet>0);assert.ok(r.keys[1].hipsOffset[1]<-.1);
 const mirrored=retargetMediaPipe([c],{mode:'photo',mirror:true});assert.deepEqual(mirrored.support[0],{time:0,left:false,right:true});
});
test('transformed real public-domain moving landmarks: exact manual roll correction preserves all normalized poses, support and hips height',()=>{
 const data=JSON.parse(fs.readFileSync(new URL('./fixtures/mocap-public-domain-movement-landmarks.json',import.meta.url)));
 const a=retargetMediaPipe(data.frames,{mode:'video',hipsMotion:true}),b=retargetMediaPipe(data.frames.map(f=>rollFrame(f,-27)),{mode:'video',hipsMotion:true,cameraRollDegrees:-27});
 finite(b);assert.deepEqual(a.support,b.support);assert.equal(a.keys.length,b.keys.length);
 for(let i=0;i<a.keys.length;i++){for(const n of MOCAP_BODY_BONES)assert.ok(Q(a.keys[i].bones[n]).angleTo(Q(b.keys[i].bones[n]))<1e-6,n);assert.ok(near(a.keys[i].hipsOffset[1],b.keys[i].hipsOffset[1],1e-6));}
});
test('real MediaPipe reinference after pixel rotation ±15, ±90 and 180 degrees: corrected standing feet flat, yoga lean preserved, auto conservative',()=>{
 const data=JSON.parse(fs.readFileSync(new URL('./fixtures/mocap-orientation-landmarks.json',import.meta.url)));
 const Y=V([0,1,0]),Z=V([0,0,1]);
 for(const source of data.filter(f=>!f.mirror)){
  const r=retargetMediaPipe([{time:0,...source}],{mode:'photo',cameraRollDegrees:-source.angle});finite(r);
  const key=r.keys[0],lean=Y.clone().applyQuaternion(torsoOf(key)).angleTo(Y)/rad;
  if(source.id==='army-0.6'){
   assert.ok(lean>15&&lean<30,'standing stance keeps its true modest body lean '+source.angle);
   assert.ok(Q(key.bones.hips).angleTo(new Quaternion())<1e-6,'hips stay upright');assert(r.support[0].left&&r.support[0].right);
   for(const side of ['left','right'])assert.ok(Math.abs(Z.clone().applyQuaternion(worldOf(key,side)).y)<1e-6,'sole world pitch flattened');
   if(Math.abs(source.angle)===15){const auto=retargetMediaPipe([{time:0,...source}],{mode:'photo',autoCameraRoll:true});assert.equal(auto.diagnostics.cameraRollSource,'auto');assert.ok(near(auto.diagnostics.cameraRollDegrees,-source.angle,4));}
  }else if(source.id==='yoga'){
   assert.ok(lean>65&&lean<80,'authentic yoga lean preserved '+source.angle);
   const auto=retargetMediaPipe([{time:0,...source}],{mode:'photo',autoCameraRoll:true});assert.equal(auto.diagnostics.cameraRollSource,'none');
   assert.ok(!(r.support[0].left&&r.support[0].right),'raised foot not falsely double-supported');
  }
 }
});
test('original synthetic clothed 2D illustration: real CPU landmarks preserve approximate deliberate lean under known camera roll',()=>{
 const data=JSON.parse(fs.readFileSync(new URL('./fixtures/mocap-stylized-landmarks.json',import.meta.url)));
 const Y=V([0,1,0]);const angles=[];
 for(const item of data.filter(f=>!f.mirror)){
  const r=retargetMediaPipe([{time:0,...item}],{mode:'photo',cameraRollDegrees:-item.angle});finite(r);
  const k=r.keys[0],lean=Y.clone().applyQuaternion(torsoOf(k)).angleTo(Y)/rad;
  assert.ok(lean>15&&lean<35,'stylized inferred lean remains approximate rather than straightened');angles.push(lean);
  const pelvicTilt=Y.clone().applyQuaternion(Q(k.bones.hips)).angleTo(Y)/rad;assert.ok(pelvicTilt<=12.01,'bounded pelvic obliquity rather than whole-body roll');if(r.support[0].left&&r.support[0].right)assert.ok(pelvicTilt<.1,'double support pelvis upright');
 }
 assert.ok(Math.max(...angles)-Math.min(...angles)<10,'known image rotations do not create extreme changes');
});
