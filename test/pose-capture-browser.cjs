// Run with Playwright and Chromium installed: node test/preview-browser.cjs [unpacked-plugin]
const fs = require('node:fs'), path = require('node:path'), os=require('node:os'), assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.resolve(process.argv[2]||'.');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'anim-studio-preview-browser-'));
process.env.APPDATA=tmp;
const sdk=fs.readFileSync(process.env.CAPTURE_SDK_FIXTURE),model=fs.readFileSync(process.env.CAPTURE_MODEL_FIXTURE);
const photo=path.resolve(process.env.CAPTURE_PHOTO_FIXTURE),mirror=path.resolve(process.env.CAPTURE_PHOTO2_FIXTURE),video=path.resolve(process.env.CAPTURE_VIDEO_FIXTURE);
const downloads=[],unexpected=[],offline=process.env.CAPTURE_SETUP_OFFLINE==="1";
globalThis.fetch=async (u,o={})=>{const url=String(u);downloads.push(url);assert.equal(o.method,"GET");assert.equal(o.redirect,"error");assert(!o.body);if(offline)throw Error("Fixture: connection refused");
 if(url==="https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-0.10.35.tgz")return new Response(sdk);
 if(url==="https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task")return new Response(model);
 throw Error("Unexpected backend network request");};
const {app,internals:I}=require(path.join(root,'dist/index.js'));
const pack=path.join(tmp,'astra','astra','config','companion','pack'),studio=path.join(pack,'animpacks','anim-studio');
const ch=path.join(pack,'characters','test-model');
fs.mkdirSync(ch,{recursive:true});fs.mkdirSync(path.join(studio,'clips','orig'),{recursive:true});
fs.writeFileSync(path.join(pack,'companion.toml'),'character="test-model"\n');
fs.writeFileSync(path.join(ch,'character.toml'),'[character]\nkind="vrm"\nname="Preview fixture"\nmodel="fixture.vrm"\naddons=["anim-studio"]\n');
const nodes=[], humanBones={};
function bone(name, parent, t){const i=nodes.length; nodes.push({name,translation:t});humanBones[name]={node:i};if(parent!=null)(nodes[parent].children||=[]).push(i);return i;}
const hips=bone('hips',null,[0,1,0]),sp=bone('spine',hips,[0,.2,0]),hd=bone('head',sp,[0,.6,0]);
for(const [s,d] of [['left',1],['right',-1]]) {
 const arm=bone(s+'UpperArm',sp,[d*.20,.35,0]), lower=bone(s+'LowerArm',arm,[d*.25,0,0]);bone(s+'Hand',lower,[d*.20,0,0]);
 const leg=bone(s+'UpperLeg',hips,[d*.12,-.1,0]), shin=bone(s+'LowerLeg',leg,[0,-.35,0]);bone(s+'Foot',shin,[0,-.35,.1]);
}
// Synthetic, deliberately out-of-frame triangle with emissive material.
const mi=nodes.length;nodes.push({name:'Preview mesh',translation:[0,1,0],mesh:0});
const vrm={asset:{version:'2.0'},scene:0,scenes:[{nodes:[hips,mi]}],nodes,extensionsUsed:['VRMC_vrm','KHR_materials_unlit'],extensions:{VRMC_vrm:{specVersion:'1.0',meta:{name:'Synthetic test',authors:['Test fixture'],licenseUrl:'https://vrm.dev/licenses/1.0/'},humanoid:{humanBones}}},meshes:[{primitives:[{attributes:{POSITION:0},material:0}]}],materials:[{doubleSided:true,pbrMetallicRoughness:{baseColorFactor:[1,.01,.7,1]},extensions:{KHR_materials_unlit:{}}}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[-.45,-.7,0],max:[.45,.8,0]}],bufferViews:[{buffer:0,byteOffset:0,byteLength:36}]};
fs.writeFileSync(path.join(ch,'fixture.vrm'),I.writeGlb(vrm,Buffer.from(new Float32Array([-.45,-.7,0,.45,-.7,0,0,.8,0]).buffer)));
const clip={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{name:'Hips',translation:[0,1,0]}],extensionsUsed:['VRMC_vrm_animation'],extensions:{VRMC_vrm_animation:{specVersion:'1.0',humanoid:{humanBones:{hips:{node:0}}}}},animations:[{samplers:[{input:0,output:1,interpolation:'LINEAR'}],channels:[{sampler:0,target:{node:0,path:'rotation'}}]}],accessors:[{bufferView:0,componentType:5126,count:2,type:'SCALAR',min:[0],max:[1]},{bufferView:1,componentType:5126,count:2,type:'VEC4'}],bufferViews:[{buffer:0,byteOffset:0,byteLength:8},{buffer:0,byteOffset:8,byteLength:32}]};
fs.writeFileSync(path.join(studio,'clips','orig','test.vrma'),I.writeGlb(clip,Buffer.from(new Float32Array([0,1,0,0,0,1,0,0,0,1]).buffer)));
const anim={id:'test',title:'Test preview',file:'test.vrma',kind:'vrma',enabled:true,speed:1,duration:1,idle:{on:false},music:{}};
I.saveDb({version:1,anims:[anim]});
(async()=>{
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
const page=await browser.newPage({viewport:{width:1100,height:700},locale:"ru-RU"});
const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')console.log('console:',m.text())});
const H=app.definition.ui.onCall;
const calls=[];let mockJob=null;
await page.exposeFunction('backendCall',async(m,p)=>{
 calls.push(m);if(m==='captureSetupV2Chunk'){assert(offline);assert(['sdk','model'].includes(p.id));const expected=p.id==='sdk'?sdk:model,actual=Buffer.from(p.data,'base64');assert.deepEqual(actual,expected.subarray(p.offset,p.offset+actual.length));}
 else if(/^capture/.test(m)){assert(!Object.keys(p||{}).some(k=>/media|image|video|landmark|data|bytes|file|path|url/i.test(k)),m+' must not transfer source media');}
 if(m==='walkPlace')return 'unknown';
 // Only OS-native actions are mocked: the actual local pack writer is still used.
 if(m==='apply'){I.writePack(I.loadDb());mockJob={id:'test-apply',done:true,result:{ok:true,pack:'test',clips:I.loadDb().anims.length,problems:[]}};return {id:mockJob.id};}
 if(m==='job')return mockJob;
 if(m==='pickFile')return {path:path.join(studio,'clips','orig','test.vrma')};
 if(/^capture/.test(m)||m==='readBlob'){
  const wire=await app.instance.handleCallFromUi({request:{method:m,paramsJson:JSON.stringify(p||{})}});
  if(wire.error)throw Error(wire.error);
  assert(wire.resultJson,m+' SDK resultJson should not be empty');
  // The host exposes parsed JSON to callBackend; cover some versions that
  // return the explicit transport envelope. Asset chunks are passed as normal parsed JSON.
  if(/^captureSetupV2/.test(m))return offline?{result:{resultJson:wire.resultJson}}:JSON.parse(wire.resultJson);
  return JSON.parse(wire.resultJson);
 }
 return H[m](p||{},{activeTriggers:[],fireTrigger:async()=>{},setVariable:async()=>{},log:async()=>{}});
});
await page.route('**/*',async route=>{
const u=new URL(route.request().url());
if(u.hostname==='astra-plugin.localhost')return route.fulfill({contentType:'application/javascript',body:'window.astra={callBackend:(m,p)=>window.backendCall(m,p)};window.__AS_DEBUG=true;'});
if(u.hostname==='host.local')return route.fulfill({contentType:'text/html',body:'<iframe sandbox="allow-scripts" src="http://astra-test.local/index.html" style="border:0;width:100vw;height:100vh"></iframe>'});
if(u.hostname==='astra-test.local'){const f=path.join(root,'ui',u.pathname.slice(1));if(!f.startsWith(path.join(root,'ui')+path.sep)||!fs.existsSync(f))return route.fulfill({status:404,body:''});return route.fulfill({contentType:({'.html':'text/html; charset=utf-8','.css':'text/css','.js':'application/javascript; charset=utf-8'})[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});}
unexpected.push(u.hostname);return route.abort();
});
await page.goto('http://host.local');const frame=page.frameLocator('iframe');
await frame.locator('.guide-steps .guide-step').first().waitFor();
await frame.locator('.guide-nav').getByRole('button',{name:'Анимации',exact:true}).click();
await frame.locator('.guide-nav').getByRole('button',{name:/Лаборатория/}).click();await frame.getByRole('tab',{name:'Создание и редактор'}).click();await frame.getByRole('button',{name:'Создать анимацию',exact:true}).click();
const pose=frame.locator('.pose-shell');await pose.locator('[data-a=save]:enabled').waitFor({timeout:30000});assert(await pose.evaluate(()=>window.__poseCreator.hipReady),'centered humanoid supports bounded hips correction');
const current=()=>pose.evaluate(()=>({tracks:JSON.stringify(window.__poseCreator.tracks),keys:JSON.stringify(window.__poseCreator.keys),pose:JSON.stringify(window.__poseCreator.draft),project:window.__poseCreator.projectId}));
const before=await current();
await pose.locator('[data-p=title]').fill('Previous unsaved project');await pose.locator('[data-p=title]').press('Tab');
await pose.locator('[data-a=capture]').click();const capture=pose.locator('.pose-capture-overlay');await capture.waitFor();
assert(calls.includes('captureSetupV2Status'));assert.deepEqual(downloads,[]);
await capture.locator('[data-mode=photo]').click();await capture.locator('[data-photo-file]').setInputFiles(photo);await capture.locator('[data-photo-duration]').fill('3');
assert(await capture.locator('[data-ac=analyze]').isDisabled());await capture.locator('[data-ac=setup]').click();
if(offline){await capture.locator('[data-setup-status]').getByText(/Fixture: connection refused/).waitFor({timeout:20000});await page.waitForTimeout(900);assert.match(await capture.locator('[data-setup-status]').innerText(),/connection refused/,'failed online setup stays visible');
 if(!await capture.locator('[data-offline-box]').evaluate(el=>el.open))await capture.locator('[data-offline-box] summary').click();await capture.locator('[data-offline-file=sdk]').setInputFiles(process.env.CAPTURE_SDK_FIXTURE);await capture.locator('[data-offline-file=model]').setInputFiles(process.env.CAPTURE_MODEL_FIXTURE);await capture.locator('[data-ac=offline-setup]').click();}
await capture.locator('[data-setup-status]').getByText(/Локальное распознавание установлено/).waitFor({timeout:120000});
assert.equal(downloads.length,offline?1:2);
await capture.locator('[data-ac=analyze]').click();await capture.locator('.pose-capture-result').waitFor({timeout:90000});assert.match(await capture.locator('[data-result-summary]').innerText(),/1\/1/);
await page.screenshot({path:process.env.CAPTURE_PHOTO_SCREENSHOT||path.join(tmp,'capture-photo.png')});
if(offline){assert(calls.includes('captureSetupV2Begin')&&calls.includes('captureSetupV2Finish'));assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);console.log('PASS failed online setup remains visible, browser selects and verifies exact offline files, then real local CPU photo inference with zero additional network');return;}

const prior=await current();await capture.locator('[data-ac=confirm]').click();const ask=frame.locator('.modal-bg');await ask.waitFor();await ask.locator('[data-a="0"]').click();await capture.getByText(/Текущий проект не изменён/).waitFor();assert.deepEqual(await current(),prior);
await capture.locator('[data-ac=confirm]').click();await ask.locator('[data-a="1"]').click();await capture.waitFor({state:'detached'});
const photoResult=await current();assert.notEqual(photoResult.keys,before.keys);assert.equal(photoResult.project,null);assert.equal(await pose.locator('[data-p=duration]').inputValue(),'3');
const ph=JSON.parse(photoResult.keys);assert.equal(ph.length,2);assert.deepEqual(ph[0].bones,ph[1].bones);assert(ph[0].bones.leftLowerLeg.every(Number.isFinite));
await page.screenshot({path:process.env.CAPTURE_POSE_SCREENSHOT||path.join(tmp,'capture-pose.png')});
assert.equal(downloads.length,2);console.log('PASS actual CPU photo inference, explicit setup, decline preserves current draft, accept creates new static project, zero network after setup');
// Sequence of two licensed photos, reorder and recognize both independently.
await pose.locator('[data-a=capture]').click();await capture.locator('[data-mode=photo]').click();await capture.locator('[data-photo-file]').setInputFiles([photo,mirror]);await capture.locator('[data-photo-duration]').fill('4');
await capture.locator('[data-photo-action=down][data-index="0"]').click();await capture.locator('[data-ac=analyze]').click();await capture.locator('.pose-capture-result').waitFor({timeout:90000});assert.match(await capture.locator('[data-result-summary]').innerText(),/2\/2/);
await capture.locator('[data-ac=confirm]').click();await ask.locator('[data-a="1"]').click();await capture.waitFor({state:'detached'});assert.equal(await pose.locator('[data-p=duration]').inputValue(),'4');assert.equal(downloads.length,2);
console.log('PASS ordered two-photo sequence real local inference, duration 4s and cache reuse');
// Video using genuine local decoder with 3-second trim and 10fps.
await pose.locator('[data-a=capture]').click();await capture.locator('[data-video-file]').setInputFiles(video);
await capture.locator('[data-video-info]').getByText(/s/).waitFor({timeout:30000});
await capture.locator('[data-trim-start]').fill('0');await capture.locator('[data-trim-end]').fill('3');await capture.locator('[data-fps]').selectOption('10');
await capture.locator('[data-ac=analyze]').click();await capture.locator('.pose-capture-result').waitFor({timeout:180000});
const summary=await capture.locator('[data-result-summary]').innerText();assert.match(summary,/\/31/);console.log('video inference:',summary);await page.screenshot({path:process.env.CAPTURE_VIDEO_SCREENSHOT||path.join(tmp,'capture-video.png')});
await capture.locator('[data-ac=confirm]').click();await ask.locator('[data-a="1"]').click();await capture.waitFor({state:'detached'});
const videoResult=await current();const authored=JSON.parse(videoResult.keys);assert(authored.length>=2&&authored.length<=120&&authored.at(-1).time===3);
assert.equal(downloads.length,2);
const baked=await pose.evaluate(()=>JSON.parse(JSON.stringify(window.__poseCreator.bakedKeys)));
assert(baked.every(k=>Object.values(k.bones).every(q=>q.every(Number.isFinite))));
const beforeCount=I.loadDb().anims.length;await pose.locator('[data-a=save]').click();await pose.waitFor({state:'detached'});assert.equal(I.loadDb().anims.length,beforeCount+1);
const added=I.loadDb().anims.at(-1);assert.equal(added.kind,'vrma');const stored=fs.readFileSync(path.join(studio,'clips','orig',added.file));
const info=I.vrmaInfo(stored);assert(info);assert.equal(Number(added.duration),3);assert(stored.length>128);
assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
console.log('PASS actual video decoding and CPU inference, baked finite quaternions, VRMA saved to new library entry, no external browser/backend calls after setup');
}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
