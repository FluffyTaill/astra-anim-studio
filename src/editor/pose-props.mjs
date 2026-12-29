// Independent editable-project-only cup lane. No runtime/Astra/VRMA mesh or
// attachment data is serialized to a standard VRMA. All offsets are normalized
// humanoid hand-local metres, and rotations are normalized XYZW quaternions.
import {slerp} from './pose-core.mjs';
export const PROP_LIMITS=Object.freeze({maxKeys:120,maxPosition:.5,minScale:.1,maxScale:3,maxDuration:60});
const hands=['leftHand','rightHand'];
const bad=what=>{throw Error('Invalid cup prop '+what);};
function fields(value,names,what){
 if(!value||typeof value!=='object'||Array.isArray(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value)))bad(what);
 const keys=Object.keys(value);if(keys.length!==names.length||keys.some(k=>!names.includes(k))||names.some(k=>!Object.hasOwn(value,k)))bad(what+' fields');
 return value;
}
function number(n,min,max,what){if(typeof n!=='number'||!Number.isFinite(n)||n<min||n>max)bad(what);return n;}
function vector(v,len,min,max,what){if(!Array.isArray(v)||v.length!==len)bad(what);return Array.from(v,n=>number(n,min,max,what));}
const durationCheck=d=>number(d,0,PROP_LIMITS.maxDuration,'duration');
export function defaultProp(){return {id:'cup',hand:'rightHand',visible:false,position:[0,0,0],rotation:[0,0,0,1],scale:1};}
export function validateProp(value){
 const p=fields(value,['id','hand','visible','position','rotation','scale'],'state');
 if(p.id!=='cup'||!hands.includes(p.hand)||typeof p.visible!=='boolean')bad('state');
 const pos=vector(p.position,3,-PROP_LIMITS.maxPosition,PROP_LIMITS.maxPosition,'position'),rot=vector(p.rotation,4,-1.001,1.001,'rotation');
 if(Math.abs(Math.hypot(...rot)-1)>.001)bad('rotation quaternion');
 return {id:'cup',hand:p.hand,visible:p.visible,position:pos,rotation:rot,scale:number(p.scale,PROP_LIMITS.minScale,PROP_LIMITS.maxScale,'scale')};
}
export function validatePropTrack(track,duration=PROP_LIMITS.maxDuration){
 durationCheck(duration);if(!Array.isArray(track)||track.length>PROP_LIMITS.maxKeys)bad('key count');
 let prev=-1;return Array.from(track,raw=>{const k=fields(raw,['time','prop'],'key'),time=number(k.time,0,duration,'key time'),f=Math.fround(time);
  if(f<=prev)bad('strict key times or time precision collision');prev=f;return {time,prop:validateProp(k.prop)};});
}
export const clonePropTrack=track=>validatePropTrack(track);
export function samplePropTrack(track,time){
 const keys=validatePropTrack(track);number(time,0,PROP_LIMITS.maxDuration,'sample time');
 if(!keys.length||time<keys[0].time)return defaultProp();
 let left=keys[0];for(let i=1;i<keys.length;i++){
  const right=keys[i];if(time>=right.time){left=right;continue;}
  // Changes of attachment or visibility are discrete. Never teleport the
  // cup between hands or interpolate a hidden transform into another hand.
  const a=left.prop,b=right.prop;if(!a.visible||!b.visible||a.hand!==b.hand)return validateProp(a);
  const u=(time-left.time)/(right.time-left.time),lerp=(x,y)=>x+(y-x)*u;
  return {...a,position:a.position.map((v,j)=>lerp(v,b.position[j])),rotation:slerp(a.rotation,b.rotation,u),scale:lerp(a.scale,b.scale)};
 }
 return validateProp(left.prop);
}
export function recordPropKey(track,time,prop,duration){
 const out=validatePropTrack(track,duration);number(time,0,duration,'key time');const state=validateProp(prop);
 const index=out.findIndex(k=>k.time===time);if(index>=0)out[index]={time,prop:state};else out.push({time,prop:state});
 out.sort((a,b)=>a.time-b.time);return validatePropTrack(out,duration);
}
export function deletePropKey(track,time){
 number(time,0,PROP_LIMITS.maxDuration,'key time');return validatePropTrack(track).filter(k=>k.time!==time);
}
export function rescalePropTrack(track,oldDuration,newDuration){
 number(oldDuration,.0001,PROP_LIMITS.maxDuration,'old duration');durationCheck(newDuration);
 if(newDuration<=0)bad('duration');const keys=validatePropTrack(track,oldDuration),ratio=newDuration/oldDuration;
 // Exact endpoint avoids floating overshoot. Collision rejects the whole
 // operation so the editor can keep the previous duration unchanged.
 return validatePropTrack(keys.map(k=>({...k,time:k.time===oldDuration?newDuration:k.time*ratio})),newDuration);
}
