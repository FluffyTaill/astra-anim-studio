// Independent normalized humanoid channels; the editor never stores mesh or rig data.
// Old complete-pose keys migrate losslessly into one curve per bone/expression/hips.
import {IDENTITY,FACE_KEYS,slerp,keyEase} from './pose-core.mjs';
import {validExpressionName,MAX_EXPRESSIONS,expressionChannelCount} from '../expression-names.mjs';
export const TRACK_GROUPS=['body','leftArm','rightArm','leftLeg','rightLeg','face'];
export const MAX_TRACK_TIMES=120;
const own=(x,k)=>Object.hasOwn(x,k),cloneValue=v=>Array.isArray(v)?v.slice():v;
const fail=message=>{throw new Error(message);};
const f32=Math.fround;
const close=(a,b)=>f32(a)===f32(b);
const validTime=(t,d)=>typeof t==='number'&&Number.isFinite(t)&&t>=0&&t<=d;
const easeProps=k=>({...((k?.ease)?{ease:keyEase(k)}:{}),...(k?.easeRange&&keyEase(k)==='smooth'?{easeRange:k.easeRange.slice()}:{})});
const cloneEntry=k=>({time:k.time,value:cloneValue(k.value),...easeProps(k)});
export function cloneTracks(tracks){return Object.fromEntries(Object.entries(tracks).map(([c,ks])=>[c,ks.map(cloneEntry)]));}

export function trackGroup(channel){
 if(channel==='hips')return 'body';
 if(channel.startsWith('face:'))return validExpressionName(channel.slice(5))?'face':null;
 if(!channel.startsWith('bone:'))return null;
 const n=channel.slice(5);
 if(/^left(?:Shoulder|UpperArm|LowerArm|Hand|Thumb|Index|Middle|Ring|Little)/.test(n))return 'leftArm';
 if(/^right(?:Shoulder|UpperArm|LowerArm|Hand|Thumb|Index|Middle|Ring|Little)/.test(n))return 'rightArm';
 if(/^left(?:UpperLeg|LowerLeg|Foot|Toes)/.test(n))return 'leftLeg';
 if(/^right(?:UpperLeg|LowerLeg|Foot|Toes)/.test(n))return 'rightLeg';
 return 'body';
}
export function channelsForPose(pose){
 const faces=Object.keys(pose.face||{});
 if(expressionChannelCount(faces)>MAX_EXPRESSIONS||faces.some(n=>!validExpressionName(n)))fail('Invalid expression channels');
 return [...Object.keys(pose.bones||{}).map(n=>'bone:'+n),...faces.map(n=>'face:'+n),...(pose.hipsOffset?['hips']:[])];
}
// Missing face values are neutral, not a reason to ignore the change.
// Keep exact custom names across partial records, preview and project reload.
export function changedChannels(a,b){
 const channels=[...new Set([...channelsForPose(a),...channelsForPose(b)])];
 return channels.filter(c=>{
  const x=channelValue(a,c),y=channelValue(b,c);
  if(Array.isArray(y)){if(!Array.isArray(x))return true;const d=c.startsWith('bone:')?1-Math.abs(x.reduce((v,n,i)=>v+n*y[i],0)):Math.hypot(...x.map((v,i)=>v-y[i]));return d>1e-7;}
  return Math.abs(x-y)>1e-7;
 });
}
const defaultValue=c=>c==='hips'?[0,0,0]:c.startsWith('face:')?0:IDENTITY.slice();
function channelValue(p,c){
 return cloneValue(c==='hips'?p.hipsOffset??defaultValue(c):c.startsWith('face:')?p.face?.[c.slice(5)]??0:p.bones?.[c.slice(5)]??IDENTITY);
}
function assign(p,c,v){
 if(c==='hips')p.hipsOffset=cloneValue(v);
 else if(c.startsWith('face:'))p.face[c.slice(5)]=v;
 else p.bones[c.slice(5)]=cloneValue(v);
}
export function trackTimes(tracks){return [...new Set(Object.values(tracks).flatMap(ks=>ks.map(k=>k.time)))].sort((a,b)=>a-b);}
export function trackDuration(tracks){return trackTimes(tracks).at(-1)||0;}
function fromTimes(tracks,d=trackDuration(tracks)){
 const values=Object.values(tracks),faces=Object.keys(tracks).filter(c=>c.startsWith('face:'));
 if(expressionChannelCount(faces.map(c=>c.slice(5)))>MAX_EXPRESSIONS||faces.some(c=>!validExpressionName(c.slice(5))))fail('Invalid expression channels');
 for(const c of faces)for(const k of tracks[c])if(typeof k.value!=='number'||!Number.isFinite(k.value)||k.value<0||k.value>1||k.easeRange&&(!Array.isArray(k.easeRange)||k.easeRange.length!==2||k.easeRange.some(v=>!Number.isFinite(v)||v<0||v>1)||k.easeRange[1]<=k.easeRange[0]||keyEase(k)!=='smooth'))fail('Invalid expression track value or easing');
 if(!values.length||!Number.isFinite(d)||d<=0)fail('Invalid timeline');
 for(const ks of values){
  if(ks.length<2||ks.length>MAX_TRACK_TIMES||ks[0].time!==0||ks.at(-1).time!==d||ks.some((k,i)=>!validTime(k.time,d)||(i&&f32(k.time)<=f32(ks[i-1].time))))fail('Track keys collide or extend beyond duration');
 }
 const times=trackTimes(tracks);
 if(times.length>MAX_TRACK_TIMES||times.some((t,i)=>i&&f32(t)<=f32(times[i-1])))fail('Timeline exceeds 120 distinct authored times or keys collide');
 return tracks;
}
export function tracksFromKeys(keys,duration=keys.at(-1)?.time){
 if(!Array.isArray(keys)||!keys.length||!Number.isFinite(duration)||duration<=0)fail('Invalid prior keys');
 const channels=[...new Set(keys.flatMap(channelsForPose))];
 // Ensure hips offset and standard face values remain available in old projects.
 if(!channels.includes('hips'))channels.push('hips');
 for(const k of FACE_KEYS)if(!channels.includes('face:'+k))channels.push('face:'+k);
 const result={};
 for(const c of channels){
  const entries=keys.map(k=>({time:k.time,value:channelValue(k,c),...(k.ease?{ease:keyEase(k)}:{})}));
  if(entries[0].time>0)entries.unshift({...cloneEntry(entries[0]),time:0});
  if(entries.at(-1).time<duration)entries.push({...cloneEntry(entries.at(-1)),time:duration});
  result[c]=entries;
 }
 return fromTimes(result,duration);
}
function lerpValue(c,a,b,u){
 if(c==='hips')return a.map((v,i)=>v+(b[i]-v)*u);
 if(c.startsWith('face:'))return a+(b-a)*u;
 return slerp(a,b,u);
}
function segment(ks,t){
 if(t<ks[0].time)return [ks[0],ks[0]];
 if(t>=ks.at(-1).time)return [ks.at(-1),ks.at(-1)];
 // first strictly after t, so exact key samples use their own value.
 const i=ks.findIndex(k=>k.time>t);return [ks[i-1],ks[i]];
}
const smooth=u=>u*u*(3-2*u);
function sample(c,ks,t){
 const [a,b]=segment(ks,t);
 if(a===b||t===a.time)return cloneValue(a.value);
 const u=(t-a.time)/(b.time-a.time),mode=keyEase(a);
 let e=mode==='hold'?0:mode==='smooth'?smooth(u):u;
 if(mode==='smooth'&&a.easeRange){const [from,to]=a.easeRange,lo=smooth(from),hi=smooth(to);if(hi-lo>1e-12)e=(smooth(from+(to-from)*u)-lo)/(hi-lo);else e=u;}
 return lerpValue(c,a.value,b.value,e);
}
export function interpolateTracks(tracks,time){
 const pose={bones:{},face:{},hipsOffset:[0,0,0]};
 for(const [c,ks] of Object.entries(tracks))assign(pose,c,sample(c,ks,time));
 return pose;
}
export function trackRefs(tracks,group,time){
 return Object.entries(tracks).flatMap(([channel,ks])=>group!=='all'&&trackGroup(channel)!==group?[]:ks.filter(k=>close(k.time,time)).map(k=>({channel,time:k.time})));
}
export function trackRows(tracks){
 return TRACK_GROUPS.map(group=>{
  const times=[...new Set(Object.entries(tracks).filter(([c])=>trackGroup(c)===group).flatMap(([,ks])=>ks.map(k=>k.time)))].sort((a,b)=>a-b);
  return {group,keys:times.map(time=>{
   const refs=trackRefs(tracks,group,time),eases=[...new Set(refs.map(r=>keyEase(tracks[r.channel].find(k=>close(k.time,r.time)))))];
   return {time,refs,ease:eases.length===1?eases[0]:'mixed'};
  })};
 });
}
export function fullKeysFromTracks(tracks,{contact=false}={}){
 const times=trackTimes(tracks);
 return times.map((time,i)=>{
  const mode=[];
  for(const [c,ks] of Object.entries(tracks)){
   const [a,b]=segment(ks,time);
   if(a!==b){
    mode.push(a.easeRange?'mixed':keyEase(a));
    // Contact bake should not bridge any lower-body intentional hold; this
    // annotation is only for contact detection, not the actual track curves.
    if(contact&&['body','leftLeg','rightLeg'].includes(trackGroup(c))&&keyEase(a)==='hold')return {time,...interpolateTracks(tracks,time),ease:'hold'};
   }
  }
  return {time,...interpolateTracks(tracks,time),...(i<times.length-1&&mode.length&&mode.every(m=>m===mode[0])&&mode[0]!=='linear'&&mode[0]!=='mixed'?{ease:mode[0]}:{})};
 });
}
export function recordTracks(tracks,time,pose,channels=null){
 const d=trackDuration(tracks),t=trackTimes(tracks).find(v=>close(v,time))??time;
 if(!validTime(time,d))fail('Key time outside duration');
 const next=cloneTracks(tracks),poseChannels=channelsForPose(pose),list=[...new Set(channels||poseChannels)];
 if(!list.length)fail('Select at least one channel');
 for(const c of list){
  if(!poseChannels.includes(c)&&!own(tracks,c))fail('Pose does not contain selected channel');
  const ks=next[c]||[{time:0,value:defaultValue(c)},{time:d,value:defaultValue(c)}];
  const i=ks.findIndex(k=>close(k.time,t)),k={time:t,value:channelValue(pose,c),...(i>=0?easeProps(ks[i]):{})};
  // Keep the exact existing time when replacing, including imported sub-frame times.
  if(i>=0){k.time=ks[i].time;ks[i]=k;}else ks.push(k);
  next[c]=ks.sort((a,b)=>a.time-b.time);
 }
 return fromTimes(next,d);
}
function resolveRefs(tracks,refs){
 if(!Array.isArray(refs)||!refs.length)fail('Select at least one key');
 const out=[],seen=new Set();
 for(const r of refs){
  const ks=tracks[r?.channel],k=Array.isArray(ks)?ks.find(k=>close(k.time,r.time)):null;
  if(!k)fail('Selection is no longer available');
  const id=r.channel+'@'+k.time;
  if(!seen.has(id)){seen.add(id);out.push({channel:r.channel,time:k.time,key:k});}
 }
 return out;
}
export function setTrackEase(tracks,refs,ease){
 if(!['linear','smooth','hold'].includes(ease))fail('Invalid easing');
 const d=trackDuration(tracks),next=cloneTracks(tracks);
 for(const r of resolveRefs(tracks,refs)){
  if(r.time===d)continue;const k=next[r.channel].find(k=>k.time===r.time);delete k.easeRange;if(ease==='linear')delete k.ease;else k.ease=ease;
 }
 return next;
}
export function deleteTrackRefs(tracks,refs){
 const d=trackDuration(tracks),next=cloneTracks(tracks),rs=resolveRefs(tracks,refs);
 if(rs.some(r=>r.time===0||r.time===d))fail('Start and end keys are fixed');
 for(const r of rs)next[r.channel]=next[r.channel].filter(k=>k.time!==r.time);
 return fromTimes(next,d);
}
export function moveTrackRefs(tracks,refs,{delta=0,scale=1,pivot=null,snap=0}={}){
 const d=trackDuration(tracks),next=cloneTracks(tracks),rs=resolveRefs(tracks,refs);
 if(!Number.isFinite(delta)||!Number.isFinite(scale)||scale<=0||!Number.isFinite(snap)||snap<0)fail('Invalid key transform');
 const p=pivot===null?Math.min(...rs.map(r=>r.time)):pivot;
 if(!Number.isFinite(p))fail('Invalid key transform pivot');
 const selected=new Set(rs.map(r=>r.channel+'@'+r.time));
 // Move the selection as one transaction, allowing crossings but never overwriting.
 for(const c of new Set(rs.map(r=>r.channel)))next[c]=next[c].filter(k=>!selected.has(c+'@'+k.time));
 const result=[],canonical=new Map(trackTimes(next).map(t=>[f32(t),t]));
 for(const r of rs){
  const raw=p+(r.time-p)*scale+delta;
  let t=snap>0?Math.round(raw/snap)*snap:raw;
  // Preserve sub-frame import precision unless snapping explicitly requested.
  if(snap>0)t=Math.round(t*1e6)/1e6;
  if(!validTime(t,d))fail('Selection would leave animation');
  if((r.time===0||r.time===d)&&!close(t,r.time))fail('Start and end keys are fixed');
  if(close(t,r.time))t=r.time;
  // Shared glTF FLOAT times across different channels are deliberately aligned.
  t=canonical.get(f32(t))??t;canonical.set(f32(t),t);
  if(next[r.channel].some(k=>close(k.time,t)))fail('Key collision: choose another time or scale');
  next[r.channel].push({...cloneEntry(r.key),time:t});result.push({channel:r.channel,time:t});
 }
 for(const ks of Object.values(next))ks.sort((a,b)=>a.time-b.time);
 return {tracks:fromTimes(next,d),refs:result};
}
export function copyTrackRefs(tracks,refs){
 const rs=resolveRefs(tracks,refs),start=Math.min(...rs.map(r=>r.time)),end=Math.max(...rs.map(r=>r.time));
 return {start,duration:end-start,keys:rs.map(r=>({channel:r.channel,offset:r.time-start,value:cloneValue(r.key.value),...easeProps(r.key)}))};
}
export function pasteTrackRefs(tracks,clipboard,targetTime){
 const d=trackDuration(tracks),next=cloneTracks(tracks),refs=[],canonical=new Map(trackTimes(next).map(t=>[f32(t),t]));
 if(!Array.isArray(clipboard?.keys)||!clipboard.keys.length||!validTime(targetTime,d))fail('Invalid copied keys or target');
 for(const k of clipboard.keys){
  const c=k.channel,raw=targetTime+k.offset,t=canonical.get(f32(raw))??raw;
  if(!own(next,c)||!validTime(t,d)||!Number.isFinite(k.offset)||k.offset<0)fail('Pasted keys outside timeline');
  if(next[c].some(v=>close(v.time,t)))fail('Paste collision: choose an empty time');
  next[c].push({time:t,value:cloneValue(k.value),...easeProps(k)});
  refs.push({channel:c,time:t});canonical.set(f32(t),t);
 }
 for(const ks of Object.values(next))ks.sort((a,b)=>a.time-b.time);
 return {tracks:fromTimes(next,d),refs};
}
export function rescaleTracks(tracks,oldDuration,newDuration){
 if(!Number.isFinite(oldDuration)||oldDuration<=0||!Number.isFinite(newDuration)||newDuration<=0)fail('Invalid duration');
 const next=cloneTracks(tracks);
 for(const ks of Object.values(next))for(const k of ks)k.time=k.time===oldDuration?newDuration:k.time/oldDuration*newDuration;
 return fromTimes(next,newDuration);
}
const lastFloatBefore=x=>{const f=new Float32Array(1);f[0]=x;const i=new Uint32Array(f.buffer);if(i[0]>0)i[0]--;return f[0];};
const nextFloatAfter=x=>{const f=new Float32Array(1);f[0]=x;const i=new Uint32Array(f.buffer);i[0]++;return f[0];};
/**
 * Overlay named expressions on an existing body project, with explicit fades.
 * Preserve all unrelated channels verbatim. Existing values outside the
 * selected interval remain the same even if a boundary splits a smooth curve:
 * normalized easeRange records that partial segment's original smooth shape.
 * Never mutate the source tracks or overwrite a conflicting timestamp.
 */
export function overlayFaceTracks(tracks,{weights,start,duration,fade=0}={},projectDuration=trackDuration(tracks)){
 const d=trackDuration(tracks),endRaw=start+duration,end=close(endRaw,d)?d:endRaw;
 if(!Number.isFinite(projectDuration)||projectDuration!==d||!validTime(start,d)||!Number.isFinite(duration)||duration<=0||!validTime(end,d)||
  !Number.isFinite(fade)||fade<0||fade>duration/2)fail('Invalid expression overlay interval or fade');
 if(!weights||typeof weights!=='object'||Array.isArray(weights)||![Object.prototype,null].includes(Object.getPrototypeOf(weights)))fail('Invalid expression overlay');
 const entries=Object.entries(weights);
 if(!entries.length||expressionChannelCount(entries.map(([n])=>n))>MAX_EXPRESSIONS||entries.some(([n,v])=>!validExpressionName(n)||typeof v!=='number'||!Number.isFinite(v)||v<0||v>1))fail('Invalid expression overlay weights');
 const canonical=new Map(trackTimes(tracks).map(t=>[f32(t),t]));
 function align(t){const old=canonical.get(f32(t));if(old!==undefined)return old;canonical.set(f32(t),t);return t;}
 const a=align(start),b=align(end);
 if(f32(a)>=f32(b))fail('Expression overlay interval is too short');
 // Zero fade is an effectively instantaneous transition over one representable
 // float inside the interval; exact boundary values remain the old expression.
 const p=align(fade===0?nextFloatAfter(a):start+fade),q=align(fade===0?lastFloatBefore(b):start+duration-fade);
 if(f32(a)>=f32(p)||f32(p)>f32(q)||f32(q)>=f32(b))fail('Expression overlay fade precision collision');
 const next=cloneTracks(tracks);
 function sliceProps(k,from,to){
  if(keyEase(k)!=='smooth')return easeProps(k);
  const [lo,hi]=k.easeRange||[0,1];
  return {ease:'smooth',easeRange:[lo+(hi-lo)*from,lo+(hi-lo)*to]};
 }
 for(const [name,weight] of entries){
  const c='face:'+name,original=tracks[c]||[{time:0,value:0},{time:d,value:0}];
  const before=original.filter(k=>k.time<a).map(cloneEntry),after=original.filter(k=>k.time>b).map(cloneEntry);
  const aValue=sample(c,original,a),bValue=sample(c,original,b);
  const [sa,sb]=segment(original,a),[ea,eb]=segment(original,b);
  if(before.length&&sa!==sb&&sa.time<a){
   // Cut an existing outgoing curve at the old exact value. This preserves
   // the phase of a smooth easing before the overlay begins.
   Object.assign(before.at(-1),sliceProps(sa,0,(a-sa.time)/(sb.time-sa.time)));
  }
  let endProps={};
  if(ea===eb||ea.time===b)endProps=easeProps(ea);
  else endProps=sliceProps(ea,(b-ea.time)/(eb.time-ea.time),1);
  next[c]=[...before,{time:a,value:aValue},{time:p,value:weight},...(f32(p)===f32(q)?[]:[{time:q,value:weight}]),{time:b,value:bValue,...endProps},...after];
 }
 return fromTimes(next,d);
}
function equivalent(c,a,b){
 if(Array.isArray(a))return c==='hips'?a.every((v,i)=>Math.abs(v-b[i])<1e-8):Math.abs(a.reduce((sum,v,i)=>sum+v*b[i],0))>1-1e-8;
 return Math.abs(a-b)<1e-8;
}
/** Export complete poses on one strictly increasing FLOAT time axis. Preserve
 * every authored time, sample per-channel holds/smooth curves globally, and
 * prefer optional planted-foot sample times before extra easing detail.
 * The preview plays this identical compiled result; warnings disclose budgets. */
export function compileTracks(tracks,contactSamples=[],maxFrames=120,subdivisions=12){
 const authored=trackTimes(tracks),d=authored.at(-1),warnings=[];
 fromTimes(tracks,d);
 if(!Number.isInteger(maxFrames)||maxFrames<authored.length||maxFrames>120||!Number.isInteger(subdivisions)||subdivisions<2||subdivisions>24)fail('Invalid export sample budget');
 const keep=new Map(authored.map(t=>[f32(t),t]));
 function candidatesAdd(set,t){
  const ft=f32(t);if(t>0&&t<d&&!keep.has(ft))set.set(ft,t);
 }
 const holds=new Map(),smooth=new Map();
 for(const [c,ks] of Object.entries(tracks))for(let i=0;i<ks.length-1;i++){
  const a=ks[i],b=ks[i+1];if(equivalent(c,a.value,b.value))continue;
  if(keyEase(a)==='hold'){
   const t=lastFloatBefore(b.time);if(t>f32(a.time))candidatesAdd(holds,t);else warnings.push('hold-precision');
  }else if(keyEase(a)==='smooth'){
   // Samples of the actual per-channel curve, not a second easing applied to
   // already-combined keys. Whole body synchronous curves deduplicate naturally.
   for(let j=1;j<subdivisions;j++)candidatesAdd(smooth,a.time+(b.time-a.time)*j/subdivisions);
  }
 }
 function distribute(set,label){
  const remaining=maxFrames-keep.size,list=[...set].filter(([ft])=>!keep.has(ft)).sort((a,b)=>a[0]-b[0]);
  if(list.length>remaining)warnings.push(label);
  if(remaining<=0||!list.length)return;
  // Evenly distributed subsamples keep all stretches of a long animation represented.
  if(list.length<=remaining)for(const [ft,t] of list)keep.set(ft,t);
  else for(let j=0;j<remaining;j++){const [ft,t]=list[Math.min(list.length-1,Math.floor((j+.5)*list.length/remaining))];keep.set(ft,t);}
 }
 distribute(holds,'hold-budget');
 const contacts=new Map();
 for(const k of contactSamples||[])if(k&&validTime(k.time,d))candidatesAdd(contacts,k.time);
 distribute(contacts,'contact-budget');distribute(smooth,'sample-budget');
 const times=[...keep.values()].sort((a,b)=>a-b);
 // Only overlay leg channels that the contact solver actually changed, and
 // only between the surrounding authored poses. Do not copy any arm/face/body
 // interpolation from the contact bake's readback of a particular model.
 const patches=new Map(),legChannels=Object.keys(tracks).filter(c=>['leftLeg','rightLeg'].includes(trackGroup(c))&&c.startsWith('bone:'));
 const contactMap=new Map((contactSamples||[]).filter(k=>k&&validTime(k.time,d)).map(k=>[f32(k.time),k]));
 for(let i=0;i<authored.length-1;i++){
  const a=authored[i],b=authored[i+1],inside=times.filter(t=>t>a&&t<b&&contactMap.has(f32(t)));
  if(!inside.length)continue;
  for(const c of legChannels){
   const series=[{time:a,value:sample(c,tracks[c],a)},...inside.map(t=>({time:t,value:channelValue(contactMap.get(f32(t)),c)})),{time:b,value:sample(c,tracks[c],b)}];
   if(!series.slice(1,-1).some(k=>!equivalent(c,k.value,sample(c,tracks[c],k.time))))continue;
   if(!patches.has(c))patches.set(c,[]);patches.get(c).push({a,b,series});
  }
 }
 const keys=times.map(time=>{
  const pose=interpolateTracks(tracks,time);
  for(const [c,segments] of patches){const p=segments.find(x=>time>x.a&&time<x.b);if(p)assign(pose,c,sample(c,p.series,time));}
  return {time,...pose};
 });
 return {keys,warnings:[...new Set(warnings)]};
}
