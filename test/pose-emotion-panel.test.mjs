import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {VRMExpression,VRMExpressionManager} from '@pixiv/three-vrm';
import {discoverPoseExpressions,getPoseExpressionInfo,cleanEmotionProfile,emotionPatch,activeEmotionWeights,EMOTION_STANDARD_KEYS} from '../src/editor/pose-emotion-panel.mjs';
test('exact standard and custom names read from actual VRMExpressionManager; exclude raw morph, invalid/gaze and reserved names',()=>{
 const manager=new VRMExpressionManager();for(const n of ['happy','aa','blinkLeft','Wink Soft','照れ','Happy','lookUp','neutral','a.b','bad/name']){const e=new VRMExpression(n);if(n==='Wink Soft'){e.isBinary=true;e.overrideMouth='block';}manager.registerExpression(e);}
 const scene=new THREE.Group(),mesh=new THREE.Mesh();mesh.morphTargetInfluences=[0,0,0];scene.add(mesh);
 const info=getPoseExpressionInfo({expressionManager:manager,scene});assert.deepEqual(info.supported.map(x=>x.name).sort(),['Happy','Wink Soft','aa','blinkLeft','happy','照れ'].sort());assert.equal(info.excludedCount,4);assert.equal(info.rawMorphCount,3);
 assert.deepEqual(info.supported.find(x=>x.name==='Wink Soft'),{name:'Wink Soft',custom:true,bindCount:0,isBinary:true,overrideBlink:'none',overrideMouth:'block',overrideLookAt:'none'});
 assert.equal(info.supported.find(x=>x.name==='happy').custom,false);assert.equal(info.supported.find(x=>x.name==='Happy').custom,true);
 assert.deepEqual(discoverPoseExpressions({expressionManager:null,scene}),[]);
 assert.equal(manager.getValue('happy'),0,'discovery does not alter model');
});
test('profile alias safe exact names only, combination names and weights retained without accidental remapping',()=>{
 const supported=['happy','Wink Soft','照れ'];const clean=cleanEmotionProfile({aliases:{happy:'Wink Soft',sad:'unknown',angry:'happy'},presets:[{id:'p1',title:'Smile and wink',weights:{happy:.4,'Wink Soft':1,'照れ':.25,'lookUp':1,'bad/name':1}},{id:'p1',title:'Duplicate',weights:{happy:1}}]},supported);
 assert.deepEqual(clean,{aliases:{happy:'Wink Soft'},presets:[{id:'p1',title:'Smile and wink',weights:{happy:.4,'Wink Soft':1,'照れ':.25}}]});
 assert.deepEqual(emotionPatch(clean.presets[0].weights,['happy','照れ','unknown'],{replace:true}),{happy:.4,照れ:.25,unknown:0});
 assert.deepEqual(emotionPatch({'Wink Soft':1,happy:.2,missing:.5},supported),{'Wink Soft':1,happy:.2});
 assert.deepEqual(activeEmotionWeights({bones:{head:[0,0,0,1]},face:{happy:0,'Wink Soft':.5,'照れ':0,unknown:1}},supported),{'Wink Soft':.5});
});
test('bounded discovery and nontruncating allowed preset count',()=>{
 const manager=new VRMExpressionManager();for(let i=0;i<80;i++)manager.registerExpression(new VRMExpression('face '+i));
 assert.equal(discoverPoseExpressions({expressionManager:manager}).length,64);
 const p={aliases:{},presets:Array.from({length:64},(_,i)=>({id:'combo_'+i,title:'Combo '+i,weights:{happy:1}}))};
 assert.equal(cleanEmotionProfile(p,['happy']).presets.length,64);
 assert.equal(EMOTION_STANDARD_KEYS.length,13);
});
