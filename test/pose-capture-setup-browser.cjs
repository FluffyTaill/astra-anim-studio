const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {chromium}=require('playwright');
const mod=fs.readFileSync(path.resolve(__dirname,'../src/editor/pose-capture-ui.mjs'),'utf8');
// Generated test fixtures only: two sparse zero-filled files exercise size gating, not hashes.
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'anim-capture-setup-')),fixture=f=>path.join(tmp,f);
fs.writeFileSync(fixture('first.png'),Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAACXBIWXMAAAABAAAAAQBPJcTWAAAAcElEQVR4nO3PAQkAAAyEwO/febAYIggXQHebGl/QgBxf0IAcX9CAHF/QgBxf0IAcX9CAHF/QgBxf0IAcX9CAHF/QgBxf0IAcX9CAHF/QgBxf0IAcX9CAHF/QgBxf0IAcX9CAHF/QgBxf0IAcX9CA3ANcoNDiu2vTdwAAAABJRU5ErkJggg==','base64'));
for(const [f,size] of [['tasks-vision-0.10.35.tgz',10231005],['pose_landmarker_full.task',9398198]]){fs.writeFileSync(fixture(f),'');fs.truncateSync(fixture(f),size);}
const html=`<!DOCTYPE html><html><head><style>body{margin:0;--text:#e9e9ee;--muted:#a9acb8;--card:#252835;--raised:#393d4a;--line:#4c5060;--line2:#4c5060;--accent:#956cf8;--accent-soft:#4a356e;--accent-text:#ddd0fc}button{background:#393d4a;color:white;border:1px solid #67697a;border-radius:4px}button.primary{background:#7444bc}#parent{height:100vh;position:relative;}button,input,select{font:inherit}</style></head><body><main id="parent"></main><script type=module>
import {openPoseCapture} from './capture.mjs';window.trace={online:0,native:0,offline:[],source:[],cancel:0,polls:0};
const total=10231005+9398198;const status=(state,phase='',done=0,error='')=>({state,phase,done,total,error});
window.setup=status('idle');window.behavior='throw';window.nativeBehavior='cancel';window.statusMode='wrapped';window.probeVersion='1.6.5';const envelope=s=>({content:[{type:'text',text:JSON.stringify({resultJson:JSON.stringify({protocol:'anim-capture-setup/2',backend:probeVersion,setup:s})})}]});
const sleep=t=>new Promise(r=>setTimeout(r,t));window.open=()=>{window.handle=openPoseCapture({parent:document.querySelector('#parent'),lang:'en',probeSetup:()=>envelope(setup),getSetup:()=>{trace.polls++;return statusMode==='invalid'?{data:[{text:'PRIVATE-STATUS-BODY',token:'secret-token'}]}:envelope(setup);},startSetup:async()=>{trace.online++;
 if(behavior==='throw')throw Error('HTTP 403 blocked native download');
 if(behavior==='invalid'){setup=status('idle');return {data:[{text:'PRIVATE-ACTION-BODY'}]};}
 if(behavior==='recover'){setup=status('ready','ready',total);return undefined;}
 if(behavior==='idle')return {data:status('idle')};
 if(behavior==='long'){setup=status('downloading','sdk',2097152);await sleep(1250);setup=status('downloading','model',12582912);await sleep(1150);setup=status('ready','ready',total);return {result:setup};}
 return status('error','','0','unknown test mode');
},cancelSetup:async()=>{trace.cancel++;setup=status('cancelled');return setup;},pickOfflineSetup:async()=>{trace.native++;if(nativeBehavior==='cancel'){setup=status('cancelled');return {result:setup};}setup=status('ready','ready',total);return setup;},
startOfflineSetup:async({sdkFile,modelFile},{signal,onStatus})=>{trace.offline.push({sdk:sdkFile.size,model:modelFile.size,keys:Object.keys({sdkFile,modelFile}).sort(),aborted:signal.aborted});setup=status('downloading','offline',5242880);onStatus(setup);await sleep(250);setup=status('ready','ready',total);onStatus(setup);return setup;},openSetupSource:async id=>{trace.source.push(id);return id==='model'?{ok:false,error:'native opener blocked'}:{ok:true};},
createDetector:async()=>({detect:async()=>({}),close(){}}),retarget:()=>({}),onConfirm:()=>true});};open();
</script></body></html>`;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/tmp/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage({viewport:{width:430,height:680}}),errors=[],requests=[];page.on('pageerror',e=>errors.push(String(e)));page.on('request',r=>requests.push(r.url()));
  await page.route('http://capture.test/**',r=>r.fulfill({contentType:r.request().url().endsWith('.mjs')?'application/javascript; charset=utf-8':'text/html; charset=utf-8',body:r.request().url().endsWith('.mjs')?mod:html}));
  await page.goto('http://capture.test/');const modal=page.locator('.pose-capture-dialog'),status=modal.locator('[data-setup-status]'),setupBtn=modal.locator('[data-ac=setup]'),analyze=modal.locator('[data-ac=analyze]');
  await modal.locator('[data-mode=photo]').click();await modal.locator('[data-photo-file]').setInputFiles(fixture('first.png'));await modal.locator('.pose-capture-item').waitFor();
  const original=await modal.elementHandle(),photo=await modal.locator('.pose-capture-item').elementHandle();
  assert.equal(await page.evaluate(()=>trace.online),0);assert(await analyze.isDisabled());
  await setupBtn.click();await status.getByText('HTTP 403 blocked native download',{exact:false}).waitFor();assert.equal(await setupBtn.textContent(),'Retry installation');
  await modal.locator('[data-ac=setup-refresh]').click();await page.waitForFunction(()=>trace.polls>=2);assert.match(await status.textContent(),/HTTP 403 blocked native download/);
  assert(await original.evaluate(n=>n.isConnected));assert(await photo.evaluate(n=>n.isConnected),'no modal or photo list rebuild from polling');
  await page.evaluate(()=>{behavior='idle'});await setupBtn.click();await status.getByText(/Installation did not start/).waitFor();assert.equal(await setupBtn.textContent(),'Retry installation');
  const box=modal.locator('[data-offline-box]');assert(await box.evaluate(e=>e.open),'offline option opens after online error');
  assert.match(await box.locator('[data-offline-url=sdk]').inputValue(),/registry\.npmjs\.org\/@mediapipe\/tasks-vision/);
  await box.locator('[data-ac=offline-source][data-source=sdk]').click();await page.waitForFunction(()=>trace.source.length===1);
  await box.locator('[data-ac=offline-source][data-source=model]').click();await box.locator('[data-offline-status]').getByText(/native opener blocked/).waitFor();assert.deepEqual(await page.evaluate(()=>trace.source),['sdk','model']);
  await box.locator('[data-ac=copy-model]').click();await box.locator('[data-offline-status]').getByText(/Link selected|Link copied/).waitFor();
  await box.locator('[data-ac=offline-pick]').click();await status.getByText('Installation canceled.',{exact:true}).waitFor();assert.equal(await page.evaluate(()=>trace.native),1);
  // Online bridge remains pending while status reports both download stages.
  await page.evaluate(()=>{behavior='long';setup={state:'idle'};});await setupBtn.click();await status.getByText(/Downloading official SDK/).waitFor();assert.match(await status.textContent(),/2\.0 \/ 18\.7 MB/);
  await status.getByText(/Downloading recognition model/).waitFor();await status.getByText('Local recognition is installed.',{exact:true}).waitFor();assert(!(await analyze.isDisabled()));
  assert(await original.evaluate(n=>n.isConnected));assert(await photo.evaluate(n=>n.isConnected));
  await modal.locator('[data-ac=close]').click();await modal.waitFor({state:'detached'});
  // Native two-file picker successful, then no automatic network/install on reopening.
  await page.evaluate(()=>{setup={state:'idle'};nativeBehavior='ready';open();});await modal.locator('[data-offline-box] summary').click();await modal.locator('[data-ac=offline-pick]').click();await status.getByText('Local recognition is installed.',{exact:true}).waitFor();assert.equal(await page.evaluate(()=>trace.native),2);
  await modal.locator('[data-ac=close]').click();await modal.waitFor({state:'detached'});
  // Browser fallback exact two pinned sizes, wrong file denied before callback.
  await page.evaluate(()=>{setup={state:'idle'};open();});await modal.locator('[data-offline-box] summary').click();
  const install=modal.locator('[data-ac=offline-setup]');assert(await install.isDisabled());
  await modal.locator('[data-offline-file=sdk]').setInputFiles(fixture('first.png'));await modal.locator('[data-offline-status]').getByText(/Wrong size/).waitFor();assert(await install.isDisabled());
  await modal.locator('[data-offline-file=sdk]').setInputFiles(fixture('tasks-vision-0.10.35.tgz'));assert(await install.isDisabled());
  await modal.locator('[data-offline-file=model]').setInputFiles(fixture('pose_landmarker_full.task'));assert(!(await install.isDisabled()));
  await install.click();await status.getByText('Local recognition is installed.',{exact:true}).waitFor();assert.deepEqual(await page.evaluate(()=>trace.offline),[{sdk:10231005,model:9398198,keys:['modelFile','sdkFile'],aborted:false}]);
  await modal.locator('[data-ac=close]').click();await modal.waitFor({state:'detached'});
  // Malformed action and status remain distinct; no raw sensitive text in history.
  await page.evaluate(()=>{setup={state:'idle'};behavior='invalid';statusMode='invalid';probeVersion='1.6.2-test.3';open();});
  await modal.locator('[data-setup-probe-warning]').getByText(/version mismatch/).waitFor();
  await setupBtn.click();await status.getByText(/captureSetupV2Start.*Invalid/).waitFor();
  const history=modal.locator('[data-setup-history]');await page.waitForFunction(()=>document.querySelector('[data-setup-history]').value.includes('captureSetupV2Status invalid'));
  const log=await history.inputValue();assert.match(log,/captureSetupV2Start invalid/);assert.match(log,/captureSetupV2Probe idle.*backend=1\.6\.2-test\.3/);assert.doesNotMatch(log,/PRIVATE|secret-token/);
  await modal.locator('[data-ac=setup-copy-diag]').click();await modal.locator('[data-setup-copy-result]').getByText(/Text selected|Diagnostics copied/).waitFor();
  // Independent status check is authoritative if action returned no payload.
  await page.evaluate(()=>{behavior='recover';statusMode='wrapped';probeVersion='1.6.5';});await setupBtn.click();
  await status.getByText('Local recognition is installed.',{exact:true}).waitFor();await modal.locator('[data-ac=setup-refresh]').click();await page.waitForFunction(()=>document.querySelector('[data-setup-probe-warning]').hidden);
  assert(await modal.evaluate(e=>e.scrollWidth<=e.clientWidth+2));assert.deepEqual(errors,[]);assert(requests.every(x=>x.startsWith('http://capture.test/')||x.startsWith('blob:')));
  console.log('PASS actual Chromium setup lifecycle: sticky native 403 across idle polls, explicit idle/no-start error, no modal/media rebuild, official source enum/copy fallback, native picker cancel/success, pending online stage+MB progress, browser offline exact-size gating, nested V2 mixed envelope, diagnostics privacy, status recovery after empty action, probe mismatch/recovery, no external traffic');
 }finally{await browser.close();fs.rmSync(tmp,{recursive:true,force:true});}
})().catch(err=>{console.error(err);process.exitCode=1;});
