// Original simple ceramic cup, no external assets. Origin at handle grip.
// Deterministic GLB (metres), two meshes, PBR matte rose and cream.
import * as THREE from 'three';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
const source=new URL('../src/props/test-cup.glb',import.meta.url);
const profile=[[0,-.045],[.028,-.045],[.033,-.042],[.037,.038],[.0375,.042],[.0368,.045],[.032,.045],[.0315,.041],[.029,-.035],[.025,-.038],[0,-.038]].map(([r,y])=>new THREE.Vector2(r,y));
const body=new THREE.LatheGeometry(profile,40);body.translate(-.055,0,0);
const handle=new THREE.TorusGeometry(.026,.0063,12,32);handle.translate(-.002,0,0);
const tea=new THREE.CircleGeometry(.028,40);tea.rotateX(-Math.PI/2);tea.translate(-.055,.024,0);
const geometries=[body,handle,tea],parts=[],bufferViews=[],accessors=[];let len=0;
function add(array,target,type,componentType,itemSize,withBounds=false){
 const data=Buffer.from(array.buffer,array.byteOffset,array.byteLength);let offset=len;parts.push(data);len+=data.length;let pad=(4-len%4)%4;if(pad){parts.push(Buffer.alloc(pad));len+=pad;}
 const v=bufferViews.push({buffer:0,byteOffset:offset,byteLength:data.length,target})-1;const a={bufferView:v,componentType,count:array.length/itemSize,type};
 if(withBounds){const min=Array(itemSize).fill(Infinity),max=Array(itemSize).fill(-Infinity);for(let i=0;i<array.length;i++){min[i%itemSize]=Math.min(min[i%itemSize],array[i]);max[i%itemSize]=Math.max(max[i%itemSize],array[i]);}a.min=min;a.max=max;}
 return accessors.push(a)-1;
}
const primitives=geometries.map((g,i)=>({attributes:{POSITION:add(g.attributes.position.array,34962,'VEC3',5126,3,true),NORMAL:add(g.attributes.normal.array,34962,'VEC3',5126,3)},indices:add(Uint16Array.from(g.index.array),34963,'SCALAR',5123,1),material:i===2?1:0}));
const j={asset:{version:'2.0',generator:'Anim Studio original cup POC',copyright:'Original geometry created for Anim Studio; MIT'},scene:0,scenes:[{nodes:[0]}],nodes:[{name:'cup-grip-origin',mesh:0}],meshes:[{name:'test-cup',primitives}],materials:[{name:'rose ceramic',pbrMetallicRoughness:{baseColorFactor:[.76,.28,.44,1],metallicFactor:.03,roughnessFactor:.48},doubleSided:true},{name:'tea',pbrMetallicRoughness:{baseColorFactor:[.27,.09,.04,1],metallicFactor:0,roughnessFactor:.7},doubleSided:true}],buffers:[{byteLength:len}],bufferViews,accessors};
let json=Buffer.from(JSON.stringify(j));json=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)]);const bin=Buffer.concat(parts),hdr=Buffer.alloc(12),jh=Buffer.alloc(8),bh=Buffer.alloc(8);hdr.writeUInt32LE(0x46546c67,0);hdr.writeUInt32LE(2,4);hdr.writeUInt32LE(12+8+json.length+8+bin.length,8);jh.writeUInt32LE(json.length,0);jh.writeUInt32LE(0x4e4f534a,4);bh.writeUInt32LE(bin.length,0);bh.writeUInt32LE(0x004e4942,4);fs.writeFileSync(fileURLToPath(source),Buffer.concat([hdr,jh,json,bh,bin]));
console.log('own cup',fs.statSync(fileURLToPath(source)).size,'bytes');
