// Run with Playwright and Chromium installed: node test/preview-browser.cjs [unpacked-plugin]
const fs = require('node:fs'), path = require('node:path'), os=require('node:os'), assert=require('node:assert/strict');
const {chromium}=require('playwright');
const THREE=require('three');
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
const hips=bone('hips',null,[0,.92,0]),sp=bone('spine',hips,[0,.28,0]),hd=bone('head',sp,[0,.43,0]);bone('leftEye',hd,[.035,.075,.075]);bone('rightEye',hd,[-.035,.075,.075]);
for(const [s,d] of [['left',1],['right',-1]]) {
 const arm=bone(s+'UpperArm',sp,[d*.20,.15,0]), lower=bone(s+'LowerArm',arm,[d*.26,0,0]);const hand=bone(s+'Hand',lower,[d*.23,0,0]);for(const f of ['Index','Middle','Ring','Little']){const p=bone(s+f+'Proximal',hand,[d*.055,0,.025]);const m=bone(s+f+'Intermediate',p,[d*.035,0,0]);bone(s+f+'Distal',m,[d*.025,0,0]);}
 const leg=bone(s+'UpperLeg',hips,[d*.13,0,0]), shin=bone(s+'LowerLeg',leg,[0,-.43,0]);bone(s+'Foot',shin,[0,-.44,.05]);
}
// Original procedural clothed-looking mannequin, non-skinned rigid body meshes
// parented to raw humanoid bones. No external avatar assets.
const pieces=[],bufferViews=[],accessors=[],meshes=[],parts=[];let len=0;
function addArray(a,target,type,component,n,bounds=false){
 const r=Buffer.from(a.buffer,a.byteOffset,a.byteLength);let o=len;parts.push(r);len+=r.length;let pad=(4-len%4)%4;if(pad){parts.push(Buffer.alloc(pad));len+=pad;}const v=bufferViews.push({buffer:0,byteOffset:o,byteLength:r.length,target})-1;const ac={bufferView:v,componentType:component,count:a.length/n,type};if(bounds){ac.min=Array(n).fill(Infinity);ac.max=Array(n).fill(-Infinity);for(let i=0;i<a.length;i++){ac.min[i%n]=Math.min(ac.min[i%n],a[i]);ac.max[i%n]=Math.max(ac.max[i%n],a[i]);}}return accessors.push(ac)-1;
}
const geos=[new THREE.SphereGeometry(1,16,12),new THREE.CylinderGeometry(1,1,1,12),new THREE.BoxGeometry(1,1,1)];
for(const g of geos){const attrs={POSITION:addArray(g.attributes.position.array,34962,'VEC3',5126,3,true),NORMAL:addArray(g.attributes.normal.array,34962,'VEC3',5126,3)},indices=addArray(Uint16Array.from(g.index.array),34963,'SCALAR',5123,1);for(let m=0;m<3;m++)meshes.push({primitives:[{attributes:attrs,indices,material:m}]});}
function piece(parent,geo,mat,translation,scale,rotation){const i=nodes.length;nodes.push({name:'mannequin '+i,mesh:geo*3+mat,translation,scale,...(rotation?{rotation}:{})});(nodes[parent].children||=[]).push(i);}
function limb(parent,child,radius,mat){const t=new THREE.Vector3(...nodes[child].translation),q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),t.clone().normalize());piece(parent,1,mat,t.clone().multiplyScalar(.5).toArray(),[radius,t.length(),radius],q.toArray());}
piece(hips,0,0,[0,0,0],[.17,.105,.115]);piece(sp,0,0,[0,.10,0],[.235,.19,.12]);piece(hd,0,1,[0,.045,0],[.102,.125,.095]);piece(humanBones.leftEye.node,0,2,[0,0,.005],[.014,.014,.006]);piece(humanBones.rightEye.node,0,2,[0,0,.005],[.014,.014,.006]);
for(const s of ['left','right']){const idx=n=>humanBones[s+n].node;limb(idx('UpperArm'),idx('LowerArm'),.057,0);limb(idx('LowerArm'),idx('Hand'),.042,1);piece(idx('Hand'),0,1,[s==='left'?.035:-.035,0,0],[.06,.035,.045]);limb(idx('UpperLeg'),idx('LowerLeg'),.075,0);limb(idx('LowerLeg'),idx('Foot'),.055,0);piece(idx('Foot'),0,2,[0,-.012,.045],[.07,.045,.095]);}
const vrm={asset:{version:'2.0'},scene:0,scenes:[{nodes:[hips]}],nodes,extensionsUsed:['VRMC_vrm','KHR_materials_unlit'],extensions:{VRMC_vrm:{specVersion:'1.0',meta:{name:'Original mannequin fixture',authors:['Test fixture'],licenseUrl:'https://vrm.dev/licenses/1.0/'},humanoid:{humanBones}}},meshes,materials:[[.20,.31,.43,1],[.82,.70,.58,1],[.11,.15,.19,1]].map(baseColorFactor=>({doubleSided:true,pbrMetallicRoughness:{baseColorFactor},extensions:{KHR_materials_unlit:{}}})),accessors,bufferViews};
const fixture=I.writeGlb(vrm,Buffer.concat(parts));fs.writeFileSync(path.join(ch,'fixture.vrm'),fixture);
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
 calls.push(m);
 if(m==='walkPlace')return 'unknown';
 if(m==='animationMetadata'||m==='posePropNativeStatus'){const w=await app.instance.handleCallFromUi({request:{method:m,paramsJson:JSON.stringify(p||{})}});assert.equal(w.error,'');return JSON.parse(w.resultJson);}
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
const author=pose.locator('[data-p=author]');await author.fill('Test author <not HTML>');await author.press('Tab');await pose.locator('[data-a=record]').click();await pose.locator('[data-a=save]').click();await pose.waitFor({state:'detached'});
const db=I.loadDb(),added=db.anims.find(a=>a.id!=='test');assert(added);const file=path.join(studio,'clips','orig',added.file),bytes=fs.readFileSync(file),asset=I.readGlb(bytes).json.asset;assert.equal(asset.extras.animStudio.author,'Test author <not HTML>');assert.equal(asset.extras.animStudio.operation,'created');
if(process.env.META_SAMPLE)fs.copyFileSync(file,process.env.META_SAMPLE);
const metadata=frame.locator('.anim.open .anim-metadata');await metadata.locator('summary').click();await metadata.locator('.anim-metadata-body').getByText(/Test author <not HTML>/).waitFor();await metadata.getByText(/Метки из файла не проверены/).waitFor();assert.equal(await metadata.locator('not').count(),0);assert((await metadata.innerText()).includes('Anim Studio by Taill (1.6.5-test.6)'));
if(process.env.META_SCREENSHOT)await page.screenshot({path:process.env.META_SCREENSHOT});
await frame.locator('.anim.open').getByRole('button',{name:/Лаборатория/}).click();await frame.getByRole('button',{name:'Открыть в редакторе поз'}).click();await pose.waitFor();await pose.locator('[data-import-open]:enabled').waitFor({timeout:30000});await pose.locator('[data-import-open]').click();await pose.locator('[data-p=author]').waitFor();assert.equal(await pose.locator('[data-p=author]').inputValue(),'');assert((await pose.locator('[data-p=author]').locator('..').innerText()).includes('Автор правок'));await pose.locator('[data-p=author]').fill('Edit nickname');await pose.locator('[data-p=author]').press('Tab');await pose.locator('[data-a=save]').click();await pose.waitFor({state:'detached'});const copy=I.loadDb().anims.find(a=>a.id!=='test'&&a.id!==added.id);assert(copy);const ca=I.readGlb(fs.readFileSync(path.join(studio,'clips','orig',copy.file))).json.asset;assert.equal(ca.extras.animStudio.operation,'edited');assert.equal(ca.extras.animStudio.contributor,'Edit nickname');assert(ca.extras.animStudio.sourceCredits.some(c=>c.author==='Test author <not HTML>'));assert.deepEqual(fs.readFileSync(file),bytes);assert.deepEqual(errors,[]);
console.log('PASS actual packaged UI optional author input, escaped read-only file metadata, imported copy author vs contributor, original bytes unchanged');
}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
