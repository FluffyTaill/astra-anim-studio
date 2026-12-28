// One-time, user-triggered setup of the official MediaPipe runtime and model.
// Never accepts user media or external URLs, never installs arbitrary code:
// both downloads and every extracted asset are pinned byte-for-byte.
import * as fs from "node:fs";
import * as path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { gunzipSync } from "node:zlib";

export const CAPTURE_SDK={url:"https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-0.10.35.tgz",size:10231005,sha256:"84597a25e13d123b5f4cbe768bb72e97a2c28c7a465f0ace287d8cbe5246bff0"};
export const CAPTURE_MODEL={url:"https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task",size:9398198,sha256:"5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1"};
export const CAPTURE_ASSETS={
 vision:{file:"vision_bundle.mjs",tarPath:"package/vision_bundle.mjs",size:136993,sha256:"55d7ab624fbb70dcc5adc4ae6d7ea9cfcb569139d3dbfbf2b1deafcb966bc0fe"},
 wasmLoader:{file:"vision_wasm_nosimd_internal.js",tarPath:"package/wasm/vision_wasm_nosimd_internal.js",size:321847,sha256:"438d1fe8ff7f4d946025bc211c291543c037d8a3785ed4eee60f1f521b236296"},
 wasm:{file:"vision_wasm_nosimd_internal.wasm",tarPath:"package/wasm/vision_wasm_nosimd_internal.wasm",size:10481398,sha256:"8a3092d34c79d3f57e6ba8592105e8a90f6b07c27891ffecd14cca428bfd3e31"},
 model:{file:"pose_landmarker_full.task",size:CAPTURE_MODEL.size,sha256:CAPTURE_MODEL.sha256}
} as const;
type Pin={size:number,sha256:string};
type DownloadPin=Pin&{url:string};
type TarPin=Pin&{tarPath:string};
type SetupState="idle"|"downloading"|"ready"|"error"|"cancelled";
type Setup={state:SetupState,done:number,total:number,phase:string,error:string};
const sha=(buf:Buffer)=>createHash("sha256").update(buf).digest("hex");
export function verifyPinned(buf:Buffer,pin:Pin,label="Asset"):Buffer {
 if(buf.length!==pin.size||sha(buf)!==pin.sha256)throw Error(label+" checksum mismatch; the file was not installed.");
 return buf;
}
function aborted(signal:AbortSignal){if(signal.aborted)throw new DOMException("Cancelled","AbortError");}
export async function fetchPinned(pin:DownloadPin,signal:AbortSignal,progress:(n:number)=>void,fetcher:typeof fetch=fetch){
 aborted(signal);
 const url=new URL(pin.url);if(url.protocol!=="https:"||url.username||url.password)throw Error("Invalid official download URL");
 const res=await fetcher(pin.url,{method:"GET",redirect:"error",cache:"no-store",credentials:"omit",signal});
 if(!res.ok||!res.body)throw Error("Official download failed (HTTP "+res.status+").");
 const reader=res.body.getReader(),pieces:Buffer[]=[];let total=0;
 try{for(;;){aborted(signal);const {done,value}=await reader.read();if(done)break;if(!value)continue;total+=value.byteLength;if(total>pin.size)throw Error("Official download exceeded expected size.");pieces.push(Buffer.from(value));progress(total);}}
 finally{try{await reader.cancel();}catch{}reader.releaseLock();}
 aborted(signal);
 return verifyPinned(Buffer.concat(pieces,total),pin,"Official download");
}
// Bounded tar parser. The SDK tarball itself is verified before extraction.
// Only exact pinned regular-file names are returned; paths are never used as
// filesystem destinations, links and aliases cannot satisfy an asset.
export function extractPinnedTar(tgz:Buffer,pins:Record<string,TarPin>,maxExpanded=64*1024*1024){
 const tar=gunzipSync(tgz,{maxOutputLength:maxExpanded}),result:Record<string,Buffer>={};
 const names=new Map(Object.entries(pins).map(([id,p])=>[p.tarPath,{id,p}]));
 const text=(start:number,end:number)=>tar.subarray(start,end).toString("utf8").replace(/\0.*$/s,"");
 for(let off=0;off+512<=tar.length;){
  const header=tar.subarray(off,off+512);if(header.every(b=>b===0))break;
  const name=text(off,off+100),prefix=text(off+345,off+500),file=prefix?prefix+"/"+name:name;
  const raw=header.subarray(124,136).toString("ascii").replace(/\0/g,"").trim();
  if(!/^[0-7]+$/.test(raw))throw Error("Invalid archive entry size");
  const size=parseInt(raw,8),type=header[156],next=off+512+Math.ceil(size/512)*512;
  if(!Number.isSafeInteger(size)||size<0||next>tar.length)throw Error("Truncated SDK archive");
  const match=names.get(file);
  if(match){if(type!==0&&type!==48||Object.hasOwn(result,match.id)||size!==match.p.size)throw Error("Unexpected SDK asset entry");result[match.id]=verifyPinned(Buffer.from(tar.subarray(off+512,off+512+size)),match.p,"SDK "+match.id);}
  off=next;
 }
 for(const id of Object.keys(pins))if(!Object.hasOwn(result,id))throw Error("SDK asset is missing: "+id);
 return result;
}
const entries=Object.entries(CAPTURE_ASSETS) as [keyof typeof CAPTURE_ASSETS,typeof CAPTURE_ASSETS[keyof typeof CAPTURE_ASSETS]][];
function checkDirectory(dir:string){if(fs.existsSync(dir)){const st=fs.lstatSync(dir);if(!st.isDirectory()||st.isSymbolicLink())throw Error("Invalid local detector folder");}}
function readVerified(dir:string,id:keyof typeof CAPTURE_ASSETS){
 const pin=CAPTURE_ASSETS[id],file=path.join(dir,pin.file);checkDirectory(dir);
 const l=fs.lstatSync(file);if(!l.isFile()||l.isSymbolicLink()||l.size!==pin.size)throw Error("Local detector asset missing or invalid.");
 const fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));
 try{const st=fs.fstatSync(fd);if(!st.isFile()||st.size!==pin.size)throw Error("Detector asset changed");const buf=Buffer.alloc(pin.size);let off=0;while(off<buf.length){const got=fs.readSync(fd,buf,off,buf.length-off,off);if(!got)throw Error("Incomplete local detector asset");off+=got;}return verifyPinned(buf,pin,"Local detector "+id);}
 finally{fs.closeSync(fd);}
}
// Keep the manual upload stage on disk, not only in the JavaScript worker:
// some native hosts restart a plugin between bridge calls. Only two fixed
// official archives, strict sizes, sequential chunks and a short-lived token.
const OFFLINE_CHUNK=48*1024,OFFLINE_TTL=30*60*1000;
const OFFLINE_FILES={sdk:{file:"sdk.tgz",pin:CAPTURE_SDK},model:{file:"model.task",pin:CAPTURE_MODEL}} as const;
const tokenPattern=/^[a-f0-9-]{36}$/;
function exactFields(input:any,keys:string[]){
 if(!input||typeof input!=="object"||Array.isArray(input)||![Object.prototype,null].includes(Object.getPrototypeOf(input))||Object.keys(input).some(k=>!keys.includes(k)))throw Error("Invalid offline setup request");
 return input;
}
function stageFileSize(file:string,max:number){
 const st=fs.lstatSync(file);if(!st.isFile()||st.isSymbolicLink()||st.size>max)throw Error("Invalid offline setup staging file");return st.size;
}
export function createCaptureAssets(dir:string,fetcher:typeof fetch=fetch){
 const total=CAPTURE_SDK.size+CAPTURE_MODEL.size,stage=path.join(dir,".offline-upload"),meta=path.join(stage,"session.json");
 let checked=false,controller:AbortController|null=null,job:Promise<Setup>|null=null;
 let info:Setup={state:"idle",done:0,total,phase:"",error:""};
 function state(state:SetupState,phase="",done=0,error=""):Setup{return {state,phase,done,total,error};}
 function inspect(){if(checked)return;checked=true;try{for(const [id] of entries)readVerified(dir,id);info=state("ready","ready",total);}catch{}}
 function stageInfo(){
  checkDirectory(dir);checkDirectory(stage);
  if(!fs.existsSync(stage))return null;
  stageFileSize(meta,512);const m=JSON.parse(fs.readFileSync(meta,"utf8"));
  if(!m||typeof m.token!=="string"||!tokenPattern.test(m.token)||!Number.isSafeInteger(m.expires)||m.expires<Date.now()||m.expires>Date.now()+OFFLINE_TTL)throw Error("Offline upload expired; select both files again.");
  const sdk=stageFileSize(path.join(stage,OFFLINE_FILES.sdk.file),CAPTURE_SDK.size),model=stageFileSize(path.join(stage,OFFLINE_FILES.model.file),CAPTURE_MODEL.size);
  if(model&&sdk!==CAPTURE_SDK.size)throw Error("Invalid manual upload stage");
  return {token:m.token,sdk,model};
 }
 function removeStage(){checkDirectory(dir);checkDirectory(stage);if(fs.existsSync(stage))fs.rmSync(stage,{recursive:true,force:true});}
 function status():Setup{
  inspect();
  if(!controller&&info.state!=="ready"){
   try{const u=stageInfo();if(u)info=state("downloading","offline",u.sdk+u.model);}
   catch(e){info=state("error","offline",0,String((e as Error).message||e).slice(0,240));}
  }
  return {...info};
 }
 function asset(id:unknown){if(typeof id!=="string"||!Object.hasOwn(CAPTURE_ASSETS,id))throw Error("Unknown local detector asset");try{return readVerified(dir,id as keyof typeof CAPTURE_ASSETS);}catch(e){if(!controller)info=state("error","verify",0,"Local detector files are missing or damaged; install them again.");throw e;}}
 function install(sdk:Buffer,model:Buffer,signal:AbortSignal){
  let tmp="";
  try{
   verifyPinned(sdk,CAPTURE_SDK,"Official SDK archive");verifyPinned(model,CAPTURE_MODEL,"Official model file");
   const tarPins=Object.fromEntries(entries.filter(([id])=>id!=="model").map(([id,p])=>[id,p])) as Record<string,TarPin>;
   const files={...extractPinnedTar(sdk,tarPins),model};
   for(const [id,p] of entries)verifyPinned(files[id],p,id);
   aborted(signal);checkDirectory(dir);fs.mkdirSync(dir,{recursive:true});checkDirectory(dir);
   tmp=fs.mkdtempSync(path.join(dir,".setup-"));
   for(const [id,p] of entries)fs.writeFileSync(path.join(tmp,p.file),files[id],{flag:"wx"});
   aborted(signal);
   for(const [id,p] of entries){const target=path.join(dir,p.file);let exists=false;try{const st=fs.lstatSync(target);exists=true;if(st.isDirectory())throw Error("Detector asset path is a directory");}catch(e){if((e as NodeJS.ErrnoException).code!=="ENOENT")throw e;}
     if(exists){try{readVerified(dir,id);continue;}catch{fs.unlinkSync(target);}}
     fs.renameSync(path.join(tmp,p.file),target);
   }
   for(const [id] of entries)readVerified(dir,id);
   info=state("ready","ready",total);
  }finally{if(tmp)try{fs.rmSync(tmp,{recursive:true,force:true});}catch{}}
 }
 function beginDownload():Promise<Setup>{
  inspect();if(job)return job;if(info.state==="ready")return Promise.resolve({...info});
  // A manual session must finish or be explicitly cancelled before network setup.
  try{if(stageInfo())return Promise.resolve(state("error","offline",0,"Cancel the manual upload before starting a download."));}
  catch(e){return Promise.resolve(state("error","offline",0,String((e as Error).message||e).slice(0,240)));}
  controller=new AbortController();const own=controller,signal=own.signal;
  info=state("downloading","sdk");
  let timedOut=false;
  const timer=setTimeout(()=>{timedOut=true;own.abort();},120_000);timer.unref?.();
  job=(async()=>{
   try{
    const sdk=await fetchPinned(CAPTURE_SDK,signal,n=>info.done=n,fetcher);
    info.phase="model";
    const model=await fetchPinned(CAPTURE_MODEL,signal,n=>info.done=CAPTURE_SDK.size+n,fetcher);
    aborted(signal);info.phase="verify";install(sdk,model,signal);
   }catch(e){info=state(timedOut?"error":signal.aborted?"cancelled":"error","",0,timedOut?"Download timed out. Use manual installation from the two official files.":signal.aborted?"":String((e as Error).message||e).slice(0,240));}
   finally{clearTimeout(timer);if(controller===own)controller=null;job=null;}
   return {...info};
  })();
  return job;
 }
 // Legacy in-process tests may watch immediate progress. Bridge awaits the
 // actual terminal result so a native worker cannot discard a detached job.
 function start():Setup{void beginDownload();return {...info};}
 function startWait():Promise<Setup>{return beginDownload();}
 function offlineBegin(input:any){
  const p=exactFields(input,["sdkSize","modelSize"]);
  if(p.sdkSize!==CAPTURE_SDK.size||p.modelSize!==CAPTURE_MODEL.size)throw Error("Select the exact official SDK archive and Full model (wrong file size).");
  inspect();if(controller)throw Error("Cancel the active download first.");
  if(info.state==="ready")return {...info,token:""};
  checkDirectory(dir);fs.mkdirSync(dir,{recursive:true});checkDirectory(dir);
  removeStage();fs.mkdirSync(stage);
  try{
   const token=randomUUID();fs.writeFileSync(meta,JSON.stringify({token,expires:Date.now()+OFFLINE_TTL}),{flag:"wx",mode:0o600});
   for(const f of Object.values(OFFLINE_FILES))fs.writeFileSync(path.join(stage,f.file),Buffer.alloc(0),{flag:"wx",mode:0o600});
   info=state("downloading","offline");return {...info,token};
  }catch(e){removeStage();throw e;}
 }
 function offlineChunk(input:any){
  const p=exactFields(input,["token","id","offset","data"]),u=stageInfo();
  if(controller||!u||p.token!==u.token)throw Error("Offline upload expired or changed; select both files again.");
  if(p.id!=="sdk"&&p.id!=="model")throw Error("Unknown offline setup file");
  const f=OFFLINE_FILES[p.id],offset=u[p.id];
  if(p.id==="model"&&u.sdk!==CAPTURE_SDK.size)throw Error("Upload the SDK archive first");
  if(!Number.isSafeInteger(p.offset)||p.offset!==offset||typeof p.data!=="string"||p.data.length===0||p.data.length>OFFLINE_CHUNK*4/3||p.data.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(p.data))throw Error("Invalid offline chunk or offset");
  const b=Buffer.from(p.data,"base64");
  if(!b.length||b.length>OFFLINE_CHUNK||b.toString("base64")!==p.data||offset+b.length>f.pin.size)throw Error("Invalid offline chunk bytes");
  const file=path.join(stage,f.file),fd=fs.openSync(file,fs.constants.O_WRONLY|(fs.constants.O_NOFOLLOW||0));
  try{
   const st=fs.fstatSync(fd);if(!st.isFile()||st.size!==offset)throw Error("Offline staging file changed");
   let written=0;while(written<b.length){const got=fs.writeSync(fd,b,written,b.length-written,offset+written);if(!got)throw Error("Offline upload write failed");written+=got;}
  }finally{fs.closeSync(fd);}
  info=state("downloading","offline",u.sdk+u.model+b.length);return {...info};
 }
 function offlineFinish(input:any){
  const p=exactFields(input,["token"]),u=stageInfo();
  if(controller||!u||p.token!==u.token)throw Error("Offline upload expired or changed; select both files again.");
  if(u.sdk!==CAPTURE_SDK.size||u.model!==CAPTURE_MODEL.size)throw Error("Upload both complete files first");
  try{
   info=state("downloading","verify",total);
   const sdk=fs.readFileSync(path.join(stage,OFFLINE_FILES.sdk.file)),model=fs.readFileSync(path.join(stage,OFFLINE_FILES.model.file));
   install(sdk,model,new AbortController().signal);
  }catch(e){info=state("error","offline",0,String((e as Error).message||e).slice(0,240));}
  finally{removeStage();}
  return {...info};
 }
 // Native file dialog returns the selection internally. This function is not
 // exposed as a path-taking bridge handler. No selected path is returned.
 function offlinePick(selected:unknown){
  if(controller)throw Error("Cancel the active download first.");
  inspect();if(info.state==="ready")return {...info};
  if(Array.isArray(selected)&&selected.length===0)return state("cancelled");
  if(!Array.isArray(selected)||selected.length!==2||!selected.every(x=>typeof x==="string"&&x.length>0&&x.length<32768))throw Error("Select exactly the SDK .tgz and model .task together.");
  const sdkPath=selected.find(x=>/\.tgz$/i.test(x)),modelPath=selected.find(x=>/\.task$/i.test(x));
  if(!sdkPath||!modelPath)throw Error("Select the SDK .tgz and Full model .task together.");
  function readSelected(file:string,pin:Pin,label:string){
   try{
    if(stageFileSize(file,pin.size)!==pin.size)throw Error("Wrong size");
    const fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));
    try{
     const st=fs.fstatSync(fd);if(!st.isFile()||st.size!==pin.size)throw Error("Wrong size");
     const buf=Buffer.alloc(pin.size);let off=0;while(off<buf.length){const got=fs.readSync(fd,buf,off,buf.length-off,off);if(!got)throw Error("Incomplete file");off+=got;}
     return verifyPinned(buf,pin,label);
    }finally{fs.closeSync(fd);}
   }catch{throw Error(label+" is not the exact official pinned file. Download it again from the official link.");}
  }
  try{
   const sdk=readSelected(sdkPath,CAPTURE_SDK,"SDK archive"),model=readSelected(modelPath,CAPTURE_MODEL,"Full model");
   removeStage();info=state("downloading","verify",total);install(sdk,model,new AbortController().signal);
  }catch(e){info=state("error","offline",0,String((e as Error).message||e).slice(0,240));}
  return {...info};
 }
 function cancel(){if(controller){controller.abort();return {...info};}
  if(info.state!=="ready"){removeStage();info=state("cancelled");}return {...info};
 }
 return {status,start,startWait,cancel,asset,offlineBegin,offlineChunk,offlineFinish,offlinePick};
}
