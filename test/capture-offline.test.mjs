import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const {createCaptureAssets,CAPTURE_SDK,CAPTURE_MODEL,CAPTURE_ASSETS}=createRequire(import.meta.url)('./.build/capture-assets.cjs');
const real=!!process.env.CAPTURE_SDK_FIXTURE&&!!process.env.CAPTURE_MODEL_FIXTURE;
const hash=b=>createHash('sha256').update(b).digest('hex');
test('manual stage survives worker recreation, strict bounded chunks/token/offset and explicit cancellation, no network',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'capture-manual-'));let calls=0;
 const make=()=>createCaptureAssets(dir,async()=>{calls++;throw Error('no network')});
 try{
  let a=make();assert.throws(()=>a.offlineBegin({sdkSize:3,modelSize:CAPTURE_MODEL.size}),/wrong file size/);
  const x=a.offlineBegin({sdkSize:CAPTURE_SDK.size,modelSize:CAPTURE_MODEL.size});assert.equal(x.phase,'offline');const token=x.token;
  const data=Buffer.from('abc').toString('base64');
  a=make();assert.equal(a.status().phase,'offline');assert.equal(a.status().done,0);
  for(const p of [{token:'wrong',id:'sdk',offset:0,data},{token,id:'../',offset:0,data},{token,id:'model',offset:0,data},{token,id:'sdk',offset:1,data},{token,id:'sdk',offset:0,data:'ABC='},{token,id:'sdk',offset:0,data:Buffer.alloc(50000).toString('base64')}])assert.throws(()=>a.offlineChunk(p));
  assert.equal(a.offlineChunk({token,id:'sdk',offset:0,data}).done,3);
  assert.throws(()=>a.offlineFinish({token}),/complete/);
  assert.equal(make().status().done,3);assert.equal(make().cancel().state,'cancelled');assert.equal(make().status().state,'idle');
  assert.equal(calls,0);assert.deepEqual(fs.readdirSync(dir),[]);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('online bridge wait returns terminal error, never a detached busy result',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'capture-online-'));
 try{const a=createCaptureAssets(dir,async()=>new Response('wrong'));const result=await a.startWait();assert.equal(result.state,'error');assert.match(result.error,/checksum/);assert.equal(a.status().state,'error');}
 finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('real pinned manual chunk and native-selection install; incorrect same-size bytes rejected; verified cache persists',{skip:!real},()=>{
 const sdk=fs.readFileSync(process.env.CAPTURE_SDK_FIXTURE),model=fs.readFileSync(process.env.CAPTURE_MODEL_FIXTURE);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'capture-manual-real-')),dir2=fs.mkdtempSync(path.join(os.tmpdir(),'capture-picker-real-'));let calls=0;
 const make=()=>createCaptureAssets(dir,async()=>{calls++;throw Error('no network')});
 const send=(buf,id,token)=>{for(let offset=0;offset<buf.length;offset+=49152)make().offlineChunk({token,id,offset,data:buf.subarray(offset,offset+49152).toString('base64')});};
 try{
  let x=make().offlineBegin({sdkSize:sdk.length,modelSize:model.length});
  const bad=Buffer.from(sdk);bad[30]^=1;send(bad,'sdk',x.token);send(model,'model',x.token);
  let result=make().offlineFinish({token:x.token});assert.equal(result.state,'error');assert.match(result.error,/checksum/);assert.deepEqual(fs.readdirSync(dir),[]);
  x=make().offlineBegin({sdkSize:sdk.length,modelSize:model.length});send(sdk,'sdk',x.token);send(model,'model',x.token);
  result=make().offlineFinish({token:x.token});assert.equal(result.state,'ready',result.error);assert.equal(make().status().state,'ready');
  for(const [id,p] of Object.entries(CAPTURE_ASSETS))assert.equal(hash(make().asset(id)),p.sha256);
  const picker=createCaptureAssets(dir2,async()=>{calls++;throw Error('no network')});assert.equal(picker.offlinePick([]).state,'cancelled');
  assert.throws(()=>picker.offlinePick([process.env.CAPTURE_SDK_FIXTURE]),/exactly/);
  assert.equal(picker.offlinePick([process.env.CAPTURE_SDK_FIXTURE,process.env.CAPTURE_MODEL_FIXTURE]).state,'ready');
  assert.equal(calls,0);
 }finally{fs.rmSync(dir,{recursive:true,force:true});fs.rmSync(dir2,{recursive:true,force:true});}
});
