import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
const base=fs.mkdtempSync(path.join(os.tmpdir(),'capture-setup-wire-'));process.env.APPDATA=base;
const require=createRequire(import.meta.url),originalFetch=globalThis.fetch;
// No test makes a real network call. The online failure path is deliberately
// mocked before loading the SDK-backed plugin.
globalThis.fetch=async()=>new Response('wrong official response');
const {app}=require('./.build/plugin.cjs');
after(()=>{globalThis.fetch=originalFetch;fs.rmSync(base,{recursive:true,force:true});});
const sdk=10231005,model=9398198,total=sdk+model;
async function wire(method,p={}){
 const r=await app.instance.handleCallFromUi({request:{method,paramsJson:JSON.stringify(p)}});
 assert.equal(r.error,'',r.error);
 assert.ok(r.resultJson.length>0&&r.resultJson.length<=4096,'bounded nonempty native resultJson: '+method);
 const v=JSON.parse(r.resultJson);
 assert.equal(v.protocol,'anim-capture-setup/2');assert.equal(v.backend,'1.6.5');
 assert.equal(Object.hasOwn(v,'error'),false);assert.equal(v.setup.total,total);
 return v.setup;
}
test('real Astra SDK handleCallFromUi serializes V2 success, progress and terminal errors',async()=>{
 // Exact SDK trap: top-level error object is interpreted as transport result,
 // not ordinary JSON. The new test.4 explicitly serializes the legacy method too.
 const old=await app.instance.handleCallFromUi({request:{method:'captureSetupStatus',paramsJson:'{}'}});
 assert.equal(old.error,'');assert.equal(JSON.parse(old.resultJson).state,'idle');assert.equal(JSON.parse(old.resultJson).error,'');
 const a=await wire('captureSetupV2Probe');assert.equal(a.state,'idle');assert.equal(a.error,'');
 const failed=await wire('captureSetupV2Start');assert.equal(failed.state,'error');assert.match(failed.error,/checksum/);
 const invalid=await wire('captureSetupV2Begin',{sdkSize:1,modelSize:model});assert.equal(invalid.state,'error');assert.equal(invalid.code,'SETUP_BEGIN_FAILED');assert.match(invalid.error,/wrong file size/);
 const begin=await wire('captureSetupV2Begin',{sdkSize:sdk,modelSize:model});assert.equal(begin.state,'downloading');assert.ok(begin.token);
 const chunk=await wire('captureSetupV2Chunk',{token:begin.token,id:'sdk',offset:0,data:'YWJj'});assert.equal(chunk.done,3);
 assert.equal((await wire('captureSetupV2Status')).done,3);
 const bad=await wire('captureSetupV2Finish',{token:begin.token});assert.equal(bad.state,'error');assert.match(bad.error,/complete/);
 assert.equal((await wire('captureSetupV2Cancel')).state,'cancelled');
 if(process.platform!=='win32'){const pick=await wire('captureSetupV2Pick');assert.equal(pick.state,'error');assert.equal(pick.code,'SETUP_PICK_FAILED');assert.match(pick.error,/Windows/);}
});
test('real pinned setup across SDK wire then actual asset token',{skip:!process.env.CAPTURE_SDK_FIXTURE||!process.env.CAPTURE_MODEL_FIXTURE},async()=>{
 const files=[['sdk',fs.readFileSync(process.env.CAPTURE_SDK_FIXTURE)],['model',fs.readFileSync(process.env.CAPTURE_MODEL_FIXTURE)]];
 const x=await wire('captureSetupV2Begin',{sdkSize:sdk,modelSize:model});
 for(const [id,b] of files)for(let offset=0;offset<b.length;offset+=49152)await wire('captureSetupV2Chunk',{token:x.token,id,offset,data:b.subarray(offset,offset+49152).toString('base64')});
 assert.equal((await wire('captureSetupV2Finish',{token:x.token})).state,'ready');
 assert.equal((await wire('captureSetupV2Probe')).state,'ready');
 const r=await app.instance.handleCallFromUi({request:{method:'captureAssetInfo',paramsJson:'{"id":"model"}'}});
 assert.equal(r.error,'');const asset=JSON.parse(r.resultJson);assert.equal(asset.size,model);
 let h=createHash('sha256');for(let offset=0;offset<asset.size;){const b=await app.instance.handleCallFromUi({request:{method:'readBlob',paramsJson:JSON.stringify({token:asset.token,offset})}});assert.equal(b.error,'');const buf=Buffer.from(JSON.parse(b.resultJson).data,'base64');assert.ok(buf.length);h.update(buf);offset+=buf.length;}
 assert.equal(h.digest('hex'),createHash('sha256').update(files[1][1]).digest('hex'));
});

test('online setup awaits actual terminal ready result over SDK wire with exact pinned fixture URLs',{skip:!process.env.CAPTURE_SDK_FIXTURE||!process.env.CAPTURE_MODEL_FIXTURE},async()=>{
 const fresh=fs.mkdtempSync(path.join(os.tmpdir(),'capture-setup-online-wire-'));const prior=process.env.APPDATA,calls=[];
 try{
  process.env.APPDATA=fresh;
  globalThis.fetch=async(url,options)=>{
   calls.push(url);assert.equal(options.redirect,'error');
   if(url==='https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-0.10.35.tgz')return new Response(fs.readFileSync(process.env.CAPTURE_SDK_FIXTURE));
   if(url==='https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task')return new Response(fs.readFileSync(process.env.CAPTURE_MODEL_FIXTURE));
   throw Error('unexpected URL');
  };
  delete require.cache[require.resolve('./.build/plugin.cjs')];
  const next=require('./.build/plugin.cjs').app;
  const r=await next.instance.handleCallFromUi({request:{method:'captureSetupV2Start',paramsJson:'{}'}});
  assert.equal(r.error,'');const v=JSON.parse(r.resultJson);assert.equal(v.setup.state,'ready',v.setup.error);assert.equal(v.setup.done,total);assert.equal(calls.length,2);
 }finally{process.env.APPDATA=prior;globalThis.fetch=originalFetch;fs.rmSync(fresh,{recursive:true,force:true});}
});
