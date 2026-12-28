import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {createRequire} from 'node:module';import {test} from 'node:test';
import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {VRMHumanoid} from '@pixiv/three-vrm';
import {VRMAnimationLoaderPlugin,createVRMAnimationClip} from '@pixiv/three-vrm-animation';
const appdata=fs.mkdtempSync(path.join(os.tmpdir(),'anim-studio-pose-create-'));process.env.APPDATA=appdata;
const root=path.join(appdata,'astra','astra','config','companion','pack');
const studio=path.join(root,'animpacks','anim-studio');fs.mkdirSync(root,{recursive:true});
const require=createRequire(import.meta.url),{internals:I,app}=require('./.build/plugin.cjs');
const identity=[0,0,0,1];const half=Math.SQRT1_2;
const draft={title:'Моя поза',duration:3,keys:[
 {time:0,bones:{head:identity,leftUpperArm:identity,leftFoot:identity},face:{happy:0}},
 {time:1,bones:{head:[0,half,0,half],leftUpperArm:[0,0,half,half],leftFoot:[half,0,0,half]},face:{happy:1}},
 {time:3,bones:{head:[0,-half,0,-half],leftUpperArm:identity,leftFoot:identity},face:{happy:0}}
]};
function channels(bytes){const {json,bin}=I.readGlb(bytes);const ext=json.extensions.VRMC_vrm_animation;const bones=Object.fromEntries(Object.entries(ext.humanoid.humanBones).map(([n,{node}])=>[node,n]));const face=Object.fromEntries(Object.entries(ext.expressions?.preset||{}).map(([n,{node}])=>[node,n]));return {json,ext,tracks:json.animations[0].channels.map(ch=>{const s=json.animations[0].samplers[ch.sampler];return {name:bones[ch.target.node]||face[ch.target.node],path:ch.target.path,times:I.readAccessor(json,bin,s.input),values:I.readAccessor(json,bin,s.output),interpolation:s.interpolation};})};}
const near=(a,b)=>Math.abs(a-b)<1e-5;
test('valid standalone VRMA uses sanitized normalized humanoid rotation, shortest continuous signs, face track and no model data',()=>{
 const b=I.poseToVrma(draft);const {json,ext,tracks}=channels(b);
 assert.equal(ext.specVersion,'1.0');assert.equal(json.animations[0].name,draft.title);assert.ok(ext.humanoid.humanBones.hips);
 assert.ok(ext.humanoid.humanBones.leftFoot&&ext.humanoid.humanBones.leftHand);assert.equal(json.meshes,undefined);assert.equal(json.images,undefined);assert.equal(json.skins,undefined);assert.equal(json.materials,undefined);
 assert.equal(tracks.length,4);assert.ok(tracks.every(t=>t.interpolation==='LINEAR'&&t.times.join(',')==='0,1,3'));
 for(const t of tracks.filter(t=>t.path==='rotation'))for(let i=0;i<t.values.length;i++){assert.ok(near(Math.hypot(...t.values[i]),1));if(i)assert.ok(t.values[i].reduce((s,x,j)=>s+x*t.values[i-1][j],0)>=0);}
 const h=tracks.find(t=>t.name==='head');assert.deepEqual(h.values[1],h.values[2]);
 assert.deepEqual(tracks.find(t=>t.name==='happy').values,[[0,0,0],[1,0,0],[0,0,0]]);
});
test('sparse keys inherit previous joint/expression; omitted endpoints hold; float32 time collision rejected',()=>{
 const data={title:'Held',duration:3,keys:[{time:0.5,bones:{head:[0,1,0,1]},face:{happy:.2}},{time:2,bones:{leftHand:identity}}]};
 const {tracks}=channels(I.poseToVrma(data));const head=tracks.find(t=>t.name==='head');assert.deepEqual(head.times,[0,.5,2,3]);assert.ok(head.values.every(v=>near(v[1],half)&&near(v[3],half)));
 const face=tracks.find(t=>t.name==='happy');assert.ok(face.values.every(v=>near(v[0],.2)));
 assert.throws(()=>I.poseToVrma({...draft,keys:[{time:1,bones:{head:identity}},{time:1+1e-10,bones:{head:identity}}]}),/increasing/);
});
test('reject malformed inputs and bounds before touching storage',()=>{
 for(const bad of [
  {...draft,duration:2.99},{...draft,duration:61},{...draft,duration:NaN},{...draft,title:'x\n[[states.injected]]'},{...draft,title:''},
  {...draft,keys:[]},{...draft,keys:[{time:0,bones:{head:identity}},{time:-1,bones:{head:identity}}]},
  {...draft,keys:[{time:0,bones:{tail:identity}},{time:1,bones:{}}]},
  {...draft,keys:[{time:0,bones:{head:[0,0,0,0]}},{time:1,bones:{}}]},
  {...draft,keys:[{time:0,bones:{head:[NaN,0,0,1]}},{time:1,bones:{}}]},
  {...draft,keys:[{time:0,bones:{head:['0',0,0,1]}},{time:1,bones:{}}]},
  {...draft,keys:[{time:0,bones:{}},{time:1,bones:{},face:{unknown:1}}]},
  {...draft,keys:[{time:0,bones:{}},{time:1,bones:{},face:{happy:3}}]},
  {...draft,keys:[{time:0,bones:{}},{time:1,bones:{}}]},
  {...draft,keys:Array.from({length:121},(_,i)=>({time:i/120,bones:{head:identity}}))}
 ])assert.throws(()=>I.editorCreate(bad));
 assert.equal(fs.existsSync(studio),false);
});
// Actual browser editor's Three/VRMA parser and retargeter, on two different
// synthetic humanoids with different bone names, proportions and raw rest axes.
function humanoidFixture(json,ext,id,scale,rotate){
 const objects=json.nodes.map((node,i)=>{const o=new THREE.Object3D();o.name=`${id}_${i}`;o.position.fromArray(node.translation||[0,0,0]).multiplyScalar(scale);return o;});
 for(let i=0;i<json.nodes.length;i++)for(const c of json.nodes[i].children||[])objects[i].add(objects[c]);
 if(rotate)objects[ext.humanoid.humanBones.leftUpperArm.node].quaternion.setFromEuler(new THREE.Euler(.3,0,.2));
 const scene=new THREE.Group();for(const i of json.scenes[0].nodes)scene.add(objects[i]);scene.updateMatrixWorld(true);
 const human=Object.fromEntries(Object.entries(ext.humanoid.humanBones).map(([name,{node}])=>[name,{node:objects[node]}]));
 const humanoid=new VRMHumanoid(human);scene.add(humanoid.normalizedHumanBonesRoot);return {scene,humanoid,meta:{metaVersion:'1'}};
}
test('Three VRMA loader retargets the same authored normalized pose to two different rigs',async()=>{
 const bytes=I.poseToVrma(draft),{json,ext}=channels(bytes);const loader=new GLTFLoader();loader.register(p=>new VRMAnimationLoaderPlugin(p));
 const gltf=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');const anim=gltf.userData.vrmAnimations?.[0];assert.ok(anim);assert.equal(anim.duration,3);
 assert.equal(anim.humanoidTracks.rotation.size,3);assert.ok(anim.expressionTracks.preset.has('happy'));
 for(const vrm of [humanoidFixture(json,ext,'small',.8,false),humanoidFixture(json,ext,'large',1.7,true)]){
  const clip=createVRMAnimationClip(anim,vrm);assert.equal(clip.tracks.length,3);const mixer=new THREE.AnimationMixer(vrm.scene);mixer.clipAction(clip).play();mixer.setTime(1);vrm.humanoid.update();
  const head=vrm.humanoid.getNormalizedBoneNode('head').quaternion,arm=vrm.humanoid.getNormalizedBoneNode('leftUpperArm').quaternion,foot=vrm.humanoid.getNormalizedBoneNode('leftFoot').quaternion;
  assert.ok(near(Math.abs(head.y),half)&&near(Math.abs(head.w),half));assert.ok(near(Math.abs(arm.z),half));assert.ok(near(Math.abs(foot.x),half));
 }
});
test('creator accepts 3–60 seconds exactly and a 60 second VRMA reaches endpoint',async()=>{
 const p={...draft,duration:60,keys:[draft.keys[0],{...draft.keys[1],time:30},{...draft.keys[2],time:60}]};
 const bytes=I.poseToVrma(p),{tracks}=channels(bytes);assert(tracks.every(t=>t.times.at(-1)===60));assert.equal(I.vrmaInfo(bytes).duration,60);
 const loader=new GLTFLoader();loader.register(x=>new VRMAnimationLoaderPlugin(x));
 const gltf=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');assert.equal(gltf.userData.vrmAnimations[0].duration,60);
});
test('model descriptor safe, new import standalone and preserves other files, then applies through native own pack',async()=>{
 const handlers=app.definition.ui.onCall;
 const noModel=await handlers.editorCreateInfo({});assert.equal(noModel.model,null);assert.ok(noModel.modelError);assert.ok(noModel.bones.includes('leftHand')&&noModel.faces.includes('happy'));
 const char=path.join(root,'characters','test-avatar'),pack=path.join(root,'animpacks','test-pack');fs.mkdirSync(char,{recursive:true});fs.mkdirSync(pack,{recursive:true});
 fs.writeFileSync(path.join(root,'companion.toml'),'character = "test-avatar"\n');fs.writeFileSync(path.join(char,'character.toml'),'[character]\nname = "Fixture"\nkind = "vrm"\nmodel = "avatar.vrm"\nanimpack = "test-pack"\naddons = ["anim-studio"]\n');fs.writeFileSync(path.join(char,'avatar.vrm'),Buffer.from('model-local test only'));
 fs.writeFileSync(path.join(pack,'animpack.toml'),'[animpack]\nkind = "vrm"\n[[clips]]\nname="idle"\nfile="builtin:nayu-anims/idle.vrma"\n[states.idle]\nclip="idle"\n');
 const info=await handlers.editorCreateInfo({});assert.ok(info.model.token&&info.model.key);assert.equal(info.model.name,'Fixture');assert.equal(info.model.file,undefined);assert.equal(Buffer.from(I.readBlob({token:info.model.token}).data,'base64').toString(),'model-local test only');
 const first=await handlers.editorCreate(draft);assert.equal(first.added.length,1);assert.equal(first.added[0].title,draft.title);assert.equal(first.added[0].kind,'vrma');assert.equal(first.added[0].duration,3);
 const original=path.join(studio,'clips','orig',first.added[0].file);const bytes=fs.readFileSync(original);
 const second=await handlers.editorCreate(draft);assert.notEqual(second.added[0].file,first.added[0].file);assert.deepEqual(fs.readFileSync(original),bytes);assert.equal(I.loadDb().anims.length,2);
 const db=I.loadDb();db.anims.find(a=>a.id===first.added[0].id).base=true;db.work.on=false;db.sleep.on=false;db.walk.on=false;I.saveDb(db);I.writePack(db);
 const text=fs.readFileSync(path.join(pack,'animpack.toml'),'utf8');assert.ok(text.includes(`[states.as_${first.added[0].id}]`));assert.ok(text.includes(`clips/anim-studio/${first.added[0].file}`));assert.deepEqual(fs.readFileSync(path.join(pack,'clips','anim-studio',first.added[0].file)),fs.readFileSync(path.join(studio,'clips',first.added[0].file)));
});
