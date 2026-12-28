// Model-independent pose math shared by the creator UI and its regression tests.
// Quaternions are normalized humanoid local rotations, XYZW.
import {STANDARD_FACE_NAMES,validExpressionName,MAX_EXPRESSIONS,expressionChannelCount} from '../expression-names.mjs';
export const IDENTITY = [0, 0, 0, 1];
export const FACE_KEYS = [...STANDARD_FACE_NAMES];
export const MAX_KEYS = 40;
const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
export function normalized(q) {
  const n=Math.hypot(...q);
  return n>1e-8&&Number.isFinite(n)?q.map(v=>v/n):IDENTITY.slice();
}
export function slerp(a,b,u) {
  a=normalized(a);b=normalized(b);u=clamp(u,0,1);
  let dot=a.reduce((s,x,i)=>s+x*b[i],0);
  if(dot<0){b=b.map(x=>-x);dot=-dot;}
  dot=clamp(dot,-1,1);
  if(dot>.9995)return normalized(a.map((x,i)=>x+(b[i]-x)*u));
  const angle=Math.acos(dot),scale=Math.sin(angle);
  return normalized(a.map((x,i)=>(x*Math.sin((1-u)*angle)+b[i]*Math.sin(u*angle))/scale));
}
export function neutralPose(boneNames,expressions=FACE_KEYS) {
  const names=[...new Set(expressions)];if(expressionChannelCount(names)>MAX_EXPRESSIONS||names.some(n=>!validExpressionName(n)))throw Error("Invalid expression channels");
  const bones=Object.fromEntries(boneNames.map(b=>[b,IDENTITY.slice()]));
  // A relaxed starting pose on the universal VRM normalized coordinate system:
  // left arm extends +X in T-pose, right arm -X. Rotate toward -Y.
  const rad=65*Math.PI/180/2;
  if(bones.leftUpperArm)bones.leftUpperArm=[0,0,-Math.sin(rad),Math.cos(rad)];
  if(bones.rightUpperArm)bones.rightUpperArm=[0,0,Math.sin(rad),Math.cos(rad)];
  return {bones,face:Object.fromEntries(names.map(k=>[k,0])),hipsOffset:[0,0,0]};
}
export function clonePose(p) {
  return {bones:Object.fromEntries(Object.entries(p.bones).map(([k,v])=>[k,v.slice()])),face:{...p.face},hipsOffset:(p.hipsOffset||[0,0,0]).slice()};
}
export const EASES=["linear","smooth","hold"];
export const keyEase=k=>EASES.includes(k?.ease)?k.ease:"linear";
export const cloneKey=k=>({time:k.time,...clonePose(k),...(k.ease?{ease:keyEase(k)}:{})});
export function interpolate(keys,time) {
  if(time<=keys[0].time)return clonePose(keys[0]);
  if(time>=keys.at(-1).time)return clonePose(keys.at(-1));
  const i=keys.findIndex(k=>k.time>=time),a=keys[i-1],b=keys[i];
  const raw=(time-a.time)/(b.time-a.time),mode=keyEase(a);
  const u=raw>=1?1:mode==="hold"?0:mode==="smooth"?raw*raw*(3-2*raw):raw;
  return {bones:Object.fromEntries([...new Set([...Object.keys(a.bones),...Object.keys(b.bones)])].map(k=>[k,slerp(a.bones[k]||IDENTITY,b.bones[k]||a.bones[k]||IDENTITY,u)])),
    face:Object.fromEntries([...new Set([...FACE_KEYS,...Object.keys(a.face||{}),...Object.keys(b.face||{})])].map(k=>[k,(a.face[k]||0)+((b.face[k]||0)-(a.face[k]||0))*u])),hipsOffset:[0,1,2].map(i=>(a.hipsOffset?.[i]||0)+((b.hipsOffset?.[i]||0)-(a.hipsOffset?.[i]||0))*u)};
}
export const keyIndex=(keys,t)=>keys.findIndex(k=>Math.abs(k.time-t)<.005);
export function record(keys,t,p) {
  t=Math.round(t*100)/100;
  const i=keyIndex(keys,t),k={time:t,...clonePose(p),...((i>=0?keys[i].ease:p.ease)?{ease:keyEase(i>=0?keys[i]:p)}:{})};
  if(i>=0)return keys.map((v,j)=>i===j?k:v);
  if(keys.length>=MAX_KEYS)throw Error("Too many keys");
  return [...keys,k].sort((a,b)=>a.time-b.time);
}
export function rescaleTimeline(keys,oldDuration,newDuration) {
  const scaled=keys.map(k=>({...k,time:Math.round(k.time/oldDuration*newDuration*100)/100}));
  if(scaled.some((k,i)=>i&&k.time-scaled[i-1].time<.009))return null;
  return scaled;
}
export function duplicateTime(keys,t,duration) {
  // Prefer copying just after the selected pose, then before it. Choose a
  // midpoint in short intervals instead of replacing a different key.
  const index=keyIndex(keys,t);
  if(index<0)return null;
  for(const dir of [1,-1]){
    const other=keys[index+dir]?.time;
    if(other===undefined||Math.abs(other-t)<.02)continue;
    const gap=Math.abs(other-t),raw=t+dir*Math.min(.5,gap/2);
    const at=Math.round(raw*100)/100;
    if(at>=0&&at<=duration&&keyIndex(keys,at)<0)return at;
  }
  return null;
}


// Shift an authored interior key without crossing neighbours; endpoints are fixed.
export function moveKeyTime(keys,index,value,snap=0){
 if(index<=0||index>=keys.length-1||!Number.isFinite(value))return null;
 const low=Math.round((keys[index-1].time+.01)*100)/100,high=Math.round((keys[index+1].time-.01)*100)/100;
 if(high<low)return null;const target=Math.round(clamp(snap>0?Math.round(value/snap)*snap:value,low,high)*100)/100;
 return keys.map((k,i)=>i===index?{...k,time:target}:k);
}
export function mirrorPose(p,subset=null){
 const out={bones:{},face:{},hipsOffset:[0,0,0]},names=subset?new Set(subset):null;
 for(const [name,v] of Object.entries(p.bones||{})){if(names&&!names.has(name))continue;const target=name.startsWith("left")?"right"+name.slice(4):name.startsWith("right")?"left"+name.slice(5):name;out.bones[target]=normalized([v[0],-v[1],-v[2],v[3]]);}
 if(!names){out.face={...p.face};const l=Object.hasOwn(out.face,'blinkLeft'),r=Object.hasOwn(out.face,'blinkRight');const a=out.face.blinkLeft,b=out.face.blinkRight;if(r)out.face.blinkLeft=b;else delete out.face.blinkLeft;if(l)out.face.blinkRight=a;else delete out.face.blinkRight;out.hipsOffset=[-(p.hipsOffset?.[0]||0),p.hipsOffset?.[1]||0,p.hipsOffset?.[2]||0];}
 else if(names.has("hips"))out.hipsOffset=[-(p.hipsOffset?.[0]||0),p.hipsOffset?.[1]||0,p.hipsOffset?.[2]||0];
 return out;
}
const lastFloatBefore=x=>{const f=new Float32Array(1);f[0]=x;const i=new Uint32Array(f.buffer);if(f[0]>=x&&i[0]>0)i[0]--;return f[0];};
/** Compile outgoing interpolation modes into linear VRMA samples. Existing
 * contact samples are retained, and all original key times remain untouched. */
export function compileTimeline(authored,contactSamples=authored,maxFrames=120,subdivisions=12){
 const keys=authored.map(cloneKey),provided=contactSamples.filter(k=>!keys.some(a=>Math.abs(a.time-k.time)<1e-7)),work=[],warnings=[];
 const linear=k=>({time:k.time,...clonePose(k)});
 for(let i=0;i<keys.length-1;i++){
  const a=keys[i],b=keys[i+1],mode=keyEase(a);
  const inner=provided.filter(k=>k.time>a.time&&k.time<b.time).map(linear);
  let requested=mode==="smooth"&&!inner.length?subdivisions-1:0;
  if(mode==="hold"){inner.length=0;const t=lastFloatBefore(b.time);if(t>Math.fround(a.time))inner.push({time:t,...clonePose(a)});else warnings.push("hold-precision");}
  work.push({a,b,inner,requested,count:0});
 }
 let used=keys.length+work.reduce((n,w)=>n+w.inner.length,0);
 if(used>maxFrames){for(const w of [...work].reverse()){while(used>maxFrames&&w.inner.length){w.inner.pop();used--;warnings.push("sample-budget");}}}
 const order=work.filter(w=>w.requested).sort((x,y)=>(y.b.time-y.a.time)-(x.b.time-x.a.time));
 while(used<maxFrames&&order.some(w=>w.count<w.requested)){for(const w of order){if(used>=maxFrames)break;if(w.count<w.requested){w.count++;used++;}}}
 for(const w of order){if(w.count<w.requested)warnings.push("sample-budget");for(let j=1;j<=w.count;j++){const t=w.a.time+(w.b.time-w.a.time)*j/(w.count+1);if(Math.fround(t)>Math.fround(w.a.time)&&Math.fround(t)<Math.fround(w.b.time))w.inner.push({time:t,...interpolate(keys,t)});}}
 const result=[];for(const w of work){result.push(linear(w.a));for(const k of w.inner.sort((a,b)=>a.time-b.time)){if(Math.fround(k.time)>Math.fround(result.at(-1).time)&&Math.fround(k.time)<Math.fround(w.b.time))result.push(linear(k));}}result.push(linear(keys.at(-1)));
 return {keys:result,warnings:[...new Set(warnings)]};
}
