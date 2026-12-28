/* Local-only Pose Landmarker adapter for Anim Studio.
 * Upstream runtime @mediapipe/tasks-vision 0.10.35 and Full model float16/1
 * are acquired separately by the user's explicit setup action. No media or
 * landmarks are sent to that setup call. See MEDIAPIPE-SOURCES.txt.
 */
export const POSE_RUNTIME_ASSETS=Object.freeze({
  vision:{size:136993,sha256:"55d7ab624fbb70dcc5adc4ae6d7ea9cfcb569139d3dbfbf2b1deafcb966bc0fe",type:"application/javascript"},
  wasmLoader:{size:321847,sha256:"438d1fe8ff7f4d946025bc211c291543c037d8a3785ed4eee60f1f521b236296",type:"application/javascript"},
  wasm:{size:10481398,sha256:"8a3092d34c79d3f57e6ba8592105e8a90f6b07c27891ffecd14cca428bfd3e31",type:"application/wasm"},
  model:{size:9398198,sha256:"5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1",type:"application/octet-stream"},
});
const checkAbort=signal=>{if(signal?.aborted)throw new DOMException("Capture cancelled","AbortError");};
function bytesOf(x){
  if(x instanceof Uint8Array)return x;
  if(x instanceof ArrayBuffer)return new Uint8Array(x);
  if(ArrayBuffer.isView(x))return new Uint8Array(x.buffer,x.byteOffset,x.byteLength);
  throw Error("Capture asset must be binary bytes");
}
// Local SHA-256 fallback: Astra's opaque iframe may be an insecure context,
// where WebCrypto is disabled. The upstream byte identity must still be checked
// before evaluating JavaScript or passing model/WASM bytes to the loader.
const SHA_K=new Uint32Array([
  0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
  0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
  0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
  0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
  0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
  0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
  0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
  0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
]);
const rotr=(x,n)=>(x>>>n)|(x<<(32-n));
function sha256Local(bytes){
  const n=bytes.length,padded=new Uint8Array(Math.ceil((n+9)/64)*64),view=new DataView(padded.buffer);
  padded.set(bytes);padded[n]=0x80;
  view.setUint32(padded.length-8,Math.floor(n/536870912),false);
  view.setUint32(padded.length-4,(n*8)>>>0,false);
  const h=new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]),w=new Uint32Array(64);
  for(let off=0;off<padded.length;off+=64){
    for(let i=0;i<16;i++)w[i]=view.getUint32(off+i*4,false);
    for(let i=16;i<64;i++){
      const a=w[i-15],b=w[i-2];
      w[i]=((rotr(a,7)^rotr(a,18)^(a>>>3))+w[i-16]+(rotr(b,17)^rotr(b,19)^(b>>>10))+w[i-7])>>>0;
    }
    let a=h[0],b=h[1],c=h[2],d=h[3],e=h[4],f=h[5],g=h[6],v=h[7];
    for(let i=0;i<64;i++){
      const t1=(v+(rotr(e,6)^rotr(e,11)^rotr(e,25))+((e&f)^(~e&g))+SHA_K[i]+w[i])>>>0;
      const t2=((rotr(a,2)^rotr(a,13)^rotr(a,22))+((a&b)^(a&c)^(b&c)))>>>0;
      v=g;g=f;f=e;e=(d+t1)>>>0;d=c;c=b;b=a;a=(t1+t2)>>>0;
    }
    h[0]+=a;h[1]+=b;h[2]+=c;h[3]+=d;h[4]+=e;h[5]+=f;h[6]+=g;h[7]+=v;
  }
  return Array.from(h,x=>x.toString(16).padStart(8,"0")).join("");
}
async function verifiedBytes(id,original){
  const expect=POSE_RUNTIME_ASSETS[id],bytes=bytesOf(original);
  if(bytes.byteLength!==expect.size)throw Error("Capture asset size mismatch: "+id+"; reinstall the pinned runtime.");
  const hash=globalThis.crypto?.subtle?
    Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),v=>v.toString(16).padStart(2,"0")).join(""):sha256Local(bytes);
  if(hash!==expect.sha256)throw Error("Capture asset hash mismatch: "+id+"; reinstall the pinned runtime.");
  return bytes;
}
function assertLocalSource(source){
  if(!source||typeof source!=="object")throw Error("Choose a local image/video file first");
  if((typeof HTMLImageElement!=="undefined"&&source instanceof HTMLImageElement)||(typeof HTMLVideoElement!=="undefined"&&source instanceof HTMLVideoElement)){
    const src=source.currentSrc||source.src;
    if(src&&!/^(blob:|data:)/.test(src))throw Error("Capture accepts local media objects, not a remote URL");
    return;
  }
  for(const name of ["HTMLCanvasElement","OffscreenCanvas","ImageBitmap","ImageData","VideoFrame"]){
    const C=globalThis[name];if(typeof C==="function"&&source instanceof C)return;
  }
  throw Error("Unsupported local media source");
}
const cleanPoints=arr=>Array.isArray(arr)&&arr.length===33&&arr.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z))?
  arr.map(p=>({x:p.x,y:p.y,z:p.z,visibility:Number.isFinite(p.visibility)?p.visibility:0,presence:Number.isFinite(p.presence)?p.presence:undefined})):[];
/**
 * @param getAssetBytes async callback (id,signal) -> Uint8Array/ArrayBuffer.
 *   It must return bytes of the SHA-verified pinned asset from plugin-local
 *   storage, NOT download media, and must not accept arbitrary URLs.
 * @param modelBytes optional explicit model bytes instead of getAssetBytes("model").
 *   They are accepted only for the one pinned Full model.
 */
export async function createLocalPoseDetector({getAssetBytes,modelBytes=null,signal}={}){
  if(typeof getAssetBytes!=="function")throw TypeError("Capture needs the installed runtime asset bridge");
  const urls=[],makeURL=(id,bytes)=>{const u=URL.createObjectURL(new Blob([bytes],{type:POSE_RUNTIME_ASSETS[id].type}));urls.push(u);return u;};
  let detector=null,closed=false,runningMode="IMAGE",lastTimestamp=-Infinity,busy=false;
  try{
    checkAbort(signal);
    const load=async id=>{checkAbort(signal);const bytes=await verifiedBytes(id,id==="model"&&modelBytes!==null?modelBytes:await getAssetBytes(id,signal));checkAbort(signal);return bytes;};
    // Load only pinned local bytes. Explicit file paths prevent FilesetResolver
    // probing a remote CDN or selecting an unexpected runtime build.
    const visionURL=makeURL("vision",await load("vision"));
    const loaderURL=makeURL("wasmLoader",await load("wasmLoader"));
    const wasmURL=makeURL("wasm",await load("wasm"));
    const model=await load("model");
    const {PoseLandmarker}=await import(visionURL);checkAbort(signal);
    if(!PoseLandmarker)throw Error("Pinned Pose Landmarker export unavailable");
    detector=await PoseLandmarker.createFromOptions({wasmLoaderPath:loaderURL,wasmBinaryPath:wasmURL},{
      baseOptions:{modelAssetBuffer:model,delegate:"CPU"},
      runningMode,numPoses:1,minPoseDetectionConfidence:.5,minPosePresenceConfidence:.5,minTrackingConfidence:.5,outputSegmentationMasks:false
    });
    checkAbort(signal);
    return {
      async detect(source,timestampMs=undefined,{signal:scanSignal,mode}={}){
        checkAbort(signal);checkAbort(scanSignal);
        if(closed)throw Error("Capture detector is closed");
        if(busy)throw Error("Capture is already processing a frame");
        assertLocalSource(source);
        const wanted=mode===undefined?(timestampMs===undefined?"IMAGE":"VIDEO"):String(mode).toUpperCase();
        if(wanted!=="IMAGE"&&wanted!=="VIDEO")throw Error("Invalid capture mode");
        if(wanted==="VIDEO"&&(!Number.isFinite(timestampMs)||timestampMs<0||(runningMode==="VIDEO"&&timestampMs<=lastTimestamp)))throw Error("Video timestamps must increase (milliseconds)");
        busy=true;
        try{
          if(wanted!==runningMode){await detector.setOptions({runningMode:wanted});runningMode=wanted;lastTimestamp=-Infinity;}
          if(closed)throw Error("Capture detector is closed");
          checkAbort(signal);checkAbort(scanSignal);
          const result=wanted==="IMAGE"?detector.detect(source):detector.detectForVideo(source,timestampMs);
          if(wanted==="VIDEO")lastTimestamp=timestampMs;
          checkAbort(signal);checkAbort(scanSignal);
          const landmarks=cleanPoints(result.landmarks?.[0]),worldLandmarks=cleanPoints(result.worldLandmarks?.[0]);
          return landmarks.length===33&&worldLandmarks.length===33?{landmarks,worldLandmarks}:{landmarks:[],worldLandmarks:[]};
        } finally{busy=false;}
      },
      close(){if(closed)return;closed=true;try{detector?.close();}finally{for(const u of urls)URL.revokeObjectURL(u);urls.length=0;detector=null;}}
    };
  }catch(err){
    try{detector?.close();}catch{}for(const u of urls)URL.revokeObjectURL(u);
    throw err;
  }
}
