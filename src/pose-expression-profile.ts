// Model-specific expression aliases and combinations. No model or clip is modified.
// Model bytes are read only to discover declared expression names and fingerprint.
import * as fs from 'node:fs';
import * as path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {STANDARD_FACE_NAMES,isCustomFaceName,validExpressionName,MAX_EXPRESSIONS} from './expression-names.mjs';
const standard=new Set(STANDARD_FACE_NAMES);
const v0Names:Record<string,string>={a:'aa',e:'ee',i:'ih',o:'oh',u:'ou',blink:'blink',joy:'happy',angry:'angry',sorrow:'sad',fun:'relaxed',lookup:'lookUp',lookdown:'lookDown',lookleft:'lookLeft',lookright:'lookRight',blink_l:'blinkLeft',blink_r:'blinkRight',neutral:'neutral'};
const MAX_MODELS=64,MAX_PRESETS=64,MAX_WEIGHTS=MAX_EXPRESSIONS,MAX_FILE=8*1024*1024,MAX_MODEL=512*1024*1024,MAX_JSON=32*1024*1024;
const hashPattern=/^[a-f0-9]{64}$/;
const bad=(what:string):never=>{throw Error('Invalid '+what);};
function record(x:any,what:string):Record<string,any>{
  if(!x||typeof x!=='object'||Array.isArray(x)||![Object.prototype,null].includes(Object.getPrototypeOf(x)))return bad(what);return x;
}
function fields(x:any,keys:string[],what:string){const r=record(x,what);for(const k of Object.keys(r))if(!keys.includes(k))return bad(what+' field');return r;}
function modelKey(x:any):string{if(typeof x!=='string'||!hashPattern.test(x))return bad('model fingerprint');return x;}
const nameSafe=isCustomFaceName;
const expressionName=validExpressionName;
function title(x:any):string{if(typeof x!=='string'||!x.trim()||[...x.trim()].length>64||/[\u0000-\u001f\u007f-\u009f]/.test(x))return bad('preset title');return x.trim();}
function cleanProfile(raw:any,declared?:Set<string>){
  const p=fields(raw,['aliases','presets'],'expression profile'),a=record(p.aliases,'aliases');
  const aliases:any=Object.fromEntries(Object.entries(a).map(([k,v])=>{
    if(!standard.has(k)||!nameSafe(v)||(declared&&!declared.has(v)))return bad('expression alias');return [k,v];
  }));
  if(Object.keys(aliases).length>standard.size||!Array.isArray(p.presets)||p.presets.length>MAX_PRESETS)return bad('expression profile limits');
  const seen=new Set<string>();
  const presets=Array.from(p.presets,p=>{
    const v=fields(p,['id','title','weights'],'expression preset');
    if(typeof v.id!=='string'||!/^[a-zA-Z0-9_-]{1,64}$/.test(v.id)||seen.has(v.id))return bad('expression preset ID');seen.add(v.id);
    const entries=Object.entries(record(v.weights,'expression weights'));
    if(entries.length>MAX_WEIGHTS)return bad('expression weight count');
    const weights=Object.fromEntries(entries.map(([n,w])=>{
      if(!expressionName(n)||(declared&&!declared.has(n))||typeof w!=='number'||!Number.isFinite(w)||w<0||w>1)return bad('expression weight');return [n,w];
    }));
    return {id:v.id,title:title(v.title),weights};
  });
  return {aliases,presets};
}
function expressions(json:any):string[]{
  const out=new Set<string>(),add=(n:any)=>{if(expressionName(n))out.add(n);};
  const v1=json?.extensions?.VRMC_vrm,v0=json?.extensions?.VRM;
  if(v1){
    const e=v1.expressions;
    for(const [name,value] of Object.entries(e?.preset??{}))if(standard.has(name)&&value&&typeof value==='object')add(name);
    for(const [name,value] of Object.entries(e?.custom??{}))if(nameSafe(name)&&value&&typeof value==='object')add(name);
  }else if(v0){
    const groups=v0.blendShapeMaster?.blendShapeGroups;
    if(Array.isArray(groups))for(const g of groups)if(g&&typeof g==='object')add(Object.hasOwn(v0Names,g.presetName)?v0Names[g.presetName]:g.name);
  }else throw Error('Active model does not declare VRM expressions');
  if(out.size>256)throw Error('Active model has too many expression names');
  return [...out].sort();
}
type Descriptor={file:string,key:string};
export function createPoseExpressionProfiles(dir:string,active:()=>Descriptor){
  const file=path.join(dir,'pose-expression-profiles-v1.json');
  // Cache only current model metadata in process memory; not its path in storage.
  let cached:{signature:string,modelKey:string,expressions:string[]}|null=null;
  function identity(editorKey:any){
    modelKey(editorKey);
    const model=active();if(model.key!==editorKey)throw Error('Active preview model changed; reload the model first');
    const fd=fs.openSync(model.file,'r');
    try{
      const stat=fs.fstatSync(fd);
      if(!stat.isFile()||stat.size<20||stat.size>MAX_MODEL)throw Error('Active model exceeds the expression profile read limit or is not a regular file');
      const sig=JSON.stringify([model.key,stat.dev,stat.ino,stat.size,stat.mtimeMs,stat.ctimeMs]);
      if(cached?.signature===sig)return {modelKey:cached.modelKey,expressions:cached.expressions};
      const h=Buffer.alloc(20);if(fs.readSync(fd,h,0,h.length,0)!==h.length||h.readUInt32LE(0)!==0x46546c67||h.readUInt32LE(4)!==2||h.readUInt32LE(8)!==stat.size||h.readUInt32LE(16)!==0x4e4f534a)throw Error('Invalid VRM container');
      const len=h.readUInt32LE(12);if(!len||len>MAX_JSON||len+20>stat.size)throw Error('Invalid VRM metadata size');
      const json=Buffer.alloc(len);let pos=0;while(pos<len){const n=fs.readSync(fd,json,pos,len-pos,20+pos);if(!n)throw Error('Truncated VRM metadata');pos+=n;}
      const names=expressions(JSON.parse(json.toString('utf8')));
      const hash=createHash('sha256'),buf=Buffer.alloc(1024*1024);
      for(let pos=0;pos<stat.size;){const n=fs.readSync(fd,buf,0,Math.min(buf.length,stat.size-pos),pos);if(!n)throw Error('Truncated VRM');hash.update(buf.subarray(0,n));pos+=n;}
      const after=fs.fstatSync(fd);
      if(after.size!==stat.size||after.mtimeMs!==stat.mtimeMs||after.ctimeMs!==stat.ctimeMs||active().key!==editorKey)throw Error('Active model changed while reading; reload the model first');
      cached={signature:sig,modelKey:hash.digest('hex'),expressions:names};return {modelKey:cached.modelKey,expressions:names};
    }finally{fs.closeSync(fd);}
  }
  function read(){
    let st:fs.Stats;try{st=fs.lstatSync(file);}catch(e:any){if(e.code==='ENOENT')return {version:1,models:[]};throw e;}
    if(!st.isFile()||st.isSymbolicLink()||st.size>MAX_FILE)throw Error('Expression profile store is not a regular file or exceeds its size limit');
    const b=fs.readFileSync(file);if(b.length>MAX_FILE)throw Error('Expression profile store exceeds its size limit');
    const db=fields(JSON.parse(b.toString('utf8')),['version','models'],'expression profile store');
    if(db.version!==1||!Array.isArray(db.models)||db.models.length>MAX_MODELS)return bad('expression profile store version or count');
    const seen=new Set();
    return {version:1,models:db.models.map(x=>{const r=fields(x,['modelKey','profile'],'stored expression profile'),key=modelKey(r.modelKey);if(seen.has(key))return bad('duplicate model fingerprint');seen.add(key);return {modelKey:key,profile:cleanProfile(r.profile)};})};
  }
  function write(db:any){
    const bytes=Buffer.from(JSON.stringify(db));if(bytes.length>MAX_FILE)throw Error('Expression profile storage limit reached');
    fs.mkdirSync(dir,{recursive:true});
    const tmp=path.join(dir,'.expression-profile-'+randomUUID()+'.tmp');let fd:number|undefined;
    try{fd=fs.openSync(tmp,'wx',0o600);fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;fs.renameSync(tmp,file);}
    finally{if(fd!==undefined)fs.closeSync(fd);try{fs.unlinkSync(tmp);}catch(e:any){if(e.code!=='ENOENT')throw e;}}
  }
  return {
    get(input:any){
      const p=fields(input,['editorModelKey'],'expression profile get'),m=identity(p.editorModelKey),db=read(),saved=db.models.find(x=>x.modelKey===m.modelKey);
      return {...m,profile:saved?cleanProfile(saved.profile,new Set(m.expressions)):{aliases:{},presets:[]}};
    },
    save(input:any){
      const p=fields(input,['editorModelKey','modelKey','profile'],'expression profile save'),m=identity(p.editorModelKey);
      if(modelKey(p.modelKey)!==m.modelKey)throw Error('Profile belongs to another model');
      const profile=cleanProfile(p.profile,new Set(m.expressions)),db=read(),i=db.models.findIndex(x=>x.modelKey===m.modelKey),item={modelKey:m.modelKey,profile};
      if(i<0){if(db.models.length>=MAX_MODELS)throw Error('Expression profile model limit reached');db.models.push(item);}else db.models[i]=item;
      if(active().key!==p.editorModelKey)throw Error('Active model changed; reload the model first');
      write(db);return {...m,profile};
    }
  };
}
