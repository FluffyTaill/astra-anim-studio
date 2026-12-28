// Model-independent body retargeting from MediaPipe PoseWorldLandmarks.
// Source: https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker
// and https://github.com/google-ai-edge/mediapipe/blob/master/mediapipe/tasks/cc/components/containers/landmark.h
// World landmarks are metric estimates relative to the midpoint of the hips;
// smaller Z is closer to the camera. We explicitly use camera X right, Y up,
// Z toward the camera (x,-y,-z), and anatomically named left/right landmarks.
// VRM normalized T-pose: anatomical left +X, up +Y, forward +Z. This is
// orientation-only retargeting: no source bone lengths or mesh transforms.
import {Vector3,Quaternion,Matrix4} from 'three';
import {neutralPose,clonePose,mirrorPose,slerp} from './pose-core.mjs';

export const MOCAP_BODY_BONES=[
 'hips','spine','chest','upperChest','neck','head',
 ...['left','right'].flatMap(s=>['Shoulder','UpperArm','LowerArm','Hand','UpperLeg','LowerLeg','Foot','Toes'].map(n=>s+n))
];
const P={nose:0,leftEar:7,rightEar:8,leftShoulder:11,rightShoulder:12,leftElbow:13,rightElbow:14,leftWrist:15,rightWrist:16,
 leftPinky:17,rightPinky:18,leftIndex:19,rightIndex:20,leftHip:23,rightHip:24,leftKnee:25,rightKnee:26,leftAnkle:27,rightAnkle:28,
 leftHeel:29,rightHeel:30,leftToe:31,rightToe:32};
const X=new Vector3(1,0,0),Y=new Vector3(0,1,0),Z=new Vector3(0,0,1),DOWN=new Vector3(0,-1,0),BACK=new Vector3(0,0,-1);
const rad=Math.PI/180,clamp=(n,a,b)=>Math.max(a,Math.min(n,b)),mid=(a,b)=>a.clone().add(b).multiplyScalar(.5);
const unit=v=>v?.lengthSq()>1e-8?v.clone().normalize():null;
const qArray=q=>q.toArray().map(v=>Math.abs(v)<1e-15?0:v);
const qs=q=>new Quaternion().fromArray(q).normalize();
const project=(v,axis)=>v.clone().addScaledVector(axis,-v.dot(axis));
const signedAngle=(a,b,axis)=>Math.atan2(axis.dot(a.clone().cross(b)),clamp(a.dot(b),-1,1));
const smoothstep=u=>{u=clamp(u,0,1);return u*u*(3-2*u);};
const yawOf=x=>Math.atan2(-x.z,x.x);
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const rowPoint=(row,i)=>row?.[i]||null;
const all=(...ps)=>ps.every(Boolean);
const finiteTime=t=>typeof t==='number'&&Number.isFinite(t)&&t>=0;
function confidence(p,q){
 // MediaPipe JS/Python bindings may omit visibility or presence. Missing
 // fields are not evidence of failure; explicitly low finite fields are.
 const vals=[p?.visibility,p?.presence,q?.visibility,q?.presence].filter(v=>typeof v==='number'&&Number.isFinite(v));
 return vals.length?Math.min(...vals.map(v=>clamp(v,0,1))):1;
}
function readPoints(frame,min){
 const raw=frame?.worldLandmarks;
 if(!Array.isArray(raw)||raw.length!==33)return null;
 return raw.map((p,i)=>{
  if(!p||![p.x,p.y,p.z].every(v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=20)||confidence(p,frame.landmarks?.[i])<min)return null;
  return new Vector3(p.x,-p.y,-p.z);
 });
}
// A single monocular frame cannot distinguish camera roll from a person
// leaning. Optional auto only trusts independently corroborating lower-body
// and torso lateral axes. No inference from torso alone (e.g. dance bow).
const lateralRoll=(a,b)=>{if(!all(a,b))return null;const v=a.clone().sub(b);if(Math.abs(v.x)<.09||Math.abs(v.z)>.65*Math.abs(v.x))return null;return Math.atan2(v.y*Math.sign(v.x),Math.abs(v.x));};
function estimateCameraRoll(frames,min,mode){
 const angles=[];
 for(const frame of frames){
  const r=readPoints(frame,Math.max(min,.7));if(!r)continue;
  const [lh,rh,ls,rs,la,ra,lheel,rheel,ltoe,rtoe]=[23,24,11,12,27,28,29,30,31,32].map(i=>r[i]);
  if(!all(lh,rh,ls,rs,la,ra,lheel,rheel,ltoe,rtoe))continue;
  const ground=lateralRoll(mid(lheel,ltoe),mid(rheel,rtoe)),hips=lateralRoll(lh,rh),shoulder=lateralRoll(ls,rs),ankles=lateralRoll(la,ra);
  if([ground,hips,shoulder,ankles].some(a=>a===null)||Math.abs(ground)>45*rad||Math.abs(hips-ground)>8*rad||Math.abs(shoulder-ground)>10*rad||Math.abs(ankles-ground)>8*rad)continue;
  const q=new Quaternion().setFromAxisAngle(Z,-ground);
  // In the corrected basis both soles must be near-horizontal. A raised
  // foot, large pitch, foreshortened side-view, or divergent body roll is
  // insufficient evidence of tilted camera.
  const soles=[[lheel,ltoe],[rheel,rtoe]].map(([h,t])=>unit(t.clone().sub(h).applyQuaternion(q)));
  if(soles.some(f=>!f||f.y<-.65||f.y>.25)||Math.abs(soles[0].y-soles[1].y)>.18)continue;
  angles.push(ground);
 }
 if(!angles.length||(mode!=='photo'&&angles.length<Math.min(3,frames.length)))return null;
 angles.sort((a,b)=>a-b);const median=angles[Math.floor(angles.length/2)];
 const agreeing=angles.filter(a=>Math.abs(a-median)<7*rad);
 if(agreeing.length<angles.length*.75||(mode!=='photo'&&agreeing.length<Math.min(3,frames.length)))return null;
 return Math.abs(median)<3*rad?0:median/rad;
}
function supportEvidence(row){
 const out={left:false,right:false},feet={};
 for(const side of ['left','right']){
  const g=n=>row[P[side+n]],h=g('Heel'),t=g('Toe'),a=g('Ankle'),k=g('Knee'),hip=g('Hip');
  if(!all(h,t,a,k,hip))continue;const dir=unit(t.clone().sub(h)),len=hip.distanceTo(k)+k.distanceTo(a);
  if(!dir||len<.2||len>3||h.distanceTo(t)<.06||dir.y<-Math.sin(40*rad)||dir.y>Math.sin(17*rad))continue;
  feet[side]={y:Math.min(h.y,t.y),len,ankleY:a.y};
 }
 // MediaPipe heel and foot-index are anatomical estimates, not two sole
 // points on the floor; observed ordinary shoes slope down ~30°, so accept
 // moderate negative pitch. A stance candidate needs the opposite visible foot as a relative floor
 // reference. The landmarks have hip-relative origin, not global floor.
 const both=Object.values(feet);if(both.length!==2)return out;
 const floor=Math.min(...both.map(f=>f.y));
 for(const side of ['left','right']){const f=feet[side];out[side]=f.y-floor<=f.len*.065;}
 return out;
}
function frameBasis(x,y){
 x=unit(x);if(!x)return null;y=unit(project(y,x));if(!y)return null;
 const z=unit(x.clone().cross(y));if(!z)return null;
 y=z.clone().cross(x).normalize();return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x,y,z)).normalize();
}
function headBasis(x,z){
 x=unit(x);if(!x)return null;z=unit(project(z,x));if(!z)return null;
 const y=unit(z.clone().cross(x));if(!y)return null;
 z=x.clone().cross(y).normalize();return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x,y,z)).normalize();
}
function facing(row){
 const lh=rowPoint(row,P.leftHip),rh=rowPoint(row,P.rightHip),ls=rowPoint(row,P.leftShoulder),rs=rowPoint(row,P.rightShoulder);
 for(const [a,b,source] of [[lh,rh,'hips'],[ls,rs,'shoulders']]){
  if(!all(a,b))continue;const lateral=a.clone().sub(b);
  if(lateral.lengthSq()<.0025)continue;
  const h=new Vector3(lateral.x,0,lateral.z);if(h.lengthSq()>=.0016)return {yaw:yawOf(h),source,lateral};
 }
 return null;
}
function limitRotation(q,max){
 const identity=new Quaternion(),angle=identity.angleTo(q);
 return angle>max?identity.slerp(q,max/angle).normalize():q.normalize();
}
function childWorld(parent,local){return parent.clone().multiply(local).normalize();}
function localOf(parent,world){return parent.clone().invert().multiply(world).normalize();}
function upperSwing(parent,axis,observed){
 const current=axis.clone().applyQuaternion(parent);
 return new Quaternion().setFromUnitVectors(current,observed).multiply(parent).normalize();
}
function ratioHeight(row){
 const heights=[],lengths=[];
 for(const side of ['left','right']){
  const h=rowPoint(row,P[side+'Hip']),k=rowPoint(row,P[side+'Knee']),a=rowPoint(row,P[side+'Ankle']);
  if(!all(h,k,a))continue;const length=h.distanceTo(k)+k.distanceTo(a);if(length<.1||length>3)continue;
  heights.push(h.y-a.y);lengths.push(length);
 }
 // Need both lower limbs for a conservative support-height estimate.
 if(heights.length!==2)return null;const length=(lengths[0]+lengths[1])/2;
 return clamp(Math.max(...heights)/length,0,1.1);
}
function poseError(p,a,b,u){
 let error=0;
 for(const n of MOCAP_BODY_BONES){
  const q=slerp(a.bones[n],b.bones[n],u),actual=p.bones[n];
  const dot=Math.abs(actual.reduce((s,v,i)=>s+v*q[i],0));
  error=Math.max(error,2*Math.acos(clamp(dot,0,1)));
 }
 const y=a.hipsOffset[1]*(1-u)+b.hipsOffset[1]*u;
 return Math.max(error,Math.abs(p.hipsOffset[1]-y)*4);
}
// Preserve exact endpoints plus largest pose-space deviations. This prioritizes
// the peak of a gesture or brief knee bend instead of blindly skipping frames.
function reduceKeys(keys,max){
 if(keys.length<=max)return keys;
 const chosen=new Set([0,keys.length-1]);
 function candidate(a,b){
  if(b-a<2)return null;let best=null;
  for(let i=a+1;i<b;i++){
   const u=(keys[i].time-keys[a].time)/(keys[b].time-keys[a].time),error=poseError(keys[i],keys[a],keys[b],u);
   if(!best||error>best.error)best={a,b,i,error};
  }
  return best;
 }
 const list=[candidate(0,keys.length-1)].filter(Boolean);
 while(chosen.size<max&&list.length){
  list.sort((a,b)=>b.error-a.error||(b.b-b.a)-(a.b-a.a));const c=list.shift();
  chosen.add(c.i);for(const q of [candidate(c.a,c.i),candidate(c.i,c.b)])if(q)list.push(q);
 }
 return [...chosen].sort((a,b)=>a-b).map(i=>keys[i]);
}
function blendPose(previous,next,dt){
 if(!previous)return next;
 const out=clonePose(next),tau=.095,alpha=1-Math.exp(-Math.max(dt,.001)/tau);
 for(const n of MOCAP_BODY_BONES){
  const a=qs(previous.bones[n]),b=qs(next.bones[n]),angle=a.angleTo(b);
  // Limit sharp single-frame changes while allowing deliberate fast motions.
  const adapt=alpha+(1-alpha)*smoothstep((angle-25*rad)/(75*rad))*.65;
  const fraction=Math.min(adapt,angle>1e-8?Math.max(.005,dt)*540*rad/angle:1);
  out.bones[n]=qArray(a.slerp(b,clamp(fraction,0,1)).normalize());
 }
 out.hipsOffset=previous.hipsOffset.map((v,i)=>v+(next.hipsOffset[i]-v)*alpha);
 return out;
}
/**
 * Convert timed MediaPipe Pose world landmarks into canonical full body poses.
 * Input times are seconds (not MediaPipe's video-runner milliseconds).
 * Camera orientation is explicit; default relative calibrates initial heading.
 * One still photo yields two identical endpoints. Video and photo sequence
 * preserve source timing and hold the final pose if duration must reach 3s.
 * A missing frame is held, not fabricated by switching to 2D coordinates.
 */
export function retargetMediaPipe(frames,{
 mode='video',duration:requested,orientation='relative',minConfidence=.55,smoothing=true,
 hipsMotion=false,maxKeys=120,mirror=false,cameraRollDegrees=0,autoCameraRoll=false,stabilizeFeet=true
}={}){
 if(!Number.isFinite(cameraRollDegrees)||Math.abs(cameraRollDegrees)>180||typeof autoCameraRoll!=='boolean'||typeof stabilizeFeet!=='boolean')throw Error('Invalid capture orientation options');
 if(!['photo','sequence','video'].includes(mode)||!['relative','camera'].includes(orientation))throw Error('Invalid capture mode or orientation');
 if(!Array.isArray(frames)||!frames.length||frames.length>3600||!Number.isFinite(minConfidence)||minConfidence<0||minConfidence>1||
   !Number.isInteger(maxKeys)||maxKeys<2||maxKeys>120)throw Error('Invalid capture frames or limits');
 const maxDuration=mode==='video'?30:60;
 if(requested!==undefined&&(!Number.isFinite(requested)||requested<=0||requested>maxDuration))throw Error('Capture duration must be between 0 and '+maxDuration+' seconds');
 if(frames.some((f,i)=>!finiteTime(f?.time)||(i&&f.time<=frames[i-1].time)))throw Error('Capture frame times must increase strictly');
 const t0=frames[0].time,sourceDuration=frames.at(-1).time-t0;
 const duration=clamp(requested??(mode==='photo'?3:sourceDuration),3,maxDuration);
 const diag={inputFrames:frames.length,detectedFrames:0,usableFrames:0,heldFrames:0,skippedFrames:0,lowConfidenceFrames:0,
  upperBodyOnlyFrames:0,outputKeys:0,sourceDuration,duration,calibrationYawDegrees:null,jointHolds:{},clamped:{},warnings:[]};
 const warn=new Set(),hold=n=>diag.jointHolds[n]=(diag.jointHolds[n]||0)+1,clamped=n=>diag.clamped[n]=(diag.clamped[n]||0)+1;
 let roll=cameraRollDegrees,rollSource=Math.abs(roll)>1e-8?'manual':'none';
 if(autoCameraRoll&&rollSource==='none'){const estimated=estimateCameraRoll(frames,minConfidence,mode);if(estimated===null)warn.add('camera-roll-unreliable');else{roll=estimated;rollSource='auto';}}
 const rollQ=new Quaternion().setFromAxisAngle(Z,-roll*rad);
 diag.cameraRollDegrees=roll;diag.cameraRollSource=rollSource;diag.stabilizedFeet=0;diag.heldFeet=0;
 if(Math.abs(roll)>1e-8)warn.add('camera-roll-corrected');
 const neutral=neutralPose(MOCAP_BODY_BONES),supportByTime=new Map(),footDirections={};
 let calibrated=null,prev=null,prevTime=0,lastHeading=null,lastHeadingTime=0,baseHeight=null;
 const processed=[];
 for(const frame of frames){
  const time=frame.time-t0;
  if(time>duration+1e-7){diag.skippedFrames++;warn.add('duration-truncated');continue;}
  const points=readPoints(frame,minConfidence)?.map(p=>p?.applyQuaternion(rollQ)??null)??null;
  if(points)diag.detectedFrames++;
  let head=facing(points);
  if(head&&lastHeading!==null&&(time-lastHeadingTime)<.2&&Math.abs(wrap(head.yaw-lastHeading))>100*rad){
   // A sudden one-frame side-label swap must not rotate the entire avatar.
   head=null;warn.add('heading-jump-held');clamped('headingJump');
  }
  if(!head){
   diag.heldFrames++;diag.lowConfidenceFrames++;
   if(prev){processed.push({time,...clonePose(prev)});supportByTime.set(time,{left:false,right:false});prevTime=time;}
   continue;
  }
  if(calibrated===null){calibrated=orientation==='relative'?head.yaw:0;diag.calibrationYawDegrees=calibrated/rad;}
  lastHeading=head.yaw;lastHeadingTime=time;
  const calibration=new Quaternion().setFromAxisAngle(Y,-calibrated);
  const row=points.map(p=>p?.clone().applyQuaternion(calibration)??null),get=n=>row[P[n]];
  const support=supportEvidence(row);supportByTime.set(time,support);
  const before=prev||neutral,raw=clonePose(before);
  let frameHeld=false;
  const missed=n=>{hold(n);frameHeld=true;};
  const world={};
  function keep(n,parent){missed(n);world[n]=childWorld(parent,qs(before.bones[n]));return world[n];}
  function put(n,parent,local,max=Math.PI){
   const angle=new Quaternion().angleTo(local);
   if(angle>max){clamped(n);local=limitRotation(local,max);}
   raw.bones[n]=qArray(local.normalize());world[n]=childWorld(parent,local);return world[n];
  }
  const lh=get('leftHip'),rh=get('rightHip'),ls=get('leftShoulder'),rs=get('rightShoulder');
  const hp=all(lh,rh)?mid(lh,rh):null,sp=all(ls,rs)?mid(ls,rs):null;
  const heading=wrap(head.yaw-calibrated),yaw=new Quaternion().setFromAxisAngle(Y,heading);
  const lateral=all(lh,rh)?unit(lh.clone().sub(rh)):null;
  // A pair of hip landmarks determines yaw, but cannot distinguish actual
  // pelvis roll from camera roll / estimate noise. Keep most lean in torso;
  // only retain modest residual pelvic obliquity when not double-supported.
  const pelvis=lateral?frameBasis(lateral,Y):null;
  let hips=yaw.clone();
  if(pelvis&&!(support.left&&support.right)){
   const tilt=localOf(yaw,pelvis),small=limitRotation(new Quaternion().slerp(tilt,.35),12*rad);
   hips.multiply(small);if(new Quaternion().angleTo(tilt)>12*rad)clamped('pelvisTilt');
  }
  put('hips',new Quaternion(),hips);
  if(!hp){diag.upperBodyOnlyFrames++;warn.add('upper-body-only');}
  const up=all(hp,sp)?unit(sp.clone().sub(hp)):Y;
  const torso=all(ls,rs)&&up?frameBasis(ls.clone().sub(rs),up):null;
  if(torso){
   let rel=localOf(world.hips,torso),angle=new Quaternion().angleTo(rel);
   if(angle>85*rad){rel=limitRotation(rel,85*rad);clamped('torso');}
   // All normalized nodes have identity rest rotation; split the same
   // relative quaternion along the spine chain, preserving its final frame.
   let parent=world.hips;
   for(const [name,weight] of [['spine',.45],['chest',.35],['upperChest',.2]])parent=put(name,parent,new Quaternion().slerp(rel,weight));
  }else{
   let parent=world.hips;for(const name of ['spine','chest','upperChest'])parent=keep(name,parent);
  }
  const le=get('leftEar'),re=get('rightEar'),nose=get('nose');
  const headQ=all(le,re,nose)?headBasis(le.clone().sub(re),nose.clone().sub(mid(le,re))):null;
  if(headQ){
   let rel=localOf(world.upperChest,headQ),angle=new Quaternion().angleTo(rel);
   if(angle>85*rad){rel=limitRotation(rel,85*rad);clamped('head');}
   const neck=put('neck',world.upperChest,new Quaternion().slerp(rel,.35));
   put('head',neck,new Quaternion().slerp(rel,.65));
  }else {const neck=keep('neck',world.upperChest);keep('head',neck);}
  function solveLimb(side,isLeg){
   const sign=side==='left'?1:-1,nUpper=side+(isLeg?'UpperLeg':'UpperArm'),nLower=side+(isLeg?'LowerLeg':'LowerArm'),nEnd=side+(isLeg?'Foot':'Hand');
   let parent=isLeg?world.hips:world.upperChest;
   // Pose's shoulder is the arm origin; no clavicle landmark exists.
   if(!isLeg)parent=put(side+'Shoulder',parent,new Quaternion());
   const a=get(side+(isLeg?'Hip':'Shoulder')),b=get(side+(isLeg?'Knee':'Elbow')),c=get(side+(isLeg?'Ankle':'Wrist'));
   const dir=all(a,b)?unit(b.clone().sub(a)):null,lower=all(b,c)?unit(c.clone().sub(b)):null;
   if(!dir){const uq=keep(nUpper,parent),lq=keep(nLower,uq);keep(nEnd,lq);if(isLeg)put(side+'Toes',world[nEnd],new Quaternion());return;}
   const axis=isLeg?DOWN:new Vector3(sign,0,0),bendRef=isLeg?BACK:Z,base=upperSwing(parent,axis,dir),ref=unit(project(bendRef.clone().applyQuaternion(base),dir));
   const previousWorld=childWorld(parent,qs(before.bones[nUpper])),previousRef=unit(project(bendRef.clone().applyQuaternion(previousWorld),dir));
   const twistMax=(isLeg?45:120)*rad;
   let twist=ref&&previousRef?clamp(signedAngle(ref,previousRef,dir),-twistMax,twistMax):0;
   let flex=null;
   if(lower){
    const rawFlex=Math.acos(clamp(dir.dot(lower),-1,1));flex=Math.min(rawFlex,(isLeg?145:150)*rad);
    if(flex<rawFlex-1e-6)clamped(isLeg?'kneeFlex':'elbowFlex');
    const bend=unit(project(lower,dir));
    if(ref&&bend&&rawFlex>7*rad){
     let target=signedAngle(ref,bend,dir);
     // A reverse-bend estimate has no trustworthy anatomical knee solution.
     // Keep the knee hinge posterior and do not invent a backwards knee.
     if(isLeg&&Math.abs(target)>100*rad){clamped('reverseKnee');warn.add('reverse-knee-clamped');target=twist;}
     if(Math.abs(target)>twistMax){clamped(isLeg?'legTwist':'armTwist');target=clamp(target,-twistMax,twistMax);}
     const weight=smoothstep((rawFlex-7*rad)/(32*rad));
     twist=twist+(target-twist)*weight;
    }
   }
   const upper=new Quaternion().setFromAxisAngle(dir,twist).multiply(base).normalize();
   const uq=put(nUpper,parent,localOf(parent,upper));
   // Anatomical flexion only: canonical knees rotate +X on the downwards
   // limb; canonical elbows bend toward +Z (opposite Y signs for each arm).
   let lq;
   if(flex!==null)lq=put(nLower,uq,new Quaternion().setFromAxisAngle(isLeg?X:Y,isLeg?flex:-sign*flex));
   else lq=keep(nLower,uq);
   if(isLeg){
    const heel=get(side+'Heel'),toe=get(side+'Toe');
    let f=all(heel,toe)&&heel.distanceTo(toe)>.06?unit(toe.clone().sub(heel)):null;
    const forward=Z.clone().applyQuaternion(yaw),horizontal=f?unit(project(f,Y)):null;
    // Heel/toe axis can flip under occlusion. Preserve the last trustworthy
    // *world* orientation (not shin-relative rotation) if available; avoid
    // importing a backward foot from a single noisy endpoint.
    if(f&&horizontal&&horizontal.dot(forward)<-.25)f=null;
    if(f&&stabilizeFeet&&support[side]&&horizontal){
     const old=footDirections[side];f=horizontal;
     if(old&&old.support){const prev=unit(project(old.dir,Y));if(prev&&prev.dot(f)>.94&&mode==='video'&&smoothing)f=unit(prev.multiplyScalar(.6).addScaledVector(f,.4))||f;}
     diag.stabilizedFeet++;
    }
    if(!f&&footDirections[side]){f=footDirections[side].dir.clone();diag.heldFeet++;support[side]=false;}
    if(f){
     // Solve in the corrected camera/world frame, so parent shin rotation
     // does not rotate the observed sole. No arbitrary local 85deg cap;
     // anatomically unsafe extremes are still bounded conservatively.
     const right=unit(Y.clone().cross(f)),up=right?unit(f.clone().cross(right)):null;
     const foot=all(right,up)?headBasis(right,f):null;
     if(foot){const local=localOf(lq,foot);if(new Quaternion().angleTo(local)>120*rad){support[side]=false;put(nEnd,lq,local,120*rad);}else put(nEnd,lq,local);footDirections[side]={dir:f.clone(),support:support[side]};}else keep(nEnd,lq);
    }else {keep(nEnd,lq);support[side]=false;}
    put(side+'Toes',world[nEnd],new Quaternion());
   }else{
    const index=get(side+'Index'),pinky=get(side+'Pinky');
    const h=all(c,index,pinky)?unit(mid(index,pinky).sub(c)):null;
    // Pose's coarse hand points determine palm aim, not individual fingers
    // or a dependable axial twist. Do not synthesize detailed hand gestures.
    if(h)put(nEnd,lq,localOf(lq,upperSwing(lq,axis,h)),65*rad);else keep(nEnd,lq);
   }
  }
  for(const side of ['left','right']){solveLimb(side,false);solveLimb(side,true);}
  if(hipsMotion){
   const height=ratioHeight(row); // corrected camera vertical, never raw image tilt
   if(height!==null&&baseHeight===null)baseHeight=height;
   if(height!==null&&baseHeight!==null){
    const estimate=(height-baseHeight)*.84,y=clamp(estimate,-.5,.2);
    if(y!==estimate)clamped('hipHeight');raw.hipsOffset=[0,y,0];
   }else{raw.hipsOffset=[0,before.hipsOffset[1],0];warn.add('hip-height-unavailable');}
  }else raw.hipsOffset=[0,0,0];
  const dt=prev?Math.max(time-prevTime,.001):0;
  const pose=mode==='video'&&smoothing&&prev?blendPose(prev,raw,dt):raw;
  // Smoothing each joint separately changes foot world orientation; on
  // corroborated flat stance candidates reapply the stable desired world
  // orientation after smoothing, without moving any joint or foot position.
  if(stabilizeFeet)for(const side of ['left','right'])if(support[side]&&footDirections[side]){
   const f=footDirections[side].dir,right=unit(Y.clone().cross(f)),foot=right?headBasis(right,f):null;
   const parent=qs(pose.bones.hips).multiply(qs(pose.bones[side+'UpperLeg'])).multiply(qs(pose.bones[side+'LowerLeg']));
   if(foot){const local=localOf(parent,foot);if(new Quaternion().angleTo(local)<=120*rad)pose.bones[side+'Foot']=qArray(local);else support[side]=false;}
  }
  prev=pose;prevTime=time;diag.usableFrames++;
  if(frameHeld)diag.lowConfidenceFrames++;
  processed.push({time,...clonePose(pose)});
  if(mode==='photo')break;
 }
 if(!processed.length||!diag.usableFrames)throw Error('No reliable body landmarks were found. Use a clearer image with visible shoulders or hips.');
 let keys=processed;
 if(mode==='photo'){const pose=clonePose(processed[0]);keys=[{time:0,...pose},{time:duration,...clonePose(pose)}];}
 else {
  if(keys[0].time>0){keys.unshift({time:0,...clonePose(keys[0])});warn.add('leading-gap-held');}
  if(keys.at(-1).time<duration)keys.push({time:duration,...clonePose(keys.at(-1))});
  // Collapse only float32 time collisions, preferring the later observed
  // pose without ever losing either endpoint.
  const unique=[];
  for(const k of keys){const previous=unique.at(-1);if(previous&&Math.fround(k.time)<=Math.fround(previous.time)){
    if(previous.time!==0)unique[unique.length-1]=k;warn.add('time-precision');
   }else unique.push(k);}
  keys=unique;
  if(keys.length<2)keys=[{time:0,...clonePose(keys[0])},{time:duration,...clonePose(keys[0])}];
  if(keys.at(-1).time!==duration)keys[keys.length-1].time=duration;
  if(keys.length>maxKeys){keys=reduceKeys(keys,maxKeys);warn.add('keys-reduced');}
 }
 const support=keys.map(k=>{const time=mode==='photo'?processed[0].time:k.time;const evidence=supportByTime.get(time)||{left:false,right:false};return {time:k.time,left:mirror?evidence.right:evidence.left,right:mirror?evidence.left:evidence.right};});
 if(mirror)keys=keys.map(k=>({time:k.time,...mirrorPose(k)}));
 if(diag.stabilizedFeet)warn.add('foot-orientation-stabilized');if(diag.heldFeet)warn.add('foot-orientation-held');
 if(diag.heldFrames||diag.lowConfidenceFrames)warn.add('occlusion-held');
 if(diag.usableFrames===1&&mode!=='photo')warn.add('only-one-pose');
 if(hipsMotion)warn.add('relative-hip-height-estimate');
 warn.add('monocular-depth-estimate');warn.add('fingers-and-face-not-captured');
 diag.outputKeys=keys.length;diag.warnings=[...warn];
 return {keys,duration,support,diagnostics:diag};
}
