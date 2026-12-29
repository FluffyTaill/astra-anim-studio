import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {createRequire} from 'node:module';
import {defaultProp,PROP_LIMITS,validateProp,validatePropTrack,recordPropKey,deletePropKey,rescalePropTrack,samplePropTrack,clonePropTrack} from '../src/editor/pose-props.mjs';
const base=fs.mkdtempSync(path.join(os.tmpdir(),'anim-prop-project-'));process.env.APPDATA=base;
const require=createRequire(import.meta.url),{app,internals:I}=require('./.build/plugin.cjs'),H=app.definition.ui.onCall;
after(()=>fs.rmSync(base,{recursive:true,force:true}));
const pose={bones:{head:[0,0,0,1]},face:{happy:.4}};
const key=(time,prop)=>({time,prop}),p=(x={})=>({...defaultProp(),visible:true,...x});
const near=(a,b)=>Math.abs(a-b)<1e-8;
const duration=3,legacy={title:'Old unmodified body project',duration,at:.7,keys:[{time:0,...pose},{time:duration,...pose}]};
test('cup track independent sparse timeline, shortest quaternion path, hold attachment and visibility until exact key',()=>{
 let track=[];track=recordPropKey(track,.5,p(),duration);track=recordPropKey(track,1.5,p({position:[.2,-.1,.4],rotation:[0,0,-1,0],scale:2}),duration);
 track=recordPropKey(track,2,p({hand:'leftHand',position:[-.1,.1,0]}),duration);track=recordPropKey(track,2.5,p({visible:false}),duration);
 assert.equal(samplePropTrack(track,0).visible,false);assert.equal(samplePropTrack(track,.5).visible,true);
 const m=samplePropTrack(track,1);assert.deepEqual(m.position,[.1,-.05,.2]);assert.equal(m.scale,1.5);
 assert.ok(near(Math.abs(m.rotation[2]),Math.SQRT1_2));assert.ok(near(Math.abs(m.rotation[3]),Math.SQRT1_2));
 assert.equal(samplePropTrack(track,1.999).hand,'rightHand');assert.deepEqual(samplePropTrack(track,1.8).position,[.2,-.1,.4]);
 assert.equal(samplePropTrack(track,2).hand,'leftHand');assert.equal(samplePropTrack(track,2.4999).visible,true);assert.equal(samplePropTrack(track,2.5).visible,false);assert.equal(samplePropTrack(track,3).visible,false);
 // Editing draft/preview never mutates authored keys.
 const cloned=clonePropTrack(track),sample=samplePropTrack(track,1);sample.position[0]=.4;assert.deepEqual(cloned,track);
 const replaced=recordPropKey(track,1.5,p({scale:3}),duration);assert.equal(replaced.length,track.length);assert.equal(track[1].prop.scale,2);assert.equal(replaced[1].prop.scale,3);
 const deleted=deletePropKey(track,2);assert.equal(deleted.length,track.length-1);assert.equal(deleted.some(k=>k.time===2),false);assert.equal(track.length,4);
 const resized=rescalePropTrack(track,3,6);assert.deepEqual(resized.map(k=>k.time),[1,3,4,5]);assert.deepEqual(samplePropTrack(resized,2),samplePropTrack(track,1));
});
test('strict validation rejects malformed objects, unbounded transform, path/mesh injection and float32 collisions atomically',()=>{
 for(const patch of [{id:'sword'},{hand:'head'},{visible:1},{position:[.51,0,0]},{position:[0,NaN,0]},{position:[0,0]},{rotation:[0,0,0,0]},{rotation:[0,0,0,1.1]},{scale:0},{scale:4},{mesh:'https://example.com/cup'},{path:'../../x'},{url:'http://evil'},JSON.parse('{"__proto__":{}}')])assert.throws(()=>validateProp(p(patch)),/Invalid/);
 const track=[key(0,p()),key(1,p({scale:1.5}))],copy=clonePropTrack(track);
 for(const bad of [[key(-.1,p())],[key(3.1,p())],[key(1,p()),key(1+1e-10,p())],[key(2,p()),key(1,p())],[{...key(0,p()),script:'x'}],new Array(121).fill(key(0,p())),new Array(1)])assert.throws(()=>validatePropTrack(bad,3),/Invalid/);
 assert.throws(()=>recordPropKey(track,1+1e-10,p(),3),/collision/);assert.deepEqual(track,copy);
 assert.throws(()=>rescalePropTrack(track,3,0),/Invalid/);assert.deepEqual(track,copy);
});
test('actual plugin project bridge roundtrips cup draft + independent lane, preserves legacy project and excludes props from body VRMA',async()=>{
 const old=(await H.poseProjectSave({project:legacy})).item;
 const propTrack=[key(.2,p({position:[.1111,.02,-.05]})),key(1.7,p({hand:'leftHand',scale:1.2})),key(2.4,p({visible:false}))],propDraft=p({position:[.14,.02,.08]});
 const project={...legacy,title:'Cup and body',propTrack,propDraft};
 const saved=(await H.poseProjectSave({project})).item;assert.notEqual(saved.id,old.id);
 const reopened=(await H.poseProjectGet({id:saved.id})).item;assert.deepEqual(reopened.propTrack,propTrack);assert.deepEqual(reopened.propDraft,propDraft);assert.deepEqual(reopened.keys,legacy.keys);
 const oldLoaded=(await H.poseProjectGet({id:old.id})).item;assert.equal(oldLoaded.propTrack,undefined);assert.equal(oldLoaded.propDraft,undefined);assert.deepEqual(oldLoaded.keys,legacy.keys);
 const store=path.join(base,'astra','astra','config','companion','pack','animpacks','anim-studio','pose-library-v1.json'),bytes=fs.readFileSync(store);
 await assert.rejects(H.poseProjectSave({id:saved.id,project:{...project,propTrack:[key(1,p()),key(1+1e-10,p())]}}),/Invalid/);
 await assert.rejects(H.poseProjectSave({id:saved.id,project:{...project,propDraft:{...propDraft,glb:'raw'}}}),/Invalid/);assert.deepEqual(fs.readFileSync(store),bytes);
 const updated=await H.poseProjectSave({id:saved.id,project:{...project,propTrack:[],propDraft:defaultProp()}});assert.deepEqual(updated.item.propTrack,[]);
 // Only original body key schema goes into a separate standalone VRMA. Its
 // exact bytes don't change because the editable project owns a prop track.
 const encode=x=>I.poseToVrma({title:x.title,duration:x.duration,keys:x.keys});
 assert.deepEqual(encode({...project,title:legacy.title}),encode(legacy));
 const {json}=I.readGlb(encode(project));assert.equal(json.meshes,undefined);assert.equal(json.skins,undefined);assert(!JSON.stringify(json).includes('leftHand prop'));
});
