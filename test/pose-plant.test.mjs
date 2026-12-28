import test from 'node:test';
import assert from 'node:assert/strict';
import {Object3D,Vector3} from 'three';
import {capturePlantLeg,checkPlantLeg,clampPlantHips,solvePlantLeg,solvePlantSample,avatarPlantAxes} from '../src/editor/pose-plant.mjs';
import {solveTwoBoneIK} from '../src/editor/pose-ik.mjs';
const v=x=>new Vector3(...x),p=n=>n.getWorldPosition(new Vector3());
function rig({scale=1,yaw=0,version='1',custom=false}={}){
 const scene=new Object3D();scene.scale.setScalar(scale);scene.rotation.y=yaw+(version==='0'?Math.PI:0);
 const hips=new Object3D();hips.position.y=1;scene.add(hips);
 const chains=[-1,1].map(side=>{const upper=new Object3D(),lower=new Object3D(),end=new Object3D();
 upper.position.x=side*.15;lower.position.y=-.48;end.position.y=-.52;hips.add(upper);upper.add(lower);lower.add(end);return {upper,lower,end};});
 scene.updateMatrixWorld(true);
 const axes=custom?{forward:v([1,0,0]).applyQuaternion(scene.quaternion),right:v([0,0,1]).applyQuaternion(scene.quaternion)}:avatarPlantAxes(scene,version);
 return {scene,hips,chains,axes};
}
const captures=(r,targets)=>r.chains.map((c,i)=>capturePlantLeg({...c,...r.axes,target:targets?.[i]}));
function apply(r,legs,delta){const m=v(delta),base=p(r.hips);r.hips.position.copy(r.hips.parent.worldToLocal(base.add(m)));r.scene.updateMatrixWorld(true);
 for(let i=0;i<legs.length;i++){const chain=r.chains[i],s=solvePlantLeg({leg:legs[i],...chain});assert.equal(s.ok,true,s.reason);assert.ok(s.flex<=145.002);
 for(const key of ['upper','lower','end'])chain[key].quaternion.fromArray(s[key]);r.scene.updateMatrixWorld(true);
 assert.ok(p(chain.end).distanceTo(v(legs[i].target))<legs[i].length*1e-5);
 const a=p(chain.upper),b=p(chain.lower),c=p(chain.end),d=c.clone().sub(a).normalize(),k=b.clone().sub(a);k.addScaledVector(d,-k.dot(d));
 assert.ok(k.dot(r.axes.forward)>=-legs[i].length*1e-6);
 assert.ok(Math.abs(a.distanceTo(b)-legs[i].l1)<1e-6);assert.ok(Math.abs(b.distanceTo(c)-legs[i].l2)<1e-6);
 }
}
test('extreme lowering stops before folding and both planted feet remain stationary',()=>{for(const scale of [.5,2]){
 const r=rig({scale,yaw:.73}),legs=captures(r);assert.ok(legs.every(l=>l.ok));const targets=legs.map(l=>l.target);
 const clamped=clampPlantHips({legs,delta:[0,-4*scale,0]});assert.ok(clamped.ok&&clamped.clamped);assert.equal(clamped.reason,'knee-flex-limit');
 assert.ok(clamped.fraction>.1&&clamped.fraction<.25);apply(r,legs,clamped.delta);
 // Start again at the boundary; outward motion stays clamped, upward works.
 const next=captures(r,targets);assert.ok(next.every(l=>l.ok));const more=clampPlantHips({legs:next,delta:[0,-scale,0]});assert.ok(more.clamped&&Math.abs(more.delta[1])<scale*.001);apply(r,next,more.delta);
 const up=captures(r,targets),u=clampPlantHips({legs:up,delta:[0,.2*scale,0]});assert.ok(!u.clamped);apply(r,up,u.delta);
}});
test('reach is limited when trying to drag hips above extended legs',()=>{const r=rig(),legs=captures(r),clamped=clampPlantHips({legs,delta:[0,2,0]});assert.ok(clamped.clamped&&clamped.fraction<.00001);assert.equal(clamped.reason,'leg-reach-limit');apply(r,legs,clamped.delta);});
test('real backward knee rejected, not flipped',()=>{const r=rig(),c=r.chains[0];r.hips.position.y=.75;r.scene.updateMatrixWorld(true);const target=[-.15,0,0];const s=solveTwoBoneIK({...c,target,poleDirection:[0,0,-1]});assert.ok(s.ok);for(const key of ['upper','lower','end'])c[key].quaternion.fromArray(s[key]);r.scene.updateMatrixWorld(true);assert.equal(capturePlantLeg({...c,...r.axes}).reason,'reverse-knee');});
test('VRM0 scene half-turn and VRM1 forward agree; custom axis supports arbitrary rig direction',()=>{for(const version of ['0','1']){const r=rig({version,yaw:.4,scale:1.7});assert.ok(r.axes.forward.distanceTo(v([Math.sin(.4),0,Math.cos(.4)]))<1e-9);const legs=captures(r);apply(r,legs,clampPlantHips({legs,delta:[0,-.6,0]}).delta);}
 const r=rig({yaw:.3,custom:true}),legs=captures(r);apply(r,legs,clampPlantHips({legs,delta:[0,-.3,0]}).delta);
});
test('ray cannot pass through deep fold to apparently reachable final point',()=>{const r=rig(),legs=captures(r),result=clampPlantHips({legs,delta:[0,-1.8,0]});assert.ok(checkPlantLeg(legs[0],[0,-1.8,0]).ok);assert.ok(result.clamped&&result.fraction<.5);assert.equal(result.reason,'knee-flex-limit');});
test('unreachable target or malformed axes fail closed',()=>{const r=rig(),c=r.chains[0];assert.equal(capturePlantLeg({...c,...r.axes,target:[0,-10,0]}).reason,'leg-reach-limit');assert.equal(capturePlantLeg({...c,forward:[0,1,0],right:[0,1,0]}).reason,'invalid-avatar-axes');assert.equal(clampPlantHips({legs:captures(r),delta:[Infinity,0,0]}).ok,false);});
test('sample uses authored pole even when interpolated knee points backwards',()=>{const r=rig(),c=r.chains[0];r.hips.position.y=.75;r.scene.updateMatrixWorld(true);const target=[-.15,0,0];const s=solveTwoBoneIK({...c,target,poleDirection:[0,0,-1]});for(const key of ['upper','lower','end'])c[key].quaternion.fromArray(s[key]);r.scene.updateMatrixWorld(true);
 assert.equal(capturePlantLeg({...c,...r.axes}).reason,'reverse-knee');
 assert.equal(solvePlantSample({...c,...r.axes,target,poleDirection:[0,0,-1]}).reason,'reverse-knee');
 assert.equal(solvePlantSample({...c,...r.axes,target:[-.15,.65,0]}).reason,'knee-flex-limit');
 for(const pole of [null,[0,0,1]]){const fixed=solvePlantSample({...c,...r.axes,target,poleDirection:pole});assert.ok(fixed.ok,fixed.reason);assert.ok(fixed.poleDirection[2]>.99);assert.ok(fixed.error<1e-5);}
});
