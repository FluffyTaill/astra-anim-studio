import assert from 'node:assert/strict';import {test} from 'node:test';import {Object3D,Vector3,Quaternion} from 'three';
import {solveTwoBoneIK} from '../src/editor/pose-ik.mjs';import {bakePlantedContacts} from '../src/editor/pose-contact.mjs';
const I=[0,0,0,1],xyz=(x,y,z)=>[x,y,z];
function fixture({left=[.5,.5],right=[.5,.5],height=1}={}){
 const root=new Object3D(),hips=new Object3D();root.add(hips);hips.position.y=height;
 const bones={},chains={};for(const [side,lengths] of [['left',left],['right',right]]){if(!lengths)continue;const upper=new Object3D(),lower=new Object3D(),end=new Object3D();hips.add(upper);upper.add(lower);lower.add(end);upper.position.x=right&&left?(side==='left'?.15:-.15):0;lower.position.y=-lengths[0];end.position.y=-lengths[1];bones[side+'UpperLeg']=upper;bones[side+'LowerLeg']=lower;bones[side+'Foot']=end;chains[side+'Foot']={upper,lower,end};}
 const blank=()=>({bones:Object.fromEntries(Object.keys(bones).map(k=>[k,I.slice()])),face:{happy:0},hipsOffset:[0,0,0]});let last=blank();
 const applyPose=p=>{last={bones:{...p.bones},face:{...p.face},hipsOffset:[...(p.hipsOffset||[0,0,0])]};hips.position.set(last.hipsOffset[0],height+last.hipsOffset[1],last.hipsOffset[2]);for(const [k,n] of Object.entries(bones))n.quaternion.fromArray(p.bones[k]||I);root.updateWorldMatrix(true,true);};
 const readPose=()=>({bones:Object.fromEntries(Object.entries(bones).map(([k,n])=>[k,n.quaternion.toArray()])),face:{...last.face},hipsOffset:[hips.position.x,hips.position.y-height,hips.position.z]});
 const interpolatePose=(keys,t)=>{if(t<=keys[0].time)return structuredClone(keys[0]);if(t>=keys.at(-1).time)return structuredClone(keys.at(-1));const i=keys.findIndex(k=>k.time>=t),a=keys[i-1],b=keys[i],u=(t-a.time)/(b.time-a.time);return {bones:Object.fromEntries(Object.keys(bones).map(k=>[k,new Quaternion().fromArray(a.bones[k]||I).slerp(new Quaternion().fromArray(b.bones[k]||I),u).toArray()])),face:{happy:(1-u)*(a.face.happy||0)+u*(b.face.happy||0)},hipsOffset:new Vector3(...a.hipsOffset).lerp(new Vector3(...b.hipsOffset),u).toArray()};};
 const locations=()=>Object.fromEntries(Object.entries(chains).map(([n,c])=>[n,c.end.getWorldPosition(new Vector3())]));
 function withTargets(p,targets){applyPose(p);for(const [name,target] of Object.entries(targets)){const c=chains[name],r=solveTwoBoneIK({...c,target,poleDirection:[0,0,1]});assert.ok(r.ok&&r.reached);c.upper.quaternion.fromArray(r.upper);c.lower.quaternion.fromArray(r.lower);c.end.quaternion.fromArray(r.end);root.updateWorldMatrix(true,true);}return readPose();}
 applyPose(blank());return {root,chains,bones,blank,applyPose,readPose,interpolatePose,locations,withTargets,getChains:()=>chains};
}
const equalPose=(a,b)=>assert.deepEqual(a,b);const close=(a,b,tol=1e-5)=>assert.ok(a.distanceTo(b)<tol,`${a.toArray()} != ${b.toArray()}`);
test('bake crouch with both planted feet; preserves original keys, orientation, model pose and dense sample precision',()=>{
 const f=fixture(),start=f.blank(),target=f.locations(),end=f.withTargets({...f.blank(),hipsOffset:[0,-.3,0],face:{happy:1}},target);
 const keys=[{time:0,...start},{time:3,...end}];const before=structuredClone(keys);const middle=f.interpolatePose(keys,1.5);f.applyPose(middle);const restore=f.readPose();assert.ok(f.locations().leftFoot.distanceTo(target.leftFoot)>.01,'plain interpolation causes visible slide');
 const {keys:baked,diagnostics:d}=bakePlantedContacts({...f,keys,restorePose:restore,maxFrames:120,subdivisions:12});assert.equal(d.plantedSegments,1);assert.equal(d.plantedFeet,2);assert.equal(d.addedFrames,11);assert.equal(d.unreachableSamples,0);assert.ok(d.maxError<1e-5);equalPose(keys,before);equalPose(f.readPose(),restore);equalPose(baked[0],keys[0]);equalPose(baked.at(-1),keys[1]);
 for(const k of baked){f.applyPose(k);for(const [n,p] of Object.entries(f.locations()))close(p,target[n]);const q=f.chains.leftFoot.end.getWorldQuaternion(new Quaternion());assert.ok(Math.abs(q.dot(new Quaternion()))>1-1e-5);}
 // The actual animation interpolates between baked samples, not a runtime IK
 // engine. With 12 subdivisions the residual drift stays very small.
 for(let t=0;t<=3;t+=.02){f.applyPose(f.interpolatePose(baked,t));for(const [n,p] of Object.entries(f.locations()))close(p,target[n],.012);}
});
test('moving foot is not pinned; only stationary foot is solved; frame budget never exceeded',()=>{
 const f=fixture(),start=f.blank(),target=f.locations();const end=f.withTargets({...f.blank(),hipsOffset:[0,-.3,0]},{leftFoot:target.leftFoot,rightFoot:target.rightFoot.clone().add(new Vector3(0,.05,.2))});
 const keys=[{time:0,...start},{time:3,...end}];const r=bakePlantedContacts({...f,keys,maxFrames:4,subdivisions:12});assert.equal(r.diagnostics.plantedFeet,1);assert.equal(r.keys.length,4);assert.ok(r.diagnostics.budgetLimited);assert.ok(r.keys[1].time>0&&r.keys[2].time<3);
 for(const k of r.keys.slice(1,-1)){f.applyPose(k);close(f.locations().leftFoot,target.leftFoot);const base=f.interpolatePose(keys,k.time);for(const n of ['rightUpperLeg','rightLowerLeg','rightFoot'])assert.ok(Math.abs(new Quaternion().fromArray(k.bones[n]).dot(new Quaternion().fromArray(base.bones[n])))>1-1e-6);}
});
test('unreachable intermediate contact returns bounded diagnostics without root/leg length edits',()=>{
 const f=fixture({left:[.8,.2],right:null,height:0}),target={leftFoot:new Vector3(0,0,0)};
 const a=f.withTargets({...f.blank(),hipsOffset:[-.8,0,0]},target),b=f.withTargets({...f.blank(),hipsOffset:[.8,0,0]},target);
 const keys=[{time:0,...a},{time:3,...b}];const r=bakePlantedContacts({...f,keys,subdivisions:6});assert.equal(r.diagnostics.plantedFeet,1);assert.ok(r.diagnostics.unreachableSamples>0);assert.ok(r.diagnostics.maxError>.5);const mid=r.keys.find(x=>x.time===1.5);assert.deepEqual(mid.hipsOffset,[0,0,0]);assert.ok(Object.values(mid.bones).flat().every(Number.isFinite));assert.equal(f.chains.leftFoot.lower.position.y,-.8);assert.equal(f.chains.leftFoot.end.position.y,-.2);
});
test('no chain/budget safely leaves original poses and restores borrowed scene',()=>{
 const f=fixture({left:null,right:null}),p=f.blank(),keys=[{time:0,...p},{time:3,...p}];const r=bakePlantedContacts({...f,keys,maxFrames:2});assert.deepEqual(r.keys,keys);assert.equal(r.diagnostics.addedFrames,0);assert.equal(r.diagnostics.unavailableChains,4);assert.throws(()=>bakePlantedContacts({...f,keys,maxFrames:121}),/limits/);assert.throws(()=>bakePlantedContacts({...f,keys:[keys[0],keys[0]]}),/times/);
});
