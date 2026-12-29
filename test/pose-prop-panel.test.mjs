import {test} from 'node:test';
import assert from 'node:assert/strict';
import {propEulerDegreesToQuaternion,propQuaternionToEulerDegrees} from '../src/editor/pose-prop-panel.mjs';
test('XYZ degree conversion roundtrips model-independent normalized rotations, including gimbal cases',()=>{
 for(const a of [[0,0,0],[90,30,-15],[120,90,35],[-70,-90,20],[180,-40,-180],[80,179,-160]]){
  const q=propEulerDegreesToQuaternion(a),r=propEulerDegreesToQuaternion(propQuaternionToEulerDegrees(q));
  assert(Math.abs(Math.hypot(...q)-1)<1e-10);assert(Math.abs(q.reduce((s,v,i)=>s+v*r[i],0))>0.999999);
 }
 assert.throws(()=>propEulerDegreesToQuaternion([NaN,0,0]));assert.throws(()=>propQuaternionToEulerDegrees([0,0,0,0]));
});
