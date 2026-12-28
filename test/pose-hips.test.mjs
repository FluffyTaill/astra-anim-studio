import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {createRequire} from 'node:module';import {test} from 'node:test';
import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {VRMHumanoid} from '@pixiv/three-vrm';
import {VRMAnimationLoaderPlugin,createVRMAnimationClip} from '@pixiv/three-vrm-animation';
const appdata=fs.mkdtempSync(path.join(os.tmpdir(),'anim-pose-hips-'));process.env.APPDATA=appdata;
const root=path.join(appdata,'astra','astra','config','companion','pack');const studio=path.join(root,'animpacks','anim-studio');fs.mkdirSync(root,{recursive:true});
const require=createRequire(import.meta.url),{internals:I,app}=require('./.build/plugin.cjs');
const draft={title:'Crouch shift stand',duration:3,keys:[
 {time:0,bones:{hips:[0,0,0,1]},hipsOffset:[0,0,0]},
 {time:1.5,bones:{hips:[0,0,0,1]},hipsOffset:[.12,-.35,-.08]},
 {time:3,bones:{hips:[0,0,0,1]},hipsOffset:[0,0,0]}
]};
const near=(a,b)=>Math.abs(a-b)<1e-5;const same=(a,b)=>assert.ok(a.every((x,i)=>near(x,b[i])),`${a} does not equal ${b}`);
function parsed(bytes){const {json,bin}=I.readGlb(bytes);const h=json.extensions.VRMC_vrm_animation.humanoid.humanBones;const hip=h.hips.node;const channels=json.animations[0].channels.filter(ch=>ch.target.node===hip&&ch.target.path==='translation');const ts=channels.map(ch=>{const s=json.animations[0].samplers[ch.sampler];return {times:I.readAccessor(json,bin,s.input),values:I.readAccessor(json,bin,s.output),interpolation:s.interpolation};});return {json,h,hip,ts};}
function rig(parsed,scale,metaVersion='1',offcenter=false){
 const {json,h,hip}=parsed;const scene=new THREE.Group();const nodes=json.nodes.map((n,i)=>{const o=new THREE.Object3D();o.name=`rig_${scale}_${i}`;o.position.fromArray(n.translation||[0,0,0]).multiplyScalar(scale);return o;});
 for(let i=0;i<json.nodes.length;i++)for(const c of json.nodes[i].children||[])nodes[i].add(nodes[c]);
 if(offcenter)nodes[hip].position.x=.14*scale;
 nodes[h.leftUpperArm.node].rotation.set(.2,.1,.14);for(const i of json.scenes[0].nodes)scene.add(nodes[i]);scene.updateMatrixWorld(true);
 const humanoid=new VRMHumanoid(Object.fromEntries(Object.entries(h).map(([n,v])=>[n,{node:nodes[v.node]}])));scene.add(humanoid.normalizedHumanBonesRoot);return {scene,humanoid,meta:{metaVersion}};
}
async function animation(bytes){const loader=new GLTFLoader();loader.register(p=>new VRMAnimationLoaderPlugin(p));const gltf=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');return gltf.userData.vrmAnimations[0];}
test('absolute neutral hips values only, sparse offsets held, all-zero field omitted',()=>{
 const {json,hip,ts}=parsed(I.poseToVrma(draft));assert.equal(ts.length,1);const h=json.nodes[hip].translation[1];assert.equal(h,.9);
 assert.equal(ts[0].interpolation,'LINEAR');assert.deepEqual(ts[0].times,[0,1.5,3]);same(ts[0].values[0],[0,h,0]);same(ts[0].values[1],[.12*h,.65*h,-.08*h]);same(ts[0].values[2],[0,h,0]);
 const held={title:'Hold hips',duration:3,keys:[{time:.5,bones:{},hipsOffset:[.1,-.2,0]},{time:2,bones:{}}]};const a=parsed(I.poseToVrma(held));assert.deepEqual(a.ts[0].times,[0,.5,2,3]);assert.ok(a.ts[0].values.every(v=>near(v[0],.09)&&near(v[1],.72)));
 const zero={...draft,keys:draft.keys.map(k=>({...k,hipsOffset:[0,0,0]}))};assert.equal(parsed(I.poseToVrma(zero)).ts.length,0);
});
test('actual ThreeVRMA retarget: no rest jump for centered rigs, correct proportional crouch and VRM0 X/Z flip',async()=>{
 const bytes=I.poseToVrma(draft),p=parsed(bytes),vrma=await animation(bytes);assert.ok(near(vrma.restHipsPosition.y,.9));assert.equal(vrma.humanoidTracks.translation.size,1);
 for(const [scale,meta] of [[.7,'1'],[1.8,'1'],[.8,'0'],[1.5,'0']]){
  const vrm=rig(p,scale,meta);const rest=vrm.humanoid.normalizedRestPose.hips.position,H=rest[1],hip=vrm.humanoid.getNormalizedBoneNode('hips');
  const clip=createVRMAnimationClip(vrma,vrm),mixer=new THREE.AnimationMixer(vrm.scene);const action=mixer.clipAction(clip);action.setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;action.play();
  mixer.setTime(0);vrm.humanoid.update();same(hip.position.toArray(),rest);
  mixer.setTime(.75);same(hip.position.toArray(),[(meta==='0'?-.06:.06)*H,.825*H,(meta==='0'?.04:-.04)*H]);
  mixer.setTime(1.5);same(hip.position.toArray(),[(meta==='0'?-.12:.12)*H,.65*H,(meta==='0'?.08:-.08)*H]);
  mixer.setTime(3);same(hip.position.toArray(),rest);
 }
 const zero={...draft,keys:draft.keys.map(k=>({...k,hipsOffset:[0,0,0]}))};const bytesZero=I.poseToVrma(zero),pz=parsed(bytesZero),az=await animation(bytesZero);const unusual=rig(pz,1.4,'1',true),hip=unusual.humanoid.getNormalizedBoneNode('hips'),rest=hip.position.toArray();assert.ok(Math.abs(rest[0])>.05);const mx=new THREE.AnimationMixer(unusual.scene);mx.clipAction(createVRMAnimationClip(az,unusual)).play();mx.setTime(1.5);same(hip.position.toArray(),rest);
});
test('malformed/out-of-bounds offsets rejected without write, translation-only valid',()=>{
 for(const hipsOffset of [[0,0],['0',0,0],[0,NaN,0],[Infinity,0,0],[1.1,0,0],[0,-.99,0],[0,0,-2],null])assert.throws(()=>I.editorCreate({...draft,keys:[{time:0,bones:{},hipsOffset},{time:3,bones:{},hipsOffset:[.1,0,0]}]}),/hips offset/i);
 assert.equal(fs.existsSync(studio),false);
 assert.equal(parsed(I.poseToVrma({title:'Move only',duration:3,keys:[{time:0,bones:{},hipsOffset:[0,0,0]},{time:3,bones:{},hipsOffset:[0,-.5,0]}]})).ts.length,1);
});
test('actual editor import and Apply preserve X/Z movement instead of clamping in place',async()=>{
 const char=path.join(root,'characters','test-avatar'),pack=path.join(root,'animpacks','test-pack');fs.mkdirSync(char,{recursive:true});fs.mkdirSync(pack,{recursive:true});
 fs.writeFileSync(path.join(root,'companion.toml'),'character = "test-avatar"\n');fs.writeFileSync(path.join(char,'character.toml'),'[character]\nname = "Fixture"\nkind = "vrm"\nmodel = "avatar.vrm"\nanimpack = "test-pack"\naddons = ["anim-studio"]\n');fs.writeFileSync(path.join(pack,'animpack.toml'),'[animpack]\nkind = "vrm"\n[[clips]]\nname="idle"\nfile="builtin:nayu-anims/idle.vrma"\n[states.idle]\nclip="idle"\n');
 const handlers=app.definition.ui.onCall,result=await handlers.editorCreate(draft),a=result.added[0];assert.equal(a.inplace,false);const orig=fs.readFileSync(path.join(studio,'clips','orig',a.file)),clip=fs.readFileSync(path.join(studio,'clips',a.file));assert.deepEqual(clip,orig);same(parsed(clip).ts[0].values[1],[.108,.585,-.072]);
 const db=I.loadDb();db.anims.find(x=>x.id===a.id).base=true;db.work.on=false;db.sleep.on=false;db.walk.on=false;I.saveDb(db);I.writePack(db);const out=fs.readFileSync(path.join(pack,'clips','anim-studio',a.file));assert.deepEqual(out,orig);
 const zero=await handlers.editorCreate({...draft,keys:draft.keys.map(k=>({...k,hipsOffset:[0,0,0]}))});assert.equal(zero.added[0].inplace,true);assert.deepEqual(fs.readFileSync(path.join(studio,'clips','orig',a.file)),orig);
});
