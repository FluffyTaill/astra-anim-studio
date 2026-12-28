import {validExpressionName,STANDARD_FACE_NAMES,MAX_EXPRESSIONS} from '../expression-names.mjs';
// UI only: never write the model, remap an authored track, or touch raw morph
// targets. All weights and profile operations pass through explicit callbacks.
export const EMOTION_STANDARD_KEYS=Object.freeze([...STANDARD_FACE_NAMES]);
const STD=new Set(EMOTION_STANDARD_KEYS),groups=[['emotions',EMOTION_STANDARD_KEYS.slice(0,5)],['mouth',EMOTION_STANDARD_KEYS.slice(5,10)],['eyelids',EMOTION_STANDARD_KEYS.slice(10)]];
const STR={
 ru:{title:'Редактор эмоций',model:'Модель',focus:'Крупно лицо',record:'Записать только мимику',reset:'Сбросить мимику',search:'Найти выражение…',all:'Все',standard:'Стандартные',custom:'Выражения модели',active:'Активные',emotions:'Эмоции',mouth:'Рот',eyelids:'Веки',unsupported:'Стандартные выражения, отсутствующие у модели',none:'Выражения не найдены.',noExpressions:'В VRM нет поддерживаемых выражений. Изменять геометрию модели или сырые morph targets этот редактор не будет.',hint:'Сочетай несколько весов. Сохрани ключ мимики отдельно от тела; VRMA записывает точные имена выражений.',raw:'Слотов сырых morph targets',excluded:'Недоступных/недопустимых выражений',rawHint:'Сырые morph targets нельзя надёжно перенести между моделями. Сначала создай VRM expressions в редакторе модели.',noBindings:'Нет привязок: вид лица может не измениться',binary:'Двоичное (порог 50%)',override:'Может подавлять другие выражения',aliases:'Сопоставление названий',aliasHint:'Если стандартное выражение отсутствует в модели, сопоставление помогает увидеть его в предпросмотре через выбранное выражение. Явно записанная дорожка этого выражения имеет приоритет. Экспорт сохраняет исходные имена. Кнопка «Применить 100%» записывает точное имя выражения модели. Модель не изменяется.',standardName:'Стандартный ярлык',customName:'Выражение этой модели',noneAlias:'Не сопоставлять',saveAlias:'Сохранить сопоставление',applyAlias:'Применить 100%',aliasEmpty:'У этой модели нет безопасных пользовательских выражений для сопоставления.',profiles:'Комбинации эмоций',presetHint:'Сохрани текущие ненулевые веса как комбинацию. «Применить» заменяет мимику, «Смешать» меняет только сохранённые веса. Тело остаётся без изменений.',presetTitle:'Название комбинации',presetSave:'Сохранить комбинацию',presetEmpty:'Пока нет комбинаций.',presetApply:'Применить',presetBlend:'Смешать',presetRemove:'Удалить',profileLocal:'Профиль этой локальной модели временный, только в текущем редакторе.',profileSaved:'Профиль сохранён для этой модели.',profileError:'Не удалось сохранить профиль.',noWeights:'Сначала задай ненулевые веса.',presetNameError:'Введи название комбинации.',presetLimit:'Достигнут лимит комбинаций.',presetUnsupported:'Некоторые сохранённые выражения отсутствуют у текущей модели.',overlay:'Мимика поверх анимации',overlayHint:'Добавляет веса в дорожки лица от текущего времени; дорожки тела не меняются. Переходы от текущей мимики и обратно.',start:'Начало, с',length:'Длительность, с',fade:'Вход/выход, с',overlayNow:'Добавить текущую в анимацию',overlayPreset:'Добавить в анимацию',overlayInvalid:'Участок должен помещаться в анимацию; вход/выход не длиннее половины участка.',overlayWorking:'Добавляю ключи мимики…',overlayDone:'Мимика добавлена в анимацию.',actionFailed:'Не удалось применить действие.',happy:'Радость',angry:'Злость',sad:'Грусть',relaxed:'Спокойствие',surprised:'Удивление',aa:'А',ih:'И',ou:'У',ee:'Э',oh:'О',blink:'Закрыть оба глаза',blinkLeft:'Закрыть левый глаз',blinkRight:'Закрыть правый глаз'},
 en:{title:'Emotion editor',model:'Model',focus:'Focus face',record:'Record face only',reset:'Reset face',search:'Find expression…',all:'All',standard:'Standard',custom:'Model expressions',active:'Active',emotions:'Emotions',mouth:'Mouth',eyelids:'Eyelids',unsupported:'Standard expressions absent from this model',none:'No matching expressions.',noExpressions:'The VRM has no supported expressions. This editor does not modify mesh geometry or raw morph targets.',hint:'Mix multiple weights. Record face independently from body; VRMA stores exact expression names.',raw:'Raw morph-target slots',excluded:'Unavailable/invalid expressions',rawHint:'Raw morph targets do not transfer reliably across models. Define VRM expressions in the model editor first.',noBindings:'No bindings: the face may not visibly change',binary:'Binary (50% threshold)',override:'May suppress other expressions',aliases:'Name mapping',aliasHint:'When a standard expression is absent, its mapping can preview it through the chosen model expression. An explicitly authored track for that model expression takes priority. Export preserves the original names. Apply 100% records the exact name of the model expression. The model is unchanged.',standardName:'Standard alias',customName:'Model expression',noneAlias:'No mapping',saveAlias:'Save mapping',applyAlias:'Apply 100%',aliasEmpty:'This avatar has no safe custom expressions to map.',profiles:'Emotion combinations',presetHint:'Save current nonzero weights as a combination. Apply replaces face weights; Mix changes saved weights only. Body stays untouched.',presetTitle:'Combination name',presetSave:'Save combination',presetEmpty:'No combinations yet.',presetApply:'Apply',presetBlend:'Mix',presetRemove:'Remove',profileLocal:'This local avatar profile is temporary in the current editor.',profileSaved:'Profile saved for this avatar.',profileError:'Could not save profile.',noWeights:'Set at least one nonzero weight first.',presetNameError:'Enter a combination name.',presetLimit:'Combination limit reached.',presetUnsupported:'Some saved expressions are absent from this avatar.',overlay:'Face overlay on animation',overlayHint:'Adds face tracks from current time; body tracks are untouched. Transitions from the current face and back.',start:'Start, s',length:'Duration, s',fade:'Fade in/out, s',overlayNow:'Add current face to animation',overlayPreset:'Add to animation',overlayInvalid:'The interval must fit in the animation; fade must not exceed half its length.',overlayWorking:'Adding face keys…',overlayDone:'Facial animation inserted.',actionFailed:'Could not apply action.',happy:'Happy',angry:'Angry',sad:'Sad',relaxed:'Relaxed',surprised:'Surprised',aa:'A',ih:'I',ou:'U',ee:'E',oh:'O',blink:'Close both eyes',blinkLeft:'Close left eye',blinkRight:'Close right eye'}
};
const weight=v=>typeof v==='number'&&Number.isFinite(v)?Math.max(0,Math.min(1,v)):0;
const exactName=x=>typeof x==='string'&&validExpressionName(x);
function descriptor(x){
 const name=typeof x==='string'?x:x?.name;
 if(!exactName(name))return null;
 return {name,custom:!STD.has(name),bindCount:Number.isSafeInteger(x?.bindCount)?x.bindCount:null,isBinary:!!x?.isBinary,overrideBlink:['block','blend'].includes(x?.overrideBlink)?x.overrideBlink:'none',overrideMouth:['block','blend'].includes(x?.overrideMouth)?x.overrideMouth:'none',overrideLookAt:['block','blend'].includes(x?.overrideLookAt)?x.overrideLookAt:'none'};
}
function cleanSupported(input){
 const names=new Set(),out=[];
 for(const raw of Array.isArray(input)?input:[]){const d=descriptor(raw);if(!d||names.has(d.name)||out.length>=MAX_EXPRESSIONS)continue;names.add(d.name);out.push(d);}
 return out.sort((a,b)=>a.custom===b.custom?(a.custom?a.name.localeCompare(b.name):EMOTION_STANDARD_KEYS.indexOf(a.name)-EMOTION_STANDARD_KEYS.indexOf(b.name)):a.custom?1:-1);
}
export function discoverPoseExpressions(vrm){
 const manager=vrm?.expressionManager;if(!manager)return [];
 // Use the actual registered expression objects, never infer from mesh morph names.
 const values=Array.isArray(manager.expressions)?manager.expressions:[];
 return cleanSupported(values.map(x=>({name:x?.expressionName,bindCount:Array.isArray(x?.binds)?x.binds.length:null,isBinary:x?.isBinary,overrideBlink:x?.overrideBlink,overrideMouth:x?.overrideMouth,overrideLookAt:x?.overrideLookAt})));
}
export function getPoseExpressionInfo(vrm){
 const supported=discoverPoseExpressions(vrm),actual=vrm?.expressionManager?.expressions,excludedCount=Math.max(0,(Array.isArray(actual)?actual.length:0)-supported.length);
 let rawMorphCount=0;vrm?.scene?.traverse?.(o=>{if(o?.isMesh&&Number.isFinite(o.morphTargetInfluences?.length))rawMorphCount+=o.morphTargetInfluences.length;});
 return {supported,rawMorphCount,excludedCount};
}
export function cleanEmotionProfile(profile,supported){
 const available=new Map(cleanSupported(supported).map(x=>[x.name,x])),aliases={},presets=[],ids=new Set();
 for(const [src,dest] of Object.entries(profile?.aliases||{})){if(STD.has(src)&&typeof dest==='string'&&available.get(dest)?.custom)aliases[src]=dest;}
 for(const p of Array.isArray(profile?.presets)?profile.presets:[]){
  if(presets.length>=64||typeof p?.id!=='string'||!/^[A-Za-z0-9_-]{1,64}$/.test(p.id)||ids.has(p.id)||typeof p.title!=='string')continue;
  const title=p.title.trim().slice(0,64);if(!title||/[\u0000-\u001f\u007f-\u009f]/.test(title))continue;ids.add(p.id);
  // Preserve valid-but-unavailable names from a saved profile, so preview on a
  // different compatible avatar can show the skipped count without destroying it.
  const entries=Object.entries(p.weights||{}).filter(([k,v])=>exactName(k)&&Number.isFinite(v)&&v>=0&&v<=1).slice(0,MAX_EXPRESSIONS);
  if(!entries.length)continue;
  presets.push({id:p.id,title,weights:Object.fromEntries(entries)});
 }
 return {aliases,presets};
}
export function emotionPatch(weights,supported,{replace=false}={}){
 const names=new Set(cleanSupported(supported).map(x=>x.name)),values=[];
 if(replace)for(const n of names)values.push([n,0]);
 const p=Object.fromEntries(values);
 for(const [n,v] of Object.entries(weights||{}))if(names.has(n)&&typeof v==='number'&&Number.isFinite(v))p[n]=weight(v);
 return p;
}
export function activeEmotionWeights(pose,supported){
 return Object.fromEntries(Object.entries(emotionPatch(pose?.face||pose||{},supported)).filter(([,v])=>v>0));
}
let idSerial=0;
function presetId(){try{return 'face_'+Array.from(crypto.getRandomValues(new Uint8Array(8)),v=>v.toString(16).padStart(2,'0')).join('');}catch{return 'face_'+Date.now().toString(36)+'_'+(++idSerial);}}
export const POSE_EMOTION_CSS=`
.pose-emotion-panel{min-width:0;display:grid;gap:8px;font-size:12px;color:var(--text);padding:3px 0}
.pose-emotion-panel h3,.pose-emotion-panel h4,.pose-emotion-panel p{margin:0}.pose-emotion-panel h3{font-size:15px}.pose-emotion-panel h4{font-size:12px}
.pose-emotion-note{font-size:11px;line-height:1.45;color:var(--muted);overflow-wrap:anywhere}
.pose-emotion-row{display:flex;align-items:center;gap:5px;flex-wrap:wrap;min-width:0}
.pose-emotion-row .btn,.pose-emotion-panel .btn{font-size:11px;padding:5px 7px;line-height:1.3;white-space:normal;flex:none}
.pose-emotion-panel input[type=text],.pose-emotion-panel input[type=number],.pose-emotion-panel select{min-width:0;width:100%;box-sizing:border-box;font:inherit;color:var(--text);background:var(--raised);border:1px solid var(--line2);border-radius:5px;padding:5px}
.pose-emotion-filter .btn.active{border-color:var(--accent);background:var(--accent-soft);color:var(--accent-text)}
.pose-emotion-section{padding:7px;border:1px solid var(--line);border-radius:8px;background:var(--card);display:grid;gap:6px;min-width:0}
.pose-emotion-section summary{cursor:pointer;font-weight:700;font-size:12px;overflow-wrap:anywhere}
.pose-emotion-section[open] summary{margin-bottom:5px;color:var(--accent-text)}
.pose-emotion-section fieldset{margin:0;padding:0;border:0;min-width:0}
.pose-emotion-label{display:grid;gap:3px;font-size:11px}
.pose-emotion-expression{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(50px,1fr) 36px;align-items:center;gap:4px;padding:5px 0;border-bottom:1px solid var(--line2);min-width:0}
.pose-emotion-name{min-width:0;overflow-wrap:anywhere;line-height:1.2}.pose-emotion-name small{display:block;color:var(--muted);font-size:10px;overflow-wrap:anywhere}.pose-emotion-expression output{font-variant-numeric:tabular-nums;font-size:11px;text-align:right}.pose-emotion-expression input{min-width:0;width:100%;accent-color:var(--accent)}.pose-emotion-expression[data-active=true] .pose-emotion-name{color:var(--accent-text)}
.pose-emotion-group{margin:8px 0 2px;color:var(--muted);font-size:11px;font-weight:600;letter-spacing:.02em}
.pose-emotion-combination{display:grid;gap:4px;padding:5px 0;border-bottom:1px solid var(--line2);min-width:0}.pose-emotion-combination b{overflow-wrap:anywhere}
.pose-emotion-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(75px,1fr));gap:5px}
.pose-emotion-profile-status{min-height:13px;font-size:11px;color:var(--accent-text);overflow-wrap:anywhere}.pose-emotion-profile-status.error{color:#ffb6a9}
.pose-emotion-panel :focus-visible{outline:2px solid var(--accent);outline-offset:2px}.pose-emotion-panel [hidden]{display:none!important}.pose-emotion-panel button:disabled,.pose-emotion-panel input:disabled,.pose-emotion-panel select:disabled{opacity:.55;cursor:not-allowed}
`;
const make=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const btn=(text,action,cls='btn')=>{const b=make('button',cls,text);b.type='button';b.dataset.emotionAction=action;return b;};
const label=(caption,control)=>{const n=make('label','pose-emotion-label',caption);n.append(control);return n;};
const select=(items,value)=>{const n=make('select');for(const [v,t] of items){const o=make('option','',t);o.value=v;n.append(o);}n.value=value;return n;};
const num=(v,min,max,step=.1)=>{const n=make('input');n.type='number';n.min=String(min);n.max=String(max);n.step=String(step);n.value=String(v);return n;};
function details(caption){const d=make('details','pose-emotion-section'),s=make('summary','',caption);d.append(s);return d;}
export function createPoseEmotionPanel({lang='en',modelName='',supported=[],pose={},profile={},disabled=false,modelKey=null,rawMorphCount=0,excludedCount=0,at=0,duration=3,onPreview=()=>{},onCommit=()=>{},onCancel=()=>{},onRecord=()=>{},onFocus=()=>{},onProfileSave,onOverlay}={}){
 const T=STR[lang]||STR.en,el=make('div','pose-emotion-panel');el.dataset.emotionPanel='';
 if(!document.getElementById('pose-emotion-css')){const st=make('style');st.id='pose-emotion-css';st.textContent=POSE_EMOTION_CSS;document.head.append(st);}
 let state={modelName,supported:cleanSupported(supported),pose,disabled,modelKey,rawMorphCount,excludedCount,at,duration},localProfile=cleanEmotionProfile(profile,state.supported),filter='all',query='',gesture=null,closed=false,busy=false,profileEpoch=0,lastProfileSig=JSON.stringify(profile||{}),overlayBusy=false;
 const head=make('div','pose-emotion-row'),title=make('h3','',T.title),focus=btn(T.focus,'focus'),record=btn(T.record,'record','btn primary'),reset=btn(T.reset,'reset');
 head.append(title,focus,record,reset);el.append(head);
 const model=make('p','pose-emotion-note'),hint=make('p','pose-emotion-note',T.hint),availability=make('p','pose-emotion-note');el.append(model,hint,availability);
 const search=make('input');search.type='text';search.placeholder=T.search;search.setAttribute('aria-label',T.search);search.dataset.emotionSearch='';el.append(search);
 const filters=make('div','pose-emotion-row pose-emotion-filter');for(const f of ['all','standard','custom','active']){const b=btn(T[f],'filter');b.dataset.filter=f;filters.append(b);}el.append(filters);
 const list=make('div','pose-emotion-section'),missing=details(T.unsupported),missingText=make('p','pose-emotion-note');missing.append(missingText);el.append(list,missing);
 const aliasBox=details(T.aliases),aliasHint=make('p','pose-emotion-note',T.aliasHint),aliasControls=make('div','pose-emotion-section'),aliasReset=btn(T.saveAlias,'save-alias'),aliasApply=btn(T.applyAlias,'apply-alias','btn primary'),aliasMessage=make('p','pose-emotion-note',T.aliasEmpty);
 aliasBox.dataset.emotionSection='aliases';aliasBox.append(aliasHint,aliasControls,aliasMessage);el.append(aliasBox);
 let aliasSource='happy',aliasDest='',aliasSelect=null,aliasTarget=null;
 const presetBox=details(T.profiles),presetHint=make('p','pose-emotion-note',T.presetHint),localHint=make('p','pose-emotion-note'),nameInput=make('input');nameInput.type='text';nameInput.maxLength=64;nameInput.placeholder=T.presetTitle;nameInput.setAttribute('aria-label',T.presetTitle);nameInput.dataset.emotionPresetName='';
 const save=btn(T.presetSave,'save-preset','btn primary'),presetList=make('div');presetBox.dataset.emotionSection='presets';presetBox.append(presetHint,localHint,nameInput,save,presetList);el.append(presetBox);
 const overlay=details(T.overlay),overlayHint=make('p','pose-emotion-note',T.overlayHint),fields=make('div','pose-emotion-fields'),startInput=num(at,0,Math.max(0,duration),.01);startInput.readOnly=true;startInput.tabIndex=-1;
 const lengthInput=num(Math.min(1,Math.max(0,duration-at)),.1,Math.max(.1,duration-at),.05),fadeInput=num(Math.min(.3,Math.max(0,duration-at)/2),0,.5,.05),overlayNow=btn(T.overlayNow,'overlay-current','btn primary'),overlayNote=make('p','pose-emotion-note');lengthInput.dataset.emotionOverlayLength='';fadeInput.dataset.emotionOverlayFade='';
 overlay.dataset.emotionSection='overlay';fields.append(label(T.start,startInput),label(T.length,lengthInput),label(T.fade,fadeInput));overlay.append(overlayHint,fields,overlayNow,overlayNote);el.append(overlay);overlay.hidden=!onOverlay;
 const status=make('p','pose-emotion-profile-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');el.append(status);
 const rowMap=new Map();
 function say(text='',error=false){status.textContent=text;status.classList.toggle('error',error);}
 const currentFace=()=>state.pose?.face||state.pose||{},available=()=>new Map(state.supported.map(x=>[x.name,x])),currentActive=()=>activeEmotionWeights(state.pose,state.supported);
 function displayName(n){return STD.has(n)?T[n]+' · '+n:n;}
 function setValue(n,v){const r=rowMap.get(n);if(!r)return;const w=weight(v);if(!gesture||gesture.name!==n)r.input.value=String(Math.round(w*100));r.out.textContent=Math.round(w*100)+'%';r.row.dataset.active=String(w>0);}
 function syncValues(){for(const n of rowMap.keys())setValue(n,currentFace()[n]);syncVisibility();syncControls();}
 function syncVisibility(){let shown=0;const q=query.trim().toLocaleLowerCase();for(const [n,r] of rowMap){const selected=(filter==='all'||filter==='standard'&&!r.desc.custom||filter==='custom'&&r.desc.custom||filter==='active'&&(weight(currentFace()[n])>0||gesture?.name===n))&&(!q||displayName(n).toLocaleLowerCase().includes(q)||n.toLocaleLowerCase().includes(q));r.row.hidden=!selected;if(selected)shown++;}
  for(const g of list.querySelectorAll('[data-emotion-group]'))g.hidden=![...g.querySelectorAll('[data-emotion-row]')].some(n=>!n.hidden);
  const empty=list.querySelector('[data-emotion-empty]');if(empty)empty.hidden=shown>0;
  for(const b of filters.querySelectorAll('button')){b.classList.toggle('active',b.dataset.filter===filter);b.setAttribute('aria-pressed',String(b.dataset.filter===filter));}
 }
 function expressionRow(d){const row=make('div','pose-emotion-expression');row.dataset.emotionRow=d.name;
  const name=make('label','pose-emotion-name',displayName(d.name)),input=make('input'),out=make('output','','0%');
  const notes=[d.bindCount===0?T.noBindings:'',d.isBinary?T.binary:'',d.overrideBlink!=='none'||d.overrideMouth!=='none'||d.overrideLookAt!=='none'?T.override:''].filter(Boolean).join(' · ');
  if(notes)name.append(make('small','',notes));
  input.type='range';input.min='0';input.max='100';input.step=d.isBinary?'100':'1';input.dataset.emotionWeight=d.name;input.setAttribute('aria-label',displayName(d.name));name.htmlFor='';row.append(name,input,out);rowMap.set(d.name,{row,input,out,desc:d});return row;}
 function renderExpressions(){rowMap.clear();list.replaceChildren();const byName=available();
  for(const [g,keys] of groups){const ds=keys.map(k=>byName.get(k)).filter(Boolean);if(!ds.length)continue;const box=make('div');box.dataset.emotionGroup=g;box.append(make('h4','pose-emotion-group',T[g]));for(const d of ds)box.append(expressionRow(d));list.append(box);}
  const custom=state.supported.filter(d=>d.custom);if(custom.length){const box=make('div');box.dataset.emotionGroup='custom';box.append(make('h4','pose-emotion-group',T.custom));for(const d of custom)box.append(expressionRow(d));list.append(box);}
  const empty=make('p','pose-emotion-note',T.none);empty.dataset.emotionEmpty='';list.append(empty);
  const absent=EMOTION_STANDARD_KEYS.filter(n=>!byName.has(n));missing.hidden=!absent.length;missingText.textContent=absent.map(displayName).join(' · ');
  syncValues();
 }
 function renderAlias(){const custom=state.supported.filter(d=>d.custom);aliasControls.hidden=!custom.length;aliasMessage.hidden=!!custom.length;
  aliasControls.replaceChildren();aliasSelect=aliasTarget=null;if(!custom.length)return;
  aliasSelect=select(EMOTION_STANDARD_KEYS.map(k=>[k,displayName(k)]),aliasSource);aliasSelect.dataset.emotionAliasSource='';
  aliasDest=localProfile.aliases[aliasSource]||'';aliasTarget=select([['',T.noneAlias],...custom.map(d=>[d.name,d.name])],aliasDest);aliasTarget.dataset.emotionAliasTarget='';
  aliasControls.append(label(T.standardName,aliasSelect),label(T.customName,aliasTarget),make('div','pose-emotion-row'));aliasControls.lastChild.append(aliasReset,aliasApply);
 }
 function renderPresets(){presetList.replaceChildren();if(!localProfile.presets.length){presetList.append(make('p','pose-emotion-note',T.presetEmpty));return;}
  const avail=available();
  for(const p of localProfile.presets){const row=make('div','pose-emotion-combination');row.dataset.emotionPreset=p.id;row.append(make('b','',p.title));
   const valid=Object.entries(p.weights).filter(([n])=>avail.has(n)),not=Object.keys(p.weights).length-valid.length;row.append(make('small','pose-emotion-note',valid.map(([n,v])=>n+': '+Math.round(v*100)+'%').join(' · ')));
   if(not)row.append(make('small','pose-emotion-note',T.presetUnsupported+' ('+not+')'));
   const actions=make('div','pose-emotion-row');
   for(const [caption,action] of [[T.presetApply,'apply-preset'],[T.presetBlend,'mix-preset'],...(onOverlay?[[T.overlayPreset,'overlay-preset']]:[]),[T.presetRemove,'remove-preset']]){const b=btn(caption,action);b.dataset.id=p.id;if(!valid.length&&action!=='remove-preset')b.dataset.unavailable='1';actions.append(b);}row.append(actions);presetList.append(row);
  }
 }
 function updateMeta(){model.textContent=state.modelName?T.model+': '+state.modelName:T.model+': —';availability.textContent=(!state.supported.length?T.noExpressions+' ':'')+(state.rawMorphCount>0?T.raw+': '+Math.round(state.rawMorphCount)+'. '+T.rawHint+' ':'')+(state.excludedCount>0?T.excluded+': '+Math.round(state.excludedCount)+'.':'');
  localHint.textContent=state.modelKey&&onProfileSave?'':T.profileLocal;localHint.hidden=!!state.modelKey&&!!onProfileSave;
 }
 function overlayArgs(){const a=Number(state.at),d=Number(state.duration),len=Number(lengthInput.value),fade=Number(fadeInput.value);return Number.isFinite(a)&&Number.isFinite(d)&&Number.isFinite(len)&&Number.isFinite(fade)&&a>=0&&len>=.1-1e-8&&a+len<=d+1e-7&&fade>=0&&fade<=len/2+1e-8?{start:a,duration:len,fade}:null;}
 function syncOverlay(){const d=Number(state.duration),a=Number(state.at);startInput.value=Number.isFinite(a)?a.toFixed(2):'0';startInput.max=String(Number.isFinite(d)?d:0);lengthInput.max=String(Math.max(.1,d-a));fadeInput.max=String(Math.max(0,(Number(lengthInput.value)||0)/2));overlayNote.textContent=overlayArgs()?'':T.overlayInvalid;}
 function syncControls(){
  const blocked=!!state.disabled||busy||overlayBusy;for(const n of el.querySelectorAll('button,input,select')){if(n===search||n===startInput||n.dataset.emotionAction==='filter')continue;n.disabled=blocked||n.dataset.unavailable==='1';}
  focus.disabled=!!state.disabled;reset.disabled=blocked||!state.supported.length;record.disabled=blocked||!state.supported.length;save.disabled=blocked||!Object.keys(currentActive()).length||localProfile.presets.length>=64;
  if(aliasTarget){aliasReset.disabled=blocked;aliasApply.disabled=blocked||!aliasTarget.value;}
  const valid=!!overlayArgs();overlayNow.disabled=blocked||!valid||!Object.keys(currentActive()).length;for(const n of presetList.querySelectorAll('[data-emotion-action="overlay-preset"]'))n.disabled=blocked||!valid||n.dataset.unavailable==='1';
  syncOverlay();
 }
 function renderAll(){updateMeta();renderExpressions();renderAlias();renderPresets();syncControls();}
 function setLocalPose(patch){state.pose={...(state.pose?.face?state.pose:{}),face:{...currentFace(),...patch}};}
 function sinkCommit(patch,meta){if(!Object.keys(patch).length)return;try{const accepted=onCommit(patch,meta);if(accepted===false)return;setLocalPose(patch);Promise.resolve(accepted).catch(()=>say(T.actionFailed,true));}catch{say(T.actionFailed,true);}syncValues();}
 function inputValue(n,value){const d=available().get(n);return d?.isBinary?(value>.5?1:0):weight(value);}
 function startGesture(n,v){if(gesture&&gesture.name!==n)finishGesture();if(!gesture)gesture={name:n,before:weight(currentFace()[n]),value:weight(currentFace()[n])};const value=inputValue(n,v),initial=gesture.before,first=gesture.value===gesture.before&&!gesture.previewed;
  gesture.value=value;gesture.previewed=true;setLocalPose({[n]:value});try{onPreview({[n]:value},{kind:'slider',name:n,initial,phase:first?'start':'update'});}catch{cancelGesture();say(T.actionFailed,true);return;}
  setValue(n,value);syncVisibility();syncControls();
 }
 function finishGesture(){if(!gesture)return;const g=gesture;gesture=null;if(Math.abs(g.before-g.value)<1e-8){try{onCancel({[g.name]:g.before},{kind:'slider',name:g.name});}catch{}setLocalPose({[g.name]:g.before});syncValues();return;}sinkCommit({[g.name]:g.value},{kind:'slider',name:g.name,initial:g.before,previewed:true});}
 function cancelGesture(){if(!gesture)return;const g=gesture;gesture=null;try{onCancel({[g.name]:g.before},{kind:'slider',name:g.name});}catch{}setLocalPose({[g.name]:g.before});syncValues();}
 async function saveProfile(next){if(busy||closed)return false;const clean=cleanEmotionProfile(next,state.supported),epoch=profileEpoch;
  if(!state.modelKey||!onProfileSave){localProfile=clean;renderAlias();renderPresets();syncControls();say(T.profileLocal);return true;}
  busy=true;syncControls();
  try{const response=await onProfileSave(clean,{modelKey:state.modelKey});if(closed||epoch!==profileEpoch)return false;if(response===false)throw Error();localProfile=cleanEmotionProfile(response?.profile||response||clean,state.supported);renderAlias();renderPresets();say(T.profileSaved);return true;}
  catch{if(!closed&&epoch===profileEpoch)say(T.profileError,true);return false;}finally{if(!closed&&epoch===profileEpoch){busy=false;syncControls();}}
 }
 async function addOverlay(weights,presetId){if(!onOverlay||overlayBusy||state.disabled)return;const args=overlayArgs(),patch=Object.fromEntries(Object.entries(emotionPatch(weights,state.supported)).filter(([,v])=>v>0));if(!args){say(T.overlayInvalid,true);return;}if(!Object.keys(patch).length){say(T.noWeights,true);return;}
  finishGesture();overlayBusy=true;syncControls();say(T.overlayWorking);
  try{const ok=await onOverlay({...args,weights:patch,...(presetId?{presetId}:{})});if(!closed){if(ok&&ok.ok===false)say(T.actionFailed+(ok.error?' · '+String(ok.error).slice(0,180):''),true);else say(ok===false?'':T.overlayDone);}}catch(e){if(!closed)say(T.actionFailed+(e?.message?' · '+String(e.message).slice(0,180):''),true);}finally{overlayBusy=false;if(!closed)syncControls();}
 }
 el.addEventListener('input',ev=>{const n=ev.target;ev.stopPropagation();if(n===search){query=n.value;syncVisibility();return;}if(n===lengthInput||n===fadeInput){syncControls();return;}if(n.dataset.emotionWeight!==undefined&&!state.disabled&&!busy&&!overlayBusy&&available().has(n.dataset.emotionWeight))startGesture(n.dataset.emotionWeight,Number(n.value)/100);});
 el.addEventListener('change',ev=>{const n=ev.target;ev.stopPropagation();if(n===aliasSelect){aliasSource=n.value;aliasDest=localProfile.aliases[aliasSource]||'';aliasTarget.value=aliasDest;syncControls();}else if(n===aliasTarget){aliasDest=n.value;syncControls();}else if(n.dataset.emotionWeight!==undefined){if(!gesture&&!state.disabled&&available().has(n.dataset.emotionWeight)&&Math.abs(weight(currentFace()[n.dataset.emotionWeight])-inputValue(n.dataset.emotionWeight,Number(n.value)/100))>1e-8)startGesture(n.dataset.emotionWeight,Number(n.value)/100);finishGesture();}else if(n===lengthInput||n===fadeInput)syncControls();});
 el.addEventListener('pointercancel',ev=>{if(ev.target?.dataset?.emotionWeight!==undefined)cancelGesture();});
 el.addEventListener('focusout',ev=>{if(ev.target?.dataset?.emotionWeight!==undefined)finishGesture();});
 el.addEventListener('keydown',ev=>{if(ev.key==='Escape'&&gesture){ev.preventDefault();ev.stopPropagation();cancelGesture();}else if(ev.target.matches('input[type=text],input[type=number],select'))ev.stopPropagation();});
 el.addEventListener('click',async ev=>{const b=ev.target.closest('button[data-emotion-action]');if(!b||b.disabled)return;ev.stopPropagation();const a=b.dataset.emotionAction;if(a==='filter'){filter=b.dataset.filter;syncVisibility();return;}if(state.disabled)return;
  if(a==='focus'){onFocus();return;}if(a==='record'){finishGesture();onRecord();return;}if(a==='reset'){finishGesture();sinkCommit(emotionPatch({},state.supported,{replace:true}),{kind:'reset'});return;}
  if(a==='save-alias'){const aliases={...localProfile.aliases};if(aliasDest)aliases[aliasSource]=aliasDest;else delete aliases[aliasSource];await saveProfile({...localProfile,aliases});return;}
  if(a==='apply-alias'&&available().get(aliasDest)?.custom){finishGesture();sinkCommit({[aliasDest]:1},{kind:'alias',standard:aliasSource});return;}
  if(a==='save-preset'){const title=nameInput.value.trim();if(!title||/[\u0000-\u001f\u007f-\u009f]/.test(title)){say(T.presetNameError,true);return;}const weights=currentActive();if(!Object.keys(weights).length){say(T.noWeights,true);return;}if(localProfile.presets.length>=64){say(T.presetLimit,true);return;}
   if(await saveProfile({...localProfile,presets:[...localProfile.presets,{id:presetId(),title,weights}]}))nameInput.value='';return;}
  if(a==='overlay-current'){void addOverlay(currentActive());return;}
  const p=localProfile.presets.find(x=>x.id===b.dataset.id);if(!p)return;
  if(a==='remove-preset'){await saveProfile({...localProfile,presets:localProfile.presets.filter(x=>x.id!==p.id)});return;}
  if(a==='overlay-preset'){void addOverlay(p.weights,p.id);return;}
  if(a==='apply-preset'||a==='mix-preset'){finishGesture();sinkCommit(emotionPatch(p.weights,state.supported,{replace:a==='apply-preset'}),{kind:'preset',id:p.id,replace:a==='apply-preset'});if(Object.keys(p.weights).some(n=>!available().has(n)))say(T.presetUnsupported);}
 });
 function update(patch={}){if(closed)return;
  const next=Object.hasOwn(patch,'supported')?cleanSupported(patch.supported):state.supported,schemaChanged=JSON.stringify(next)!==JSON.stringify(state.supported),modelChanged=Object.hasOwn(patch,'modelKey')&&patch.modelKey!==state.modelKey||Object.hasOwn(patch,'modelName')&&patch.modelName!==state.modelName;
  if((modelChanged||schemaChanged||patch.disabled)&&gesture)cancelGesture();
  state={...state,...patch,supported:next};
  if(modelChanged){profileEpoch++;busy=false;const p=patch.profile||{};localProfile=cleanEmotionProfile(p,state.supported);lastProfileSig=JSON.stringify(p);say('');}
  else if(Object.hasOwn(patch,'profile')&&JSON.stringify(patch.profile||{})!==lastProfileSig&&!busy){localProfile=cleanEmotionProfile(patch.profile,state.supported);lastProfileSig=JSON.stringify(patch.profile||{});renderAlias();renderPresets();}
  if(modelChanged||schemaChanged){if(schemaChanged&&!modelChanged)localProfile=cleanEmotionProfile(localProfile,state.supported);renderAll();}else{updateMeta();syncValues();}
 }
 function destroy(){if(closed)return;cancelGesture();closed=true;profileEpoch++;el.remove();}
 renderAll();return {element:el,update,destroy};
}
