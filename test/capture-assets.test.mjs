import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {createRequire} from 'node:module';
const {verifyPinned,extractPinnedTar,fetchPinned,createCaptureAssets,CAPTURE_SDK,CAPTURE_MODEL,CAPTURE_ASSETS}=createRequire(import.meta.url)('./.build/capture-assets.cjs');
const sha=b=>createHash("sha256").update(b).digest("hex");
const pin=(buf,tarPath)=>({size:buf.length,sha256:sha(buf),tarPath});
function archive(entries){const parts=[];for(const [name,data,type=48] of entries){const h=Buffer.alloc(512);h.write(name,0,100);h.write(data.length.toString(8).padStart(11,"0")+"\0",124,12);h[156]=type;parts.push(h,data,Buffer.alloc((512-data.length%512)%512));}parts.push(Buffer.alloc(1024));return gzipSync(Buffer.concat(parts));}
test("setup verifies bytes and extracts only fixed regular SDK assets",()=>{
 const a=Buffer.from("exact"),b=Buffer.from("other");
 const p={vision:pin(a,"package/vision_bundle.mjs")};
 assert.deepEqual(verifyPinned(a,p.vision),a);assert.throws(()=>verifyPinned(b,p.vision),/checksum/);
 assert.deepEqual(extractPinnedTar(archive([["../../outside",b],["package/vision_bundle.mjs",a]]),p).vision,a);
 assert.throws(()=>extractPinnedTar(archive([["package/vision_bundle.mjs",a,50]]),p),/Unexpected/);
 assert.throws(()=>extractPinnedTar(archive([["package/vision_bundle.mjs",a],["package/vision_bundle.mjs",a]]),p),/Unexpected/);
 assert.throws(()=>extractPinnedTar(archive([["random",a]]),p),/missing/);
 assert.throws(()=>extractPinnedTar(archive([["package/vision_bundle.mjs",a]]),p,64));
});
test("fixed download integrity, no redirects and cancellation",async()=>{
 const b=Buffer.from("safe fixture"),p={...pin(b),url:"https://example.invalid/fixed"},seen=[],steps=[];
 const get=async(u,o)=>{seen.push([u,o.method,o.redirect,o.credentials]);return new Response(b);};
 assert.deepEqual(await fetchPinned(p,new AbortController().signal,n=>steps.push(n),get),b);
 assert.deepEqual(seen,[[p.url,"GET","error","omit"]]);assert.equal(steps.at(-1),b.length);
 await assert.rejects(fetchPinned(p,new AbortController().signal,()=>{},async()=>new Response("changed bytes")),/checksum|exceeded/);
 const c=new AbortController();c.abort();await assert.rejects(fetchPinned(p,c.signal,()=>{},get),/Cancelled/);assert.equal(seen.length,1);
});
test("setup does not accept arbitrary ids or download during status query",async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"capture-cache-test-"));let calls=0;
 const a=createCaptureAssets(dir,async()=>{calls++;return new Response("wrong");});
 try{assert.equal(a.status().state,"idle");assert.equal(calls,0);assert.throws(()=>a.asset("../../x"),/Unknown/);
 a.start();for(let i=0;i<100&&a.status().state==="downloading";i++)await new Promise(r=>setTimeout(r,5));
 assert.equal(a.status().state,"error");assert.equal(calls,1);assert.equal(fs.readdirSync(dir).length,0);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test("actual pinned SDK/model installation and cache integrity, no live network",{skip:!process.env.CAPTURE_SDK_FIXTURE||!process.env.CAPTURE_MODEL_FIXTURE},async()=>{
 const sdk=fs.readFileSync(process.env.CAPTURE_SDK_FIXTURE),model=fs.readFileSync(process.env.CAPTURE_MODEL_FIXTURE);assert.equal(sha(sdk),CAPTURE_SDK.sha256);assert.equal(sha(model),CAPTURE_MODEL.sha256);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"capture-real-pins-"));const seen=[];
 const a=createCaptureAssets(dir,async(u,o)=>{seen.push(u);assert.equal(o.redirect,"error");assert.equal(o.method,"GET");if(u===CAPTURE_SDK.url)return new Response(sdk);if(u===CAPTURE_MODEL.url)return new Response(model);throw Error("unexpected network");});
 const wait=async()=>{for(let i=0;i<300&&a.status().state==="downloading";i++)await new Promise(r=>setTimeout(r,10));assert.equal(a.status().state,"ready",a.status().error);};
 try{assert.equal(a.status().state,"idle");a.start();await wait();assert.deepEqual(seen,[CAPTURE_SDK.url,CAPTURE_MODEL.url]);for(const [id,p] of Object.entries(CAPTURE_ASSETS))assert.equal(sha(a.asset(id)),p.sha256);
 const alter=a.asset("vision");alter[0]^=1;fs.writeFileSync(path.join(dir,CAPTURE_ASSETS.vision.file),alter);assert.throws(()=>a.asset("vision"),/checksum/);assert.equal(a.status().state,"error");a.start();await wait();assert.equal(sha(a.asset("vision")),CAPTURE_ASSETS.vision.sha256);assert.equal(seen.length,4);}
 finally{fs.rmSync(dir,{recursive:true,force:true});}
});
