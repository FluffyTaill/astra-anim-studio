import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {createRequire} from 'node:module';
import {tracksFromKeys,recordTracks,setTrackEase,fullKeysFromTracks,compileTracks,interpolateTracks} from '../src/editor/pose-tracks.mjs';
import {neutralPose} from '../src/editor/pose-core.mjs';
const base=fs.mkdtempSync(path.join(os.tmpdir(),'astra-track-project-'));process.env.APPDATA=base;
const require=createRequire(import.meta.url),{app,internals:I}=require('./.build/plugin.cjs');
const H=app.definition.ui.onCall;
after(()=>fs.rmSync(base,{recursive:true,force:true}));
const a=neutralPose(['head','leftHand','rightHand','hips']),q=[0,0,Math.SQRT1_2,Math.SQRT1_2];
const b={...a,bones:{...a.bones,leftHand:q,rightHand:[0,1,0,0]},face:{...a.face,happy:1},hipsOffset:[.2,0,0]};
const duration=3.1234567;
const legacy={title:'Old project fixture',duration,at:.25,keys:[{time:0,...a},{time:duration,...b}],draft:a};
const seed=tracksFromKeys(legacy.keys);
const updated=setTrackEase(recordTracks(seed,.8123456,{...a,bones:{...a.bones,leftHand:q}},['bone:leftHand']),[{channel:'bone:leftHand',time:0},{channel:'face:happy',time:0}],'smooth');
const newProject={...legacy,title:'Independent project fixture',tracks:updated,keys:fullKeysFromTracks(updated)};
test('actual bridge loads old projects and round-trips new channel projects without losing exact keys or other saved projects',async()=>{
 const old=(await H.poseProjectSave({project:legacy})).item;
 assert.equal((await H.poseProjectGet({id:old.id})).item.tracks,undefined);
 const saved=(await H.poseProjectSave({project:newProject})).item;
 assert.deepEqual((await H.poseProjectGet({id:saved.id})).item.tracks,updated);
 assert.deepEqual((await H.poseProjectGet({id:old.id})).item.keys,legacy.keys);
 assert.equal((await H.poseProjectList({})).items.find(x=>x.id===saved.id).keyCount,3);
 const before=JSON.stringify((await H.poseProjectGet({id:saved.id})).item);
 for(const tracks of [
  {...updated,bad:[{time:0,value:1},{time:duration,value:1}]},
  {...updated,'bone:head':[{time:0,value:[0,0,0,0]},{time:duration,value:q}]},
  {...updated,'face:happy':[{time:0,value:2},{time:duration,value:1}]},
  {...updated,hips:[{time:0,value:[0,-2,0]},{time:duration,value:[0,0,0]}]},
  {...updated,'bone:rightHand':[{time:0,value:q},{time:1,value:q},{time:duration,value:q}]},
  {...updated,'bone:head':[{time:.1,value:q},{time:duration,value:q}]},
  {...updated,'bone:head':[{time:0,value:q},{time:duration,value:q,ease:'unsafe'}]}
 ])await assert.rejects(H.poseProjectSave({id:saved.id,project:{...newProject,tracks}}),/Invalid/);
 assert.equal(JSON.stringify((await H.poseProjectGet({id:saved.id})).item),before);
});
test('compiled complete per-channel samples export correctly through actual production VRMA serializer',()=>{
 const {keys}=compileTracks(updated);
 const bytes=I.poseToVrma({title:'Channel fixture',duration,keys});
 const {json,bin}=I.readGlb(bytes),ext=json.extensions.VRMC_vrm_animation;
 const byNode=Object.fromEntries(Object.entries(ext.humanoid.humanBones).map(([name,{node}])=>[node,'bone:'+name]));
 for(const [name,{node}] of Object.entries(ext.expressions?.preset||{}))byNode[node]='face:'+name;
 for(const channel of json.animations[0].channels){
  const sam=json.animations[0].samplers[channel.sampler],times=I.readAccessor(json,bin,sam.input),values=I.readAccessor(json,bin,sam.output);
  assert.equal(times.length,keys.length);assert.equal(sam.interpolation,'LINEAR');
  for(let i=0;i<times.length;i++){
   assert.equal(times[i],Math.fround(keys[i].time));
   const k=keys[i],name=byNode[channel.target.node];
   if(channel.target.path==='rotation')assert.ok(Math.abs(values[i].reduce((s,v,j)=>s+v*k.bones[name.slice(5)][j],0))>1-1e-6);
   else if(name.startsWith('face:'))assert.ok(Math.abs(values[i][0]-k.face[name.slice(5)])<1e-6);
  }
 }
 assert.equal(interpolateTracks(updated,.8123456).bones.leftHand[2],q[2]);
});
