import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Object3D,Vector3,Quaternion,Euler} from 'three';
import {solveTwoBoneIK} from '../src/editor/pose-ik.mjs';
function chain({a=.55,b=.45,axis='x',scale=1,rotated=false,folded=false}={}){
 const root=new Object3D(),base=new Object3D(),upper=new Object3D(),lower=new Object3D(),end=new Object3D();root.add(base);base.add(upper);upper.add(lower);lower.add(end);
 root.position.set(.3,1.2,-.4);root.rotation.set(.1,.7,-.2);root.scale.setScalar(scale);base.position.set(.16,-.1,.05);
 lower.position[axis]=a;end.position[axis]=b;
 if(rotated){base.rotation.set(.25,-.1,.3);upper.rotation.set(.14,.2,.5);lower.rotation.set(-.3,.4,.6);end.rotation.set(.2,-.11,.3);}
 if(folded)lower.rotation.z=Math.PI;
 root.updateWorldMatrix(true,true);return {root,upper,lower,end};
}
const wp=n=>n.getWorldPosition(new Vector3());const wq=n=>n.getWorldQuaternion(new Quaternion());
function apply(r,c){assert.equal(r.ok,true);c.upper.quaternion.fromArray(r.upper);c.lower.quaternion.fromArray(r.lower);c.end.quaternion.fromArray(r.end);c.root.updateWorldMatrix(true,true);}
function sameRotation(a,b){assert.ok(Math.abs(Math.abs(a.dot(b))-1)<1e-6);}
function checkPositions(c,before){for(const [name,v] of Object.entries(before))assert.deepEqual(c[name].position.toArray(),v);}
function solved(c,goal,pole){const positions=Object.fromEntries(['root','upper','lower','end'].map(n=>[n,c[n].position.toArray()])),quats=Object.fromEntries(['root','upper','lower','end'].map(n=>[n,c[n].quaternion.toArray()])),start=wp(c.upper),oldEnd=wq(c.end);const r=solveTwoBoneIK({...c,target:goal,poleDirection:pole});assert.equal(r.ok,true);checkPositions(c,positions);for(const n in quats)assert.deepEqual(c[n].quaternion.toArray(),quats[n],'helper did not mutate pose');apply(r,c);checkPositions(c,positions);assert.ok(wp(c.upper).distanceTo(start)<1e-8);assert.ok(wp(c.end).distanceTo(new Vector3(...r.goal))<1e-6);sameRotation(oldEnd,wq(c.end));return r;}
test('reachable world point on a rotated and uniformly scaled rig: exact endpoint, root and lengths fixed, orientation preserved',()=>{
 const c=chain({scale:1.7,rotated:true});const a=wp(c.upper),length=wp(c.lower).distanceTo(a)+wp(c.end).distanceTo(wp(c.lower));const goal=a.clone().add(new Vector3(.2,-.3,.4).normalize().multiplyScalar(length*.6));
 const r=solved(c,goal,[0,0,1]);assert.ok(r.reached&&!r.clamped);assert.ok(wp(c.end).distanceTo(goal)<1e-6);assert.ok(Math.abs(wp(c.lower).distanceTo(a)-r.lengths[0])<1e-7);
});
test('unreachable far and folded near goals clamp, never stretch or move root',()=>{
 let c=chain(),a=wp(c.upper);let r=solved(c,a.clone().add(new Vector3(8,3,1)),[0,0,1]);assert.ok(r.clamped&&!r.reached&&r.error>1);
 c=chain({a:.8,b:.2});a=wp(c.upper);r=solved(c,a.clone(),[0,0,1]);assert.ok(r.clamped&&!r.reached&&r.error>.59);assert.ok(r.lengths.every(Number.isFinite));
});
test('pole selects opposite elbow bend; reused pole remains continuous through nearby targets',()=>{
 const c=chain(),d=chain(),a=wp(c.upper),goal=a.clone().add(new Vector3(.5,0,0));const r=solved(c,goal,[0,0,1]),s=solved(d,goal,[0,0,-1]);
 assert.ok(wp(c.lower).z>a.z&&wp(d.lower).z<a.z);
 const next=solved(c,goal.clone().add(new Vector3(0,.001,0)),r.poleDirection);assert.ok(new Vector3(...r.poleDirection).dot(new Vector3(...next.poleDirection))>.99);assert.ok(next.reached);
});
test('coincident target on equal folded lengths and antiparallel target stay finite',()=>{
 const c=chain({a:.5,b:.5,folded:true}),root=wp(c.upper);const r=solved(c,root,[1,0,0]);assert.ok(r.reached&&r.reached===true);assert.ok([...r.upper,...r.lower,...r.end,...r.goal,...r.bend].every(Number.isFinite));
 const d=chain(),a=wp(d.upper),dir=wp(d.lower).sub(a).normalize().negate();assert.ok(solved(d,a.clone().addScaledVector(dir,.8),[0,0,1]).reached);
});
test('optional orientation follows limb; invalid chain, malformed target and unsupported scale fail harmlessly',()=>{
 const c=chain({rotated:true}),a=wp(c.upper),local=c.end.quaternion.toArray();const r=solveTwoBoneIK({...c,target:a.clone().add(new Vector3(.2,.2,.3)),preserveEndOrientation:false});assert.ok(r.ok);assert.ok(r.end.every((q,i)=>Math.abs(q-local[i])<1e-8));
 assert.equal(solveTwoBoneIK({...c,lower:c.end,end:c.lower,target:a}).reason,'invalid-chain');assert.equal(solveTwoBoneIK({...c,target:[1,2,NaN]}).reason,'invalid-target');assert.equal(solveTwoBoneIK({...c,target:[1e308,1e308,1e308]}).reason,'invalid-target');
 c.root.scale.set(1,2,1);assert.equal(solveTwoBoneIK({...c,target:a}).reason,'nonuniform-scale');const d=chain();d.lower.position.set(0,0,0);assert.equal(solveTwoBoneIK({...d,target:[0,0,0]}).reason,'zero-length-segment');
});
