import test from 'node:test';
import assert from 'node:assert/strict';
import {Object3D,Vector3,Quaternion} from 'three';
import {alignCapturedSupport} from '../src/editor/mocap-ground.mjs';
import {neutralPose,clonePose} from '../src/editor/pose-core.mjs';
const qx=a=>new Quaternion().setFromAxisAngle(new Vector3(1,0,0),a).toArray(),qz=a=>new Quaternion().setFromAxisAngle(new Vector3(0,0,1),a).toArray();
function rig({scale=1,version='1',yaw=.6,length=.9}={}){
 const scene=new Object3D(),nodes={};scene.scale.setScalar(scale);scene.rotation.y=yaw+(version==='0'?Math.PI:0);
 function add(name,parent,x,y,z){const n=new Object3D();n.position.set(x,y,z);parent.add(n);nodes[name]=n;return n;}
 const hip=add('hips',scene,0,length,0),spine=add('spine',hip,0,.2,0),head=add('head',spine,0,.5,0);
 for(const side of ['left','right']){const a=add(side+'UpperLeg',hip,side==='left'?.13:-.13,0,0),b=add(side+'LowerLeg',a,0,-length*.5,0);add(side+'Foot',b,0,-length*.5,0);}
 const neutral=neutralPose(Object.keys(nodes));
 const applyPose=p=>{hip.position.y=length*(1+(p.hipsOffset?.[1]||0));for(const [name,n] of Object.entries(nodes)){const q=p.bones[name]||[0,0,0,1];n.quaternion.fromArray(version==='0'?[-q[0],q[1],-q[2],q[3]]:q);}scene.updateMatrixWorld(true);};
 const getLeg=s=>['UpperLeg','LowerLeg','Foot'].map(n=>nodes[s+n]),foot=s=>nodes[s+'Foot'].getWorldPosition(new Vector3()).toArray();
 applyPose(neutral);const floor=Object.fromEntries(['left','right'].map(s=>[s,foot(s)[1]]));
 const restorePose=clonePose(neutral);restorePose.bones.head=qz(.2);applyPose(restorePose);
 const options={applyPose,hip,hipHeight:length,getLeg,scene,metaVersion:version,neutral,restorePose};
 return {...options,foot,floor,nodes};
}
function squat(r,left=.42,right=.32){const p=clonePose(r.neutral);p.bones.spine=qz(.35);for(const [s,k] of [['left',left],['right',right]]){p.bones[s+'UpperLeg']=qx(-k);p.bones[s+'LowerLeg']=qx(k*2);p.bones[s+'Foot']=qx(-k);}return p;}
test('target floor correction uses avatar scale, preserves torso lean, fixes a bent standing leg and restores editor on VRM0/1',()=>{
 for(const r of [rig({scale:.65,length:.84}),rig({version:'0',scale:1.75,length:1.2})]){
  const p=squat(r),keys=[{time:0,...clonePose(p)},{time:3,...clonePose(p)}],before=JSON.stringify(keys);
  r.applyPose(p);const initial=Math.min(...['left','right'].map(s=>r.foot(s)[1]-r.floor[s]));assert.ok(initial>.02*r.hipHeight);
  const x=alignCapturedSupport({...r,keys,support:[{time:0,left:true,right:true},{time:3,left:true,right:true}],mode:'photo'});
  assert.equal(JSON.stringify(keys),before);assert.equal(x.diagnostics.targetGroundAdjusted,2);assert.ok(x.keys[0].hipsOffset[1]<0&&x.keys[0].hipsOffset[1]>-.3);
  assert.deepEqual(x.keys[0].bones.spine,p.bones.spine);assert.deepEqual(x.keys[0].hipsOffset,x.keys[1].hipsOffset);assert.ok(r.nodes.head.quaternion.angleTo(new Quaternion().fromArray(r.metaVersion==='0'?[0,0,-r.restorePose.bones.head[2],r.restorePose.bones.head[3]]:r.restorePose.bones.head))<1e-7);
  r.applyPose(x.keys[0]);const a=['left','right'].map(s=>r.foot(s)[1]-r.floor[s]);assert.ok(Math.min(...a)>-.006*r.hipHeight);assert.ok(Math.min(...a)<.01*r.hipHeight);assert.ok(a.every(Number.isFinite));
  // Original anatomical segment lengths are never stretched.
  for(const s of ['left','right'])assert.equal(r.nodes[s+'LowerLeg'].position.y,-r.hipHeight*.5);
 }
});
test('unknown or implausible airborne source evidence never teleports model',()=>{
 const r=rig(),p=squat(r),keys=[{time:0,...clonePose(p)},{time:3,...clonePose(p)}],x=alignCapturedSupport({...r,keys,support:[{time:0,left:false,right:false},{time:3,left:false,right:false}]});
 assert.deepEqual(x.keys,keys);assert.equal(x.diagnostics.targetGroundUntrusted,2);
 // A huge placement error is outside the correction budget, not clamped to invented ground.
 for(const k of keys)k.hipsOffset=[0,.8,0];
 const y=alignCapturedSupport({...r,keys,support:[{time:0,left:true,right:true},{time:3,left:true,right:true}],mode:'photo'});
 assert.equal(y.diagnostics.targetGroundAdjusted,0);assert.deepEqual(y.keys,keys);assert.ok(y.diagnostics.targetGroundSkipped>=2);
});
test('support transitions decay bounded vertical correction, preserve deliberate torso and no horizontal motion',()=>{
 const r=rig(),p=squat(r),keys=[0,.1,.2,.3,.4,.5].map(time=>({time,...clonePose(p)})),support=keys.map((k,i)=>({time:k.time,left:i<2,right:i<2}));
 const x=alignCapturedSupport({...r,keys,support,mode:'video'});
 assert.ok(x.keys[0].hipsOffset[1]<0);assert.ok(Math.abs(x.keys.at(-1).hipsOffset[1])<1e-8);
 for(let i=1;i<x.keys.length;i++)assert.ok(Math.abs(x.keys[i].hipsOffset[1]-x.keys[i-1].hipsOffset[1])<=.111);
 for(const k of x.keys){assert.deepEqual(k.bones.spine,p.bones.spine);assert.equal(k.hipsOffset[0],0);assert.equal(k.hipsOffset[2],0);}
});
