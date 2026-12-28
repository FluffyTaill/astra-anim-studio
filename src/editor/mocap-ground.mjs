// Target-model support correction for local motion capture. PoseWorldLandmarks
// have no world trajectory or measured floor; only source contact candidates
// may authorize a bounded vertical correction on a known humanoid rig.
// Restore the editor's pose before returning. No model geometry is modified.
import {Vector3,Quaternion} from 'three';
import {cloneKey} from './pose-core.mjs';
import {avatarPlantAxes,solvePlantSample} from './pose-plant.mjs';
const names=['left','right'],pos=n=>n.getWorldPosition(new Vector3());
const finite=v=>v?.toArray().every(Number.isFinite),clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const canonical=(q,version)=>String(version)==='0'?[-q[0],q[1],-q[2],q[3]]:q.slice();
function currentPole(a,b,c){const axis=c.clone().sub(a);if(axis.lengthSq()<1e-10)return null;axis.normalize();const p=b.clone().sub(a);p.addScaledVector(axis,-p.dot(axis));return p.lengthSq()>1e-8?p.normalize():null;}
export function alignCapturedSupport({keys,support,applyPose,neutral,restorePose,hip,getLeg,hipHeight,scene,metaVersion,mode='video',maxCorrection=.3}={}){
 const original=Array.isArray(keys)?keys.map(cloneKey):[],diag={targetGroundAdjusted:0,targetGroundIkAdjusted:0,targetGroundSkipped:0,targetGroundUntrusted:0,targetGroundMaxOffset:0};
 const fail=reason=>({keys:original,diagnostics:{...diag,targetGroundSkipped:original.length,targetGroundReason:reason}});
 if(!original.length||!Array.isArray(support)||support.length!==original.length)return fail('no-support-data');
 if(!support.some(s=>s?.left===true||s?.right===true))return {keys:original,diagnostics:{...diag,targetGroundUntrusted:original.length}};
 if(typeof applyPose!=='function'||typeof getLeg!=='function'||!hip?.parent?.isObject3D||!neutral||!restorePose||!Number.isFinite(hipHeight)||hipHeight<=1e-5)return fail('model-not-compatible');
 if(!original.every((k,i)=>Number.isFinite(k.time)&&Math.abs(k.time-Number(support[i]?.time))<1e-5&&(i===0||k.time>original[i-1].time)))return fail('invalid-support-time');
 if(!Number.isFinite(maxCorrection)||maxCorrection<=0||maxCorrection>.4)return fail('invalid-support-limit');
 let output=original.map(cloneKey);
 try{
  // Rest ankle levels are per-model, not assumed zero or measured from a
  // skirt/mesh bounding box. Keep left/right offsets for asymmetric rigs.
  applyPose(neutral);scene.updateMatrixWorld(true);
  const legs=Object.fromEntries(names.map(side=>[side,getLeg(side)]).filter(([,c])=>Array.isArray(c)&&c.length===3&&c.every(n=>n?.isObject3D)));
  const base=Object.fromEntries(Object.entries(legs).map(([s,c])=>[s,pos(c[2]).y]));
  const origin=hip.parent.localToWorld(new Vector3()),axis=hip.parent.localToWorld(new Vector3(0,hipHeight,0)).sub(origin),unitY=axis.y;
  // A tilted/nonuniform root is not a suitable reference for vertical-only
  // adjustment; refuse rather than displacing it sideways.
  if(!finite(axis)||unitY<=1e-5||Math.hypot(axis.x,axis.z)>unitY*.025||!Object.keys(base).length||!Object.values(base).every(Number.isFinite))return fail('model-floor-unknown');
  const axes=avatarPlantAxes(scene,metaVersion),restHipQ=hip.getWorldQuaternion(new Quaternion());
  let previous=0;
  for(let i=0;i<output.length;i++){
   const k=output[i],evidence=support[i],active=names.filter(s=>evidence?.[s]===true&&legs[s]),dt=i?Math.max(.001,k.time-output[i-1].time):0;
   applyPose(k);scene.updateMatrixWorld(true);
   const wanted=active.map(s=>(base[s]-pos(legs[s][2]).y)/unitY);
   // Max rather than average: never choose a correction that deliberately
   // puts the lower confident support ankle through its calibrated floor.
   let requested=wanted.length?Math.max(...wanted):0;
   const sourceY=k.hipsOffset?.[1]||0;
   const reliable=active.length&&wanted.every(Number.isFinite)&&Math.abs(requested)<=maxCorrection&&sourceY+requested>=-.95&&sourceY+requested<=1;
   if(!active.length)diag.targetGroundUntrusted++;
   else if(!reliable)diag.targetGroundSkipped++;
   if(!reliable)requested=0;
   // For still poses use exactly the same correction at both endpoints.
   // In moving input guard changes at contact boundaries; do not jump when
   // a foot is occluded or when the source has uncertain support.
   let correction=i&&mode!=='photo'?previous+clamp(requested-previous,-dt*1.1,dt*1.1):requested;
   correction=clamp(correction,Math.max(-maxCorrection,-.95-sourceY),Math.min(maxCorrection,1-sourceY));
   previous=correction;
   if(Math.abs(correction)>1e-5){
    k.hipsOffset=(k.hipsOffset||[0,0,0]).slice();k.hipsOffset[1]=sourceY+correction;diag.targetGroundAdjusted++;diag.targetGroundMaxOffset=Math.max(diag.targetGroundMaxOffset,Math.abs(correction));
    applyPose(k);scene.updateMatrixWorld(true);
   }
   if(!reliable||!axes.ok)continue;
   // Small residual differences between two confidently supported ankles
   // can be corrected by the existing anatomically constrained two-bone IK.
   // Never move X/Z, choose only candidates close to their calibrated floor,
   // keep ankle world orientation, and reject unreachable/reversed knees.
   const delta=hip.getWorldQuaternion(new Quaternion()).multiply(restHipQ.clone().invert()).normalize();
   const forward=axes.forward.clone().applyQuaternion(delta),right=axes.right.clone().applyQuaternion(delta);
   for(const s of active){
    const [upper,lower,end]=legs[s],a=pos(upper),b=pos(lower),c=pos(end),gap=base[s]-c.y;
    if(![a,b,c].every(finite)||Math.abs(gap)<unitY*.003)continue;
    if(Math.abs(gap)>unitY*.10){diag.targetGroundSkipped++;continue;}
    const target=c.clone();target.y=base[s];
    const solved=solvePlantSample({upper,lower,end,target,poleDirection:currentPole(a,b,c),forward,right,maxFlex:145});
    if(!solved.ok||solved.clamped||![solved.upper,solved.lower,solved.end].every(v=>Array.isArray(v)&&v.length===4&&v.every(Number.isFinite))){diag.targetGroundSkipped++;continue;}
    const channels=[s+'UpperLeg',s+'LowerLeg',s+'Foot'],old=channels.map(n=>k.bones[n].slice());
    for(let n=0;n<3;n++)k.bones[channels[n]]=canonical([solved.upper,solved.lower,solved.end][n],metaVersion);
    applyPose(k);scene.updateMatrixWorld(true);
    if(pos(end).distanceTo(target)>unitY*.006){channels.forEach((n,j)=>k.bones[n]=old[j]);applyPose(k);scene.updateMatrixWorld(true);diag.targetGroundSkipped++;}
    else diag.targetGroundIkAdjusted++;
   }
  }
  return {keys:output,diagnostics:diag};
 }catch{return fail('model-ground-correction-failed');}
 finally{try{applyPose(restorePose);}catch{}}
}
