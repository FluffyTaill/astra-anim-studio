import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createRequire} from 'node:module';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {VRMExpression, VRMExpressionManager, VRMHumanoid} from '@pixiv/three-vrm';
import {VRMAnimationLoaderPlugin,createVRMAnimationClip} from '@pixiv/three-vrm-animation';
import {HAND_GESTURES,SUPPORTED_FACE_KEYS,handGesturePose,handCurlPose,handControlValues,renderHandFacePanel,handFingerNames} from '../src/editor/pose-hand-face.mjs';
import {FACE_KEYS,neutralPose,interpolate,mirrorPose} from '../src/editor/pose-core.mjs';
process.env.APPDATA=mkdtempSync(join(tmpdir(),'anim-hand-face-'));
const {internals:I}=createRequire(import.meta.url)('./.build/plugin.cjs');
const all=I.POSE_BONES, left=handFingerNames('left',all),right=handFingerNames('right',all);
const near=(a,b)=>Math.abs(a-b)<1e-5;

test('all hand presets touch only named finger bones, normalized and mirrored, never wrists/limbs',()=>{
 assert.equal(left.length,15);assert.equal(right.length,15);
 for(const name of Object.keys(HAND_GESTURES)){
  const a=handGesturePose('left',name,all),b=handGesturePose('right',name,all);
  assert.deepEqual(Object.keys(a).sort(),left.slice().sort());assert.deepEqual(Object.keys(b).sort(),right.slice().sort());
  for(const [joint,q] of Object.entries(a)){assert(near(Math.hypot(...q),1));assert(q.every(Number.isFinite));const expect=[q[0],-q[1],-q[2],q[3]],other=b[joint.replace('left','right')];assert(near(Math.abs(expect.reduce((s,v,i)=>s+v*other[i],0)),1));}
  assert.deepEqual(Object.keys(handGesturePose('left',name,['leftIndexDistal','rightHand','leftHand'])),['leftIndexDistal']);
 }
 const fist=handGesturePose('left','fist',all),point=handGesturePose('left','point',all),victory=handGesturePose('left','victory',all);
 assert(fist.leftIndexIntermediate[2]<-.5);assert(near(point.leftIndexIntermediate[2],0));assert(point.leftMiddleIntermediate[2]<-.5);
 assert(Math.abs(victory.leftIndexIntermediate[2])<.02);assert(victory.leftRingIntermediate[2]<-.5);
 assert.deepEqual(handGesturePose('left','invalid',all),{});assert.deepEqual(handGesturePose('bad','fist',all),{});
});
test('global curl, thumb, spread stay bounded and expose approximate UI progress',()=>{
 const p={bones:handCurlPose('left',{curl:.7,spread:.4,thumb:.3},all)};
 const v=handControlValues('left',p,all);assert(Math.abs(v.curl-70)<=1);assert(Math.abs(v.spread-40)<=1);assert(Math.abs(v.thumb-30)<=1);
 const r=handCurlPose('right',{curl:.7,spread:.4,thumb:.3},all);
 const vr=handControlValues('right',{bones:r},all);assert.deepEqual(v,vr);
 for(const q of Object.values(handCurlPose('left',{curl:999,spread:NaN,thumb:-1},all)))assert(near(Math.hypot(...q),1)&&q.every(Number.isFinite));
});
test('compact UI detects partial or absent bone/face support, has no unsupported gaze control',()=>{
 const html=renderHandFacePanel({lang:'ru',available:['leftHand','leftIndexProximal','head'],faces:['happy','blinkLeft','lookUp'],pose:{face:{happy:.6,blinkLeft:.3}},handOpen:true});
 assert.match(html,/data-hand-panel open/);assert.match(html,/1\/15/);assert.match(html,/data-hand-preset="fist"/);
 assert.match(html,/data-hand-control="thumb" value="0" disabled data-hf-unavailable/);
 assert.match(html,/data-face-key="happy" value="60"/);assert.match(html,/data-face-key="blinkLeft" value="30"/);
 assert.doesNotMatch(html,/data-face-key="lookUp"/);assert.doesNotMatch(html,/data-face-key="blinkRight"/);
 const empty=renderHandFacePanel({side:'right'});assert.match(empty,/no supported finger bones/i);assert.match(empty,/data-face-reset disabled data-hf-unavailable/);assert.doesNotMatch(empty,/data-hand-preset/);
});
test('VRMA backend and project UI use same supported preset list; old projects interpolate omitted expressions as zero',()=>{
 assert.deepEqual(SUPPORTED_FACE_KEYS,FACE_KEYS);assert.deepEqual(I.POSE_FACES,FACE_KEYS);
 const a={time:0,bones:{},face:{happy:1}},b={time:3,bones:{},face:{happy:1}};
 const p=interpolate([a,b],1.5);assert.equal(p.face.happy,1);assert.equal(p.face.blink,0);assert.equal(p.face.aa,0);
 const neutral=neutralPose(all);assert.equal(neutral.face.blinkLeft,0);
 const mirrored=mirrorPose({bones:{},face:{happy:.6,blinkLeft:.8}});assert.deepEqual(mirrored.face,{happy:.6,blinkRight:.8});
 assert.deepEqual(mirrorPose(mirrored).face,{happy:.6,blinkLeft:.8});
 for(const name of ['lookUp','lookRight','custom.Smile'])assert.throws(()=>I.poseToVrma({title:'Invalid',duration:3,keys:[{time:0,bones:{head:[0,0,0,1]}},{time:3,bones:{},face:{[name]:1}}]}),/Unsupported facial expression/);
});
test('actual VRMA exporter, Three loader and ExpressionManager roundtrip blink and mouth; missing expression ignored',async()=>{
 const input={title:'Gesture and blink',duration:3,keys:[{time:0,bones:handGesturePose('left','open',all),face:{blink:0,aa:0,blinkLeft:0}},{time:1,bones:handGesturePose('left','fist',all),face:{blink:1,aa:.4,blinkLeft:.75}},{time:3,bones:handGesturePose('left','open',all),face:{blink:0,aa:0,blinkLeft:0}}]};
 const bytes=I.poseToVrma(input),{json}=I.readGlb(bytes),ext=json.extensions.VRMC_vrm_animation;
 assert.deepEqual(Object.keys(ext.expressions.preset).sort(),['aa','blink','blinkLeft']);
 assert.equal(ext.lookAt,undefined);assert.equal(json.meshes,undefined);
 const loader=new GLTFLoader();loader.register(c=>new VRMAnimationLoaderPlugin(c));
 const gltf=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');const anim=gltf.userData.vrmAnimations[0];
 for(const n of ['aa','blink','blinkLeft'])assert(anim.expressionTracks.preset.has(n));
 const scene=new THREE.Group(),objects=json.nodes.map((node,i)=>{const o=new THREE.Object3D();o.name='rig_'+i;o.position.fromArray(node.translation||[0,0,0]);return o;});
 for(let i=0;i<json.nodes.length;i++)for(const child of json.nodes[i].children||[])objects[i].add(objects[child]);
 for(const root of json.scenes[0].nodes)scene.add(objects[root]);scene.updateMatrixWorld(true);
 const humanoid=new VRMHumanoid(Object.fromEntries(Object.entries(ext.humanoid.humanBones).map(([name,{node}])=>[name,{node:objects[node]}])));scene.add(humanoid.normalizedHumanBonesRoot);
 const manager=new VRMExpressionManager();
 for(const n of ['blink','aa']){const expr=new VRMExpression(n);scene.add(expr);manager.registerExpression(expr);}
 const clip=createVRMAnimationClip(anim,{scene,humanoid,expressionManager:manager,meta:{metaVersion:'1'}});
 assert(!clip.tracks.some(t=>t.name.includes('blinkLeft')),'unavailable expression not animated');
 const mixer=new THREE.AnimationMixer(scene);mixer.clipAction(clip).play();mixer.setTime(1);
 assert(near(manager.getValue('blink'),1));assert(near(manager.getValue('aa'),.4));
 const q=humanoid.getNormalizedBoneNode('leftIndexIntermediate').quaternion.toArray();assert(q[2]<-.5);
 mixer.setTime(2);assert(near(manager.getValue('blink'),.5));assert(near(manager.getValue('aa'),.2));
});
