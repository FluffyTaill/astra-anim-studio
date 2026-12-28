import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
 TRACK_GROUPS,tracksFromKeys,trackRows,trackRefs,recordTracks,interpolateTracks,fullKeysFromTracks,
 moveTrackRefs,copyTrackRefs,pasteTrackRefs,deleteTrackRefs,rescaleTracks,setTrackEase,compileTracks,
 trackTimes,cloneTracks
} from '../src/editor/pose-tracks.mjs';
import {interpolate,neutralPose} from '../src/editor/pose-core.mjs';
const q=angle=>[0,0,Math.sin(angle/2),Math.cos(angle/2)];
const neutral=neutralPose(['hips','spine','head','leftUpperArm','leftLowerArm','leftHand','rightUpperArm','rightHand','leftUpperLeg','leftLowerLeg','leftFoot','rightUpperLeg','rightFoot']);
function pose(angle=0,face=0){return {...neutral,bones:{...neutral.bones,head:q(angle),leftHand:q(angle),rightHand:q(angle/2)},face:{...neutral.face,happy:face},hipsOffset:[angle/4,0,0]};}
const legacy=[{time:0,...pose(0),ease:'smooth'},{time:1.75,...pose(1,.8),ease:'hold'},{time:3.25,...pose(2,.1)}];
const near=(a,b,tol=1e-8)=>Math.abs(a-b)<tol;
function equalPose(a,b,tol=1e-8){
 for(const [n,v] of Object.entries(a.bones))assert.ok(Math.abs(v.reduce((s,x,i)=>s+x*b.bones[n][i],0))>=1-tol,n);
 for(const [n,v] of Object.entries(a.face))assert.ok(near(v,b.face[n]??0,tol),n);
 a.hipsOffset.forEach((v,i)=>assert.ok(near(v,b.hipsOffset[i],tol)));
}
test('legacy complete-pose projects preserve curve and authored exact times after migration',()=>{
 const tracks=tracksFromKeys(legacy);
 assert.deepEqual(trackTimes(tracks),[0,1.75,3.25]);
 for(let t=0;t<=3.25;t+=.05)equalPose(interpolateTracks(tracks,t),interpolate(legacy,t));
 assert.deepEqual(trackRows(tracks).map(x=>x.group),TRACK_GROUPS);
 assert.deepEqual(fullKeysFromTracks(tracks).map(k=>k.ease),['smooth','hold',undefined]);
 assert.ok(trackRefs(tracks,'leftArm',1.75).some(r=>r.channel==='bone:leftHand'));
});
test('selected bone record changes only targeted channel, independent face and right arm stay exactly original',()=>{
 const original=tracksFromKeys(legacy),backup=cloneTracks(original),edited=recordTracks(original,.85,pose(-2,.1),['bone:leftHand']);
 assert.deepEqual(original,backup);
 assert.deepEqual(edited['bone:rightHand'],original['bone:rightHand']);
 assert.deepEqual(edited['face:happy'],original['face:happy']);
 assert.deepEqual(edited['bone:leftLowerArm'],original['bone:leftLowerArm']);
 assert.deepEqual(trackTimes(edited),[0,.85,1.75,3.25]);
 assert.deepEqual(interpolateTracks(edited,.85).bones.leftHand,q(-2));
 assert.deepEqual(interpolateTracks(edited,1.75).bones.rightHand,interpolateTracks(original,1.75).bones.rightHand);
 assert.deepEqual(trackRows(edited).find(r=>r.group==='leftArm').keys.find(k=>k.time===.85).refs,[{channel:'bone:leftHand',time:.85}]);
 const full=recordTracks(edited,2.1,pose(2.5,.9));
 assert.ok(trackRefs(full,'all',2.1).length>5);
});
test('multi group shift/stretch/copy/paste/delete are atomic and collisions must not overwrite data',()=>{
 let tracks=tracksFromKeys(legacy);
 tracks=recordTracks(tracks,.5,pose(.5),['bone:leftHand','bone:rightHand']);
 tracks=recordTracks(tracks,1.25,pose(1),['bone:leftHand','bone:rightHand']);
 const refs=[...trackRefs(tracks,'leftArm',.5),...trackRefs(tracks,'rightArm',1.25)];
 const moved=moveTrackRefs(tracks,refs,{delta:.3,scale:.75,pivot:.5});
 assert.deepEqual(moved.refs,[{channel:'bone:leftHand',time:.8},{channel:'bone:rightHand',time:1.3625}]);
 assert.equal(moved.tracks['bone:leftHand'].find(k=>k.time===.8).value[2],q(.5)[2]);
 const clip=copyTrackRefs(moved.tracks,moved.refs),copied=pasteTrackRefs(moved.tracks,clip,2.3);
 assert.deepEqual(copied.refs,[{channel:'bone:leftHand',time:2.3},{channel:'bone:rightHand',time:2.8625}]);
 assert.throws(()=>pasteTrackRefs(moved.tracks,clip,.8),/collision/);
 assert.throws(()=>moveTrackRefs(tracks,[{channel:'bone:leftHand',time:.5}],{delta:.75}),/collision/);
 assert.throws(()=>moveTrackRefs(tracks,trackRefs(tracks,'body',0),{delta:.1}),/fixed/);
 assert.throws(()=>deleteTrackRefs(tracks,trackRefs(tracks,'leftArm',3.25)),/fixed/);
 const removed=deleteTrackRefs(copied.tracks,copied.refs);
 assert.deepEqual(removed,moved.tracks);
 assert.deepEqual(trackTimes(rescaleTracks(tracks,3.25,6.5)),trackTimes(tracks).map(t=>t*2));
});
test('independent smooth/hold sampling, float32 boundary, authored timeline and budget',()=>{
 let tracks=tracksFromKeys([{time:0,...pose(0)},{time:3.1234567,...pose(2,1)}]);
 tracks=setTrackEase(tracks,[{channel:'bone:leftHand',time:0}],'smooth');
 tracks=setTrackEase(tracks,[{channel:'face:happy',time:0}],'hold');
 tracks=recordTracks(tracks,1.01,pose(.6),['bone:rightHand']);
 const {keys,warnings}=compileTracks(tracks);
 assert.deepEqual(warnings,[]);
 assert.equal(keys[0].time,0);
 assert.equal(keys.at(-1).time,3.1234567);
 const last=keys.at(-2);
 assert.ok(Math.fround(last.time)<Math.fround(keys.at(-1).time),'strictly previous float');
 assert.equal(last.face.happy,0);assert.equal(keys.at(-1).face.happy,1);
 for(const k of keys)equalPose(k,interpolateTracks(tracks,k.time));
 // Shared linear export approximates smooth curve, and preview uses these same baked keys.
 for(let t=0;t<3.12;t+=.01){
  const a=interpolate(keys,t),b=interpolateTracks(tracks,t);
  assert.ok(Math.abs(a.bones.leftHand.reduce((s,v,i)=>s+v*b.bones.leftHand[i],0))>.9998);
 }
 const capped=compileTracks(tracks,[],3);
 assert.ok(capped.warnings.includes('hold-budget'));assert.ok(capped.warnings.includes('sample-budget'));
 assert.deepEqual(capped.keys.map(k=>k.time),trackTimes(tracks));
});
test('optional contact samples overlay only corrected leg channels; independent arm/face remain exact curves',()=>{
 let tracks=tracksFromKeys([{time:0,...pose(0)},{time:3,...pose(1,1)}]);
 tracks=setTrackEase(tracks,[{channel:'bone:leftHand',time:0}],'smooth');
 const baked={time:1.25,...interpolateTracks(tracks,1.25)};
 baked.bones={...baked.bones,leftLowerLeg:q(1.3),leftHand:q(-2)};baked.face={happy:0};
 const {keys}=compileTracks(tracks,[baked]);
 const k=keys.find(k=>k.time===1.25);assert.deepEqual(k.bones.leftLowerLeg,q(1.3));
 equalPose({...k,bones:{...k.bones,leftLowerLeg:interpolateTracks(tracks,1.25).bones.leftLowerLeg}},interpolateTracks(tracks,1.25));
 const plain=compileTracks(tracks),p=plain.keys.find(k=>k.time===1.25);
 assert.ok(!p||JSON.stringify(p.bones.leftLowerLeg)!==JSON.stringify(q(1.3)));
});
test('cross-channel equal FLOAT times align after arithmetic; same-channel equal time still conflicts',()=>{
 let tracks=tracksFromKeys([{time:0,...pose(0)},{time:3,...pose(1)}]);
 tracks=recordTracks(tracks,.1,pose(.2),['bone:leftHand']);
 tracks=recordTracks(tracks,.3,pose(.5),['bone:rightHand']);
 const shifted=moveTrackRefs(tracks,[{channel:'bone:leftHand',time:.1}],{delta:.2});
 assert.equal(shifted.refs[0].time,.3);
 assert.deepEqual(trackTimes(shifted.tracks),[0,.3,3]);
 const clip=copyTrackRefs(tracks,[{channel:'bone:leftHand',time:.1}]);
 const pasted=pasteTrackRefs(tracks,clip,.1+.2);
 assert.equal(pasted.refs[0].time,.3);
 assert.deepEqual(trackTimes(pasted.tracks),[0,.1,.3,3]);
 assert.throws(()=>pasteTrackRefs(pasted.tracks,clip,.1+.2),/collision/);
});
