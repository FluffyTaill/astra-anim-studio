// Convert an existing standalone VRMA to a deliberately bounded, editable
// model-independent project. Never load a model, texture, external URI or script.
import { Matrix4, Vector3, Quaternion } from 'three';
import { SKELETON } from './unityanim';
import { POSE_BONES, POSE_FACES, POSE_LIMITS, validatePoseCreate } from './posecreate';
import {isCustomFaceName} from './expression-names.mjs';

type Kind = 'rotation'|'hips'|'face';
type Mode = 'LINEAR'|'STEP'|'CUBICSPLINE';
type V = number[];
type Track = {kind:Kind,name:string,times:number[],values:number[][],mode:Mode,convert:(v:V)=>V};
const MAX_FILE = 64 * 1024 * 1024;
const MAX_VALUES = 2_500_000;
const FAIL = (s:string):never => {throw Error('VRMA import: '+s)};
const identity = [0,0,0,1];
const EPS=1e-8;
const limits={rotation:2,hips:.01,face:.02}; // angular degrees; rest-hip heights; expression weight
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
const finite=(x:any,n:number):x is number[]=>Array.isArray(x)&&x.length===n&&x.every((v:any)=>typeof v==='number'&&Number.isFinite(v));
const int=(x:any,min=0,max=Number.MAX_SAFE_INTEGER):x is number=>Number.isSafeInteger(x)&&x>=min&&x<=max;

function parse(b:Buffer) {
  if(!Buffer.isBuffer(b)||b.length<28||b.length>MAX_FILE||b.readUInt32LE(0)!==0x46546c67||b.readUInt32LE(4)!==2||b.readUInt32LE(8)!==b.length)FAIL('invalid or oversized GLB (64 MB maximum)');
  const n=b.readUInt32LE(12);
  if(n>8*1024*1024||n+28>b.length||b.readUInt32LE(16)!==0x4e4f534a)FAIL('invalid JSON chunk');
  const json=JSON.parse(b.subarray(20,20+n).toString('utf8')),p=20+n,binLen=b.readUInt32LE(p);
  if(b.readUInt32LE(p+4)!==0x004e4942||p+8+binLen>b.length)FAIL('missing or invalid binary chunk');
  if(!Array.isArray(json.nodes)||json.nodes.length>2048||!Array.isArray(json.animations)||json.animations.length!==1)FAIL('expected one bounded humanoid animation');
  if(!Array.isArray(json.buffers)||json.buffers.length!==1||json.buffers[0].uri!==undefined)FAIL('external buffers are not supported');
  if(!Array.isArray(json.accessors)||json.accessors.length>2000||!Array.isArray(json.bufferViews)||json.bufferViews.length>2000)FAIL('invalid accessor table');
  return {json,bin:b.subarray(p+8,p+8+binLen)};
}
function readFloats(j:any,bin:Buffer,i:any,type:string,budget:{n:number}):number[][] {
  const size=({SCALAR:1,VEC3:3,VEC4:4} as Record<string,number>)[type],a=j.accessors[i],bv=a&&j.bufferViews[a.bufferView];
  if(!int(i)||!a||a.type!==type||a.componentType!==5126||a.sparse||a.normalized||!int(a.count,1,100000)||!int(a.bufferView)||!bv||bv.buffer!==0||!int(bv.byteLength))FAIL('unsupported or malformed '+type+' accessor');
  const b0=bv.byteOffset??0,a0=a.byteOffset??0,stride=bv.byteStride??size*4;
  if(!int(b0)||!int(a0)||!int(stride,size*4,252)||stride%4||a0+(a.count-1)*stride+size*4>bv.byteLength||b0+bv.byteLength>bin.length)FAIL('accessor exceeds binary data');
  budget.n+=a.count*size;
  if(budget.n>MAX_VALUES)FAIL('animation has too many samples');
  return Array.from({length:a.count},(_,k)=>{
    const v=Array.from({length:size},(_,c)=>bin.readFloatLE(b0+a0+k*stride+c*4));
    if(!v.every(Number.isFinite))FAIL('non-finite sample');
    return v;
  });
}
function normQ(v:V):V {
  const n=Math.hypot(...v);if(!Number.isFinite(n)||n<EPS)FAIL('invalid rotation quaternion');return v.map(x=>x/n);
}
function slerp(a:V,b:V,u:number):V {
  let dot=0;for(let i=0;i<4;i++)dot+=a[i]*b[i];
  const sign=dot<0?-1:1;dot=clamp(Math.abs(dot),0,1);
  if(dot>.9995)return normQ(a.map((x,i)=>x+(b[i]*sign-x)*u));
  const angle=Math.acos(dot),n=Math.sin(angle),l=Math.sin((1-u)*angle)/n,r=Math.sin(u*angle)/n*sign;
  return a.map((v,i)=>v*l+b[i]*r);
}
function sample(tr:Track,t:number):V {
  const {times,values,mode}=tr,n=times.length,step=mode==='CUBICSPLINE'?3:1;
  const val=(i:number)=>values[i*step+(step===3?1:0)];
  let v:V;
  if(t<=times[0])v=val(0);
  else if(t>=times[n-1])v=val(n-1);
  else {
    let a=0,b=n-1;
    while(b-a>1){const m=(a+b)>>1;if(times[m]<=t)a=m;else b=m;}
    const dt=times[b]-times[a],u=(t-times[a])/dt;
    if(mode==='STEP')v=val(a);
    else if(mode==='CUBICSPLINE'){
      const u2=u*u,u3=u2*u,l=val(a),r=val(b),out=values[a*3+2],inn=values[b*3];
      v=l.map((x,i)=>(2*u3-3*u2+1)*x+(u3-2*u2+u)*dt*out[i]+(-2*u3+3*u2)*r[i]+(u3-u2)*dt*inn[i]);
    }else if(tr.kind==='rotation')v=slerp(normQ(val(a)),normQ(val(b)),u);
    else v=val(a).map((x,i)=>x+(val(b)[i]-x)*u);
  }
  return tr.convert(v);
}

export function decodePoseSampler(bytes:Buffer) {
  const {json:j,bin}=parse(bytes);
  const x=j.extensions?.VRMC_vrm_animation,anim=j.animations[0],human=x?.humanoid?.humanBones;
  if(!x||!['1.0','1.0-draft'].includes(x.specVersion)||!human||typeof human!=='object'||Array.isArray(human))FAIL('VRMC_vrm_animation humanoid extension is required');
  if(!Array.isArray(anim.channels)||!Array.isArray(anim.samplers)||anim.channels.length>256||anim.samplers.length>256)FAIL('invalid or oversized channel table');
  const warnings=new Set<string>(),parents=new Map<number,number>(),worlds=new Map<number,Matrix4>(),visiting=new Set<number>();
  if(x.specVersion!=='1.0')warnings.add('Draft VRMA 1.0-draft may behave differently.');
  for(let i=0;i<j.nodes.length;i++)for(const child of j.nodes[i].children||[]){
    if(!int(child,0,j.nodes.length-1)||parents.has(child))FAIL('malformed scene hierarchy');
    parents.set(child,i);
  }
  function world(i:number|undefined):Matrix4 {
    if(i===undefined)return new Matrix4();
    if(worlds.has(i))return worlds.get(i)!;
    if(visiting.has(i)||!j.nodes[i])FAIL('cyclic or missing rest node');
    visiting.add(i);
    const n=j.nodes[i],m=new Matrix4();
    if(n.matrix!==undefined){if(!finite(n.matrix,16))FAIL('invalid rest matrix');m.fromArray(n.matrix);}
    else {
      const t=n.translation??[0,0,0],q=n.rotation??identity,s=n.scale??[1,1,1];
      if(!finite(t,3)||!finite(q,4)||!finite(s,3)||s.some((v:number)=>Math.abs(v)<EPS))FAIL('invalid rest transform');
      m.compose(new Vector3(...t as [number,number,number]),new Quaternion(...normQ(q) as [number,number,number,number]),new Vector3(...s as [number,number,number]));
    }
    const result=world(parents.get(i)).clone().multiply(m);
    if(!result.elements.every(Number.isFinite)||Math.abs(result.determinant())<EPS)FAIL('degenerate rest hierarchy');
    worlds.set(i,result);visiting.delete(i);return result;
  }
  const byNode=new Map<number,string>(),byName=new Map<string,number>();
  for(const [name,v] of Object.entries(human) as [string,any][]){if(!int(v?.node,0,j.nodes.length-1)||byNode.has(v.node))FAIL('invalid humanoid bone mapping');byName.set(name,v.node);byNode.set(v.node,name);}
  const hip=byName.get('hips');
  if(hip===undefined)FAIL('humanoid hips node is missing');
  const nearest=new Map(SKELETON.map(([name,parent])=>[name,parent]));
  const expr=new Map<number,{name:string,preset:boolean}>();
  for(const kind of ['preset','custom'])for(const [name,v] of Object.entries(x.expressions?.[kind]||{}) as [string,any][]){
    if(!int(v?.node,0,j.nodes.length-1)||expr.has(v.node)||byNode.has(v.node))FAIL('invalid expression mapping');
    expr.set(v.node,{name,preset:kind==='preset'});
  }
  const hipParent=world(parents.get(hip)),hipY=new Vector3().setFromMatrixPosition(world(hip)).y;
  const restQ=(m:Matrix4)=>{const q=new Quaternion();m.decompose(new Vector3(),q,new Vector3());return q.normalize();};
  const found=new Set<string>(),budget={n:0},tracks:Track[]=[],timeCache=new Map<number,number[]>();
  let sourceDuration=0,clippedFace=false,unsupported=0,nonlinear=false;
  for(const ch of anim.channels){
    const node=ch.target?.node,path=ch.target?.path,sm=anim.samplers[ch.sampler];
    if(!int(node,0,j.nodes.length-1)||!sm||!int(sm.input)||!int(sm.output))FAIL('bad channel');
    let times=timeCache.get(sm.input);
    if(!times){
      times=readFloats(j,bin,sm.input,'SCALAR',budget).map(v=>v[0]);
      if(times[0]<0||times.some((v,i)=>i>0&&v<=times![i-1])||times.at(-1)!>3600)FAIL('invalid or excessive key times');
      timeCache.set(sm.input,times);
    }
    sourceDuration=Math.max(sourceDuration,times.at(-1)!);
    let kind:Kind,name:string,convert:(v:V)=>V;
    const bone=byNode.get(node),face=expr.get(node);
    if(bone&&POSE_BONES.includes(bone)&&path==='rotation'){
      kind='rotation';name=bone;
      // Match VRMAnimationLoaderPlugin 3.3: nearest recognized humanoid
      // parent in the standardized hierarchy, hipsParent for a root bone.
      let ancestor=nearest.get(bone);
      while(ancestor&&!byName.has(ancestor))ancestor=nearest.get(ancestor);
      const parentQ=restQ(ancestor?world(byName.get(ancestor)):hipParent);
      const inverse=restQ(world(node)).invert();
      convert=v=>new Quaternion(...normQ(v) as [number,number,number,number]).premultiply(parentQ).multiply(inverse).normalize().toArray();
    }else if(bone==='hips'&&path==='translation'){
      if(!Number.isFinite(hipY)||hipY<1e-3)FAIL('source rest hips height is not positive; root motion cannot be normalized');
      kind='hips';name='hips';
      convert=v=>{
        const w=new Vector3(...v as [number,number,number]).applyMatrix4(hipParent).divideScalar(hipY),r=[w.x,w.y-1,w.z];
        if(!r.every(Number.isFinite)||Math.abs(r[0])>1.00001||Math.abs(r[2])>1.00001||r[1]<-.95001||r[1]>1.00001)FAIL('hips movement exceeds pose-editor range; select a shorter range or use the original clip');
        return [clamp(r[0],-1,1),clamp(r[1],-.95,1),clamp(r[2],-1,1)];
      };
    }else if(face&&(face.preset?POSE_FACES.includes(face.name):isCustomFaceName(face.name))&&path==='translation'){
      kind='face';name=face.name;convert=v=>{if(v[0]<0||v[0]>1)clippedFace=true;return [clamp(v[0],0,1)];};
    }else {
      unsupported++;
      if(node===x.lookAt?.node)warnings.add('LookAt/gaze track cannot be authored in this editor; original remains intact.');
      else if(face)warnings.add('Unsupported expression tracks omitted (unsafe custom name or unsupported preset).');
      else warnings.add('Unsupported non-humanoid, scale or non-hips translation tracks omitted.');
      continue;
    }
    const key=kind+':'+name;if(found.has(key))FAIL('duplicate track '+key);found.add(key);
    const mode:Mode=sm.interpolation??'LINEAR';
    if(!['LINEAR','STEP','CUBICSPLINE'].includes(mode))FAIL('unsupported interpolation');
    if(mode!=='LINEAR')nonlinear=true;
    const values=readFloats(j,bin,sm.output,kind==='rotation'?'VEC4':'VEC3',budget);
    if(values.length!==times.length*(mode==='CUBICSPLINE'?3:1))FAIL('sampler input/output count mismatch');
    tracks.push({kind,name,times,values,mode,convert});
  }
  if(!tracks.length)FAIL('no editable supported humanoid or expression tracks');
  if(new Set([...POSE_FACES,...tracks.filter(t=>t.kind==='face').map(t=>t.name)]).size>POSE_LIMITS.maxExpressions)FAIL('expression channel limit exceeded; use original clip');
  if(!Number.isFinite(sourceDuration)||sourceDuration<=0)FAIL('empty clip');
  // Canonical sampler is shared with Scene Builder. Missing channels are not filled
  // here: the pose editor uses neutral, while scene composition can carry a pose.
  return {tracks,sourceDuration,warnings,unsupported,nonlinear,sourceTrackCount:anim.channels.length,get clippedFace(){return clippedFace;},sampleAt(t:number){if(!Number.isFinite(t)||t<0||t>sourceDuration+.00001)FAIL('sample time outside source');return tracks.map(tr=>sample(tr,t));}};
}

export function importPoseVrma(bytes:Buffer,options:{title:string,maxKeys?:number,start?:number,end?:number,speed?:number,sourceKind?:string}) {
  const decoded=decodePoseSampler(bytes),{tracks,sourceDuration,warnings,unsupported,nonlinear,sourceTrackCount}=decoded;
  const start=options.start??0,requestedEnd=options.end??sourceDuration,end=Math.min(requestedEnd,sourceDuration);
  if(typeof start!=='number'||typeof requestedEnd!=='number'||!Number.isFinite(start)||!Number.isFinite(requestedEnd)||start<0||requestedEnd>sourceDuration+.005||end-start<.009||end-start>60.00001)FAIL('select a valid source range no longer than 60 seconds');
  const sourceLength=end-start;
  const active=Math.max(.01,Math.round(sourceLength*100)/100),duration=Math.max(3,Math.min(60,active));
  if(duration>active)warnings.add('Clip is shorter than 3 s; final pose is held to meet the editor minimum.');
  if(options.speed!==undefined&&Number.isFinite(options.speed)&&Math.abs(options.speed-1)>1e-5)warnings.add('Library playback speed is not baked into this project; import uses source clip time.');
  if(nonlinear)warnings.add('STEP/CUBICSPLINE source tracks are approximated with editable linear keys.');
  if(Math.abs(active-sourceLength)>1e-6)warnings.add('Clip timing is rounded to the editor’s 0.01 s precision.');
  const maxKeys=options.maxKeys??40;if(!int(maxKeys,2,POSE_LIMITS.maxKeys))FAIL('key budget must be 2–120');
  // Evaluate every centisecond (bounded to 6001), including all source sample
  // times rounded to that grid. Select the worst-error point for each split.
  // This avoids replacing short moving hands with a fixed uniform subsample.
  const ticks=Math.round(active*100),lastTick=Math.round(duration*100);
  const sampleTimes=Array.from({length:ticks+1},(_,i)=>i/100);
  if(lastTick>ticks)sampleTimes.push(duration);
  const values=sampleTimes.map(t=>tracks.map(tr=>sample(tr,start+Math.min(t/active,1)*sourceLength)));
  if(decoded.clippedFace)warnings.add('Expression weights outside 0–1 were clamped.');
  const score=(a:number,b:number,c:number)=>{
    const u=(sampleTimes[c]-sampleTimes[a])/(sampleTimes[b]-sampleTimes[a]);
    let rot=0,hipErr=0,faceErr=0;
    for(let i=0;i<tracks.length;i++){
      const left=values[a][i],right=values[b][i],actual=values[c][i],kind=tracks[i].kind;
      if(kind==='rotation'){
        const v=slerp(left,right,u);let dot=0;for(let j=0;j<4;j++)dot+=v[j]*actual[j];
        rot=Math.max(rot,2*Math.acos(clamp(Math.abs(dot),0,1))*180/Math.PI);
      }else if(kind==='hips')hipErr=Math.max(hipErr,Math.hypot(...left.map((x,j)=>x+(right[j]-x)*u-actual[j])));
      else faceErr=Math.max(faceErr,Math.abs(left[0]+(right[0]-left[0])*u-actual[0]));
    }
    return {rot,hipErr,faceErr,weighted:Math.max(rot/limits.rotation,hipErr/limits.hips,faceErr/limits.face)};
  };
  function segment(a:number,b:number){
    let best=-1,weighted=0,rot=0,hipErr=0,faceErr=0;
    for(let c=a+1;c<b;c++){
      const e=score(a,b,c);rot=Math.max(rot,e.rot);hipErr=Math.max(hipErr,e.hipErr);faceErr=Math.max(faceErr,e.faceErr);
      if(e.weighted>weighted){weighted=e.weighted;best=c;}
    }
    return {a,b,best,weighted,rot,hipErr,faceErr};
  }
  const last=sampleTimes.length-1,chosen=new Set([0,last]);
  // Explicit source endpoint (hold tail); preserve it when budget allows.
  if(lastTick>ticks&&maxKeys>2)chosen.add(ticks);
  const indices=()=>[...chosen].sort((a,b)=>a-b);
  let segments=indices().slice(1).map((b,i)=>segment(indices()[i],b));
  while(chosen.size<maxKeys){
    const worst=segments.reduce((a,b)=>a.weighted>=b.weighted?a:b);
    if(worst.weighted<=1||worst.best<0)break;
    chosen.add(worst.best);segments=segments.filter(s=>s!==worst).concat(segment(worst.a,worst.best),segment(worst.best,worst.b));
  }
  const rotationErrorDeg=Math.max(...segments.map(s=>s.rot)),hipsError=Math.max(...segments.map(s=>s.hipErr)),faceError=Math.max(...segments.map(s=>s.faceErr));
  const budgetLimited=segments.some(s=>s.weighted>1);
  if(budgetLimited)warnings.add('Key budget reached before target accuracy; inspect motion or import a shorter range / more keys.');
  const keys=indices().map(i=>{
    const bones=Object.fromEntries(POSE_BONES.map(name=>[name,identity.slice()])),face=Object.fromEntries(POSE_FACES.map(name=>[name,0]));let hipsOffset=[0,0,0];
    tracks.forEach((tr,k)=>{const v=values[i][k];if(tr.kind==='rotation')bones[tr.name]=v;else if(tr.kind==='hips')hipsOffset=v;else face[tr.name]=v[0];});
    return {time:sampleTimes[i],bones,face,hipsOffset};
  });
  const title=[...String(options.title??'Imported animation').replace(/[\u0000-\u001f\u007f-\u009f]/g,' ').trim()].slice(0,80).join('')||'Imported animation';
  validatePoseCreate({title,duration,keys});
  return {title,duration,keys,diagnostics:{sourceDuration,sourceStart:start,sourceEnd:end,sourceTrackCount,editableTracks:tracks.length,unsupportedTracks:unsupported,authoredKeyCount:keys.length,sampleCount:sampleTimes.length,budgetLimited,rotationErrorDeg,hipsError,faceError,warnings:[...warnings],approximation:'Measured on a 0.01 s grid, not a continuous error guarantee.'}};
}
