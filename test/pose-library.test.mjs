import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {createRequire} from 'node:module';
const base=fs.mkdtempSync(path.join(os.tmpdir(),'astra-pose-library-'));
process.env.APPDATA=base;
const require=createRequire(import.meta.url),{app}=require('./.build/plugin.cjs');
const H=app.definition.ui.onCall;
const studio=path.join(base,'astra','astra','config','companion','pack','animpacks','anim-studio');
const file=path.join(studio,'pose-library-v1.json');
after(()=>fs.rmSync(base,{recursive:true,force:true}));
const pose={bones:{head:[0,.123456789,0,Math.sqrt(1-.123456789**2)]},face:{happy:.33},hipsOffset:[.123456789,-.3,0]};
const project={title:'Моя анимация',duration:3.123456789,keys:[{time:0,...pose,ease:'hold'},{time:1.23456789,...pose,ease:'smooth'},{time:3.123456789,...pose}],at:1.987654321,selection:['head','leftHand'],draft:pose,draftDirty:true,bakeEnabled:true,pins:[['leftFoot',[0,0,0],[0,0,0,1],null,null]],camera:{position:[1,2,3],target:[0,1,0]},workspace:{side:350,time:180,sideHeight:165,tool:'rotate',space:'world',showSkeleton:true,hideSide:false,hideTime:false,rulerScale:2,ghostEnabled:true,snap:false}};
const preset={title:'Руки',kind:'partial',pose:{bones:{leftHand:[0,0,0,1]},face:{}}};
test('actual bridge saves exact editable keys/draft and independently named partial pose; lists metadata only',async()=>{
 assert.deepEqual(await H.poseProjectList({}),{items:[]});
 assert.deepEqual(await H.posePresetList({}),{items:[]});
 assert.equal(fs.existsSync(studio),false);
 const {item:p}=await H.poseProjectSave({project});
 assert.match(p.id,/^[a-f0-9]{32}$/);
 assert.deepEqual(await H.poseProjectGet({id:p.id}),{item:p});
 const {id,createdAt,updatedAt,...saved}=p;assert.deepEqual(saved,project);
 assert.ok(createdAt<=updatedAt);
 const {items:[summary]}=await H.poseProjectList({});
 assert.deepEqual(summary,{id,title:project.title,createdAt,updatedAt,duration:project.duration,keyCount:3});
 const {item:r}=await H.posePresetSave({preset});
 assert.notEqual(r.id,p.id);
 assert.deepEqual((await H.posePresetGet({id:r.id})).item.pose,preset.pose);
 assert.equal((await H.posePresetList({})).items[0].kind,'partial');
 const changed={...project,title:'Обновлена',keys:[...project.keys.slice(0,2),{...project.keys[2],ease:'linear'}]};
 assert.equal((await H.poseProjectSave({id,project:changed})).item.id,id);
 assert.equal((await H.poseProjectRename({id,title:'Переименована'})).item.title,'Переименована');
 assert.equal((await H.posePresetRename({id:r.id,title:'Пальцы'})).item.title,'Пальцы');
 assert.equal((await H.posePresetGet({id:r.id})).item.pose.hipsOffset,undefined);
 assert.equal((await H.poseProjectGet({id})).item.keys[2].ease,'linear');
 assert.equal(fs.existsSync(path.join(studio,'studio.json')),false);
 assert.deepEqual(await H.poseProjectDelete({id}),{ok:true});
 await assert.rejects(H.poseProjectGet({id}),/not found/);
 assert.equal((await H.posePresetList({})).items.length,1);
 await H.posePresetDelete({id:r.id});
 assert.deepEqual(await H.posePresetList({}),{items:[]});
 assert.deepEqual(fs.readdirSync(studio),['pose-library-v1.json']);
});
test('neutral pose and full preset accepted; malformed path/mesh/state rejected without modifying saved data',async()=>{
 const empty={bones:{},face:{},hipsOffset:[0,0,0]};
 const {item}=await H.poseProjectSave({project:{title:'Neutral',duration:3,at:0,keys:[{time:0,...empty},{time:3,...empty}]}});
 const baseline=fs.readFileSync(file);
 for(const bad of [
  {...project,modelPath:'C:/secret.vrm'}, {...project,keys:[{time:0,...pose,mesh:'raw'},project.keys[2]]},
  {...project,keys:[{time:0,...pose,ease:'unsafe'},project.keys[2]]},
  {...project,at:99},{...project,duration:61},{...project,selection:['notBone']},
  {...project,selection:['head','head']},{...project,keys:[{time:0,...pose,bones:{head:[0,0,0,0]}},project.keys[2]]},
  {...project,keys:[{time:0,...pose,bones:{head:[0,0,0,2]}},project.keys[2]]},
  {...project,keys:[{time:1,...pose},{time:1+1e-10,...pose}]},
  {...project,camera:{position:[1,1,1],target:[1,1,1]}},
  {...project,workspace:{sidePath:'C:/'}},{...project,pins:[['head',[0,0,0],[0,0,0,1],null,null]]},
  {...project,draft:undefined,draftDirty:true},{...project,keys:[{time:0,...pose,hipsOffset:[0,-1,0]},project.keys[2]]},
  {...project,keys:[{time:0,...pose,face:{unknown:1}},project.keys[2]]},
  {...project,keys:[{time:0,...pose,bones:JSON.parse('{"__proto__":[0,0,0,1]}')},project.keys[2]]},
  {...project,title:'\n\u0000'}
 ])await assert.rejects(H.poseProjectSave({id:item.id,project:bad}),/Invalid/);
 for(const wrong of ['../studio.json','x',null,'a'.repeat(32)])await assert.rejects(H.poseProjectSave({id:wrong,project}),/Invalid|not found/);
 await assert.rejects(H.posePresetSave({preset:{...preset,kind:'bogus'}}));
 await assert.rejects(H.posePresetSave({preset:{...preset,pose:{bones:{},face:{}}}}));
 assert.deepEqual(fs.readFileSync(file),baseline);
 const full=await H.posePresetSave({preset:{title:'Full',kind:'full',pose}});assert.deepEqual(full.item.pose,pose);
});
test('corrupt, over-limit or symlink file is not silently replaced; failed rename cleans temporary file and preserves original',async()=>{
 const bytes=fs.readFileSync(file);
 fs.writeFileSync(file,'{bad');
 await assert.rejects(H.poseProjectList({}));
 await assert.rejects(H.poseProjectSave({project}));
 assert.equal(fs.readFileSync(file,'utf8'),'{bad');
 fs.writeFileSync(file,bytes);
 const orig=fs.renameSync;fs.renameSync=()=>{throw Error('simulated replace failure')};
 try{await assert.rejects(H.poseProjectSave({project}),/replace failure/);}finally{fs.renameSync=orig;}
 assert.deepEqual(fs.readFileSync(file),bytes);
 assert.deepEqual(fs.readdirSync(studio),['pose-library-v1.json']);
 const other=path.join(base,'not-library');fs.writeFileSync(other,bytes);fs.unlinkSync(file);fs.symlinkSync(other,file);
 await assert.rejects(H.poseProjectSave({project}),/regular file/);
 assert.deepEqual(fs.readFileSync(other),bytes);fs.unlinkSync(file);fs.writeFileSync(file,bytes);
 const full=JSON.parse(bytes.toString());full.projects=Array(33).fill(full.projects[0]);fs.writeFileSync(file,JSON.stringify(full));
 await assert.rejects(H.poseProjectSave({project}),/count/);
 assert.equal(JSON.parse(fs.readFileSync(file)).projects.length,33);
 fs.writeFileSync(file,bytes);
});
