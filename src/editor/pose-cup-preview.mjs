// Experimental, editor-only attachment. The cup never becomes part of a VRM
// or a VRMA. Its origin is the centre of its handle in the original GLB.
import * as THREE from 'three';
import {solveTwoBoneIK} from './pose-ik.mjs';
import {avatarPlantAxes} from './pose-plant.mjs';
import {handGesturePose} from './pose-hand-face.mjs';
import {clonePose,normalized} from './pose-core.mjs';
import {defaultProp,validateProp} from './pose-props.mjs';
const V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z),Q=()=>new THREE.Quaternion();
const finite=v=>v?.toArray().every(Number.isFinite);
const canonical=(q,version)=>normalized(String(version)==='0'?[-q[0],q[1],-q[2],q[3]]:q.slice());
const normalizedBone=(vrm,name)=>vrm?.humanoid?.getNormalizedBoneNode(name),rawBone=(vrm,name)=>vrm?.humanoid?.getRawBoneNode(name)||normalizedBone(vrm,name);
function modelScale(vrm){const s=vrm?.scene?.getWorldScale(V());if(!finite(s)||Math.min(s.x,s.y,s.z)<=1e-6)return null;return Math.cbrt(s.x*s.y*s.z);}
export function cupWorldTransform(vrm,value){
 const prop=validateProp(value);if(!prop.visible||!vrm)return null;
 const n=normalizedBone(vrm,prop.hand),raw=rawBone(vrm,prop.hand),unit=modelScale(vrm);if(!n||!raw||!unit)return null;
 n.updateWorldMatrix(true,false);raw.updateWorldMatrix(true,false);
 const handRotation=n.getWorldQuaternion(Q()).normalize(),handPosition=raw.getWorldPosition(V());
 const position=new THREE.Vector3(...prop.position).multiplyScalar(unit).applyQuaternion(handRotation).add(handPosition);
 const rotation=handRotation.clone().multiply(Q().fromArray(prop.rotation)).normalize(),scale=prop.scale*unit;
 if(!finite(position)||!finite(rotation)||!Number.isFinite(scale))return null;
 return {position,rotation,scale,handPosition,handRotation,unit};
}
export function updateCupPreview(group,vrm,prop){
 if(!group)return null;let t=null;try{t=cupWorldTransform(vrm,prop);}catch{}
 group.visible=!!t;if(t){group.position.copy(t.position);group.quaternion.copy(t.rotation);group.scale.setScalar(t.scale);group.updateMatrixWorld(true);}return t;
}
function cupRotation(vrm,side,tilt=0){
 const axes=avatarPlantAxes(vrm.scene,vrm.meta.metaVersion);if(!axes.ok)return Q();
 const towardFace=axes.forward.clone().negate(),y=V(0,1,0).multiplyScalar(Math.cos(tilt)).addScaledVector(towardFace,Math.sin(tilt)).normalize();
 const x=axes.right.clone().multiplyScalar(side==='right'?1:-1);x.addScaledVector(y,-x.dot(y)).normalize();
 const z=x.clone().cross(y).normalize();if(x.lengthSq()<.5||z.lengthSq()<.5)return Q();
 return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,y,z)).normalize();
}
function palmOffset(vrm,side,modelExtent){
 const hand=normalizedBone(vrm,side+'Hand'),raw=rawBone(vrm,side+'Hand'),finger=rawBone(vrm,side+'MiddleProximal'),unit=modelScale(vrm);
 if(!hand||!raw||!unit)return [0,0,0];
 if(finger){const delta=finger.getWorldPosition(V()).sub(raw.getWorldPosition(V())).applyQuaternion(hand.getWorldQuaternion(Q()).invert()).multiplyScalar(.65/unit);
  if(finite(delta)&&delta.length()>.015&&delta.length()<.13)return delta.toArray();}
 return [(side==='left'?1:-1)*THREE.MathUtils.clamp((Number(modelExtent)||1.5)/unit*.025,.035,.075),0,0];
}
function propAt(vrm,side,scale,position,worldRotation,visible=true){
 const hand=normalizedBone(vrm,side+'Hand');if(!hand)throw Error('Missing humanoid hand');
 const q=hand.getWorldQuaternion(Q()).invert().multiply(worldRotation).normalize().toArray();
 return validateProp({id:'cup',hand:side+'Hand',visible,position:position.slice(),rotation:q,scale});
}
export function cupGripPose(vrm,value,available,modelExtent){
 const prop=validateProp(value),side=prop.hand==='leftHand'?'left':'right';
 const bones=handGesturePose(side,'fist',available,.63);
 return {bones,prop:propAt(vrm,side,prop.scale,palmOffset(vrm,side,modelExtent),cupRotation(vrm,side))};
}
function mouthPoint(vrm,armLength){
 const axes=avatarPlantAxes(vrm.scene,vrm.meta.metaVersion),head=rawBone(vrm,'head');if(!axes.ok||!head)return null;
 const f=axes.forward.clone(),up=V(0,1,0),left=rawBone(vrm,'leftEye'),right=rawBone(vrm,'rightEye');
 const point=left&&right?left.getWorldPosition(V()).add(right.getWorldPosition(V())).multiplyScalar(.5).addScaledVector(up,-armLength*.085).addScaledVector(f,armLength*.025):head.getWorldPosition(V()).addScaledVector(up,armLength*.10).addScaledVector(f,armLength*.13);
 return finite(point)?{point,forward:f}:null;
}
function cupContactVector(q,forward,scale){
 const up=V(0,1,0).applyQuaternion(q),near=forward.clone().negate();near.addScaledVector(up,-near.dot(up)).normalize();
 return V(-.055,.044,0).multiplyScalar(scale).applyQuaternion(q).addScaledVector(near,.033*scale);
}
// Create a separate four-second editable sample, not a modification of any
// current project. IK is computed against the current normalized avatar.
// Mouth is an approximate landmark inferred from head/eyes, never collision.
export function createDrinkExample({vrm,side='right',scale=1,available=[],neutral,restorePose,applyPose,modelExtent}={}){
 if(!['left','right'].includes(side)||!vrm||typeof applyPose!=='function'||!neutral||!restorePose)throw Error('Missing model or pose');
 const names=[side+'UpperArm',side+'LowerArm',side+'Hand'],chain=names.map(n=>normalizedBone(vrm,n));
 if(chain.some(n=>!n)||!rawBone(vrm,'head'))throw Error('This model has no complete arm/head chain');
 const unit=modelScale(vrm);if(!unit)throw Error('Unsupported model scale');
 const ver=vrm.meta.metaVersion,base=clonePose(neutral);Object.assign(base.bones,handGesturePose(side,'fist',available,.63));
 try{
  applyPose(base);vrm.scene.updateMatrixWorld(true);
  const a=chain[0].getWorldPosition(V()),b=chain[1].getWorldPosition(V()),c=chain[2].getWorldPosition(V()),len=a.distanceTo(b)+b.distanceTo(c);
  if(!Number.isFinite(len)||len<.08*unit)throw Error('Arm chain too short');
  const mouth=mouthPoint(vrm,len),axes=avatarPlantAxes(vrm.scene,ver);if(!mouth||!axes.ok)throw Error('Head orientation unavailable');
  const palm=palmOffset(vrm,side,modelExtent),handQ=chain[2].getWorldQuaternion(Q()).normalize(),palmWorld=V(...palm).multiplyScalar(unit).applyQuaternion(handQ);
  const restGrip=rawBone(vrm,side+'Hand').getWorldPosition(V()).add(palmWorld);
  const upright=cupRotation(vrm,side),drink=cupRotation(vrm,side,28*Math.PI/180);
  const mouthGrip=mouth.point.clone().sub(cupContactVector(drink,mouth.forward,unit*scale));
  // Move elbows outward and a little down, not straight through the torso.
  const pole=axes.right.clone().multiplyScalar(side==='right'?1:-1).add(V(0,-.8,0)).addScaledVector(axes.forward,.18).normalize();
  const bodyKeys=[],propTrack=[];let clampedSamples=0,mouthDistance=null;
  const samples=[[0,0,false,0],[.12,0,true,0],[.62,.45,true,.15],[1.45,1,true,1],[2.12,1,true,1],[2.92,.45,true,.15],[3.55,0,true,0],[3.86,0,false,0],[4,0,false,0]];
  for(const [time,mix,visible,tip] of samples){
   const pose=clonePose(base);if(!visible&&(time===0||time===4))Object.assign(pose.bones,handGesturePose(side,'relaxed',available,.35));
   applyPose(pose);vrm.scene.updateMatrixWorld(true);
   const targetGrip=restGrip.clone().lerp(mouthGrip,mix),worldRotation=upright.clone().slerp(drink,tip).normalize();
   if(mix>0){
    const targetWrist=targetGrip.clone().sub(palmWorld);
    const r=solveTwoBoneIK({upper:chain[0],lower:chain[1],end:chain[2],target:targetWrist,poleDirection:pole,preserveEndOrientation:true});
    if(r.ok){for(let i=0;i<3;i++)pose.bones[names[i]]=canonical([r.upper,r.lower,r.end][i],ver);if(r.clamped)clampedSamples++;}
    else clampedSamples++;
    applyPose(pose);vrm.scene.updateMatrixWorld(true);
   }
   const prop=propAt(vrm,side,scale,palm,worldRotation,visible);
   if(mix===1&&mouthDistance===null){const t=cupWorldTransform(vrm,prop);if(t){mouthDistance=t.position.clone().add(cupContactVector(t.rotation,mouth.forward,t.scale)).distanceTo(mouth.point)/unit;}}
   bodyKeys.push({time,...clonePose(pose)});propTrack.push({time,prop});
  }
  return {duration:4,bodyKeys,propTrack,diagnostics:{clampedSamples,mouthDistance,approximate:true}};
 }finally{applyPose(restorePose);}
}
