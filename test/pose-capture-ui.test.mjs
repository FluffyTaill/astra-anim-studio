import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CAPTURE_LIMITS,validateCaptureFiles,captureVideoTimes,capturePhotoTimes} from '../src/editor/pose-capture-ui.mjs';
test('capture file allowlist and exact limits, including mixed or disguised type rejection',()=>{
 const f=(name,type,size=100)=>({name,type,size});
 assert(validateCaptureFiles([f('clip.mp4','video/mp4')],'video').ok);
 assert(validateCaptureFiles([f('clip.MOV','')],'video').ok);
 assert(!validateCaptureFiles([f('clip.mp4','image/jpeg')],'video').ok);
 assert(!validateCaptureFiles([f('clip.webm','video/webm',CAPTURE_LIMITS.videoBytes+1)],'video').ok);
 assert(!validateCaptureFiles([f('a.mp4','video/mp4'),f('b.mp4','video/mp4')],'video').ok);
 assert(validateCaptureFiles([f('a.jpg','image/jpeg'),f('b.webp','image/webp')],'photo').ok);
 assert(!validateCaptureFiles([f('a.svg','image/svg+xml')],'photo').ok);
 assert(!validateCaptureFiles([f('a.jpg','image/jpeg',CAPTURE_LIMITS.photoBytes+1)],'photo').ok);
 const a=Array.from({length:24},(_,i)=>f(i+'.png','image/png'));assert(validateCaptureFiles(a,'photo').ok);assert(!validateCaptureFiles([f('x.png','image/png')],'photo',a).ok);
 assert(!validateCaptureFiles(Array.from({length:6},(_,i)=>f(i+'.png','image/png',CAPTURE_LIMITS.photoBytes)),'photo').ok);
});
test('video samples include trim endpoints, monotonically round timestamps and never exceed 451',()=>{
 for(const fps of [10,12,15]){const x=captureVideoTimes(8.13,38.13,fps);assert.equal(x[0],0);assert(Math.abs(x.at(-1)-30)<1e-8);assert(x.length<=451);assert(x.every((v,i)=>!i||Math.round(v*1000)>Math.round(x[i-1]*1000)));}
 const y=captureVideoTimes(1.05,4.27,12);assert(Math.abs(y.at(-1)-3.22)<1e-8);
 assert.throws(()=>captureVideoTimes(0,2.9,10));assert.throws(()=>captureVideoTimes(0,30.01,15));assert.throws(()=>captureVideoTimes(-1,4,10));assert.throws(()=>captureVideoTimes(0,10,60));
});
test('single photo retains static pose and sequence evenly spans duration',()=>{
 assert.deepEqual(capturePhotoTimes(1,3),[0]);assert.deepEqual(capturePhotoTimes(3,6),[0,3,6]);assert.deepEqual(capturePhotoTimes(2,60),[0,60]);
 assert.throws(()=>capturePhotoTimes(0,6));assert.throws(()=>capturePhotoTimes(25,6));assert.throws(()=>capturePhotoTimes(2,61));
});
test('retarget diagnostics show usable warning reasons without raw technical codes',async()=>{
 const {captureDiagnosticSummary}=await import('../src/editor/pose-capture-ui.mjs');
 const s=captureDiagnosticSummary({heldFrames:3,lowConfidenceFrames:5,upperBodyOnlyFrames:4,warnings:['keys-reduced','upper-body-only','occlusion-held','monocular-depth-estimate','unknown']},'ru');
 assert.match(s,/Кадров с удержанием: 3/);assert.match(s,/низкой уверенностью: 5/);assert.match(s,/верх тела: 4/);assert.match(s,/Число ключей уменьшено/);assert.match(s,/ноги удержаны/);assert.doesNotMatch(s,/keys-reduced|unknown/);
});
test('native bridge setup response accepts direct/wrapped JSON status, never treats errors or empty replies as success',async()=>{
 const {readCaptureSetupResponse}=await import('../src/editor/pose-capture-ui.mjs');
 assert.equal(readCaptureSetupResponse({state:'ready',done:1,total:1}).state,'ready');
 assert.equal(readCaptureSetupResponse({result:JSON.stringify({state:'downloading',phase:'sdk',token:'abc'})}).token,'abc');
 assert.equal(readCaptureSetupResponse({data:{state:'error',error:'HTTP 403'}}).error,'HTTP 403');
 assert.throws(()=>readCaptureSetupResponse({ok:false,error:'network denied'}),/network denied/);
 assert.throws(()=>readCaptureSetupResponse(undefined),/Invalid or empty/);
 assert.throws(()=>readCaptureSetupResponse({status:'success'}),/Invalid or empty/);
});
test('offline transfer sends only exact official file chunks to local bridge, monotonic offsets and terminal verification',async()=>{
 const {CAPTURE_OFFLINE_FILES,transferCaptureSetupOffline}=await import('../src/editor/pose-capture-ui.mjs');
 const sdkFile=new Blob([new Uint8Array(CAPTURE_OFFLINE_FILES.sdk.size)]),modelFile=new Blob([new Uint8Array(CAPTURE_OFFLINE_FILES.model.size)]);
 const pos={sdk:0,model:0},sizes={sdk:sdkFile.size,model:modelFile.size},trace=[],progress=[];let canceled=0;
 const call=async(method,p)=>{
  trace.push(method);if(method==='captureSetupOfflineBegin'){assert.deepEqual(p,{sdkSize:sdkFile.size,modelSize:modelFile.size});return {result:{state:'downloading',token:'test-token',done:0,total:sdkFile.size+modelFile.size,phase:'offline'}};}
  if(method==='captureSetupOfflineChunk'){assert.deepEqual(Object.keys(p).sort(),['data','id','offset','token']);assert.equal(p.token,'test-token');assert.equal(p.offset,pos[p.id]);const n=Buffer.from(p.data,'base64').length;assert(n>0&&n<=48*1024);pos[p.id]+=n;assert(pos[p.id]<=sizes[p.id]);return JSON.stringify({state:'downloading',done:pos.sdk+pos.model,total:sizes.sdk+sizes.model,phase:'offline'});}
  if(method==='captureSetupOfflineFinish'){assert.deepEqual(p,{token:'test-token'});assert.deepEqual(pos,sizes);return {state:'ready',done:pos.sdk+pos.model,total:pos.sdk+pos.model,phase:'ready'};}
  if(method==='captureSetupCancel'){canceled++;return {state:'cancelled'};}throw Error('unexpected bridge');
 };
 const r=await transferCaptureSetupOffline(call,{sdkFile,modelFile},{onStatus:s=>progress.push(s.done)});
 assert.equal(r.state,'ready');assert.equal(canceled,0);assert(progress.every((x,i)=>!i||x>=progress[i-1]));assert(trace.filter(x=>x==='captureSetupOfflineChunk').length>390);
 await assert.rejects(transferCaptureSetupOffline(call,{sdkFile:new Blob(['wrong']),modelFile}),/exact-size/);
});
test('offline transfer cancels partial local buffers on bridge rejection and AbortSignal',async()=>{
 const {CAPTURE_OFFLINE_FILES,transferCaptureSetupOffline}=await import('../src/editor/pose-capture-ui.mjs');
 const sdkFile=new Blob([new Uint8Array(CAPTURE_OFFLINE_FILES.sdk.size)]),modelFile=new Blob([new Uint8Array(CAPTURE_OFFLINE_FILES.model.size)]);let canceled=0;
 const call=async(m)=>{if(m==='captureSetupOfflineBegin')return {state:'downloading',token:'x'};if(m==='captureSetupOfflineChunk')throw Error('bridge rejected chunk');if(m==='captureSetupCancel'){canceled++;return {state:'cancelled'};}};
 await assert.rejects(transferCaptureSetupOffline(call,{sdkFile,modelFile}),/bridge rejected chunk/);assert.equal(canceled,1);
 const controller=new AbortController();await assert.rejects(transferCaptureSetupOffline(call,{sdkFile,modelFile},{signal:controller.signal,onStatus:()=>controller.abort()}),{name:'AbortError'});assert.equal(canceled,2);
});
test('v2 nested status, resultJson, mixed array/JSON/content envelopes; privacy-safe bounded shape diagnostics',async()=>{
 const {readCaptureSetupResponse:r,describeCaptureSetupResponse:d}=await import('../src/editor/pose-capture-ui.mjs');
 const expected={protocol:'anim-capture-setup/2',backend:'1.6.3-test.4',setup:{state:'ready',done:21,total:21,error:''}};
 for(const x of [expected,JSON.stringify(expected),{resultJson:JSON.stringify(expected)},{data:[{type:'text',text:JSON.stringify({result:expected})}]},{content:[{type:'image',unknown:'sensitive'},{type:'text',text:JSON.stringify(JSON.stringify({data:expected}))}]},[{result:[]},{response:{body:{payload:expected}}}]]) {
  const actual=r(x);assert.equal(actual.state,'ready');assert.equal(actual.protocol,'anim-capture-setup/2');assert.equal(actual.backend,'1.6.3-test.4');
 }
 const raw={data:[{type:'text',text:'PRIVATE-FILE C:\\secret\\private.vrm'},{token:'secret-token',private_key:'secret-value'}]};const shape=d(raw);
 assert.match(shape,/array\(2\)/);assert.match(shape,/token:string/);assert.doesNotMatch(shape,/PRIVATE|secret|private_key|private\.vrm/);
 assert.throws(()=>r(raw),e=>/Invalid/.test(e.message)&&e.setupShape===shape);
 assert.throws(()=>r({result:[{state:'ready'},{state:'error',error:'failure'}]}),/Conflicting/);
 assert.throws(()=>r({isError:true,content:[{type:'text',text:JSON.stringify(expected)}]}),/failed/);
 const cycle={};cycle.data=cycle;assert.throws(()=>r(cycle),/Invalid/);assert.match(d(cycle),/cycle/);
 assert.throws(()=>r('x'.repeat(70000)),e=>e.setupShape.includes('string(70000)')&&!e.setupShape.includes('xxxx'));
});
test('quality controls default to conservative stabilization, manual camera roll bounded and diagnostics readable',async()=>{
 const {captureQualityOptions:q,captureDiagnosticSummary:d}=await import('../src/editor/pose-capture-ui.mjs');
 assert.deepEqual(q(),{cameraRollDegrees:0,autoCameraRoll:false,stabilizeFeet:true,hipsMotion:false});
 assert.deepEqual(q({cameraRollDegrees:-100,autoCameraRoll:true,stabilizeFeet:false,hipsMotion:true}),{cameraRollDegrees:-100,autoCameraRoll:true,stabilizeFeet:false,hipsMotion:true});
 assert.equal(q({cameraRollDegrees:Infinity}).cameraRollDegrees,0);assert.equal(q({cameraRollDegrees:300}).cameraRollDegrees,180);
 const msg=d({cameraRollDegrees:-12,cameraRollSource:'auto',stabilizedFeet:4,warnings:['camera-roll-corrected','camera-roll-unreliable','foot-orientation-stabilized','foot-orientation-held']},'ru');assert.match(msg,/-12\.0°.*Автокоррекция/);assert.match(msg,/Коррекций стоп: 4/);assert.match(msg,/исходный наклон сохранён/);assert.match(msg,/поворот стоп/);
});
