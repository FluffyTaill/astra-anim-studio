// Optional export-time planted contact baking. Keys remain model-independent
// poses. The live preview is used only to inspect normalized joint transforms;
// no geometry, world positions, rig references, or locks enter exported keys.
import {Vector3,Quaternion} from 'three';
import {solveTwoBoneIK} from './pose-ik.mjs';
const finite=v=>v?.toArray?.().every(Number.isFinite);
const clone=p=>({...p,bones:Object.fromEntries(Object.entries(p.bones||{}).map(([k,v])=>[k,[...v]])),face:{...(p.face||{})},...(p.hipsOffset?{hipsOffset:[...p.hipsOffset]}:{})});
function sampleChain(chain){
 if(!chain?.upper?.isObject3D||!chain.lower?.isObject3D||!chain.end?.isObject3D)return null;
 chain.upper.updateWorldMatrix(true,true);
 const a=chain.upper.getWorldPosition(new Vector3()),b=chain.lower.getWorldPosition(new Vector3()),c=chain.end.getWorldPosition(new Vector3()),q=chain.end.getWorldQuaternion(new Quaternion());
 if(![a,b,c,q].every(finite))return null;
 const length=a.distanceTo(b)+b.distanceTo(c);if(!Number.isFinite(length)||length<1e-8)return null;
 const d=c.clone().sub(a);let pole=null;
 if(d.lengthSq()>1e-12){d.normalize();const v=b.clone().sub(a);v.addScaledVector(d,-v.dot(d));if(v.lengthSq()>length*length*1e-8)pole=v.normalize();}
 return {point:c,orientation:q.normalize(),pole,length};
}
const FEET=['leftFoot','rightFoot'];
function allocate(intervals,budget,samples){
 // Spread coverage fairly across contacts before granting additional detail.
 // Prefer longer intervals within each pass. Every original key is kept.
 const order=intervals.filter(x=>x.contacts.length).sort((a,b)=>(b.end-b.start)-(a.end-a.start));
 let left=budget;
 while(left>0){let changed=false;for(const x of order){if(x.count>=samples)continue;x.count++;left--;changed=true;if(!left)break;}if(!changed)break;}
}
function poleAt(a,b,t){
 if(a&&b){const q=a.clone().lerp(b,t);if(q.lengthSq()>1e-10)return q.normalize();return a.clone();}
 return a?.clone()||b?.clone()||null;
}
/**
 * Borrow normalized joints through callbacks (synchronous, no network). applyPose
 * refreshes world transforms, readPose returns canonical pose for export (including
 * VRM0 inverse sign conversion and hips). Only IK local quaternions are changed.
 * `interpolatePose` is the same pose-core interpolation used in preview.
 * `restorePose` is restored after sampling; absent it, readPose at entry is used.
 * Existing authored frames are never changed. Added samples (<=120 total keys)
 * approximate planted contacts only on intervals whose two authored feet are already
 * at the same location. Nonstationary feet remain artist-authored movement.
 */
export function bakePlantedContacts({keys,applyPose,getChains,readPose,interpolatePose,restorePose,solve=solveTwoBoneIK,maxFrames=120,subdivisions=12,tolerance=.015}={}){
 if(!Array.isArray(keys)||keys.length<2||keys.length>120||keys.some((k,i)=>!Number.isFinite(k?.time)||(i&&k.time<=keys[i-1].time)))throw new Error('Invalid planted contact key times');
 if(![applyPose,getChains,readPose,interpolatePose,solve].every(x=>typeof x==='function'))throw new Error('Missing planted contact callbacks');
 if(!Number.isSafeInteger(maxFrames)||maxFrames<keys.length||maxFrames>120||!Number.isInteger(subdivisions)||subdivisions<2||subdivisions>24||!Number.isFinite(tolerance)||tolerance<0||tolerance>.1)throw new Error('Invalid planted contact baking limits');
 const original=keys.map(clone),restore=clone(restorePose||readPose()),endpoints=[],intervals=[];
 const diagnostics={plantedSegments:0,plantedFeet:0,addedFrames:0,requestedFrames:0,budgetLimited:false,unreachableSamples:0,failedSamples:0,skippedPrecision:0,maxError:0,maxRelativeError:0,unavailableChains:0,opposedPoles:0,reasons:{}};
 const reason=why=>diagnostics.reasons[why]=(diagnostics.reasons[why]||0)+1;
 try{
  // Work on copies even if callbacks edit poses in place. Cache only normalized
  // transforms at the original key poses, not any model data.
  for(const key of original){applyPose(clone(key));const chains=getChains()||{},row={};for(const name of FEET){row[name]=sampleChain(chains[name]);if(!row[name])diagnostics.unavailableChains++;}endpoints.push(row);}
  for(let i=0;i<original.length-1;i++){
   const start=original[i].time,end=original[i+1].time,contacts=[];
   if(original[i].ease==="hold"){intervals.push({index:i,start,end,contacts,count:0});continue;}
   for(const name of FEET){
    const a=endpoints[i][name],b=endpoints[i+1][name];if(!a||!b)continue;
    const length=Math.min(a.length,b.length);if(a.point.distanceTo(b.point)>Math.max(1e-7,tolerance*length))continue;
    // A pole flip across an authored segment represents intentionally different
    // bend planes. Don't silently invent a knee inversion in between the keys.
    if(a.pole&&b.pole&&a.pole.dot(b.pole)<-.25){diagnostics.opposedPoles++;reason('opposed-poles');continue;}
    contacts.push({name,a,b,length});diagnostics.plantedFeet++;
   }
   if(contacts.length)diagnostics.plantedSegments++;
   intervals.push({index:i,start,end,contacts,count:0});
  }
  diagnostics.requestedFrames=original.length+diagnostics.plantedSegments*(subdivisions-1);
  allocate(intervals,maxFrames-original.length,subdivisions-1);diagnostics.budgetLimited=diagnostics.requestedFrames>maxFrames;
  const baked=[];
  for(const interval of intervals){
   baked.push(clone(original[interval.index]));
   const {start,end,count,contacts}=interval;
   for(let j=1;j<=count;j++){
    const u=j/(count+1),time=start+(end-start)*u,rounded=Math.fround(time),previous=Math.fround(baked.at(-1).time);
    if(rounded<=previous||rounded>=Math.fround(end)){diagnostics.skippedPrecision++;continue;}
    const base=clone(interpolatePose(original.map(clone),time));applyPose(clone(base));
    for(const contact of contacts){
     const chain=getChains()?.[contact.name];if(!chain){diagnostics.failedSamples++;reason('missing-chain');continue;}
     const target=contact.a.point.clone().lerp(contact.b.point,u),pole=poleAt(contact.a.pole,contact.b.pole,u);
     const result=solve({...chain,target,poleDirection:pole,preserveEndOrientation:true});
     if(!result?.ok){diagnostics.failedSamples++;reason(result?.reason||'solver-failed');continue;}
     chain.upper.quaternion.fromArray(result.upper);chain.lower.quaternion.fromArray(result.lower);chain.end.quaternion.fromArray(result.end);chain.upper.updateWorldMatrix(true,true);
     // Keep the authored world foot orientation as well. If the user rotated
     // the foot across the segment, use the shortest world interpolation; when
     // endpoint orientations match this preserves the planted foot's sole.
     const orientation=contact.a.orientation.clone().slerp(contact.b.orientation,u);
     const parent=chain.end.parent?.getWorldQuaternion(new Quaternion())||new Quaternion();
     chain.end.quaternion.copy(parent.invert().multiply(orientation).normalize());chain.end.updateWorldMatrix(true,true);
     const residual=chain.end.getWorldPosition(new Vector3()).distanceTo(target);
     if(Number.isFinite(residual)){diagnostics.maxError=Math.max(diagnostics.maxError,residual);diagnostics.maxRelativeError=Math.max(diagnostics.maxRelativeError,residual/contact.length);}
     if(result.clamped||!result.reached){diagnostics.unreachableSamples++;reason('unreachable');}
    }
    const sampled=clone(readPose());
    // Preserve any unsupported/hidden bones that were absent from this model.
    const finalPose={...base,...sampled,bones:{...base.bones,...sampled.bones},face:{...base.face,...sampled.face},time};
    baked.push(clone(finalPose));diagnostics.addedFrames++;
   }
  }
  baked.push(clone(original.at(-1)));
  return {keys:baked,diagnostics};
 }finally{applyPose(clone(restore));}
}
