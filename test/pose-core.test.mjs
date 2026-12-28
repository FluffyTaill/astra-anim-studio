import {test} from 'node:test';
import assert from 'node:assert/strict';
import {IDENTITY,neutralPose,record,interpolate,slerp,keyIndex,rescaleTimeline,duplicateTime} from '../src/editor/pose-core.mjs';
test('shortest quaternion interpolation produces normalized intermediate pose and holds endpoints',()=>{
 const p=neutralPose(['head','leftUpperArm','rightUpperArm']);
 const b={bones:{...p.bones,head:[0,Math.SQRT1_2,0,Math.SQRT1_2]},face:{...p.face,happy:1}};
 const keys=[{time:0,...p},{time:2,...b}];
 const mid=interpolate(keys,1);assert.ok(Math.abs(mid.bones.head[1]-Math.sin(Math.PI/8))<1e-9);assert.equal(mid.face.happy,.5);
 assert.deepEqual(interpolate(keys,-1).bones,p.bones);assert.deepEqual(interpolate(keys,3).bones,b.bones);
 assert.deepEqual(slerp(IDENTITY,[0,0,0,-1],.5),IDENTITY);
 assert.ok(Math.abs(Math.hypot(...mid.bones.leftUpperArm)-1)<1e-9);
});
test('record/update/duplicate and resize timeline retain separate complete poses and do not mutate input',()=>{
 const p=neutralPose(['head']);let keys=[{time:0,...p},{time:.5,...p}];
 const t=duplicateTime(keys,0,.5);assert.equal(t,.25);
 const changed={bones:{head:[0,0,1,0]},face:{...p.face,happy:.5}};
 const next=record(keys,t,changed);assert.equal(keys.length,2);assert.equal(next.length,3);assert.equal(keyIndex(next,.25),1);
 const updated=record(next,.25,p);assert.equal(updated.length,3);assert.deepEqual(updated[1].bones,p.bones);assert.deepEqual(next[1].bones.head,[0,0,1,0]);
 const resized=rescaleTimeline(next,.5,1);assert.deepEqual(resized.map(k=>k.time),[0,.5,1]);
 assert.equal(duplicateTime([{time:0,...p},{time:.01,...p}],0,.01),null);
});

test("hips offsets interpolate linearly, zero defaults and keys do not alias",()=>{const a=neutralPose(["hips"]),b={...a,hipsOffset:[.2,-.5,.1]};const k=[{time:0,...a},{time:3,...b}];assert.deepEqual(interpolate(k,1.5).hipsOffset,[.1,-.25,.05]);const saved=record(k,1.5,interpolate(k,1.5));saved[1].hipsOffset[0]=.9;assert.deepEqual(a.hipsOffset,[0,0,0]);assert.deepEqual(b.hipsOffset,[.2,-.5,.1]);});

test("timeline easing, hold, collision-free drag and mirror export compilation",async()=>{const {moveKeyTime,mirrorPose,compileTimeline}=await import('../src/editor/pose-core.mjs');const p=neutralPose(["head","leftHand","rightHand","hips"]);const a={time:0,...p,ease:"smooth"},b={time:1,...p,hipsOffset:[.4,0,0],ease:"hold"},c={time:3,...p};const keys=[a,b,c];const smooth=interpolate(keys,.25);assert(Math.abs(smooth.hipsOffset[0]-.0625)<1e-9);assert.equal(interpolate(keys,2).hipsOffset[0],.4);assert.equal(interpolate(keys,3).hipsOffset[0],0);assert.equal(moveKeyTime(keys,1,3,.1)[1].time,2.99);assert.equal(moveKeyTime(keys,0,1),null);const compiled=compileTimeline(keys);assert(compiled.keys.length>3&&compiled.keys.length<=120);assert(compiled.keys.every((x,i)=>i===0||Math.fround(x.time)>Math.fround(compiled.keys[i-1].time)));assert.equal(interpolate(compiled.keys,2).hipsOffset[0],.4);assert.equal(interpolate(compiled.keys,3).hipsOffset[0],0);const twice=mirrorPose(mirrorPose({...p,bones:{leftHand:[.5,.5,.5,.5],rightHand:[0,0,0,1]},hipsOffset:[.1,.2,.3]}));assert.deepEqual(twice.bones.leftHand,[.5,.5,.5,.5]);assert.deepEqual(twice.hipsOffset,[.1,.2,.3]);assert.deepEqual(Object.keys(mirrorPose(p,["leftHand"]).bones),["rightHand"]);});
