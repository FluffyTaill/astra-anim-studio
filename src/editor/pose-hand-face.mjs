// Canonical VRM normalized local joint rotations; independent of any particular avatar.
// Matrices follow the same left-hand axes as unityanim.ts, reflected for the right.
// These are editable gesture starting points, not mesh collision or finger-contact IK.
export const HAND_FINGERS=['Thumb','Index','Middle','Ring','Little'];
export const HAND_GESTURES={
 open:{Thumb:0,Index:0,Middle:0,Ring:0,Little:0,spread:.65},
 relaxed:{Thumb:.22,Index:.2,Middle:.25,Ring:.32,Little:.4,spread:.12},
 fist:{Thumb:.82,Index:1,Middle:1,Ring:1,Little:1,spread:0},
 point:{Thumb:.75,Index:0,Middle:1,Ring:1,Little:1,spread:.08},
 victory:{Thumb:.75,Index:.02,Middle:.02,Ring:1,Little:1,spread:.8},
 thumbsUp:{Thumb:0,Index:1,Middle:1,Ring:1,Little:1,spread:0}
};
const labels={
 ru:{hand:'Кисти и пальцы',left:'Левая',right:'Правая',focusHand:'К кисти',focusFace:'К лицу',open:'Открытая ладонь',relaxed:'Расслабленная',fist:'Кулак',point:'Указать',victory:'Победа',thumbsUp:'Большой палец',curl:'Сгиб всех пальцев',spread:'Развести пальцы',thumb:'Сгиб большого',handHint:'Жесты меняют только кости пальцев выбранной кисти. Общие ползунки задают новую форму кисти; мелкие правки делай в суставах. Геометрия и контакт пальцев зависят от модели.',face:'Мимика и веки',faceHint:'Доступны только стандартные выражения, которые есть у этой модели. VRMA сохраняет веса; двоичные выражения и ограничения модели могут менять вид. Направление взгляда не редактируется.',faceReset:'Сбросить мимику',emotions:'Эмоции',mouth:'Формы рта',eyelids:'Веки',noFingers:'У выбранной кисти нет поддерживаемых костей пальцев.',partial:'Поддерживаемые кости',noFace:'У модели нет поддерживаемых стандартных выражений.',happy:'Радость',angry:'Злость',sad:'Грусть',relaxedFace:'Спокойствие',surprised:'Удивление',aa:'А',ih:'И',ou:'У',ee:'Э',oh:'О',blink:'Закрыть оба глаза',blinkLeft:'Закрыть левый глаз',blinkRight:'Закрыть правый глаз'},
 en:{hand:'Hands and fingers',left:'Left',right:'Right',focusHand:'Focus hand',focusFace:'Focus face',open:'Open palm',relaxed:'Relaxed',fist:'Fist',point:'Point',victory:'Victory',thumbsUp:'Thumbs up',curl:'Curl fingers',spread:'Spread fingers',thumb:'Curl thumb',handHint:'Gestures edit only finger bones of the chosen hand. Global sliders replace the hand shape; fine-tune individual joints afterward. Finger contact and geometry depend on the avatar.',face:'Face and eyelids',faceHint:'Only standard expressions present on this avatar are offered. VRMA stores weights; binary expressions and model constraints can change their appearance. Gaze is not edited.',faceReset:'Reset face',emotions:'Emotions',mouth:'Mouth shapes',eyelids:'Eyelids',noFingers:'The selected hand has no supported finger bones.',partial:'Supported joints',noFace:'No supported standard expressions on this model.',happy:'Happy',angry:'Angry',sad:'Sad',relaxedFace:'Relaxed',surprised:'Surprised',aa:'A',ih:'I',ou:'U',ee:'E',oh:'O',blink:'Close both eyes',blinkLeft:'Close left eye',blinkRight:'Close right eye'}
};
export const SUPPORTED_FACE_KEYS=['happy','angry','sad','relaxed','surprised','aa','ih','ou','ee','oh','blink','blinkLeft','blinkRight'];
const faceGroups=[['emotions',SUPPORTED_FACE_KEYS.slice(0,5)],['mouth',SUPPORTED_FACE_KEYS.slice(5,10)],['eyelids',SUPPORTED_FACE_KEYS.slice(10)]];
const radians=d=>d*Math.PI/180;
function unit(v,fallback=0){return Number.isFinite(v)?Math.max(0,Math.min(1,v)):fallback;}
function qax(axis,deg){const t=radians(deg)/2,q=[0,0,0,Math.cos(t)];q[axis]=Math.sin(t);return q;}
function qmul([x,y,z,w],[a,b,c,d]){return [w*a+x*d+y*c-z*b,w*b-x*c+y*d+z*a,w*c+x*b-y*a+z*d,w*d-x*a-y*b-z*c];}
function normalize(q){const d=Math.hypot(...q);return q.map(v=>v/d||0);}
const mirrored=(q,side)=>normalize(side==='right'?[q[0],-q[1],-q[2],q[3]]:q);
const spreadAngles={Index:-18,Middle:-6,Ring:6,Little:18};
function fingerNames(f){return f==='Thumb'?['Metacarpal','Proximal','Distal']:['Proximal','Intermediate','Distal'];}
export function handFingerNames(side,available){
 if(!['left','right'].includes(side))return [];
 const all=HAND_FINGERS.flatMap(f=>fingerNames(f).map(j=>side+f+j)),allow=new Set(available||[]);
 return all.filter(n=>allow.has(n));
}
function gesture(side,amounts,spread,available){
 if(!['left','right'].includes(side))return {};
 const allow=new Set(available||[]),result={};
 for(const f of HAND_FINGERS){
  const flex=unit(amounts[f]),js=fingerNames(f);
  // Thumb folds across the palm; four fingers curl toward the palm (-Z left)
  // and fan only at the proximal joint, matching the normalized T pose.
  const qs=f==='Thumb'?[
   qmul(qmul(qax(0,20*flex),qax(1,18*flex)),qax(2,-20*flex)),
   qax(1,42*flex),qax(1,42*flex)
  ]:[qmul(qax(2,-80*flex),qax(1,spreadAngles[f]*unit(spread))),qax(2,-78*flex),qax(2,-60*flex)];
  for(let i=0;i<js.length;i++){const name=side+f+js[i];if(allow.has(name))result[name]=mirrored(qs[i],side);}
 }
 return result;
}
export function handGesturePose(side,preset,available,amount=1){
 const p=Object.hasOwn(HAND_GESTURES,preset)&&HAND_GESTURES[preset];if(!p)return {};
 const v=unit(amount);return gesture(side,Object.fromEntries(HAND_FINGERS.map(f=>[f,p[f]*v])),p.spread*v,available);
}
export function handCurlPose(side,{curl=0,spread=0,thumb=0}={},available){return gesture(side,{Thumb:thumb,Index:curl,Middle:curl,Ring:curl,Little:curl},spread,available);}
// Approximate the three global controls from the current authored rotation. This is
// informative for a mixed gesture; choosing a global slider sets the whole hand.
export function handControlValues(side,pose,available){
 const allow=new Set(available||[]),bones=pose?.bones||{},angles={curl:[],spread:[],thumb:[]};
 const leftQ=name=>{if(!allow.has(name)||!Array.isArray(bones[name])||bones[name].length!==4||!bones[name].every(Number.isFinite))return null;const p=bones[name];const q=side==='right'?[p[0],-p[1],-p[2],p[3]]:p;return q[3]<0?q.map(x=>-x):q;};
 const degrees=(q,i)=>2*Math.atan2(q[i],q[3])*180/Math.PI;
 for(const f of HAND_FINGERS.slice(1)){
  const q=leftQ(side+f+'Proximal');if(q){angles.curl.push(unit(-degrees(q,2)/80));angles.spread.push(unit(degrees(q,1)/spreadAngles[f]));}
 }
 const thumb=leftQ(side+'ThumbProximal')||leftQ(side+'ThumbDistal');if(thumb)angles.thumb.push(unit(degrees(thumb,1)/42));
 return Object.fromEntries(Object.entries(angles).map(([k,a])=>[k,Math.round((a.length?a.reduce((s,x)=>s+x,0)/a.length:0)*100)]));
}
const pct=v=>Math.round(unit(v)*100);
const range=(key,caption,value,kind,disabled=false)=>'<label class="pose-hf-range"><span>'+caption+'</span><input type="range" min="0" max="100" step="1" '+kind+'="'+key+'" value="'+value+'" '+(disabled?'disabled data-hf-unavailable':'')+'><output>'+value+'%</output></label>';
export const HAND_FACE_CSS=`
.pose-hf-panel{border:1px solid var(--line);border-radius:8px;padding:7px;margin:6px 0;background:var(--card);min-width:0}
.pose-hf-panel summary{cursor:pointer;font-weight:700;font-size:13px;color:var(--text);padding:3px;outline-offset:2px}
.pose-hf-panel[open] summary{margin-bottom:8px;color:var(--accent-text)}
.pose-hf-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.pose-hf-row .ed-sel{min-width:90px;flex:1}
.pose-hf-gestures{display:grid;grid-template-columns:repeat(auto-fit,minmax(90px,1fr));gap:5px;margin:7px 0}
.pose-hf-gestures .btn,.pose-hf-row .btn{font-size:11px;padding:5px 7px;line-height:1.3}
.pose-hf-range{display:grid;grid-template-columns:minmax(65px,1fr) minmax(52px,1fr) 35px;align-items:center;gap:4px;font-size:11px;margin:5px 0}
.pose-hf-range input{min-width:0;width:100%;accent-color:var(--accent)}
.pose-hf-range output{font-size:10px;text-align:right;font-variant-numeric:tabular-nums}
.pose-hf-group{margin:8px 0 3px;padding-top:4px;border-top:1px solid var(--line);font-size:11px;color:var(--muted)}
.pose-hf-note{font-size:11px;line-height:1.45;color:var(--muted);margin:7px 0}
`;
export function renderHandFacePanel({lang='en',available=[],faces=[],pose={},side='left',handOpen=false,faceOpen=false}={}){
 const L=labels[lang]||labels.en,hand=['left','right'].includes(side)?side:'left';
 const names=handFingerNames(hand,available),controls=handControlValues(hand,pose,available),allow=new Set(available),hasFaces=SUPPORTED_FACE_KEYS.filter(x=>faces.includes(x));
 return '<details class="pose-hf-panel" data-hand-panel '+(handOpen?'open':'')+'><summary>'+L.hand+'</summary>'+
 '<div class="pose-hf-row"><select class="ed-sel" data-hand-side aria-label="'+L.hand+'"><option value="left" '+(hand==='left'?'selected':'')+'>'+L.left+'</option><option value="right" '+(hand==='right'?'selected':'')+'>'+L.right+'</option></select><button class="btn" type="button" data-hand-focus '+(!allow.has(hand+'Hand')?'disabled data-hf-unavailable':'')+'>'+L.focusHand+'</button></div>'+
 '<p class="pose-hf-note">'+L.partial+': '+names.length+'/15</p>'+
 (names.length?'<div class="pose-hf-gestures">'+Object.keys(HAND_GESTURES).map(k=>'<button class="btn" type="button" data-hand-preset="'+k+'">'+L[k]+'</button>').join('')+'</div>'+
 range('curl',L.curl,controls.curl,'data-hand-control',!names.some(n=>!n.includes('Thumb')))+range('spread',L.spread,controls.spread,'data-hand-control',!names.some(n=>!n.includes('Thumb')))+range('thumb',L.thumb,controls.thumb,'data-hand-control',!names.some(n=>n.includes('Thumb'))):'<p class="pose-hf-note">'+L.noFingers+'</p>')+
 '<p class="pose-hf-note">'+L.handHint+'</p></details>'+
 '<details class="pose-hf-panel" data-face-panel '+(faceOpen?'open':'')+'><summary>'+L.face+'</summary>'+
 '<div class="pose-hf-row"><button class="btn" type="button" data-face-focus '+(!allow.has('head')?'disabled data-hf-unavailable':'')+'>'+L.focusFace+'</button><button class="btn" type="button" data-face-reset '+(!hasFaces.length?'disabled data-hf-unavailable':'')+'>'+L.faceReset+'</button></div>'+
 (hasFaces.length?faceGroups.map(([group,keys])=>{const values=keys.filter(k=>hasFaces.includes(k));return values.length?'<h5 class="pose-hf-group">'+L[group]+'</h5>'+values.map(k=>range(k,L[k==='relaxed'?'relaxedFace':k],pct(pose.face?.[k]),'data-face-key')).join(''):'';}).join(''):'<p class="pose-hf-note">'+L.noFace+'</p>')+
 '<p class="pose-hf-note">'+L.faceHint+'</p></details>';
}
