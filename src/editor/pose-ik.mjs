// Pure analytic two-segment IK for normalized humanoid arm/leg chains.
// No pose is changed here: return local quaternions for caller to apply/record.
// Root and all local positions/segment lengths are preserved; unreachable
// endpoints are reported, not hidden by moving the hips or stretching a limb.
import {Vector3,Quaternion} from 'three';
const X=new Vector3(1,0,0),Y=new Vector3(0,1,0),Z=new Vector3(0,0,1);
const BAD=reason=>({ok:false,reason});
const finite=v=>v?.toArray?.().every(Number.isFinite);
const asVector=v=>Array.isArray(v)&&v.length===3?new Vector3(...v):v?.isVector3?v.clone():null;
function ancestor(a,b){for(let n=b?.parent;n;n=n.parent)if(n===a)return true;return false;}
function worldQ(n){return n?n.getWorldQuaternion(new Quaternion()).normalize():new Quaternion();}
function position(n){return n.getWorldPosition(new Vector3());}
function supportMatrix(n){
 if(!n)return true;
 const e=n.matrixWorld.elements;
 const a=new Vector3(e[0],e[1],e[2]),b=new Vector3(e[4],e[5],e[6]),c=new Vector3(e[8],e[9],e[10]);
 const l=[a.length(),b.length(),c.length()],max=Math.max(...l);
 // Quaternion world/local math is rigid. Nonuniform scaling/shear/reflection
 // cannot be solved accurately by changing only rotations; fail closed.
 if(!Number.isFinite(max)||max<1e-9||Math.min(...l)<max*(1-1e-4)||n.matrixWorld.determinant()<=0)return false;
 return Math.abs(a.dot(b))/(l[0]*l[1])<1e-4&&Math.abs(a.dot(c))/(l[0]*l[2])<1e-4&&Math.abs(c.dot(b))/(l[1]*l[2])<1e-4;
}
const project=(v,n)=>v.clone().addScaledVector(n,-v.dot(n));
function orthogonal(d){
 // Prefer forward Z for a vertical limb, then whichever basis is least
 // aligned with the goal. This remains finite at fully straight joints.
 const axis=[Z,X,Y].reduce((best,x)=>Math.abs(x.dot(d))<Math.abs(best.dot(d))-1e-7?x:best,Z);
 return project(axis,d).normalize();
}
function poleFor(direction,candidates){
 for(const v of candidates){if(!v||!finite(v))continue;const w=project(v,direction),length=w.lengthSq();if(Number.isFinite(length)&&length>1e-12)return w.normalize();}
 return orthogonal(direction);
}
function rotationBetween(from,to,planeNormal){
 const a=from.clone().normalize(),b=to.clone().normalize();
 if(a.dot(b)<-1+1e-8){const axis=poleFor(a,[planeNormal]);return new Quaternion().setFromAxisAngle(axis,Math.PI);}
 return new Quaternion().setFromUnitVectors(a,b).normalize();
}
function sameSign(q,old){q.normalize();if(q.dot(old)<0)q.set(-q.x,-q.y,-q.z,-q.w);return q.toArray().map(x=>x||0);}

/**
 * upper/lower/end: normalized Object3D nodes in an ancestor chain.
 * target: requested endpoint in world space (Vector3 or [x,y,z]).
 * pole: optional point in world space where elbow/knee tends to bend.
 * poleDirection: optional world-space vector, e.g. previous return value,
 * for continuity if the pole becomes aligned with the target.
 * preserveEndOrientation: keep hand/foot world rotation instead of allowing
 * proximal rotations to twist it. False leaves the end's local rotation alone.
 * Returns local XYZW rotations named upper/lower/end; goal is the reachable
 * world point and bend is the solved middle joint. No Object3D mutation other
 * than updating cached world matrices.
 */
export function solveTwoBoneIK({upper,lower,end,target,pole=null,poleDirection=null,preserveEndOrientation=true}={}){
 if(!upper?.isObject3D||!lower?.isObject3D||!end?.isObject3D||!ancestor(upper,lower)||!ancestor(lower,end))return BAD('invalid-chain');
 const t=asVector(target);if(!t||!finite(t))return BAD('invalid-target');
 const p=pole===null?null:asVector(pole),previous=poleDirection===null?null:asVector(poleDirection);
 if((pole!==null&&(!p||!finite(p)))||(poleDirection!==null&&(!previous||!finite(previous))))return BAD('invalid-pole');
 upper.updateWorldMatrix(true,true);
 if(![upper.parent,upper,lower.parent,lower,end.parent,end].every(supportMatrix))return BAD('nonuniform-scale');
 const a=position(upper),b=position(lower),c=position(end);
 if(![a,b,c].every(finite))return BAD('invalid-transform');
 const first=b.clone().sub(a),second=c.clone().sub(b),l1=first.length(),l2=second.length();
 if(Math.min(l1,l2)<1e-8||!Number.isFinite(l1+l2))return BAD('zero-length-segment');
 const requested=t.clone().sub(a),rawDistance=requested.length();
 if(!Number.isFinite(rawDistance))return BAD('invalid-target');
 const dir=rawDistance>1e-9?requested.clone().multiplyScalar(1/rawDistance):c.clone().sub(a).normalize();
 if(dir.lengthSq()<1e-12)dir.copy(first).normalize();
 const max=l1+l2,min=Math.abs(l1-l2),eps=Math.max(1e-9,max*1e-6);
 // Avoid ill-conditioned division and exact straight/fully folded singularity.
 // The epsilon is relative to limb length, not the avatar's absolute size.
 const inner=Math.min(eps,Math.min(l1,l2)*.1),d=Math.max(min+inner,Math.min(max-inner,rawDistance));
 const goal=a.clone().addScaledVector(dir,d);
 const bendDir=poleFor(dir,[p?.clone().sub(a),previous,first]);
 const x=(l1*l1-l2*l2+d*d)/(2*d),h=Math.sqrt(Math.max(0,l1*l1-x*x));
 const mid=a.clone().addScaledVector(dir,x).addScaledVector(bendDir,h);
 const normal=dir.clone().cross(bendDir).normalize();
 const deltaUpper=rotationBetween(first,mid.clone().sub(a),normal);
 const upperWorld=deltaUpper.clone().multiply(worldQ(upper));
 const upperLocal=worldQ(upper.parent).invert().multiply(upperWorld);
 // Applying upper rotates the original lower segment and its entire parent
 // basis. Solve the lower rotation in that predicted parent frame, without
 // touching either limb until the caller commits the returned pose.
 const predictedSecond=second.clone().applyQuaternion(deltaUpper);
 const deltaLower=rotationBetween(predictedSecond,goal.clone().sub(mid),normal);
 const lowerWorld=deltaLower.clone().multiply(deltaUpper).multiply(worldQ(lower));
 const lowerParentWorld=deltaUpper.clone().multiply(worldQ(lower.parent));
 const lowerLocal=lowerParentWorld.invert().multiply(lowerWorld);
 let endLocal=end.quaternion.clone();
 if(preserveEndOrientation){const endParentAfter=deltaLower.clone().multiply(deltaUpper).multiply(worldQ(end.parent));endLocal=endParentAfter.invert().multiply(worldQ(end));}
 const quats=[upperLocal,lowerLocal,endLocal];if(!quats.every(finite))return BAD('invalid-solution');
 const error=goal.distanceTo(t);
 return {ok:true,upper:sameSign(upperLocal,upper.quaternion),lower:sameSign(lowerLocal,lower.quaternion),end:sameSign(endLocal,end.quaternion),poleDirection:bendDir.toArray(),goal:goal.toArray(),bend:mid.toArray(),error,clamped:rawDistance<min-eps||rawDistance>max+eps,reached:error<=eps*4,lengths:[l1,l2]};
}
