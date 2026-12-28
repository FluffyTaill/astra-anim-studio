import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
const base=fs.mkdtempSync(path.join(os.tmpdir(),'capture-offline-bridge-'));
process.env.APPDATA=base;
const require=createRequire(import.meta.url),{app}=require('./.build/plugin.cjs');
const handlers=app.definition.ui.onCall;
const H=new Proxy(handlers,{get(target,m){const fn=target[m];return async params=>{const r=await fn(params);return r&&typeof r.resultJson==="string"?JSON.parse(r.resultJson):r;};}});
after(()=>fs.rmSync(base,{recursive:true,force:true}));
test('actual plugin UI bridge offline fallback enforces upload schema and returns progress',async()=>{
 const x=await H.captureSetupOfflineBegin({sdkSize:10231005,modelSize:9398198});assert.ok(x.token);assert.equal(x.phase,'offline');
 assert.equal((await H.captureSetupStatus({})).state,'downloading');
 await assert.rejects(H.captureSetupOfflineChunk({token:x.token,id:'sdk',offset:0,data:'YWJj',path:'/private/file'}),/Invalid/);
 const y=await H.captureSetupOfflineChunk({token:x.token,id:'sdk',offset:0,data:'YWJj'});assert.equal(y.done,3);
 assert.equal((await H.captureSetupStatus({})).done,3);
 await assert.rejects(H.captureSetupOfflineFinish({token:x.token}),/complete/);
 assert.equal((await H.captureSetupCancel({})).state,'cancelled');
});
test('actual plugin bridge installs exact official files then reads verified binary through token',{skip:!process.env.CAPTURE_SDK_FIXTURE||!process.env.CAPTURE_MODEL_FIXTURE},async()=>{
 const sdk=fs.readFileSync(process.env.CAPTURE_SDK_FIXTURE),model=fs.readFileSync(process.env.CAPTURE_MODEL_FIXTURE);
 const x=await H.captureSetupOfflineBegin({sdkSize:sdk.length,modelSize:model.length});
 for(const [id,b] of [['sdk',sdk],['model',model]])for(let offset=0;offset<b.length;offset+=49152)await H.captureSetupOfflineChunk({token:x.token,id,offset,data:b.subarray(offset,offset+49152).toString('base64')});
 const y=await H.captureSetupOfflineFinish({token:x.token});assert.equal(y.state,'ready',y.error);
 const info=await H.captureAssetInfo({id:'model'});assert.equal(info.size,model.length);
 let data=[];for(let offset=0;offset<info.size;){const b=Buffer.from((await H.readBlob({token:info.token,offset})).data,'base64');assert.ok(b.length);data.push(b);offset+=b.length;}
 assert.equal(createHash('sha256').update(Buffer.concat(data)).digest('hex'),createHash('sha256').update(model).digest('hex'));
 assert.deepEqual(await H.captureAssetRelease({token:info.token}),{ok:true});
});
