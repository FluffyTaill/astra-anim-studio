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
const values=[-.45,-.7,0,.45,-.7,0,0,.8,0, .03,0,0,.03,0,0,0,.03,0, 0,.02,0,0,.02,0,.02,0,0, 0,0,.02,0,0,.02,0,0,.02];
for(let i=1;i<=3;i++){vrm.bufferViews.push({buffer:0,byteOffset:i*36,byteLength:36});vrm.accessors.push({bufferView:i,componentType:5126,count:3,type:"VEC3",min:[0,0,0],max:[.03,.03,.02]});}
vrm.meshes[0].primitives[0].targets=[{POSITION:1},{POSITION:2},{POSITION:3}];vrm.meshes[0].weights=[0,0,0];
vrm.extensions.VRMC_vrm.expressions={preset:{blink:{isBinary:false,morphTargetBinds:[{node:mi,index:0,weight:1}]}},custom:{"улыбка_особая":{isBinary:false,morphTargetBinds:[{node:mi,index:1,weight:1}]}}};
const fixture=I.writeGlb(vrm,Buffer.from(new Float32Array(values).buffer));fs.writeFileSync(path.join(ch,'fixture.vrm'),fixture);
const rawOnly=JSON.parse(JSON.stringify(vrm));delete rawOnly.extensions.VRMC_vrm.expressions;fs.writeFileSync(path.join(ch,'raw-only.vrm'),I.writeGlb(rawOnly,Buffer.from(new Float32Array(values).buffer)));
const noFace=JSON.parse(JSON.stringify(rawOnly));delete noFace.meshes[0].primitives[0].targets;delete noFace.meshes[0].weights;fs.writeFileSync(path.join(ch,'no-face.vrm'),I.writeGlb(noFace,Buffer.from(new Float32Array(values).buffer)));
const clip={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{name:'Hips',translation:[0,1,0]}],extensionsUsed:['VRMC_vrm_animation'],extensions:{VRMC_vrm_animation:{specVersion:'1.0',humanoid:{humanBones:{hips:{node:0}}}}},animations:[{samplers:[{input:0,output:1,interpolation:'LINEAR'}],channels:[{sampler:0,target:{node:0,path:'rotation'}}]}],accessors:[{bufferView:0,componentType:5126,count:2,type:'SCALAR',min:[0],max:[1]},{bufferView:1,componentType:5126,count:2,type:'VEC4'}],bufferViews:[{buffer:0,byteOffset:0,byteLength:8},{buffer:0,byteOffset:8,byteLength:32}]};
fs.writeFileSync(path.join(studio,'clips','orig','test.vrma'),I.poseToVrma({title:'Standard happy',duration:3,keys:[{time:0,bones:{hips:[0,0,0,1]},face:{happy:0}},{time:1,bones:{hips:[0,0,0,1]},face:{happy:.8}},{time:3,bones:{hips:[0,0,0,1]},face:{happy:0}}]}));
const anim={id:'test',title:'Test preview',file:'test.vrma',kind:'vrma',enabled:true,speed:1,duration:3,idle:{on:false},music:{}};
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
const time=async t=>{const el=pose.locator('.pose-time');await el.fill(String(t));await el.press('Tab');};
const current=()=>pose.evaluate(()=>JSON.parse(JSON.stringify(window.__poseCreator.draft)));
const tracks=()=>pose.evaluate(()=>JSON.parse(JSON.stringify(window.__poseCreator.tracks)));
const body=async()=>Object.fromEntries(Object.entries(await tracks()).filter(([k])=>!k.startsWith('face:')));
const closeTo=(a,b)=>Math.abs(a-b)<.012;
// Author a body channel before face work, then test all overlays preserve it exactly.
await time(.5);
await pose.locator('[data-p=group]').selectOption('leftArm');
await pose.locator('[data-p=bone]').selectOption('leftUpperArm');
await pose.locator('[data-axis="2"]').fill('12');await pose.locator('[data-axis="2"]').press('Tab');
await pose.locator('[data-a=record]').click();
const authoredBody=await body();
await pose.locator('[data-a=emotions]').click();
const ep=pose.locator('[data-emotion-panel]'), act=a=>ep.locator('[data-emotion-action="'+a+'"]');
await ep.waitFor();await ep.locator('[data-emotion-weight="улыбка_особая"]').waitFor();await ep.locator('[data-emotion-weight=blink]').waitFor();
assert(!await ep.locator('[data-emotion-weight=happy]').count());
await act('focus').click();
await pose.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
assert(await pose.evaluate(()=>window.__poseCreator.camera.position.distanceTo(window.__poseCreator.controls.target)<1));
const slider=async(name,v)=>{const x=ep.locator('[data-emotion-weight="'+name+'"]');await x.evaluate((el,v)=>{el.value=String(v);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));},v);};
await slider('улыбка_особая',70);
assert(closeTo((await current()).face['улыбка_особая'],.7));
await pose.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
const vis=await pose.evaluate(()=>{let influence;window.__poseCreator.vrm.scene.traverse(n=>{if(n.isMesh&&n.morphTargetInfluences)influence=n.morphTargetInfluences.slice();});return {weight:window.__poseCreator.vrm.expressionManager.getValue('улыбка_особая'),influence};});
assert(closeTo(vis.weight,.7)&&closeTo(vis.influence[1],.7),'actual custom expression applied to real morph target');
await pose.locator('[data-a=undo]').click();assert(closeTo((await current()).face['улыбка_особая']||0,0));await pose.locator('[data-a=redo]').click();assert(closeTo((await current()).face['улыбка_особая'],.7));
await slider('blink',35);assert(closeTo((await current()).face.blink,.35));
await ep.getByText('Сопоставление названий',{exact:true}).click();
await ep.locator('[data-emotion-alias-source]').selectOption('happy');await ep.locator('[data-emotion-alias-target]').selectOption('улыбка_особая');
await act('save-alias').click();
await ep.getByText('Комбинации эмоций',{exact:true}).click();
await ep.locator('[data-emotion-preset-name]').fill('Улыбка и веки');
await act('save-preset').click();await ep.locator('[data-emotion-preset]').first().waitFor();
const presets=await H.poseExpressionProfileGet({editorModelKey:I.editorModel().key});
assert.equal(presets.profile.aliases.happy,'улыбка_особая');assert.equal(presets.profile.presets.length,1);assert(closeTo(presets.profile.presets[0].weights['улыбка_особая'],.7));
await act('record').click();
assert.deepEqual(await body(),authoredBody,'face-only recording preserves all body tracks');
const faceTracks=await tracks();assert(faceTracks['face:улыбка_особая'].some(k=>closeTo(k.time,.5)&&closeTo(k.value,.7)));
console.log('PASS actual custom+standard expressions with real bound morph, focus, undo/redo, alias and persistent combination, face-only key');
await time(1.2);
await ep.getByText('Мимика поверх анимации',{exact:true}).click();
await ep.locator('[data-emotion-overlay-length]').fill('1');await ep.locator('[data-emotion-overlay-fade]').fill('0.2');
await ep.locator('[data-emotion-action=overlay-preset]').click();
await page.waitForTimeout(100);
assert.deepEqual(await body(),authoredBody,'preset overlay preserves prior body');
await time(1.6);assert(closeTo((await current()).face['улыбка_особая'],.7));assert(closeTo((await current()).face.blink,.35));
await pose.locator('[data-a=undo]').click();assert.deepEqual(await tracks(),faceTracks,'overlay one undo restores all old keys');
await pose.locator('[data-a=redo]').click();assert.deepEqual(await body(),authoredBody);
await time(1.6);assert(closeTo((await current()).face['улыбка_особая'],.7));
await page.screenshot({path:process.env.EMOTION_SCREENSHOT||path.join(tmp,'emotion.png')});
await page.setViewportSize({width:1024,height:650});assert(await pose.evaluate(el=>el.scrollWidth<=el.clientWidth+2));
console.log('PASS independent timed facial overlay with fades, exact body retention and single undo/redo');
const beforeSwitch=await tracks();
await pose.locator('.ed-model-input').setInputFiles(path.join(ch,'raw-only.vrm'));
await ep.getByText('В VRM нет поддерживаемых выражений.',{exact:false}).first().waitFor();
assert.equal(await ep.locator('[data-emotion-weight]').count(),0);assert(await act('record').isDisabled());
assert.deepEqual(await tracks(),beforeSwitch,'unsupported model preserves authored custom tracks');
await pose.locator('.ed-model-input').setInputFiles(path.join(ch,'no-face.vrm'));
await page.waitForTimeout(600);assert.equal(await ep.locator('[data-emotion-weight]').count(),0);
await pose.locator('[data-a=current]').click();await ep.locator('[data-emotion-weight="улыбка_особая"]').waitFor();assert.deepEqual(await tracks(),beforeSwitch);
assert.deepEqual(fs.readFileSync(path.join(ch,'fixture.vrm')),fixture,'source model unchanged');
await pose.locator('[data-a=emotions]').click();
await pose.locator('[data-a=projects]').click();const store=pose.locator('.pose-store');
await store.locator('[data-store-name]').fill('Emotion project');await store.locator('[data-store=save]').click();await store.getByText('Проект сохранён отдельно от VRMA.',{exact:true}).waitFor();await store.locator('[data-store=close]').click();
const beforeCount=I.loadDb().anims.length;await pose.locator('[data-a=save]').click();await pose.waitFor({state:'detached'});
const db=I.loadDb();assert.equal(db.anims.length,beforeCount+1);const added=db.anims.find(a=>a.id!=='test');
const file=path.join(studio,'clips','orig',added.file);assert(fs.existsSync(file));
const parsed=I.readGlb(fs.readFileSync(file));const json=parsed.json||parsed.gltf||parsed.j;
assert(json.extensions.VRMC_vrm_animation.expressions.custom['улыбка_особая']);
assert(json.extensions.VRMC_vrm_animation.expressions.preset.blink);
assert.deepEqual(fs.readFileSync(path.join(ch,'fixture.vrm')),fixture);
console.log('PASS actual no-expression / raw-only model diagnosis, switching preserves project, combined VRMA contains standard/custom exact names and original VRM untouched');
const originalAnimation=fs.readFileSync(file);
await frame.locator('.guide-nav').getByRole('button',{name:/Лаборатория/}).click();await frame.getByRole('tab',{name:'Создание и редактор'}).click();await frame.getByRole('button',{name:'Создать анимацию',exact:true}).click();await pose.locator('[data-a=save]:enabled').waitFor();
await pose.locator('[data-a=projects]').click();await store.locator('.pose-store-row').first().locator('[data-store=open]').click();await store.waitFor({state:'detached'});
assert.deepEqual(await tracks(),beforeSwitch,'editable project restores custom face curves exactly');
await pose.locator('[data-a=import]').click();await store.locator('[data-import-id]').selectOption('test');await store.locator('[data-import-open]').click();await store.waitFor({state:'detached'});
await time(1);await pose.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
assert(closeTo((await current()).face.happy,.8));
assert(!Object.hasOwn(await tracks(),'face:улыбка_особая'),'alias preview must not manufacture authored custom track');
assert(closeTo(await pose.evaluate(()=>window.__poseCreator.vrm.expressionManager.getValue('улыбка_особая')),.8),'missing standard weight preview mapped to known custom');
await pose.locator('[data-a=save]').click();await pose.waitFor({state:'detached'});
await frame.locator('.guide-nav').getByRole('button',{name:/Лаборатория/}).click();await frame.getByRole('tab',{name:'Создание и редактор'}).click();await frame.getByRole('button',{name:'Создать анимацию',exact:true}).click();await pose.locator('[data-a=save]:enabled').waitFor();
await pose.locator('[data-a=import]').click();await store.locator('[data-import-id]').selectOption(added.id);await store.locator('[data-import-open]').click();await store.waitFor({state:'detached'});
await time(1.6);assert(closeTo((await current()).face['улыбка_особая'],.7));assert(closeTo((await current()).face.blink,.35));
await pose.locator('[data-a=emotions]').click();await ep.getByText('Комбинации эмоций',{exact:true}).click();await ep.locator('[data-emotion-preset]').first().waitFor();
assert.deepEqual(fs.readFileSync(file),originalAnimation);
console.log('PASS actual editable project restore, VRMA library import as separate copy, custom+standard playback and per-model combination reusable');
assert.deepEqual(errors,[]);
}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
