// Editable project data is kept separately from installed animations and their registry.
// No model path, mesh, script or user-supplied filename is ever accepted.
import * as fs from 'node:fs';
import * as path from 'node:path';
import {randomUUID} from 'node:crypto';
import {plainCredit, cleanSourceCredits} from './vrma-metadata';
import {POSE_BONES,POSE_LIMITS} from './posecreate';
import {validExpressionName,MAX_EXPRESSIONS,expressionChannelCount} from './expression-names.mjs';
import {validateProp,validatePropTrack} from './editor/pose-props.mjs';
const bones=new Set(POSE_BONES),limbs=new Set(['leftHand','rightHand','leftFoot','rightFoot']);
const MAX_BYTES=16*1024*1024, LIMIT={project:32,preset:256};
type Kind='project'|'preset';
const idPattern=/^[a-f0-9]{32}$/;
const bad=(what:string):never=>{throw new Error('Invalid '+what)};
function fields(x:any,allowed:string[],what:string):Record<string,any>{
  if(!x||typeof x!=='object'||Array.isArray(x)||![Object.prototype,null].includes(Object.getPrototypeOf(x)))return bad(what);
  for(const key of Object.keys(x))if(!allowed.includes(key))return bad(what+' field: '+key);
  return x;
}
function expressionFields(x:any):Record<string,any>{
  if(!x||typeof x!=='object'||Array.isArray(x)||![Object.prototype,null].includes(Object.getPrototypeOf(x)))return bad('face');
  const keys=Object.keys(x);
  if(expressionChannelCount(keys)>MAX_EXPRESSIONS||keys.some(k=>!validExpressionName(k)))return bad('face channel name or count');
  return x;
}
function num(x:any,min:number,max:number,what:string):number{
  if(typeof x!=='number'||!Number.isFinite(x)||x<min||x>max)return bad(what);return x;
}
function bool(x:any,what:string):boolean{if(typeof x!=='boolean')return bad(what);return x;}
function one(x:any,values:string[],what:string):string{if(!values.includes(x))return bad(what);return x;}
function title(x:any):string{
  if(typeof x!=='string'||!x.trim()||[...x.trim()].length>80||/[\u0000-\u001f\u007f-\u009f]/.test(x))return bad('title (1–80 printable characters)');return x.trim();
}
function vec(x:any,n:number,min:number,max:number,what:string):number[]{
  if(!Array.isArray(x)||x.length!==n)return bad(what);return Array.from(x,(v)=>num(v,min,max,what));
}
function quat(x:any,what:string):number[]{
  const v=vec(x,4,-1.001,1.001,what);
  // Keep supplied normalized values verbatim, rather than repeatedly rounding or
  // normalizing a project on each load/save. Export performs its own normalization.
  if(Math.abs(Math.hypot(...v)-1)>0.001)return bad(what);return v;
}
function pose(x:any):any{
  const p=fields(x,['bones','face','hipsOffset'],'pose');
  const b=fields(p.bones,POSE_BONES,'bones'),f=expressionFields(p.face??{});
  const out:any={bones:Object.fromEntries(Object.entries(b).map(([name,q])=>[name,quat(q,name)])),face:Object.fromEntries(Object.entries(f).map(([name,v])=>[name,num(v,0,1,name)]))};
  if(Object.hasOwn(p,'hipsOffset')){
    const v=vec(p.hipsOffset,3,-1,1,'hips offset');
    num(v[1],POSE_LIMITS.minHipsVertical,POSE_LIMITS.maxHipsVertical,'hips offset Y');out.hipsOffset=v;
  }
  return out;
}
// New editable projects store independent channels alongside legacy complete
// keys. Persist only known humanoid channels; the complete keys remain a
// compatibility/summary representation, never an executable model payload.
const trackNames=new Set(['hips',...POSE_BONES.map(n=>'bone:'+n)]);
const validTrackName=(n:string)=>trackNames.has(n)||(n.startsWith('face:')&&validExpressionName(n.slice(5)));
function cleanTracks(raw:any,duration:number,keys:any[]):any{
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||![Object.prototype,null].includes(Object.getPrototypeOf(raw)))return bad('tracks');
  const tracks=raw as Record<string,any>,names=Object.keys(tracks);
  if(!names.length||names.some(n=>!validTrackName(n))||expressionChannelCount(names.filter(n=>n.startsWith('face:')).map(n=>n.slice(5)))>MAX_EXPRESSIONS)return bad('track channel name or count');
  const times=new Map<number,number>(),out:any={};
  for(const [name,series] of Object.entries(tracks)){
    if(!Array.isArray(series)||series.length<2||series.length>POSE_LIMITS.maxKeys)return bad('track key count');
    let prev=-1;
    out[name]=Array.from(series,k=>{
      const v=fields(k,['time','value','ease','easeRange'],'track key');
      const time=num(v.time,0,duration,'track key time'),rounded=Math.fround(time);
      if(rounded<=prev)return bad('strictly increasing track key time');prev=rounded;
      if(times.has(rounded)&&times.get(rounded)!==time)return bad('track time precision collision');times.set(rounded,time);
      const value=name==='hips'?vec(v.value,3,-1,1,'track hips offset'):name.startsWith('face:')?num(v.value,0,1,name):quat(v.value,name);
      if(name==='hips')num(value[1],POSE_LIMITS.minHipsVertical,POSE_LIMITS.maxHipsVertical,'track hips offset Y');
      const ease=v.ease===undefined?undefined:one(v.ease,['linear','smooth','hold'],'track ease');
      let easeRange:number[]|undefined;
      if(v.easeRange!==undefined){
        if(!name.startsWith('face:')||ease!=='smooth')return bad('track ease range');
        easeRange=vec(v.easeRange,2,0,1,'track ease range');
        if(easeRange[1]<=easeRange[0])return bad('track ease range');
      }
      return {time,value,...(ease===undefined?{}:{ease}),...(easeRange?{easeRange}:{})};
    });
    if(out[name][0].time!==0||out[name].at(-1).time!==duration)return bad('track endpoints');
  }
  if(times.size>POSE_LIMITS.maxKeys)return bad('track timeline key count');
  // Full keys and tracks use the same authored time union. Do not silently
  // accept an ambiguous compatibility representation.
  if(keys.length!==times.size||keys.some(k=>!times.has(Math.fround(k.time))))return bad('track timeline mismatch');
  return out;
}
function cleanProject(x:any):any{
  const p=fields(x,['title','duration','keys','at','selection','draft','draftDirty','bakeEnabled','pins','camera','workspace','tracks','propTrack','propDraft','author','sourceCredits'],'project');
  const duration=num(p.duration,3,60,'duration'),at=num(p.at,0,duration,'playhead');
  if(!Array.isArray(p.keys)||p.keys.length<2||p.keys.length>POSE_LIMITS.maxKeys)return bad('key count');
  let prev=-1;
  const keys=Array.from(p.keys,k=>{
    const v=fields(k,['time','bones','face','hipsOffset','ease'],'key');
    const time=num(v.time,0,duration,'key time');
    if(Math.fround(time)<=prev)return bad('strictly increasing key time');prev=Math.fround(time);
    const {time:_,ease,...rest}=v;
    return {time,...pose(rest),...(ease===undefined?{}:{ease:one(ease,['linear','smooth','hold'],'key ease')})};
  });
  const out:any={title:title(p.title),duration,keys,at};
  if(p.author!==undefined)out.author=plainCredit(p.author,120);
  if(p.sourceCredits!==undefined)out.sourceCredits=cleanSourceCredits(p.sourceCredits);
  if(p.tracks!==undefined)out.tracks=cleanTracks(p.tracks,duration,keys);
  if(p.propTrack!==undefined)out.propTrack=validatePropTrack(p.propTrack,duration);
  if(p.propDraft!==undefined)out.propDraft=validateProp(p.propDraft);
  if(p.selection!==undefined){
    if(!Array.isArray(p.selection)||p.selection.length>bones.size||new Set(p.selection).size!==p.selection.length||!p.selection.every(b=>bones.has(b)))return bad('selection');
    out.selection=Array.from(p.selection);
  }
  if(p.draft!==undefined)out.draft=pose(p.draft);
  const expressionNames=new Set([...keys.flatMap(k=>Object.keys(k.face)),...Object.keys(out.draft?.face||{}),...Object.keys(out.tracks||{}).filter(n=>n.startsWith('face:')).map(n=>n.slice(5))]);
  if(expressionChannelCount(expressionNames)>MAX_EXPRESSIONS)return bad('project expression channel count (13 preset lanes + up to 51 custom names)');
  for(const k of ['draftDirty','bakeEnabled'])if(p[k]!==undefined)out[k]=bool(p[k],k);
  if(out.draftDirty&&!out.draft)return bad('dirty draft without pose');
  if(p.pins!==undefined){
    if(!Array.isArray(p.pins)||p.pins.length>4)return bad('pins');
    const seen=new Set();
    out.pins=Array.from(p.pins,(v:any)=>{
      if(!Array.isArray(v)||v.length!==5||!limbs.has(v[0])||seen.has(v[0]))return bad('pin');seen.add(v[0]);
      return [v[0],vec(v[1],3,-100,100,'pin position'),quat(v[2],'pin rotation'),v[3]==null?null:vec(v[3],3,-100,100,'pin pole direction'),v[4]==null?null:vec(v[4],3,-100,100,'pin pole')];
    });
  }
  if(p.camera!==undefined){
    const c=fields(p.camera,['position','target'],'camera');
    out.camera={position:vec(c.position,3,-1000,1000,'camera position'),target:vec(c.target,3,-1000,1000,'camera target')};
    if(out.camera.position.every((v:number,i:number)=>v===out.camera.target[i]))return bad('camera distance');
  }
  if(p.workspace!==undefined){
    const w=fields(p.workspace,['side','time','sideWidth','sideHeight','timelineHeight','rulerScale','tool','space','showSkeleton','hideSide','hideTime','ghostEnabled','snap'],'workspace');
    out.workspace={};
    for(const k of ['side','time','sideWidth','sideHeight','timelineHeight'])if(w[k]!==undefined)out.workspace[k]=num(w[k],0,4096,k);
    if(w.rulerScale!==undefined)out.workspace.rulerScale=num(w.rulerScale,1,100,'ruler scale');
    if(w.tool!==undefined)out.workspace.tool=one(w.tool,['select','rotate','move'],'tool');
    if(w.space!==undefined)out.workspace.space=one(w.space,['local','world'],'space');
    for(const k of ['showSkeleton','hideSide','hideTime','ghostEnabled','snap'])if(w[k]!==undefined)out.workspace[k]=bool(w[k],k);
  }
  return out;
}
function cleanPreset(x:any):any{
  const p=fields(x,['title','kind','pose'],'preset'),clean=pose(p.pose);
  if(!Object.keys(clean.bones).length&&!Object.keys(clean.face).length&&!clean.hipsOffset)return bad('empty preset');
  return {title:title(p.title),kind:one(p.kind,['full','partial'],'preset kind'),pose:clean};
}
function id(x:any):string{if(typeof x!=='string'||!idPattern.test(x))return bad('id');return x;}
function timestamp(x:any):number{if(!Number.isSafeInteger(x)||x<0||x>8640000000000000)return bad('timestamp');return x;}
function cleanRecord(x:any,kind:Kind):any{
  if(!x||typeof x!=='object'||Array.isArray(x))return bad('stored record');
  const {id:i,createdAt,updatedAt,...payload}=x;
  const clean=kind==='project'?cleanProject(payload):cleanPreset(payload);
  const c=timestamp(createdAt),u=timestamp(updatedAt);
  if(u<c)return bad('stored timestamps');
  return {id:id(i),createdAt:c,updatedAt:u,...clean};
}
export function createPoseLibrary(dir:string){
  const file=path.join(dir,'pose-library-v1.json');
  const empty=()=>({version:1,projects:[],presets:[]});
  function read(){
    let stat:fs.Stats;
    try{stat=fs.lstatSync(file)}catch(e:any){if(e.code==='ENOENT')return empty();throw e;}
    if(!stat.isFile()||stat.isSymbolicLink()||stat.size>MAX_BYTES)throw Error('Pose library is not a regular file or exceeds its size limit');
    const bytes=fs.readFileSync(file);if(bytes.length>MAX_BYTES)throw Error('Pose library exceeds its size limit');
    const raw=fields(JSON.parse(bytes.toString('utf8')),['version','projects','presets'],'pose library');
    if(raw.version!==1||!Array.isArray(raw.projects)||!Array.isArray(raw.presets)||raw.projects.length>LIMIT.project||raw.presets.length>LIMIT.preset)return bad('pose library version or count');
    const projects=raw.projects.map(x=>cleanRecord(x,'project')),presets=raw.presets.map(x=>cleanRecord(x,'preset'));
    if(new Set([...projects,...presets].map(x=>x.id)).size!==projects.length+presets.length)return bad('duplicate stored IDs');
    return {version:1,projects,presets};
  }
  function write(db:any){
    const bytes=Buffer.from(JSON.stringify(db));
    if(bytes.length>MAX_BYTES)throw Error('Pose library storage limit reached');
    fs.mkdirSync(dir,{recursive:true});
    const temp=path.join(dir,'.pose-library-'+randomUUID()+'.tmp');
    let fd:number|undefined;
    try {
      fd=fs.openSync(temp,'wx',0o600);
      fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;
      fs.renameSync(temp,file);
    } finally {
      if(fd!==undefined)fs.closeSync(fd);
      try{fs.unlinkSync(temp)}catch(e:any){if(e.code!=='ENOENT')throw e;}
    }
  }
  function api(kind:Kind){
    const key=kind==='project'?'projects':'presets';
    const find=(db:any,i:any)=>{const n=db[key].findIndex((x:any)=>x.id===id(i));if(n<0)throw Error('Saved '+kind+' not found');return n;};
    return {
      list:()=>({items:read()[key].map(({id,title,createdAt,updatedAt,duration,keys,kind}:any)=>({id,title,createdAt,updatedAt,...(key==='projects'?{duration,keyCount:keys.length}:{kind})})).sort((a,b)=>b.updatedAt-a.updatedAt||a.id.localeCompare(b.id))}),
      get:(x:any)=>{const p=fields(x,['id'],'get request'),db=read();return {item:db[key][find(db,p.id)]};},
      save:(x:any)=>{
        const p=fields(x,['id',kind],'save request'),payload=kind==='project'?cleanProject(p[kind]):cleanPreset(p[kind]),db=read(),now=Date.now();
        let i=p.id===undefined?undefined:find(db,p.id),item:any;
        if(i===undefined){
          if(db[key].length>=LIMIT[kind])throw Error('Saved '+kind+' limit reached');
          let generated='';for(let n=0;n<8;n++){generated=randomUUID().replace(/-/g,'');if(![...db.projects,...db.presets].some(x=>x.id===generated))break;generated='';}
          if(!generated)throw Error('Could not allocate project ID');
          item={id:generated,createdAt:now,updatedAt:now,...payload};db[key].push(item);
        }else {
          const old=db[key][i];item={id:old.id,createdAt:old.createdAt,updatedAt:Math.max(old.updatedAt,now),...payload};db[key][i]=item;
        }
        write(db);return {item};
      },
      rename:(x:any)=>{const p=fields(x,['id','title'],'rename request'),name=title(p.title),db=read(),i=find(db,p.id),item={...db[key][i],title:name,updatedAt:Math.max(db[key][i].updatedAt,Date.now())};db[key][i]=item;write(db);return {item};},
      delete:(x:any)=>{const p=fields(x,['id'],'delete request'),db=read();db[key].splice(find(db,p.id),1);write(db);return {ok:true};}
    };
  }
  return {project:api('project'),preset:api('preset')};
}
