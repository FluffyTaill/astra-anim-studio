import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import fs from 'node:fs';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {cupWorldTransform,updateCupPreview,cupGripPose,createDrinkExample} from '../src/editor/pose-cup-preview.mjs';
import {defaultProp,samplePropTrack} from '../src/editor/pose-props.mjs';
import {neutralPose,clonePose} from '../src/editor/pose-core.mjs';
const V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z),Q=()=>new THREE.Quaternion();
function rig({scale=1,version='1',yaw=.25}={}){
 const scene=new THREE.Scene();scene.scale.setScalar(scale);scene.rotation.y=yaw+(version==='0'?Math.PI:0);
 const nodes={};function add(n,p,x,y,z){const obj=new THREE.Object3D();obj.position.set(x,y,z);p.add(obj);nodes[n]=obj;return obj;}
 const hips=add('hips',scene,0,.92,0),spine=add('spine',hips,0,.28,0),head=add('head',spine,0,.43,0);
 add('leftEye',head,.035,.075,.075);add('rightEye',head,-.035,.075,.075);
 for(const side of ['left','right']){const d=side==='left'?1:-1;const a=add(side+'UpperArm',spine,d*.20,.15,0),b=add(side+'LowerArm',a,d*.26,0,0),h=add(side+'Hand',b,d*.23,0,0);const mid=add(side+'MiddleProximal',h,d*.07,0,0);const i=add(side+'MiddleIntermediate',mid,d*.028,0,0);add(side+'MiddleDistal',i,d*.022,0,0);}
 const vrm={scene,meta:{metaVersion:version},humanoid:{getNormalizedBoneNode:n=>nodes[n]||null,getRawBoneNode:n=>nodes[n]||null}};
 const available=Object.keys(nodes).filter(n=>!n.endsWith('Eye')),neutral=neutralPose(available);
 const applyPose=p=>{for(const n of available){const q=p.bones[n]||[0,0,0,1];nodes[n].quaternion.fromArray(version==='0'?[-q[0],q[1],-q[2],q[3]]:q);}scene.updateMatrixWorld(true);};
 applyPose(neutral);return {vrm,scene,nodes,available,neutral,applyPose,modelExtent:1.6*scale};
}
test('own deterministic cup GLB is a real PBR mesh without skin, model, or animation',async()=>{
 const b=fs.readFileSync(new URL('../src/props/test-cup.glb',import.meta.url));
 assert.equal(b.readUInt32LE(0),0x46546c67);assert.equal(b.readUInt32LE(4),2);
 const json=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString());assert.equal(json.meshes[0].primitives.length,3);assert.equal(json.skins,undefined);assert.equal(json.animations,undefined);
 const model=await new Promise((ok,no)=>new GLTFLoader().parse(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'',ok,no));let meshes=0;model.scene.traverse(n=>{if(n.isMesh)meshes++;});assert.equal(meshes,3);const bounds=new THREE.Box3().setFromObject(model.scene);assert.ok(bounds.getSize(V()).y>.08&&bounds.getSize(V()).y<.12);
});
test('prop follows actual hand translation and normalized orientation, respects hand switch/visibility and scale',()=>{
 for(const r of [rig({scale:.65}),rig({version:'0',scale:1.8})]){
  const p={...defaultProp(),visible:true,position:[-.045,.01,0]},group=new THREE.Group();
  const first=updateCupPreview(group,r.vrm,p);assert.ok(first&&group.visible);
  const old=group.position.clone(),pose=clonePose(r.neutral);pose.bones.rightUpperArm=Q().setFromAxisAngle(V(0,0,1),.7).toArray();r.applyPose(pose);
  const next=updateCupPreview(group,r.vrm,p);assert.ok(group.position.distanceTo(old)>.08);assert.ok(group.position.distanceTo(next.handPosition.clone().add(V(...p.position).multiplyScalar(next.unit).applyQuaternion(next.handRotation)))<1e-8);
  assert.ok(Math.abs(group.scale.x-r.scene.scale.x)<1e-8);
  updateCupPreview(group,r.vrm,{...p,hand:'leftHand',scale:1.4});assert.ok(group.position.distanceTo(next.position)>.12);assert.ok(Math.abs(group.scale.x-r.scene.scale.x*1.4)<1e-8);
  updateCupPreview(group,r.vrm,{...p,visible:false});assert.equal(group.visible,false);
 }
});
test('raw hand position used even when normalized position differs; orientation still follows normalized pose',()=>{
 const r=rig(),raw=new THREE.Object3D();r.scene.add(raw);raw.position.set(.2,1.3,.1);const original=r.vrm.humanoid.getRawBoneNode;r.vrm.humanoid.getRawBoneNode=n=>n==='rightHand'?raw:original(n);r.scene.updateMatrixWorld(true);
 const p={...defaultProp(),visible:true};const t=cupWorldTransform(r.vrm,p);assert.ok(t.position.distanceTo(raw.getWorldPosition(V()))<1e-8);assert.ok(t.position.distanceTo(r.nodes.rightHand.getWorldPosition(V()))>.1);assert.ok(t.rotation.angleTo(r.nodes.rightHand.getWorldQuaternion(Q()))<1e-7);
});
test('separate drinking example generates timed body and prop keys, approximate cup-to-mouth and restores prior pose',()=>{
 for(const r of [rig(),rig({scale:1.5,version:'0'})]){
  const before=clonePose(r.neutral);before.bones.rightUpperArm=Q().setFromAxisAngle(V(0,0,1),.4).toArray();r.applyPose(before);
  const start=r.nodes.rightHand.getWorldPosition(V()).clone(),g=cupGripPose(r.vrm,{...defaultProp(),visible:true},r.available,r.modelExtent);assert.ok(g.prop.visible&&Object.keys(g.bones).length>0);
  const result=createDrinkExample({...r,side:'right',scale:1,restorePose:before});
  assert.equal(result.duration,4);assert.equal(result.bodyKeys.length,result.propTrack.length);assert.equal(samplePropTrack(result.propTrack,0).visible,false);assert.equal(samplePropTrack(result.propTrack,1.45).visible,true);assert.equal(samplePropTrack(result.propTrack,4).visible,false);
  assert.ok(r.nodes.rightHand.getWorldPosition(V()).distanceTo(start)<1e-7,'restores actual pose');
  r.applyPose(result.bodyKeys[3]);const t=cupWorldTransform(r.vrm,result.propTrack[3].prop);
  assert.ok(t&&Number.isFinite(result.diagnostics.mouthDistance));assert.ok(result.diagnostics.mouthDistance<.16||result.diagnostics.clampedSamples>0,'contact approximate or explicit unreachable');
  assert.ok(result.bodyKeys.every(k=>Object.values(k.bones).every(q=>q.every(Number.isFinite))));
  assert.ok(result.propTrack.every(k=>k.prop.id==='cup'&&k.prop.hand==='rightHand'));
 }
});
