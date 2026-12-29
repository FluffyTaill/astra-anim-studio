// Run with Playwright and Chromium installed: node test/preview-browser.cjs [unpacked-plugin]
const fs = require('node:fs'), path = require('node:path'), os=require('node:os'), assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.resolve(process.argv[2]||'.');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'anim-studio-preview-browser-'));
process.env.APPDATA=tmp;
const {app,internals:I}=require(path.join(root,'dist/index.js'));
const pack=path.join(tmp,'astra','astra','config','companion','pack'),studio=path.join(pack,'animpacks','anim-studio');
const ch=path.join(pack,'characters','test-model');
fs.mkdirSync(ch,{recursive:true});fs.mkdirSync(path.join(studio,'clips','orig'),{recursive:true});
fs.writeFileSync(path.join(pack,'companion.toml'),'character="test-model"\n');
fs.writeFileSync(path.join(ch,'character.toml'),'[character]\nkind="vrm"\nname="Preview fixture"\nmodel="fixture.vrm"\naddons=["anim-studio"]\n');
const nodes=[], humanBones={};
function bone(name, parent, t){const i=nodes.length; nodes.push({name,translation:t});humanBones[name]={node:i};if(parent!=null)(nodes[parent].children||=[]).push(i);return i;}
const hips=bone('hips',null,[8,6,0]),sp=bone('spine',hips,[0,.2,0]),hd=bone('head',sp,[0,.6,0]);
for(const [s,d] of [['left',1],['right',-1]]) {
 const arm=bone(s+'UpperArm',sp,[d*.20,.35,0]), lower=bone(s+'LowerArm',arm,[d*.25,0,0]);const hand=bone(s+'Hand',lower,[d*.20,0,0]);for(const f of ['Index','Middle','Ring','Little']){const p=bone(s+f+'Proximal',hand,[d*.055,0,.025]);const m=bone(s+f+'Intermediate',p,[d*.035,0,0]);bone(s+f+'Distal',m,[d*.025,0,0]);}
 const leg=bone(s+'UpperLeg',hips,[d*.12,-.1,0]), shin=bone(s+'LowerLeg',leg,[0,-.35,0]);bone(s+'Foot',shin,[0,-.35,.1]);
}
// Synthetic, deliberately out-of-frame triangle with emissive material.
const mi=nodes.length;nodes.push({name:'Preview mesh',translation:[8,6,0],mesh:0});
const vrm={asset:{version:'2.0'},scene:0,scenes:[{nodes:[hips,mi]}],nodes,extensionsUsed:['VRMC_vrm','KHR_materials_unlit'],extensions:{VRMC_vrm:{specVersion:'1.0',meta:{name:'Synthetic test',authors:['Test fixture'],licenseUrl:'https://vrm.dev/licenses/1.0/'},humanoid:{humanBones}}},meshes:[{primitives:[{attributes:{POSITION:0},material:0}]}],materials:[{doubleSided:true,pbrMetallicRoughness:{baseColorFactor:[1,.01,.7,1]},extensions:{KHR_materials_unlit:{}}}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[-.45,-.7,0],max:[.45,.8,0]}],bufferViews:[{buffer:0,byteOffset:0,byteLength:36}]};
vrm.extensions.VRMC_vrm.expressions={preset:{blink:{isBinary:false},aa:{isBinary:false}}};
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
await page.exposeFunction('backendCall',(m,p)=>{
 calls.push(m);
 if(m==='walkPlace')return 'unknown';
 // Only OS-native actions are mocked: the actual local pack writer is still used.
 if(m==='apply'){I.writePack(I.loadDb());mockJob={id:'test-apply',done:true,result:{ok:true,pack:'test',clips:I.loadDb().anims.length,problems:[]}};return {id:mockJob.id};}
 if(m==='job')return mockJob;
 if(m==='pickFile')return {path:path.join(studio,'clips','orig','test.vrma')};
 return H[m](p||{},{activeTriggers:[],fireTrigger:async()=>{},setVariable:async()=>{},log:async()=>{}});
});
await page.route('**/*',async route=>{
const u=new URL(route.request().url());
if(u.hostname==='astra-plugin.localhost')return route.fulfill({contentType:'application/javascript',body:'window.astra={callBackend:(m,p)=>window.backendCall(m,p)};window.__AS_DEBUG=true;'});
if(u.hostname==='host.local')return route.fulfill({contentType:'text/html',body:'<iframe sandbox="allow-scripts" src="http://astra-test.local/index.html" style="border:0;width:100vw;height:100vh"></iframe>'});
if(u.hostname==='astra-test.local'){const f=path.join(root,'ui',u.pathname.slice(1));if(!f.startsWith(path.join(root,'ui')+path.sep)||!fs.existsSync(f))return route.fulfill({status:404,body:''});return route.fulfill({contentType:({'.html':'text/html; charset=utf-8','.css':'text/css','.js':'application/javascript; charset=utf-8'})[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});}
return route.abort();
});
await page.goto('http://host.local');const frame=page.frameLocator('iframe');
await frame.locator('.guide-steps .guide-step').first().waitFor();await frame.locator('.guide-nav').getByRole('button',{name:'Анимации',exact:true}).click();
await frame.locator('.guide-nav').getByRole('button',{name:/Лаборатория/}).click();await frame.getByRole('tab',{name:'Создание и редактор'}).click();await frame.getByRole('button',{name:'Создать анимацию',exact:true}).click();const pose=frame.locator('.pose-shell');
await pose.locator('[data-a=save]:enabled').waitFor({timeout:30000});
const undoBtn=pose.locator('[data-a=undo]'),redoBtn=pose.locator('[data-a=redo]');
const current=()=>pose.evaluate(()=>JSON.stringify(window.__poseCreator.draft));
const tracks=()=>pose.evaluate(()=>JSON.parse(JSON.stringify(window.__poseCreator.tracks)));
const keys=()=>pose.evaluate(()=>JSON.stringify(window.__poseCreator.keys));
const time=async t=>{const el=pose.locator('.pose-time');await el.fill(String(t));await el.press('Tab');};
assert(await undoBtn.isDisabled());await pose.locator('[data-bake-foot]').check();assert(await undoBtn.isEnabled());await page.keyboard.press('Control+z');assert.equal(await pose.locator('[data-bake-foot]').isChecked(),false);
console.log('PASS bake undo enabled and keyboard from checkbox');await page.setViewportSize({width:1200,height:800});
async function dragGizmo(axis,mode,motion=null){
 const canvas=pose.locator('.ed-view canvas'), rect=await canvas.boundingBox();
 const hit=await canvas.evaluate(async(el,{axis,mode})=>{
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  const e=window.__poseCreator,p=e.proxy.position.clone().project(e.camera),cx=(p.x+1)*el.clientWidth/2,cy=(1-p.y)*el.clientHeight/2;
  for(let radius=axis==="XYZ"?2:14;radius<Math.min(160,el.clientHeight*.44);radius+=3)for(let angle=0;angle<Math.PI*2;angle+=Math.PI/24){
   const x=cx+radius*Math.cos(angle),y=cy+radius*Math.sin(angle);
   if(x<10||y<10||x>el.clientWidth-10||y>el.clientHeight-10)continue;
   e.gizmo.pointerHover({x:x/el.clientWidth*2-1,y:1-y/el.clientHeight*2,button:-1});
   if(e.gizmo.axis===axis)return {x,y,cx,cy};
  }return null;
 },{axis,mode});
 assert(hit,`visible ${mode} ${axis} axis`);
 const before=await canvas.evaluate(()=>({cam:window.__poseCreator.camera.position.toArray(),q:window.__poseCreator.proxy.quaternion.toArray()}));
 await page.mouse.move(rect.x+hit.x,rect.y+hit.y);await page.mouse.down();
 assert(await canvas.evaluate(()=>window.__poseCreator.dragging),'actual gizmo pointer drag started');
 const dx=motion?.[0]??(mode==='rotate'?-(hit.y-hit.cy)*.45:18),dy=motion?.[1]??(mode==='rotate'?(hit.x-hit.cx)*.45:0);
 await page.mouse.move(rect.x+hit.x+dx,rect.y+hit.y+dy,{steps:7});await page.mouse.up();
 const after=await canvas.evaluate(()=>({cam:window.__poseCreator.camera.position.toArray(),q:window.__poseCreator.proxy.quaternion.toArray()}));
 assert.deepEqual(after.cam,before.cam,'camera must not move during gizmo drag');assert(!await canvas.evaluate(()=>window.__poseCreator.dragging));
 return {before,after};
}

const before=await current();await dragGizmo('Z','rotate');const after=await current();assert.notEqual(before,after);
assert(await pose.locator('.ed-view canvas').evaluate(el=>document.activeElement===el),'actual gizmo takes document focus');
await page.keyboard.press('Control+z');assert.equal(await current(),before);await page.keyboard.press('Control+Shift+z');assert.equal(await current(),after);
await pose.locator('.ed-view canvas').dispatchEvent('keydown',{key:'я',code:'KeyZ',ctrlKey:true,bubbles:true,cancelable:true});assert.equal(await current(),before);await redoBtn.click();assert.equal(await current(),after);

await pose.locator('[data-p=title]').focus();await page.keyboard.press('Control+z');assert.equal(await current(),after);
await pose.locator('[data-a=rotate]').focus();await pose.locator('[data-a=rotate]').dispatchEvent('keydown',{key:'я',code:'KeyZ',ctrlKey:true,bubbles:true,cancelable:true});
assert.equal(await current(),before);await redoBtn.click();assert.equal(await current(),after);
await pose.locator('[data-p=title]').focus();await undoBtn.click();assert.equal(await current(),before,'focus does not create phantom undo');await redoBtn.click();
const prior=await keys();await pose.locator('[data-a=record]').click();assert.notEqual(await keys(),prior);await undoBtn.click();assert.equal(await keys(),prior);assert.equal(await current(),before,'visible record undo');await redoBtn.click();
console.log('PASS Cyrillic physical KeyZ, text field native, real gizmo, no phantom, visible record Undo/Redo');
await pose.locator('[data-auto-key]').check();await pose.locator('[data-record-scope]').selectOption('selection');
await time(.6);await pose.locator('[data-p=group]').selectOption('leftArm');await pose.locator('[data-p=bone]').selectOption('leftUpperArm');
const rightBefore=(await tracks())['bone:rightUpperArm'];const field=pose.locator('[data-axis="2"]');await field.fill('12');await field.press('Tab');
await pose.locator('.pose-key').filter({hasText:'0.60 s'}).waitFor();
let tr=await tracks();assert(tr['bone:leftUpperArm'].some(k=>k.time===.6));assert.deepEqual(tr['bone:rightUpperArm'],rightBefore);assert(await pose.locator('[data-a=save]').isEnabled());
console.log('PASS partial auto key stores only modified channel');
await pose.locator('[data-a=tracks]').click();const panel=pose.locator('.pose-track-box');await panel.waitFor();
await panel.locator('[data-track-group]').selectOption('leftArm');await panel.locator('[data-track-channel]').selectOption('bone:leftUpperArm');
const marker=t=>panel.locator(`.pose-track-key[data-group="leftArm"][data-time="${t}"]`);
await marker(.6).click();await panel.locator('[data-track-delta]').fill('.2');await panel.locator('[data-track-action=transform]').click();
await marker(.8).waitFor();assert(!(await tracks())['bone:leftUpperArm'].some(k=>k.time===.6));
await panel.locator('[data-track-action=copy]').click();await time(1.5);await panel.locator('[data-track-action=paste]').click();await marker(1.5).waitFor();
await marker(1.5).click();await panel.locator('[data-track-ease]').selectOption('smooth');assert.equal((await tracks())['bone:leftUpperArm'].find(k=>k.time===1.5).ease,'smooth');assert.deepEqual((await tracks())['bone:rightUpperArm'],rightBefore);
await marker(.8).click();await marker(1.5).click({modifiers:['Shift']});await panel.locator('[data-track-delta]').fill('.1');await panel.locator('[data-track-stretch]').fill('1.5');await pose.locator('[data-snap]').uncheck();await panel.locator('[data-track-action=transform]').click();
tr=await tracks();assert(tr['bone:leftUpperArm'].some(k=>Math.abs(k.time-.9)<1e-5));assert(tr['bone:leftUpperArm'].some(k=>Math.abs(k.time-1.95)<1e-5));assert.deepEqual(tr['bone:rightUpperArm'],rightBefore);
await undoBtn.click();tr=await tracks();assert(tr['bone:leftUpperArm'].some(k=>k.time===.8)&&tr['bone:leftUpperArm'].some(k=>k.time===1.5));await redoBtn.click();
// Real rectangle selection on empty lane space around both interior markers.
const lane=panel.locator('[data-track-lane=leftArm]');await lane.scrollIntoViewIfNeeded();
const lr=await lane.boundingBox(),markers=await lane.locator('.pose-track-key').all();
const inner=await lane.locator('.pose-track-key:not(.fixed)').evaluateAll(els=>els.map(e=>({time:Number(e.dataset.time),r:e.getBoundingClientRect().toJSON()})));
assert.equal(inner.length,2);
const r0=await markers[1].boundingBox(),r1=await markers[2].boundingBox();
await page.mouse.move(r0.x-6,lr.y+2);await page.mouse.down();await page.mouse.move(r1.x+r1.width+6,lr.y+lr.height-2,{steps:10});await page.mouse.up();
assert.equal(await lane.locator('.pose-track-key.active').count(),2,'actual box selection selects both keys');
const dragBefore=(await tracks())['bone:leftUpperArm'].filter(k=>k.time>0&&k.time<3).map(k=>k.time);
const startDrag=await lane.locator('.pose-track-key.active').first().boundingBox();
await page.mouse.move(startDrag.x+startDrag.width/2,startDrag.y+startDrag.height/2);await page.mouse.down();await page.mouse.move(startDrag.x+startDrag.width/2+lr.width*.05,startDrag.y+startDrag.height/2,{steps:8});await page.mouse.up();
const dragAfter=(await tracks())['bone:leftUpperArm'].filter(k=>k.time>0&&k.time<3).map(k=>k.time);
assert(dragAfter.every((v,i)=>Math.abs(v-dragBefore[i]-.15)<.03),'both selected keys shifted by direct drag');
await undoBtn.click();
await panel.locator('[data-track-trajectory]').check();await pose.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));assert(await pose.evaluate(()=>window.__poseCreator.traceVisible));
await page.screenshot({path:process.env.TRACK_SCREENSHOT||path.join(tmp,'tracks.png')});
await page.setViewportSize({width:1024,height:650});assert(await panel.locator('[data-track-group]').isVisible());assert(await pose.evaluate(el=>el.scrollWidth<=el.clientWidth+2));await panel.locator('[data-track-action=collapse]').scrollIntoViewIfNeeded();await page.screenshot({path:process.env.TRACK_NARROW_SCREENSHOT||path.join(tmp,'tracks-laptop.png')});await page.setViewportSize({width:1200,height:800});
console.log('PASS per-bone lane, copy/paste, curve, rectangle, direct group drag, stretch, undo, trajectory and 1024px layout');
await time(2.2);await pose.locator('[data-hand-panel] summary').click();await pose.locator('[data-hand-preset=fist]').click();
tr=await tracks();assert(tr['bone:leftIndexProximal'].some(k=>k.time===2.2));assert(!tr['bone:rightIndexProximal'].some(k=>k.time===2.2));
await pose.locator('[data-face-panel] summary').click();const blink=pose.locator('[data-face-key=blink]');await blink.fill('80');await blink.press('Tab');
tr=await tracks();assert(tr['face:blink'].some(k=>k.time===2.2&&Math.abs(k.value-.8)<1e-6));assert(await pose.locator('[data-a=save]').isEnabled());
console.log('PASS real hand preset and blink auto key');
const trJson=JSON.stringify(await tracks());
await pose.locator('[data-a=projects]').click();const store=pose.locator('.pose-store');await store.locator('[data-store-name]').fill('Track project');await store.locator('[data-store=save]').click();await store.getByText('Проект сохранён отдельно от VRMA.',{exact:true}).waitFor();await store.locator('[data-store=close]').click();
await pose.locator('[data-a=close]').click();await pose.waitFor({state:'detached'});
await frame.locator('.guide-nav').getByRole('button',{name:/Лаборатория/}).click();await frame.getByRole('tab',{name:'Создание и редактор'}).click();await frame.getByRole('button',{name:'Создать анимацию',exact:true}).click();await pose.locator('[data-a=save]:enabled').waitFor();await pose.locator('[data-a=projects]').click();await store.locator('.pose-store-row').first().locator('[data-store=open]').click();await store.waitFor({state:'detached'});assert.equal(JSON.stringify(await tracks()),trJson);
console.log('PASS track project persistence');
const exactOriginal=fs.readFileSync(path.join(studio,'clips','orig','test.vrma'));
await pose.locator('[data-a=import]').click();await store.locator('[data-import-id]').selectOption('test');await store.locator('[data-import-open]').click();await store.waitFor({state:'detached'});
assert((await pose.locator('[data-p=title]').inputValue()).includes('копия'));assert.equal(await pose.locator('[data-p=duration]').inputValue(),'3');
const beforeCount=I.loadDb().anims.length;await pose.locator('[data-a=save]').click();await pose.waitFor({state:'detached'});assert.equal(I.loadDb().anims.length,beforeCount+1);assert.deepEqual(fs.readFileSync(path.join(studio,'clips','orig','test.vrma')),exactOriginal);
console.log('PASS registered VRMA import as editable copy, short hold to 3s, separate exported library asset and original unchanged');assert.deepEqual(errors,[]);
}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
