// Conservative geometric support limits for pinned humanoid legs. World coordinates,
// model-local forward explicitly transformed by caller; never infer it from camera.
import {Vector3,Quaternion} from 'three';
import {solveTwoBoneIK} from './pose-ik.mjs';
const vec=x=>x?.isVector3?x.clone():Array.isArray(x)&&x.length===3?new Vector3(...x):null;
const valid=x=>x&&x.toArray().every(Number.isFinite);
const pos=n=>n.getWorldPosition(new Vector3());
const project=(v,d)=>v.clone().addScaledVector(d,-v.dot(d));
const bad=reason=>({ok:false,reason});
const unit=x=>{const v=vec(x);return valid(v)&&v.lengthSq()>1e-12&&Number.isFinite(v.lengthSq())?v.normalize():null};
const deg=Math.PI/180;

/** VRM0 local -Z faces forward, VRM1 local +Z. Scene yaw (including
 * rotateVRM0) must be included. Right is axis to avatar's anatomical right. */
export function avatarPlantAxes(scene,metaVersion){
 if(!scene?.isObject3D)return bad('invalid-avatar');
 const q=scene.getWorldQuaternion(new Quaternion());
 const sign=String(metaVersion)==='0'?-1:1;
 return {ok:true,forward:new Vector3(0,0,sign).applyQuaternion(q).normalize(),right:new Vector3(-sign,0,0).applyQuaternion(q).normalize()};
}

function hemisphere(forward,dir,prior){
 const front=project(forward,dir);
 if(front.lengthSq()<.01) return bad('ambiguous-knee-plane');
 front.normalize();
 if(!prior)return {ok:true,pole:front};
 const p=project(prior,dir);
 if(p.lengthSq()<1e-8)return {ok:true,pole:front};
 p.normalize();
 // Refuse backward knees instead of silently switching to the opposite bend.
 // If nearly lateral, gently bias toward front, preserving side.
 const dot=p.dot(front);
 if(dot<-.05)return bad('reverse-knee');
 if(dot<.15)p.addScaledVector(front,.15-dot).normalize();
 return {ok:true,pole:p};
}

/** Capture once at the start of a translation drag. target is optional
 * existing world-space pin. No scene mutation except cached matrices. */
export function capturePlantLeg({upper,lower,end,forward,right,target,maxFlex=145}={}){
 if(![upper,lower,end].every(n=>n?.isObject3D))return bad('invalid-chain');
 if(!Number.isFinite(maxFlex)||maxFlex<60||maxFlex>170)return bad('invalid-flex-limit');
 const f=unit(forward),r=unit(right);
 if(!f||!r||Math.abs(f.dot(r))>.05)return bad('invalid-avatar-axes');
 upper.updateWorldMatrix(true,true);
 const a=pos(upper),b=pos(lower),c=pos(end),t=target===undefined?c.clone():vec(target);
 if(![a,b,c,t].every(valid))return bad('invalid-transform');
 const l1=a.distanceTo(b),l2=b.distanceTo(c),length=l1+l2;
 if(!Number.isFinite(length)||Math.min(l1,l2)<1e-8||Math.min(l1,l2)/length<.03)return bad('invalid-leg-lengths');
 const d=c.clone().sub(a),dist=d.length();
 if(!(dist>length*1e-6))return bad('folded-leg');
 d.divideScalar(dist);
 const rawPole=project(b.clone().sub(a),d);
 const prior=rawPole.length()>length*.008?rawPole.normalize():null;
 const hemi=hemisphere(f,d,prior);if(!hemi.ok)return hemi;
 const limit=Math.hypot(l1-l2,2*Math.sqrt(l1*l2)*Math.cos(maxFlex*deg/2));
 const leg={ok:true,origin:a.toArray(),target:t.toArray(),forward:f.toArray(),right:r.toArray(),prior:prior?.toArray()??null,l1,l2,length,minDistance:limit,maxDistance:length,maxFlex};
 const current=checkPlantLeg(leg,[0,0,0]);if(!current.ok)return current;
 return leg;
}

/** Test translated upper-leg position without changing bones. */
export function checkPlantLeg(leg,delta=[0,0,0]){
 if(!leg?.ok)return bad(leg?.reason||'invalid-leg');
 const move=vec(delta);
 if(!valid(move))return bad('invalid-delta');
 const origin=vec(leg.origin).add(move),toward=vec(leg.target).sub(origin),dist=toward.length();
 const eps=leg.length*2e-6;
 if(!Number.isFinite(dist)||dist<leg.minDistance-eps)return bad('knee-flex-limit');
 if(dist>leg.maxDistance+eps)return bad('leg-reach-limit');
 if(dist<eps)return bad('folded-leg');
 const hemi=hemisphere(vec(leg.forward),toward.divideScalar(dist),vec(leg.prior));
 if(!hemi.ok)return hemi;
 return {ok:true,poleDirection:hemi.pole.toArray(),distance:dist,flex:Math.acos(Math.max(-1,Math.min(1,(dist*dist-leg.l1*leg.l1-leg.l2*leg.l2)/(2*leg.l1*leg.l2))))/deg};
}

/** Clip a rigid hips translation ray at first unsafe pose (not just its
 * destination). Include each limb's closest-approach point so even a narrow
 * forbidden interval around a folded joint cannot be skipped. */
export function clampPlantHips({legs=[],delta}={}){
 const move=vec(delta);if(!valid(move)||!Number.isFinite(move.lengthSq()))return bad('invalid-delta');
 if(!Array.isArray(legs)||!legs.length)return {ok:true,delta:move.toArray(),fraction:1,clamped:false,reason:null};
 const test=f=>{for(const leg of legs){const r=checkPlantLeg(leg,move.clone().multiplyScalar(f));if(!r.ok)return r;}return {ok:true};};
 const initial=test(0);if(!initial.ok)return {...initial,delta:[0,0,0],fraction:0,clamped:true};
 const n=move.lengthSq();if(n<1e-20)return {ok:true,delta:[0,0,0],fraction:1,clamped:false,reason:null};
 const points=Array.from({length:64},(_,i)=>(i+1)/64);
 for(const leg of legs){
  const f=vec(leg.target).sub(vec(leg.origin)).dot(move)/n;
  if(f>0&&f<1)points.push(f);
 }
 points.sort((a,b)=>a-b);
 let lo=0;
 for(const f of points){
  const r=test(f);if(r.ok){lo=f;continue;}
  let hi=f;
  for(let i=0;i<32;i++){const mid=(lo+hi)/2;if(test(mid).ok)lo=mid;else hi=mid;}
  // One relative epsilon inside a clipped boundary keeps consecutive drags
  // from starting beyond it due to floating point or roundtrip errors.
  lo=Math.max(0,lo-Math.min(1e-4,Math.min(...legs.map(l=>l.length))*4e-6/Math.sqrt(n)));
  return {ok:true,delta:move.clone().multiplyScalar(lo).toArray(),fraction:lo,clamped:true,reason:r.reason};
 }
 return {ok:true,delta:move.toArray(),fraction:1,clamped:false,reason:null};
}

/** Solve after clamped translation has been applied. Geometry is tested
 * again against actual hip position; no silently shortened pin target. */
export function solvePlantLeg({leg,upper,lower,end}={}){
 if(!leg?.ok||![upper,lower,end].every(n=>n?.isObject3D))return bad(leg?.reason||'invalid-chain');
 const delta=pos(upper).sub(vec(leg.origin));
 const check=checkPlantLeg(leg,delta);if(!check.ok)return check;
 const result=solveTwoBoneIK({upper,lower,end,target:leg.target,poleDirection:check.poleDirection});
 if(!result.ok)return result;
 if(result.error>leg.length*1e-5||result.clamped)return bad('plant-target-unreachable');
 return {...result,flex:check.flex};
}

/** Export sample or manually moved target. Unlike capturePlantLeg this
 * intentionally uses the caller's authored endpoint pole(s), not the
 * interpolated pose's potentially wrong knee direction. A backward explicit
 * pole is rejected; absent pole uses model-forward. No hip motion or clamping
 * to a different target is invented here. */
export function solvePlantSample({upper,lower,end,target,poleDirection=null,forward,right,maxFlex=145}={}){
 if(![upper,lower,end].every(n=>n?.isObject3D))return bad('invalid-chain');
 if(!Number.isFinite(maxFlex)||maxFlex<60||maxFlex>170)return bad('invalid-flex-limit');
 const f=unit(forward),r=unit(right),prior=poleDirection===null?null:unit(poleDirection);
 if(!f||!r||Math.abs(f.dot(r))>.05)return bad('invalid-avatar-axes');
 if(poleDirection!==null&&!prior)return bad('invalid-pole');
 upper.updateWorldMatrix(true,true);
 const a=pos(upper),b=pos(lower),c=pos(end),t=vec(target);
 if(![a,b,c,t].every(valid))return bad('invalid-transform');
 const l1=a.distanceTo(b),l2=b.distanceTo(c),length=l1+l2;
 if(!Number.isFinite(length)||Math.min(l1,l2)<1e-8||Math.min(l1,l2)/length<.03)return bad('invalid-leg-lengths');
 const leg={ok:true,origin:a.toArray(),target:t.toArray(),forward:f.toArray(),right:r.toArray(),prior:prior?.toArray()??null,l1,l2,length,minDistance:Math.hypot(l1-l2,2*Math.sqrt(l1*l2)*Math.cos(maxFlex*deg/2)),maxDistance:length,maxFlex};
 return solvePlantLeg({leg,upper,lower,end});
}
