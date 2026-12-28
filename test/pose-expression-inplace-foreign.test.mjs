import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {VRMAnimationLoaderPlugin} from '@pixiv/three-vrm-animation';
test('actual foreign VRMA import with in-place preserves expression translation even when node is named root',async()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'foreign-expression-'));process.env.APPDATA=tmp;
 try {
  const require=createRequire(import.meta.url),{internals:I,app}=require('./.build/plugin.cjs'),H=app.definition.ui.onCall;
  const q=[0,0,0,1],p=I.poseToVrma({title:'Foreign root test',duration:3,keys:[{time:0,bones:{head:q},face:{Face_root:0}},{time:1,bones:{head:q},face:{Face_root:.75}},{time:3,bones:{head:q},face:{Face_root:.1}}]});
  const {json,bin}=I.readGlb(p);json.nodes[json.extensions.VRMC_vrm_animation.expressions.custom.Face_root.node].name='foreign_root';
  const source=I.writeGlb(json,bin),f=path.join(tmp,'foreign.vrma');fs.writeFileSync(f,source);
  const item=(await H.importFile({path:f,inplace:true,title:'Foreign root'})).added[0];assert.equal(item.inplace,true);
  const root=path.join(tmp,'astra','astra','config','companion','pack','animpacks','anim-studio','clips'),effective=fs.readFileSync(path.join(root,item.clipFile||item.file));
  async function read(b){const loader=new GLTFLoader();loader.register(p=>new VRMAnimationLoaderPlugin(p));return (await loader.parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'')).userData.vrmAnimations[0].expressionTracks.custom.get('Face_root').values;}
  const a=await read(source),b=await read(effective);assert.deepEqual(a,b);assert.equal(b[1],.75);assert.deepEqual(fs.readFileSync(f),source);
 } finally {fs.rmSync(tmp,{recursive:true,force:true});}
});
