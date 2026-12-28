import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {createRequire} from 'node:module';
import {Group,Object3D,Quaternion,Vector3,AnimationMixer,LoopOnce} from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {VRMHumanoid} from '@pixiv/three-vrm';
import {VRMAnimationLoaderPlugin,createVRMAnimationClip} from '@pixiv/three-vrm-animation';
import {retargetMediaPipe,MOCAP_BODY_BONES} from '../src/editor/mocap-retarget.mjs';
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'anim-mocap-vrma-'));process.env.APPDATA=tmp;
after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
const require=createRequire(import.meta.url),{internals:I,app}=require('./.build/plugin.cjs');
const data=JSON.parse(fs.readFileSync(new URL('./fixtures/mocap-public-domain-movement-landmarks.json',import.meta.url)));
function humanoid(json,ext,scale,rotate,version){
 const nodes=json.nodes.map((n,i)=>{const o=new Object3D();o.name='target_'+i;o.position.fromArray(n.translation||[0,0,0]).multiplyScalar(scale);return o;});
 for(let i=0;i<json.nodes.length;i++)for(const child of json.nodes[i].children||[])nodes[i].add(nodes[child]);
 if(rotate)nodes[ext.humanoid.humanBones.leftUpperArm.node].quaternion.setFromAxisAngle(new Vector3(1,0,0),.35);
 const scene=new Group();for(const n of json.scenes[0].nodes)scene.add(nodes[n]);scene.updateMatrixWorld(true);
 const humanBones=Object.fromEntries(Object.entries(ext.humanoid.humanBones).map(([name,{node}])=>[name,{node:nodes[node]}]));
 const humanoid=new VRMHumanoid(humanBones);scene.add(humanoid.normalizedHumanBonesRoot);
 return {scene,humanoid,meta:{metaVersion:version}};
}
function size(rig,a,b){
 const pos=n=>rig.humanoid.getRawBoneNode(n).getWorldPosition(new Vector3());
 return pos(a).distanceTo(pos(b));
}
test('real capture retarget validates and exports standalone VRMA; Three loader replays same bone rotations on two different size rigs without stretching',async()=>{
 const capture=retargetMediaPipe(data.frames,{mode:'video',hipsMotion:true});
 const bytes=I.poseToVrma({title:'Real capture landmark fixture',duration:capture.duration,keys:capture.keys});
 const {json}=I.readGlb(bytes),ext=json.extensions.VRMC_vrm_animation;
 assert.equal(json.meshes,undefined);assert.equal(json.images,undefined);assert.equal(json.skins,undefined);
 assert.ok(MOCAP_BODY_BONES.every(n=>ext.humanoid.humanBones[n]));
 const loader=new GLTFLoader();loader.register(p=>new VRMAnimationLoaderPlugin(p));
 const gltf=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
 const anim=gltf.userData.vrmAnimations[0];assert.equal(anim.duration,capture.duration);assert.ok(anim.humanoidTracks.translation.has('hips'));
 for(const rig of [humanoid(json,ext,.65,false,'1'),humanoid(json,ext,1.8,true,'0')]){
  const lengths=['leftUpperArm','leftLowerArm','rightUpperLeg','rightLowerLeg'].map(n=>size(rig,n,{leftUpperArm:'leftLowerArm',leftLowerArm:'leftHand',rightUpperLeg:'rightLowerLeg',rightLowerLeg:'rightFoot'}[n]));
  const clip=createVRMAnimationClip(anim,rig),mixer=new AnimationMixer(rig.scene),action=mixer.clipAction(clip);action.setLoop(LoopOnce,1);action.clampWhenFinished=true;action.play();
  for(const key of capture.keys.slice(0,-1)){
   mixer.setTime(Math.fround(key.time));rig.humanoid.update();rig.scene.updateMatrixWorld(true);
   for(const name of MOCAP_BODY_BONES){
    const value=key.bones[name],expected=rig.meta.metaVersion==='0'?[-value[0],value[1],-value[2],value[3]]:value;
    const q=rig.humanoid.getNormalizedBoneNode(name).quaternion;
    assert.ok(Math.abs(q.dot(new Quaternion().fromArray(expected)))>1-1e-5,name);
   }
   const after=['leftUpperArm','leftLowerArm','rightUpperLeg','rightLowerLeg'].map(n=>size(rig,n,{leftUpperArm:'leftLowerArm',leftLowerArm:'leftHand',rightUpperLeg:'rightLowerLeg',rightLowerLeg:'rightFoot'}[n]));
   after.forEach((v,i)=>assert.ok(Math.abs(v-lengths[i])<1e-5,'retarget preserves target bone length'));
  }
 }
 const saved=await app.definition.ui.onCall.editorCreate({title:'Real capture landmark fixture',duration:capture.duration,keys:capture.keys});
 assert.equal(saved.added.length,1);assert.equal(saved.added[0].kind,'vrma');
});
test('real source image rotated +90 and recognized by MediaPipe: correction exports level planted soles and upright pelvis on actual VRM0/1 normalized rigs',async()=>{
 const fixture=JSON.parse(fs.readFileSync(new URL('./fixtures/mocap-orientation-landmarks.json',import.meta.url))).find(f=>f.id==='army-0.6'&&f.angle===90&&!f.mirror);
 const capture=retargetMediaPipe([{time:0,...fixture}],{mode:'photo',cameraRollDegrees:-90,stabilizeFeet:true});
 assert.ok(capture.support[0].left&&capture.support[0].right);
 const bytes=I.poseToVrma({title:'Sideways source corrected',duration:capture.duration,keys:capture.keys}),{json}=I.readGlb(bytes),ext=json.extensions.VRMC_vrm_animation;
 const loader=new GLTFLoader();loader.register(p=>new VRMAnimationLoaderPlugin(p));const anim=(await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')).userData.vrmAnimations[0];
 for(const rig of [humanoid(json,ext,.62,false,'1'),humanoid(json,ext,1.9,true,'0')]){
  const clip=createVRMAnimationClip(anim,rig),mixer=new AnimationMixer(rig.scene);mixer.clipAction(clip).play();mixer.setTime(1);rig.humanoid.update();rig.scene.updateMatrixWorld(true);
  assert.ok(rig.humanoid.getNormalizedBoneNode('hips').quaternion.angleTo(new Quaternion())<1e-5);
  for(const s of ['left','right']){
   const n=rig.humanoid.getNormalizedBoneNode(s+'Foot'),q=n.getWorldQuaternion(new Quaternion()),forward=new Vector3(0,0,1).applyQuaternion(q);
   assert.ok(Math.abs(forward.y)<1e-5,'flat sole preserved in actual target rig '+rig.meta.metaVersion);
  }
 }
});
