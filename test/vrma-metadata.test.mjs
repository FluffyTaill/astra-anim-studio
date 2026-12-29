import {test,after} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {createRequire} from 'node:module';import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';import {VRMAnimationLoaderPlugin} from '@pixiv/three-vrm-animation';
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'anim-metadata-'));process.env.APPDATA=tmp;
const studio=path.join(tmp,'astra','astra','config','companion','pack','animpacks','anim-studio');
const {internals:I,app}=createRequire(import.meta.url)('./.build/plugin.cjs');after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
const draft={title:'Credit test',duration:3,keys:[{time:0,bones:{head:[0,0,0,1]}},{time:3,bones:{head:[0,Math.SQRT1_2,0,Math.SQRT1_2]}}]};
const repo='https://github.com/FluffyTaill/astra-anim-studio';
const wire=async(method,params)=>{const r=await app.instance.handleCallFromUi({request:{method,paramsJson:JSON.stringify(params)}});assert.equal(r.error,'');return JSON.parse(r.resultJson)};
function bytesOf(a,orig=true){return fs.readFileSync(path.join(studio,'clips',...(orig?['orig']:[]),orig?a.file:a.clipFile||a.file))}
const getAsset=b=>I.readGlb(b).json.asset;
test('new VRMA has truthful tool+version+repo; optional user author sanitized; movement BIN unchanged and actual loader parses',async()=>{
 const raw=I.poseToVrma(draft),b=I.poseToVrma({...draft,author:'  Nick\nname\u202e '});const a=getAsset(b);
 assert.equal(a.generator,'Anim Studio by Taill (1.6.5-test.6)');assert.equal(a.extras.animStudio.tool,'Anim Studio by Taill');assert.equal(a.extras.animStudio.sourceUrl,repo);assert.equal(a.extras.animStudio.author,'Nick name');assert.equal(a.extras.animStudio.operation,'created');assert.equal(getAsset(raw).extras.animStudio.author,undefined);
 assert.deepEqual(I.readGlb(raw).bin,I.readGlb(b).bin);const j1=I.readGlb(raw).json,j2=I.readGlb(b).json;delete j1.asset;delete j2.asset;assert.deepEqual(j1,j2);
 const loader=new GLTFLoader();loader.register(p=>new VRMAnimationLoaderPlugin(p));const gltf=await loader.parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');assert.equal(gltf.userData.vrmAnimations[0].duration,3);
 const r=await wire('editorCreate',{...draft,author:'My nickname'});const orig=bytesOf(r.added[0]);assert.equal(getAsset(orig).extras.animStudio.author,'My nickname');const shown=await wire('animationMetadata',{id:r.added[0].id});assert.equal(shown.fields.author,'My nickname');assert.equal(shown.sourceUrl,repo);assert.equal(shown.operation,'created');
});
test('import original byte identical; edit derivative preserves original generator, credit and copyright not private extras; copy and saved project preserve provenance',async()=>{
 const {json,bin}=I.readGlb(I.poseToVrma(draft));json.asset={version:'2.0',generator:'Other Motion Editor',copyright:'© Original artist',extras:{author:'Original nick',credits:['Studio A','Mocap partner'],privatePath:'C:\\Users\\Private\\project',accountId:'DO_NOT_COPY'}};json.extras={rawToken:'DO_NOT_COPY'};
 const source=I.writeGlb(json,bin),f=path.join(tmp,'imported.vrma');fs.writeFileSync(f,source);
 const imported=(await wire('importFile',{path:f,title:'Third-party original',inplace:true})).added[0];assert.deepEqual(bytesOf(imported),source);assert.deepEqual(bytesOf(imported,false),source);
 const shown=await wire('animationMetadata',{id:imported.id});assert.equal(shown.fields.generator,'Other Motion Editor');assert.equal(shown.fields.author,'Original nick');assert.equal(shown.tool,undefined);assert(!JSON.stringify(shown).includes('DO_NOT_COPY'));
 const edited=await wire('editorSave',{id:imported.id,edit:{mirror:true}});assert.deepEqual(bytesOf(imported),source);const asset=getAsset(bytesOf(edited,false));assert.equal(asset.generator,'Edited with Anim Studio by Taill (1.6.5-test.6)');assert.equal(asset.copyright,'© Original artist');assert.equal(asset.extras.animStudio.sourceCredits[0].author,'Original nick');assert.equal(asset.extras.animStudio.sourceCredits[0].credits,'Studio A; Mocap partner');assert.equal(asset.extras.animStudio.sourceCredits[0].generator,'Other Motion Editor');assert(!JSON.stringify(asset).includes('DO_NOT_COPY'));assert(!JSON.stringify(asset).includes('Private'));
 const importedPose=await wire('poseImport',{id:imported.id,maxKeys:20});assert(importedPose.sourceCredits.some(c=>c.author==='Original nick'));
 const saved=await wire('poseProjectSave',{project:{title:'Copy proof',duration:3,at:0,keys:draft.keys.map(k=>({...k,face:{}})),sourceCredits:importedPose.sourceCredits,author:'Copy editor'}});
 const reopened=(await wire('poseProjectGet',{id:saved.item.id})).item;assert.deepEqual(reopened.sourceCredits,importedPose.sourceCredits);assert.equal(reopened.author,'Copy editor');
 const created=(await wire('editorCreate',{...draft,sourceCredits:reopened.sourceCredits,author:reopened.author})).added[0],derived=getAsset(bytesOf(created));assert.equal(derived.extras.animStudio.operation,'edited');assert.equal(derived.extras.animStudio.contributor,'Copy editor');assert.equal(derived.extras.animStudio.author,undefined);assert(derived.extras.animStudio.sourceCredits.some(c=>c.author==='Original nick'));
 const unknown=getAsset(I.poseToVrma({...draft,sourceCredits:[]}));assert.equal(unknown.extras.animStudio.operation,'edited');
});
test('bounded plain metadata never copies arbitrary properties or IDs',()=>{const a=getAsset(I.poseToVrma({...draft,author:'x'.repeat(500),sourceCredits:[{generator:'foo',id:'SECRET',author:{pii:'SECRET'},credits:'a'.repeat(5000)}]}));assert.equal(a.extras.animStudio.contributor.length,120);assert.equal(a.extras.animStudio.sourceCredits[0].credits.length,1024);assert(!JSON.stringify(a).includes('SECRET'))});
