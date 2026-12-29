// Standalone VRMA authored from a model-independent, normalized humanoid pose.
// The neutral hierarchy is the same world-aligned T-pose skeleton used by the
// Unity importer. Never copy a user's VRM mesh, materials, or raw rest transforms.
import { motionAsset, plainCredit, cleanSourceCredits } from './vrma-metadata';
import { SKELETON } from './unityanim';
import { STANDARD_FACE_NAMES, MAX_EXPRESSIONS, expressionChannelCount, isCustomFaceName, isStandardFaceName, validExpressionName } from './expression-names.mjs';
export { MAX_EXPRESSIONS, MAX_CUSTOM_EXPRESSIONS, expressionChannelCount, isCustomFaceName, validExpressionName } from './expression-names.mjs';

type Q = [number, number, number, number];
type V3 = [number, number, number];
// Hips offset is dimensionless, relative to the neutral hip height, not raw VRM coordinates.
type Pose = {time:number, bones:Record<string,Q>, face:Record<string,number>, hipsOffset?:V3};
const BONE_SET = new Set(SKELETON.map(([n])=>n));
export const POSE_BONES = [...BONE_SET];
// VRMA preset expressions: gaze is encoded by a separate LookAt track, not a facial preset.
export const POSE_FACES = [...STANDARD_FACE_NAMES];
export const POSE_LIMITS={minDuration:3,maxDuration:60,minKeys:2,maxKeys:120,maxExpressions:MAX_EXPRESSIONS,maxTitle:80,maxHipsHorizontal:1,minHipsVertical:-0.95,maxHipsVertical:1};
const identity:Q=[0,0,0,1];
const own = (x:object,k:string) => Object.hasOwn(x,k);
function record(x:any,what:string):Record<string,any>{
  if(x===null||typeof x!=='object'||Array.isArray(x))throw new Error(`Invalid ${what}`);
  const proto=Object.getPrototypeOf(x);
  if(proto!==Object.prototype&&proto!==null)throw new Error(`Invalid ${what}`);
  return x;
}
function quaternion(x:any,name:string):Q {
  if(!Array.isArray(x)||x.length!==4||!x.every(c=>typeof c==='number'&&Number.isFinite(c)&&Math.abs(c)<=1e6))throw new Error(`Invalid quaternion for ${name}`);
  const n=Math.hypot(...x);
  if(!Number.isFinite(n)||n<1e-8)throw new Error(`Zero quaternion for ${name}`);
  return x.map(c=>c/n) as Q;
}
function hipsOffset(x:any):V3 {
  if(!Array.isArray(x)||x.length!==3||!x.every(v=>typeof v==='number'&&Number.isFinite(v)))throw new Error('Invalid normalized hips offset (expected finite XYZ)');
  if(Math.abs(x[0])>POSE_LIMITS.maxHipsHorizontal||Math.abs(x[2])>POSE_LIMITS.maxHipsHorizontal||x[1]<POSE_LIMITS.minHipsVertical||x[1]>POSE_LIMITS.maxHipsVertical)throw new Error('Hips offset exceeds one rest-hip height or would put hips below the floor');
  return x.map(v=>v||0) as V3;
}
function timeOf(t:any,d:number):number {
  if(typeof t!=='number'||!Number.isFinite(t)||t<0||t>d)throw new Error('Pose time is outside the animation duration');
  // glTF FLOAT accessors must remain strictly increasing after precision loss.
  return Math.fround(t);
}

export function validatePoseCreate(input:unknown,limits:{minDuration:number,maxKeys:number}=POSE_LIMITS):{title:string,duration:number,keys:Pose[],bones:string[],faces:string[],usesHipsTranslation:boolean} {
  const p=record(input,'pose animation');
  for(const k of Object.keys(p))if(!['title','duration','keys','author','sourceCredits'].includes(k))throw new Error(`Unsupported animation field: ${k}`);
  if(typeof p.title!=='string'||!p.title.trim()||[...p.title.trim()].length>POSE_LIMITS.maxTitle||/[\u0000-\u001f\u007f-\u009f]/.test(p.title))throw new Error('Animation title must be 1–80 printable characters');
  const duration=p.duration;
  if(typeof duration!=='number'||!Number.isFinite(duration)||duration<limits.minDuration||duration>POSE_LIMITS.maxDuration)throw new Error(`Animation duration must be between ${limits.minDuration} and 60 seconds`);
  if(!Array.isArray(p.keys)||p.keys.length<POSE_LIMITS.minKeys||p.keys.length>limits.maxKeys)throw new Error(`Animation must have between 2 and ${limits.maxKeys} key poses`);
  const bones=new Set<string>(),faces=new Set<string>();
  let previous=-1,usesHipsTranslation=false;
  const keys:Pose[]=p.keys.map((raw:any)=>{
    const k=record(raw,'key pose');
    for(const field of Object.keys(k))if(!['time','bones','face','hipsOffset'].includes(field))throw new Error(`Unsupported pose field: ${field}`);
    const time=timeOf(k.time,duration);
    if(time<=previous)throw new Error('Pose times must be strictly increasing and distinct');
    previous=time;
    const b=record(k.bones,'bone pose'),f=k.face===undefined?{}:record(k.face,'facial pose');
    const cleanBones:Record<string,Q>=Object.create(null),cleanFace:Record<string,number>=Object.create(null);
    for(const [name,q] of Object.entries(b)){
      if(!BONE_SET.has(name))throw new Error(`Unsupported humanoid bone: ${name}`);
      cleanBones[name]=quaternion(q,name);bones.add(name);
    }
    for(const [name,v] of Object.entries(f)){
      if(!validExpressionName(name))throw new Error(`Unsupported facial expression: ${name}`);
      if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>1)throw new Error(`Invalid facial weight for ${name}`);
      cleanFace[name]=v;faces.add(name);
      if(expressionChannelCount(faces)>MAX_EXPRESSIONS)throw new Error('Animation exceeds 64 facial expression channels (13 preset lanes + up to 51 custom names)');
    }
    const offset=own(k,"hipsOffset")?hipsOffset(k.hipsOffset):undefined;
    if(offset?.some(x=>x!==0))usesHipsTranslation=true;
    return {time,bones:cleanBones,face:cleanFace,hipsOffset:offset};
  });
  if(!bones.size&&!faces.size&&!usesHipsTranslation)throw new Error('Set at least one humanoid bone, facial expression or hips offset before saving');
  return {title:p.title.trim(),duration:Math.fround(duration),keys,bones:POSE_BONES.filter(n=>bones.has(n)),faces:[...POSE_FACES.filter(n=>faces.has(n)),...[...faces].filter(isCustomFaceName)],usesHipsTranslation,author:plainCredit(p.author,120),sourceCredits:cleanSourceCredits(p.sourceCredits),derived:Object.hasOwn(p,"sourceCredits")};
}

// Endpoints are held; missing fields mean retain previous value, beginning neutral.
// Use only glTF LINEAR (rotation sampler uses normalized shortest-path quaternion
// interpolation). Continuity of quaternion signs is explicit for all consumers.
export function poseToVrma(input:unknown,{glbAdder,writeGlb}:{glbAdder:any,writeGlb:any},scene=false):Buffer {
  // Only trusted scene compiler sets this flag; user pose editor retains 120-key bound.
  const p=validatePoseCreate(input,scene?{minDuration:.1,maxKeys:1901}:POSE_LIMITS);
  const nodes:any[]=SKELETON.map(([name,,translation])=>({name,translation:[...translation]}));
  const idx=new Map(SKELETON.map(([n],i)=>[n,i]));
  SKELETON.forEach(([name,parent])=>{if(parent)(nodes[idx.get(parent)!].children ||= []).push(idx.get(name));});
  const roots=[idx.get('hips')!];
  const humanBones=Object.fromEntries(SKELETON.map(([name],i)=>[name,{node:i}]));
  const exprNodes:Record<string,{node:number}>=Object.create(null),presetNodes:Record<string,{node:number}>=Object.create(null),customNodes:Record<string,{node:number}>=Object.create(null);
  for(const name of p.faces){const node=nodes.length;nodes.push({name:isStandardFaceName(name)?`expr_${name}`:`expr_${name}_weight`});roots.push(node);exprNodes[name]={node};(isStandardFaceName(name)?presetNodes:customNodes)[name]={node};}
  const ext:any={specVersion:'1.0',humanoid:{humanBones}};
  if(p.faces.length)ext.expressions={...(Object.keys(presetNodes).length?{preset:presetNodes}:{}),...(Object.keys(customNodes).length?{custom:customNodes}:{})};
  const json:any={asset:motionAsset(p.derived?'edited':'created',p.sourceCredits,p.author),scene:0,scenes:[{nodes:roots}],nodes,extensionsUsed:['VRMC_vrm_animation'],extensions:{VRMC_vrm_animation:ext}};
  const glb=glbAdder(json,Buffer.alloc(0)),samplers:any[]=[],channels:any[]=[];
  const times=p.keys.map(k=>k.time);
  if(times[0]>0)times.unshift(0);
  if(times[times.length-1]<p.duration)times.push(p.duration);
  const inputAccessor=glb.add(times,'SCALAR',true);
  const push=(node:number,path:string,values:any[],type:string)=>{samplers.push({input:inputAccessor,output:glb.add(values,type),interpolation:'LINEAR'});channels.push({sampler:samplers.length-1,target:{node,path}});};
  for(const name of p.bones){
    let current:Q=identity;
    const values=p.keys.map(k=>{
      if(own(k.bones,name)){
        const q=k.bones[name];
        current=current.reduce((dot,x,i)=>dot+x*q[i],0)<0?q.map(c=>-c||0) as Q:q.map(c=>c||0) as Q;
      }
      return [...current];
    });
    if(p.keys[0].time>0)values.unshift([...values[0]]);
    if(p.keys[p.keys.length-1].time<p.duration)values.push([...values[values.length-1]]);
    push(idx.get(name)!,'rotation',values,'VEC4');
  }
  // VRMC_vrm_animation only permits translation on hips. The neutral source
  // has its hips at [0,h,0] with identity parent; the reference retargeter
  // reads absolute source values and scales by target rest hip height / h.
  // No model-dependent coordinates are serialized, and the source rest node
  // stays at h (not first key Y) so scaling is stable. A zero-only track is
  // omitted to preserve original target rest translation, including models
  // whose rest hips have unusual nonzero X/Z.
  if(p.usesHipsTranslation){
    const rest=SKELETON[idx.get('hips')!][2],h=rest[1];
    let current:V3=[0,0,0];
    const values=p.keys.map(k=>{
      if(k.hipsOffset)current=k.hipsOffset;
      return rest.map((v,i)=>v+h*current[i]);
    });
    if(p.keys[0].time>0)values.unshift([...values[0]]);
    if(p.keys[p.keys.length-1].time<p.duration)values.push([...values[values.length-1]]);
    push(idx.get('hips')!,'translation',values,'VEC3');
  }
  for(const name of p.faces){
    let current=0;const values=p.keys.map(k=>{if(own(k.face,name))current=k.face[name];return [current,0,0];});
    if(p.keys[0].time>0)values.unshift([...values[0]]);
    if(p.keys[p.keys.length-1].time<p.duration)values.push([...values[values.length-1]]);
    push(exprNodes[name].node,'translation',values,'VEC3');
  }
  json.animations=[{name:p.title,samplers,channels}];
  return writeGlb(json,glb.bin());
}
