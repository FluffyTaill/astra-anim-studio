// Local-only browser capture. Model/runtime loading and normalized VRM retargeting
// are injected; source media is never given to backend, storage, or a network API.
export const CAPTURE_LIMITS=Object.freeze({videoBytes:150*1024*1024,videoSourceSeconds:300,photoBytes:15*1024*1024,photosBytes:80*1024*1024,photos:24,imagePixels:24*1024*1024,videoPixels:9*1024*1024,minDuration:3,maxDuration:30,maxPhotoDuration:60,fps:[10,12,15],maxFrames:451});
export const CAPTURE_OFFLINE_FILES=Object.freeze({
 sdk:Object.freeze({name:'tasks-vision-0.10.35.tgz',url:'https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-0.10.35.tgz',size:10231005}),
 model:Object.freeze({name:'pose_landmarker_full.task',url:'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task',size:9398198})
});
const SETUP_TOTAL=CAPTURE_OFFLINE_FILES.sdk.size+CAPTURE_OFFLINE_FILES.model.size;
const SETUP_STATES=new Set(['idle','downloading','ready','error','cancelled']);
const shortError=e=>String(e?.message||e?.error||e||'').replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,240);
// SDK/bridge transports differ by Astra version. Walk a bounded set of known
// envelope fields; unknown text/fields are never echoed into shareable diagnostics.
const SETUP_ENVELOPES=['result','data','content','text','status','setup','response','value','payload','body','json','resultJson','structuredContent'];
const SETUP_FIELDS=['state','done','total','phase','error','message','token','ok','success','isError','type','version','schema','code','protocol','backend',...SETUP_ENVELOPES];
export function describeCaptureSetupResponse(raw){
 const seen=new Set(),parts=[];
 function walk(v,at,depth){if(parts.length>=24||depth>5)return;
  if(v===null){parts.push(at+':null');return;}
  if(typeof v==='string'){parts.push(at+':string('+Math.min(v.length,999999)+')');if(v.length<=65536)try{walk(JSON.parse(v),at+'.json',depth+1);}catch{}return;}
  if(typeof v!=='object'){parts.push(at+':'+typeof v);return;}
  if(seen.has(v)){parts.push(at+':cycle');return;}seen.add(v);
  if(Array.isArray(v)){parts.push(at+':array('+v.length+')');v.slice(0,5).forEach((x,i)=>walk(x,at+'['+i+']',depth+1));return;}
  const keys=SETUP_FIELDS.filter(k=>Object.hasOwn(v,k));parts.push(at+':object{'+keys.map(k=>k+':'+(v[k]===null?'null':Array.isArray(v[k])?'array':typeof v[k])).join(',')+'}');
  for(const k of SETUP_ENVELOPES)if(Object.hasOwn(v,k))walk(v[k],at+'.'+k,depth+1);
 }
 walk(raw,'reply',0);return parts.join(' | ').slice(0,1800);
}
function setupDecodeError(message,raw){const e=Error(message);e.setupShape=describeCaptureSetupResponse(raw);return e;}
function explicitSetupError(value){const x=value.error??value.message;return typeof x==='string'?shortError(x):x&&typeof x.message==='string'?shortError(x.message):'Setup request failed';}
export function readCaptureSetupResponse(raw){
 const seen=new Set(),statuses=[],failures=[];let budget=96;
 const protocolValue=v=>v==='anim-capture-setup/2'?v:v===undefined?'missing':'unknown';const backendValue=v=>typeof v==='string'&&/^\d{1,3}\.\d{1,3}\.\d{1,3}(?:-(?:test|rc)\.\d{1,3})?$/.test(v)?v:v===undefined?'missing':'unknown';
 function walk(v,depth,meta={}){
  if(--budget<0||depth>12)return;
  if(typeof v==='string'){if(v.length<=65536)try{walk(JSON.parse(v),depth+1,meta);}catch{}return;}
  if(!v||typeof v!=='object'||seen.has(v))return;seen.add(v);
  if(Array.isArray(v)){for(const x of v.slice(0,16))walk(x,depth+1,meta);return;}
  if(Object.hasOwn(v,"protocol")||Object.hasOwn(v,"backend"))meta={...meta,...(Object.hasOwn(v,"protocol")?{protocol:protocolValue(v.protocol)}:{}),...(Object.hasOwn(v,"backend")?{backend:backendValue(v.backend)}:{})};
  if(v.ok===false||v.success===false||v.isError===true){failures.push(explicitSetupError(v));return;}
  if(SETUP_STATES.has(v.state)){
   const total=Number(v.total),done=Number(v.done);
   statuses.push({...meta,state:v.state,done:Number.isFinite(done)?Math.max(0,done):0,total:Number.isFinite(total)&&total>0?total:SETUP_TOTAL,phase:typeof v.phase==='string'?v.phase.slice(0,50):'',error:typeof v.error==='string'?shortError(v.error):'',...(typeof v.token==='string'?{token:v.token}:{})});
   return;
  }
  for(const k of SETUP_ENVELOPES)if(Object.hasOwn(v,k))walk(v[k],depth+1,meta);
  if(!SETUP_ENVELOPES.some(k=>Object.hasOwn(v,k))&&(v.error||v.message))failures.push(explicitSetupError(v));
 }
 walk(raw,0);
 if(failures.length)throw setupDecodeError(failures[0],raw);
 if(statuses.length){
  const first=statuses[0];
  if(statuses.some(x=>x.state!==first.state||x.token!==first.token||x.done!==first.done||x.total!==first.total||x.phase!==first.phase||x.error!==first.error||x.protocol!==first.protocol||x.backend!==first.backend))throw setupDecodeError('Conflicting setup responses',raw);
  return first;
 }
 throw setupDecodeError('Invalid or empty setup response',raw);
}
export function validOfflineCaptureFile(file,id){
 const pin=CAPTURE_OFFLINE_FILES[id];return !!pin&&!!file&&typeof file.slice==='function'&&file.size===pin.size;
}
function bytesBase64(bytes){let text='';for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(text);}
// Only the two exact-size pinned setup files travel through the LOCAL plugin
// bridge; no URLs, file paths, names, photos or videos are sent. Backend checks
// full-file and extracted-asset SHA256 before moving anything into its cache.
export async function transferCaptureSetupOffline(call,{sdkFile,modelFile}={}, {signal,onStatus=()=>{},methods={begin:'captureSetupOfflineBegin',chunk:'captureSetupOfflineChunk',finish:'captureSetupOfflineFinish',cancel:'captureSetupCancel'}}={}){
 if(typeof call!=='function'||!validOfflineCaptureFile(sdkFile,'sdk')||!validOfflineCaptureFile(modelFile,'model'))throw Error('Choose both exact-size official setup files');
 let token=null,finished=false;
 const callStatus=async(method,args)=>{try{return readCaptureSetupResponse(await call(method,args));}catch(e){e.message=method+' · '+shortError(e);throw e;}};
 try{
  checkAbort(signal);const begin=await callStatus(methods.begin,{sdkSize:sdkFile.size,modelSize:modelFile.size});
  onStatus(begin);if(begin.state==='ready'){finished=true;return begin;}
  if(begin.state!=='downloading'||!begin.token)throw Error(begin.error||'Offline setup did not start');token=begin.token;checkAbort(signal);
  for(const [id,file] of [['sdk',sdkFile],['model',modelFile]]){
   for(let offset=0;offset<file.size;){
    checkAbort(signal);const end=Math.min(file.size,offset+48*1024),bytes=new Uint8Array(await file.slice(offset,end).arrayBuffer());checkAbort(signal);
    if(bytes.length!==end-offset)throw Error('Local setup file read incomplete');
    const status=await callStatus(methods.chunk,{token,id,offset,data:bytesBase64(bytes)});onStatus(status);
    if(status.state!=='downloading')throw Error(status.error||'Offline setup transfer interrupted');offset=end;
   }
  }
  checkAbort(signal);const final=await callStatus(methods.finish,{token});onStatus(final);
  if(final.state!=='ready')throw Error(final.error||'Offline setup verification failed');finished=true;return final;
 }finally{if(token&&!finished)try{await call(methods.cancel,{});}catch{}}
}
const STR={
 ru:{title:'Захват движения из файла',close:'Закрыть',photo:'Фото / последовательность',video:'Видео',intro:'Распознавание выполняется на этом ПК. Фото и видео не отправляются в сеть и не сохраняются в проекте.',hint:'Один человек в кадре, полностью видимый корпус и руки/ноги, без резких перекрытий. Результат — редактируемые позы, не точная копия движения.',chooseVideo:'Выбрать видео',addPhotos:'Добавить фото',videoLimit:'MP4, WebM, MOV (если кодек читается), до 150 МБ и 5 минут. Выбери участок 3–30 секунд.',photoLimit:'JPG / PNG / WebP, до 24 фото, 15 МБ каждое и 80 МБ суммарно. Порядок задаёт движение.',duration:'Длительность, с',start:'Начало, с',end:'Конец, с',rate:'Кадров в секунду',trimDuration:'Выбранный участок',noMedia:'Сначала выбери локальный файл.',loading:'Читаю файл…',invalidVideo:'Нужен один видеофайл MP4, WebM, M4V или MOV.',invalidPhoto:'Нужны фото JPG, PNG или WebP.',tooLarge:'Файл или набор файлов превышает лимит.',videoDuration:'Видео должно быть от 3 секунд до 5 минут.',videoResolution:'Видео слишком высокого разрешения. Уменьши его до 4K или ниже.',imageResolution:'Фото слишком большого разрешения. Уменьши его размер.',decode:'Не удалось прочитать файл. Попробуй другой кодек или формат.',badTrim:'Участок должен длиться от 3 до 30 секунд и находиться внутри видео.',up:'Выше',down:'Ниже',remove:'Удалить',clear:'Очистить файлы',analyze:'Распознать движение',cancel:'Отменить распознавание',working:'Распознаю…',preparing:'Загружаю локальную модель…',retargeting:'Формирую ключевые позы…',noPose:'Не удалось уверенно распознать позу. Выбери более чёткий кадр.',cancelled:'Распознавание отменено.',result:'Проверь результат',detected:'Кадров с найденной позой',keys:'Ключевых поз',sample:'Кадр',showSkeleton:'Показывать скелет',confidence:'Уверенность',mirror:'Зеркально отразить',smooth:'Сглаживать видео',hips:'Относительное вертикальное движение таза',motionNote:'Перенос по комнате, точные пальцы, мимика и скрытые суставы не восстанавливаются. Скелет — ориентир; проверь ключи на своей модели.',confirm:'Создать новую анимацию',name:'Название новой анимации',retry:'Распознать заново',setup:'Установить локальное распознавание (~20 МБ)',setupBusy:'Устанавливаю…',setupDone:'Локальное распознавание установлено.',setupError:'Модуль распознавания недоступен. Подготовь его и попробуй снова.',setupHint:'Один раз скачивается официальный модуль и модель (~20 МБ), затем распознавание работает локально. Фото и видео не отправляются.',setupCancel:'Отменить установку',setupCancelled:'Установка отменена.',setupStarting:'Запрашиваю запуск установки…',setupRetry:'Повторить установку',setupRefresh:'Проверить состояние',setupNoStart:'Установка не запустилась: плагин не подтвердил запуск. Повтори попытку или выбери установку из файлов.',setupStatusError:'Не удалось получить состояние установки.',setupPhaseSdk:'Скачиваю официальный SDK',setupPhaseModel:'Скачиваю модель распознавания',setupPhaseVerify:'Проверяю контрольные суммы и устанавливаю',setupPhaseOffline:'Передаю выбранные файлы в локальный плагин',setupPhaseStart:'Запускаю установку',offlineTitle:'Без скачивания внутри Astra: установка из файлов',offlinePick:'Выбрать два скачанных файла',offlinePickHint:'В системном окне выбери одновременно SDK и модель (Ctrl+клик).',offlineFallback:'Если системное окно не работает, выбери файлы по одному ниже.',setupPhasePick:'Ожидаю два файла в системном окне',offlineHint:'Если кнопка скачивания не срабатывает, скопируй две официальные ссылки в обычный браузер. Скачай оба файла и выбери их здесь. Плагин проверит точный размер и SHA256 и откажется от чужих файлов. Файлы передаются только локальному плагину; фото и видео не отправляются.',offlineSdk:'1. SDK MediaPipe (.tgz)',offlineModel:'2. Модель Pose Landmarker (.task)',copy:'Копировать ссылку',openSource:'Открыть официальную загрузку',openSourceFailed:'Не удалось открыть браузер. Скопируй официальную ссылку.',openSourceDone:'Открыта официальная страница загрузки в браузере.',copyFallback:'Ссылка выделена — нажми Ctrl+C.',copied:'Ссылка скопирована.',chooseSetupFile:'Выбрать файл',offlineInstall:'Установить из двух файлов',offlineWrongSize:'Неподходящий размер. Скачай точный файл по ссылке выше.',offlineMissing:'Выбери оба официальных файла.',setupNoFiles:'Файл не выбран.',recover:'Ошибка распознавания',emptyPhoto:'Нет фото. Добавь одно или несколько.',photoCount:'Фото',order:'Порядок кадров',single:'Одно фото создаёт статичную позу; на протяжении выбранной длительности она сохраняется.',sequence:'Фото размещаются равномерно во времени; промежутки будут интерполированы.',resultWarning:'Некоторые кадры не распознаны. Движение между доступными позами приблизительное.',creating:'Создаю проект…',declined:'Текущий проект не изменён. Результат можно ещё раз применить или закрыть.',titleDefault:'Захват движения'},
 en:{title:'Capture motion from file',close:'Close',photo:'Photo / sequence',video:'Video',intro:'Recognition runs on this computer. Photos and videos are not uploaded or saved in the project.',hint:'Use one person in frame, visible torso, arms and legs, without heavy occlusion. The result is editable poses, not an exact motion copy.',chooseVideo:'Choose video',addPhotos:'Add photos',videoLimit:'MP4, WebM, MOV (if decodable), up to 150 MB and 5 minutes. Trim a 3–30 second segment.',photoLimit:'JPG / PNG / WebP, up to 24 photos, 15 MB each and 80 MB total. Order defines the sequence.',duration:'Duration, s',start:'Start, s',end:'End, s',rate:'Frames per second',trimDuration:'Selected segment',noMedia:'Choose a local file first.',loading:'Reading file…',invalidVideo:'Choose one MP4, WebM, M4V or MOV video.',invalidPhoto:'Choose JPG, PNG or WebP photos.',tooLarge:'File or set of files exceeds the limit.',videoDuration:'Video must be 3 seconds to 5 minutes.',videoResolution:'Video resolution is too high; reduce it to 4K or lower.',imageResolution:'Image resolution is too high; reduce its dimensions.',decode:'Could not read the file. Try another codec or format.',badTrim:'Select a 3–30 second segment within the video.',up:'Move earlier',down:'Move later',remove:'Remove',clear:'Clear files',analyze:'Recognize motion',cancel:'Cancel recognition',working:'Recognizing…',preparing:'Loading local model…',retargeting:'Creating editable poses…',noPose:'No confidently recognized pose. Choose a clearer frame.',cancelled:'Recognition canceled.',result:'Review result',detected:'Frames with a detected pose',keys:'Key poses',sample:'Frame',showSkeleton:'Show skeleton',confidence:'Confidence',mirror:'Mirror output',smooth:'Smooth video',hips:'Relative vertical hip movement',motionNote:'Room-scale translation, precise fingers, facial expressions and hidden joints are not recovered. Skeleton is indicative; review keys with your avatar.',confirm:'Create new animation',name:'New animation title',retry:'Recognize again',setup:'Install local recognition (~20 MB)',setupBusy:'Installing…',setupDone:'Local recognition is installed.',setupError:'Recognition module unavailable. Prepare it and retry.',setupHint:'The official runtime and model (~20 MB) are downloaded once; subsequent recognition is local. Photos and videos are never uploaded.',setupCancel:'Cancel installation',setupCancelled:'Installation canceled.',setupStarting:'Requesting installation…',setupRetry:'Retry installation',setupRefresh:'Check status',setupNoStart:'Installation did not start: the plugin did not confirm startup. Retry or install from files.',setupStatusError:'Could not read installation status.',setupPhaseSdk:'Downloading official SDK',setupPhaseModel:'Downloading recognition model',setupPhaseVerify:'Checking hashes and installing',setupPhaseOffline:'Transferring selected files to the local plugin',setupPhaseStart:'Starting installation',offlineTitle:'No download inside Astra: install from files',offlinePick:'Choose two downloaded files',offlinePickHint:'In the system dialog select both SDK and model (Ctrl+click).',offlineFallback:'If the system dialog does not work, choose the files one at a time below.',setupPhasePick:'Waiting for the two files in the system dialog',offlineHint:'If automatic downloading fails, copy these two official links into your normal browser. Download both files and select them here. The plugin checks exact sizes and SHA256 and rejects other files. Files go only to the local plugin; photos and videos are never uploaded.',offlineSdk:'1. MediaPipe SDK (.tgz)',offlineModel:'2. Pose Landmarker model (.task)',copy:'Copy link',openSource:'Open official download',openSourceFailed:'Could not open browser. Copy the official link.',openSourceDone:'Official download opened in browser.',copyFallback:'Link selected — press Ctrl+C.',copied:'Link copied.',chooseSetupFile:'Choose file',offlineInstall:'Install from two files',offlineWrongSize:'Wrong size. Download the exact file using the link above.',offlineMissing:'Choose both official files.',setupNoFiles:'No file selected.',recover:'Recognition error',emptyPhoto:'No photos. Add one or several.',photoCount:'Photos',order:'Frame order',single:'A single photo holds one static pose for the selected duration.',sequence:'Photos are evenly spaced in time; intermediate poses are interpolated.',resultWarning:'Some frames were not detected. Motion between available poses is approximate.',creating:'Creating project…',declined:'Current project is unchanged. Apply the result again or close.',titleDefault:'Motion capture'}
};
const SETUP_DIAG={
 ru:{title:'Диагностика установки',copy:'Скопировать диагностику',copied:'Диагностика скопирована.',fallback:'Текст выделен — нажми Ctrl+C.',hint:'Последние ответы локального плагина (только структура, этапы и числа; без файлов, токенов и текста ответа). Можно прислать этот журнал разработчику.'},
 en:{title:'Installation diagnostics',copy:'Copy diagnostics',copied:'Diagnostics copied.',fallback:'Text selected — press Ctrl+C.',hint:'Recent local plugin replies (structure, stages and numbers only; no files, tokens or reply text). You can share these diagnostics with the developer.'}
};
const QUALITY={
 ru:{title:'Коррекция позы · тест',roll:'Поворот камеры',auto:'Авто (приблизительно)',manual:'Отрицательный угол поворачивает против часовой стрелки, положительный — по часовой. 0° сохраняет исходный наклон. Авто работает только при 0° и уверенных ориентирах; намеренные наклоны лучше оставить без авто.',feet:'Стабилизировать стопы и опору',feetNote:'Смягчает ошибочный разворот стоп и может слегка подстроить высоту таза при уверенной опоре. Не фиксирует стопы на полу. Для прыжков и неровной поверхности отключи.',hips:'Оценивать вертикальное движение таза',hipsNote:'Оценивает относительную высоту таза, не перемещение по комнате. Высота пола и рост неизвестны; приседания и прыжки могут потребовать ручной правки.',raw:'Скелет на фото/видео показывает исходное распознавание. Коррекция меняет позы персонажа, не исходный файл.',reapply:'Пересчитать позы',zero:'Сбросить угол',manualSource:'Ручная коррекция',autoSource:'Автокоррекция',rollApplied:'Применённый поворот',feetCount:'Коррекций стоп',groundCount:'Коррекций высоты опоры',groundSkipped:'Пропущенные коррекции опоры',groundIk:'Коррекций голеностопа',rollCorrected:'Применена коррекция поворота камеры.',rollUnreliable:'Автокоррекция не уверена: исходный наклон сохранён.',footStabilized:'Повороты стоп стабилизированы по доступным ориентирам.',footHeld:'При ненадёжных ориентирах сохранён предыдущий поворот стоп.'},
 en:{title:'Pose correction · experimental',roll:'Camera roll correction',auto:'Auto (approximate)',manual:'Negative rotates counterclockwise, positive clockwise. 0° preserves original lean. Auto works only at 0° with reliable landmarks; leave auto off to preserve intentional lean.',feet:'Stabilize feet and support',feetNote:'Reduces implausible foot rotation and may slightly adjust hip height on reliable support. Does not lock feet to the floor. Turn off for jumps or uneven surfaces.',hips:'Estimate vertical hip movement',hipsNote:'Estimates relative hip height, not room-scale movement. Floor level and body scale are unknown; crouching and jumping may require manual correction.',raw:'The skeleton over the source shows raw detection. Corrections change the avatar poses, not the source file.',reapply:'Recalculate poses',zero:'Reset angle',manualSource:'Manual correction',autoSource:'Auto correction',rollApplied:'Applied roll',feetCount:'Foot corrections',groundCount:'Support height corrections',groundSkipped:'Support corrections skipped',groundIk:'Ankle corrections',rollCorrected:'Camera roll correction applied.',rollUnreliable:'Auto correction was uncertain; original lean preserved.',footStabilized:'Foot rotations stabilized from available landmarks.',footHeld:'Previous foot rotation held when landmarks were uncertain.'}
};
export function captureQualityOptions({cameraRollDegrees=0,autoCameraRoll=false,stabilizeFeet=true,hipsMotion=false}={}){
 const n=Number(cameraRollDegrees);return {cameraRollDegrees:Number.isFinite(n)?Math.max(-180,Math.min(180,n)):0,autoCameraRoll:!!autoCameraRoll,stabilizeFeet:!!stabilizeFeet,hipsMotion:!!hipsMotion};
}
const DIAG={
 ru:{durationTruncated:'Часть кадров не попала в выбранную длительность.',headingJump:'Резкий скачок ориентации отброшен.',upperBody:'На части кадров виден только верх тела; ноги удержаны.',knee:'Обратный сгиб колена ограничен.',hipUnavailable:'Высота таза на части кадров неизвестна; сохранена последняя доступная.',leadingGap:'Начальный пропуск заполнен первой найденной позой.',timePrecision:'Слишком близкие по времени ключи объединены.',reduced:'Число ключей уменьшено для редактирования; мелкие движения могут потеряться.',occlusion:'Скрытые/неуверенно определённые суставы удержаны по предыдущей позе.',onePose:'Найдена только одна надёжная поза; результат статичный.',relativeHip:'Вертикальное движение таза оценочное.',depth:'Глубина по одному изображению приблизительна; рисунки и стилизованные пропорции могут распознаваться неточно.',noDetailed:'Мимика и точные пальцы не захватываются.',held:'Кадров с удержанием',low:'Кадров с низкой уверенностью',skipped:'Пропущено кадров',upper:'Только верх тела'},
 en:{durationTruncated:'Some frames were outside the selected duration.',headingJump:'A sudden heading jump was ignored.',upperBody:'Only the upper body was visible in some frames; legs were held.',knee:'Reverse knee bending was constrained.',hipUnavailable:'Hip height was unavailable in some frames; the last usable value was held.',leadingGap:'The first detected pose fills the initial gap.',timePrecision:'Overly close key times were merged.',reduced:'Key count was reduced for editing; subtle motion may be lost.',occlusion:'Occluded or uncertain joints were held at the previous pose.',onePose:'Only one reliable pose was found; the result is static.',relativeHip:'Vertical hip movement is approximate.',depth:'Single-view depth is approximate.',noDetailed:'Facial expressions and precise finger motion are not captured.',held:'Held frames',low:'Low-confidence frames',skipped:'Skipped frames',upper:'Upper-body-only frames'}
};
const WARNING_LABELS={'duration-truncated':'durationTruncated','heading-jump-held':'headingJump','upper-body-only':'upperBody','reverse-knee-clamped':'knee','hip-height-unavailable':'hipUnavailable','leading-gap-held':'leadingGap','time-precision':'timePrecision','keys-reduced':'reduced','occlusion-held':'occlusion','only-one-pose':'onePose','relative-hip-height-estimate':'relativeHip','monocular-depth-estimate':'depth','fingers-and-face-not-captured':'noDetailed','camera-roll-corrected':'rollCorrected','camera-roll-unreliable':'rollUnreliable','foot-orientation-stabilized':'footStabilized','foot-orientation-held':'footHeld'};
export function captureDiagnosticSummary(diagnostics={},lang='en'){
 const Q=QUALITY[lang]||QUALITY.en,L={...(DIAG[lang]||DIAG.en),...Q},counts=[];
 if(Number.isFinite(diagnostics.cameraRollDegrees)&&Math.abs(diagnostics.cameraRollDegrees)>1e-4)counts.push(Q.rollApplied+': '+diagnostics.cameraRollDegrees.toFixed(1)+'° ('+(diagnostics.cameraRollSource==='manual'?Q.manualSource:Q.autoSource)+')');
 if(Number.isFinite(diagnostics.stabilizedFeet)&&diagnostics.stabilizedFeet>0)counts.push(Q.feetCount+': '+Math.round(diagnostics.stabilizedFeet));
 for(const [key,label] of [['targetGroundAdjusted','groundCount'],['targetGroundSkipped','groundSkipped'],['targetGroundIkAdjusted','groundIk']]){const n=Number(diagnostics[key]);if(Number.isFinite(n)&&n>0)counts.push(Q[label]+': '+Math.round(n));}
 for(const [key,label] of [['heldFrames','held'],['lowConfidenceFrames','low'],['skippedFrames','skipped'],['upperBodyOnlyFrames','upper']]){
  const n=Number(diagnostics[key]);if(Number.isFinite(n)&&n>0)counts.push(L[label]+': '+Math.round(n));
 }
 const warnings=Array.isArray(diagnostics.warnings)?diagnostics.warnings.map(x=>L[WARNING_LABELS[x]]).filter(Boolean):[];
 return [...counts,...new Set(warnings)].join(' · ');
}
const ext=f=>String(f?.name||'').toLowerCase().split('.').at(-1);
export function validateCaptureFiles(files,kind,existing=[]){
 const a=Array.from(files||[]),lim=CAPTURE_LIMITS;
 if(!a.length)return {ok:false,reason:kind==='video'?'invalidVideo':'invalidPhoto'};
 if(kind==='video'){
  const f=a[0],x=ext(f),type=String(f?.type||'').toLowerCase();
  if(a.length!==1||!['mp4','m4v','mov','webm'].includes(x)||type&&!['video/mp4','video/webm','video/quicktime','video/x-m4v','application/octet-stream'].includes(type))return {ok:false,reason:'invalidVideo'};
  return Number.isFinite(f.size)&&f.size>0&&f.size<=lim.videoBytes?{ok:true,files:a}:{ok:false,reason:'tooLarge'};
 }
 if(kind!=='photo')return {ok:false,reason:'invalidPhoto'};
 if(!a.every(f=>{const x=ext(f),type=String(f?.type||'').toLowerCase();return ['jpg','jpeg','png','webp'].includes(x)&&(!type||['image/jpeg','image/png','image/webp','application/octet-stream'].includes(type));}))return {ok:false,reason:'invalidPhoto'};
 const all=[...existing,...a];
 if(all.length>lim.photos||!all.every(f=>Number.isFinite(f.size)&&f.size>0&&f.size<=lim.photoBytes)||all.reduce((s,f)=>s+f.size,0)>lim.photosBytes)return {ok:false,reason:'tooLarge'};
 return {ok:true,files:a};
}
export function captureVideoTimes(start,end,fps){
 const d=end-start;
 if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||d<3-1e-8||d>30+1e-8||!CAPTURE_LIMITS.fps.includes(fps))throw Error('badTrim');
 const times=[],n=Math.floor(d*fps+1e-8);
 for(let i=0;i<=n;i++)times.push(Math.min(d,i/fps));
 if(d-times.at(-1)>1e-7)times.push(d);else times[times.length-1]=d;
 if(times.length>CAPTURE_LIMITS.maxFrames)throw Error('badTrim');
 return times;
}
export function capturePhotoTimes(count,duration){
 if(!Number.isInteger(count)||count<1||count>CAPTURE_LIMITS.photos||!Number.isFinite(duration)||duration<3||duration>CAPTURE_LIMITS.maxPhotoDuration)throw Error('badTrim');
 return Array.from({length:count},(_,i)=>count===1?0:duration*i/(count-1));
}
function abortError(){return new DOMException('Canceled','AbortError');}
function checkAbort(signal){if(signal?.aborted)throw abortError();}
function waitEvent(target,event,{signal,timeout=15000,errorEvent='error'}={}){
 return new Promise((resolve,reject)=>{
  if(signal?.aborted){reject(abortError());return;}
  let timer;
  const clean=()=>{clearTimeout(timer);target.removeEventListener(event,on);if(errorEvent)target.removeEventListener(errorEvent,err);signal?.removeEventListener('abort',abort);};
  const on=()=>{clean();resolve();},err=()=>{clean();reject(Error('decode'));},abort=()=>{clean();reject(abortError());};
  target.addEventListener(event,on,{once:true});if(errorEvent)target.addEventListener(errorEvent,err,{once:true});signal?.addEventListener('abort',abort,{once:true});
  timer=setTimeout(()=>{clean();reject(Error('decode'));},timeout);
 });
}
async function loadVideo(video,url,signal){
 checkAbort(signal);const metadata=waitEvent(video,'loadedmetadata',{signal});video.src=url;video.load();await metadata;checkAbort(signal);
 const {duration,videoWidth:w,videoHeight:h}=video;
 if(!Number.isFinite(duration)||duration<3||duration>CAPTURE_LIMITS.videoSourceSeconds)throw Error('videoDuration');
 if(!w||!h||w*h>CAPTURE_LIMITS.videoPixels||Math.max(w,h)>4096)throw Error('videoResolution');
 if(video.readyState<2)await waitEvent(video,'loadeddata',{signal});
 return duration;
}
async function seekVideo(video,time,signal){
 checkAbort(signal);
 if(!Number.isFinite(time)||!Number.isFinite(video.duration))throw Error('decode');
 // Some decoders return a blank frame exactly at EOF; sample the last readable instant.
 const t=Math.max(0,Math.min(time,Math.max(0,video.duration-.01)));
 if(Math.abs(video.currentTime-t)<.00001&&video.readyState>=2&&!video.seeking)return;
 const seek=waitEvent(video,'seeked',{signal});video.currentTime=t;await seek;checkAbort(signal);
 if(video.readyState<2)await waitEvent(video,'loadeddata',{signal});
}
async function loadPicture(img,url,signal){
 checkAbort(signal);if(img.src!==url||!img.complete||!img.naturalWidth){
  const done=waitEvent(img,'load',{signal});img.src=url;await done;
 }
 checkAbort(signal);
 if(!img.naturalWidth||!img.naturalHeight)throw Error('decode');
 if(img.naturalWidth*img.naturalHeight>CAPTURE_LIMITS.imagePixels||Math.max(img.naturalWidth,img.naturalHeight)>8192)throw Error('imageResolution');
}
function yieldUI(){return new Promise(resolve=>setTimeout(resolve,0));}
const CONNECTIONS=[[0,1],[1,2],[2,3],[3,7],[0,4],[4,5],[5,6],[6,8],[9,10],[11,12],[11,13],[13,15],[15,17],[15,19],[15,21],[17,19],[12,14],[14,16],[16,18],[16,20],[16,22],[18,20],[11,23],[12,24],[23,24],[23,25],[25,27],[27,29],[27,31],[29,31],[24,26],[26,28],[28,30],[28,32],[30,32]];
function validPoints(a){return Array.isArray(a)&&a.length===33&&a.every(p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z));}
function confidence(p,q){const a=[p?.visibility,p?.presence,q?.visibility,q?.presence].filter(Number.isFinite);return a.length?Math.min(...a):1;}
function hasPose(result){return validPoints(result?.worldLandmarks)&&[[11,12],[23,24]].some(pair=>pair.every(i=>confidence(result.worldLandmarks[i],result.landmarks?.[i])>=.55));}
export function drawCaptureSkeleton(canvas,points,source,visible=true){
 const rect=canvas.getBoundingClientRect(),width=Math.max(1,rect.width),height=Math.max(1,rect.height),dpr=Math.max(1,Math.min(2,globalThis.devicePixelRatio||1));
 const pw=Math.round(width*dpr),ph=Math.round(height*dpr);if(canvas.width!==pw)canvas.width=pw;if(canvas.height!==ph)canvas.height=ph;
 const ctx=canvas.getContext('2d');if(!ctx)return;
 ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);
 if(!visible||!validPoints(points))return;
 const sw=source.videoWidth||source.naturalWidth,sh=source.videoHeight||source.naturalHeight;if(!sw||!sh)return;
 const k=Math.min(width/sw,height/sh),w=sw*k,h=sh*k,x0=(width-w)/2,y0=(height-h)/2;
 const xy=p=>[x0+p.x*w,y0+p.y*h],okay=p=>confidence(p)>=.4&&p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1;
 ctx.lineWidth=2;ctx.strokeStyle='#5deac4';ctx.fillStyle='#ffdc78';ctx.lineCap='round';ctx.lineJoin='round';
 for(const [a,b] of CONNECTIONS){if(!okay(points[a])||!okay(points[b]))continue;ctx.beginPath();ctx.moveTo(...xy(points[a]));ctx.lineTo(...xy(points[b]));ctx.stroke();}
 for(const p of points){if(!okay(p))continue;ctx.beginPath();ctx.arc(...xy(p),2.6,0,2*Math.PI);ctx.fill();}
}
export const CAPTURE_CSS=`
.pose-capture-overlay{position:absolute;inset:0;background:rgba(5,7,12,.84);z-index:30;display:flex;align-items:center;justify-content:center;padding:10px;box-sizing:border-box;color:var(--text);font-size:13px}
.pose-capture-dialog{width:min(980px,100%);height:auto;max-height:97%;overflow:auto;background:var(--card);border:1px solid var(--line);border-radius:12px;box-shadow:0 12px 55px #000b;padding:12px;box-sizing:border-box;display:grid;gap:8px;align-content:start}
.pose-capture-dialog h3,.pose-capture-dialog h4,.pose-capture-dialog p{margin:0}.pose-capture-head,.pose-capture-row,.pose-capture-tabs{display:flex;align-items:center;gap:7px;flex-wrap:wrap}.pose-capture-head h3{flex:1;font-size:16px}.pose-capture-tabs .active{border-color:var(--accent);background:var(--accent-soft);color:var(--accent-text)}
.pose-capture-dialog .btn{font-size:12px;padding:6px 9px;white-space:normal}.pose-capture-dialog .btn:disabled{opacity:.55;cursor:not-allowed}.pose-capture-note{font-size:11px;color:var(--muted);line-height:1.45}.pose-capture-grid{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(230px,1fr);gap:10px;min-width:0}
.pose-capture-view{position:relative;min-height:180px;height:clamp(180px,40vh,365px);background:#080b13;border:1px solid var(--line);border-radius:8px;overflow:hidden}.pose-capture-view video,.pose-capture-view img,.pose-capture-view canvas{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}.pose-capture-view canvas{pointer-events:none}.pose-capture-view [hidden],.pose-capture-dialog [hidden]{display:none!important}.pose-capture-placeholder{height:100%;display:grid;place-items:center;color:var(--muted);padding:12px;text-align:center;box-sizing:border-box}
.pose-capture-settings{display:grid;align-content:start;gap:7px;min-width:0}.pose-capture-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(95px,1fr));gap:7px}.pose-capture-dialog label{display:grid;gap:3px;font-size:12px}.pose-capture-row label{display:flex;align-items:center;gap:4px}.pose-capture-dialog input[type=number],.pose-capture-dialog input[type=text],.pose-capture-dialog select{min-width:0;width:100%;box-sizing:border-box;background:var(--raised);border:1px solid var(--line2);border-radius:5px;padding:4px;color:var(--text);font:inherit}.pose-capture-dialog input[type=range],.pose-capture-dialog progress{width:100%;accent-color:var(--accent)}.pose-capture-dialog input[type=checkbox]{accent-color:var(--accent)}
.pose-capture-list{display:grid;gap:4px;max-height:165px;overflow:auto}.pose-capture-item{display:flex;gap:4px;align-items:center;min-width:0;border-bottom:1px solid var(--line);padding-bottom:3px}.pose-capture-item .pose-capture-pick{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:left}.pose-capture-item .btn{padding:4px 6px}.pose-capture-item .active{color:var(--accent-text);border-color:var(--accent)}
.pose-capture-status{color:var(--accent-text);font-size:12px;min-height:14px;white-space:pre-line;overflow-wrap:anywhere}.pose-capture-status.error,.pose-capture-setup-status.error{color:#ffb4a9}.pose-capture-offline{border:1px solid var(--line);border-radius:8px;padding:8px;display:grid;gap:6px;min-width:0}.pose-capture-offline summary{cursor:pointer;font-weight:700;color:var(--accent-text);padding:3px}.pose-capture-offline-file{display:grid;gap:5px;margin:6px 0}.pose-capture-offline-file input[type=text]{min-width:140px;flex:1}.pose-capture-setup-status{overflow-wrap:anywhere;white-space:pre-line}.pose-capture-result{padding:8px;border:1px solid var(--accent);border-radius:7px;display:grid;gap:6px}.pose-capture-review{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:5px}.pose-capture-dialog :focus-visible{outline:2px solid var(--accent);outline-offset:2px}
@media(max-width:680px){.pose-capture-grid{grid-template-columns:1fr}.pose-capture-view{height:clamp(150px,28vh,245px);min-height:150px}.pose-capture-dialog{padding:9px}.pose-capture-dialog .btn{font-size:11px;padding:5px 7px}}
`;
export function openPoseCapture({parent=document.body,lang='en',createDetector,retarget,onConfirm,onClose=()=>{},probeSetup,getSetup,startSetup,cancelSetup,pickOfflineSetup,startOfflineSetup,openSetupSource,onSetup,setupProtocol='anim-capture-setup/2',setupBackend='1.6.4',setupMethodNames={},maxKeys=120}={}){
 if(typeof createDetector!=='function'||typeof retarget!=='function'||typeof onConfirm!=='function')throw Error('Capture callbacks missing');
 const T=STR[lang]||STR.en,Q=QUALITY[lang]||QUALITY.en,SD=SETUP_DIAG[lang]||SETUP_DIAG.en,el=document.createElement('div'),focusBefore=document.activeElement;
 const hasSetup=!!(getSetup||startSetup||onSetup||startOfflineSetup||pickOfflineSetup);
 const offlineHtml=(pickOfflineSetup||startOfflineSetup)?'<details class="pose-capture-offline" data-offline-box><summary>'+T.offlineTitle+'</summary><p class="pose-capture-note">'+T.offlineHint+'</p>'+['sdk','model'].map(id=>'<div class="pose-capture-offline-file"><label>'+(id==='sdk'?T.offlineSdk:T.offlineModel)+'<div class="pose-capture-row"><input type="text" readonly data-offline-url="'+id+'" value="'+CAPTURE_OFFLINE_FILES[id].url+'"><button type="button" class="btn" data-ac="copy-'+id+'">'+T.copy+'</button>'+(openSetupSource?'<button type="button" class="btn" data-ac="offline-source" data-source="'+id+'">'+T.openSource+'</button>':'')+'</div></label></div>').join('')+(pickOfflineSetup?'<p class="pose-capture-note">'+T.offlinePickHint+'</p><button type="button" class="btn primary" data-ac="offline-pick">'+T.offlinePick+'</button>':'')+(startOfflineSetup?'<p class="pose-capture-note">'+(pickOfflineSetup?T.offlineFallback:T.offlineMissing)+'</p>'+['sdk','model'].map(id=>'<div class="pose-capture-row"><button type="button" class="btn" data-ac="choose-'+id+'">'+T.chooseSetupFile+' · '+(id==='sdk'?'SDK':'Model')+'</button><input type="file" data-offline-file="'+id+'" accept="'+(id==='sdk'?'.tgz,.tar.gz':'.task')+'" hidden><span class="pose-capture-note" data-offline-name="'+id+'">'+T.setupNoFiles+'</span></div>').join('')+'<button type="button" class="btn" data-ac="offline-setup">'+T.offlineInstall+'</button>':'')+'<p class="pose-capture-note" data-offline-status role="status"></p></details>':'';
 if(!document.getElementById('pose-capture-css')){const style=document.createElement('style');style.id='pose-capture-css';style.textContent=CAPTURE_CSS;document.head.append(style);}
 el.className='pose-capture-overlay';el.innerHTML='<section class="pose-capture-dialog" role="dialog" aria-modal="true" aria-label="'+T.title+'" tabindex="-1">'+
 '<div class="pose-capture-head"><h3>'+T.title+'</h3><button type="button" class="btn" data-ac="close">'+T.close+'</button></div><p class="pose-capture-note">'+T.intro+'</p><p class="pose-capture-note">'+T.hint+'</p>'+
 '<div class="pose-capture-tabs"><button type="button" class="btn active" data-mode="video">'+T.video+'</button><button type="button" class="btn" data-mode="photo">'+T.photo+'</button></div>'+
 '<div class="pose-capture-grid"><div><div class="pose-capture-view"><video muted playsinline preload="auto" hidden></video><img alt="" hidden><canvas></canvas><div class="pose-capture-placeholder">'+T.noMedia+'</div></div><div class="pose-capture-review" hidden><input type="range" min="0" max="0" step="1" value="0" data-review aria-label="'+T.sample+'"><output data-review-value></output></div><div class="pose-capture-row"><label><input type="checkbox" data-skeleton checked> '+T.showSkeleton+'</label></div></div>'+
 '<div class="pose-capture-settings"><div data-video-fields><button type="button" class="btn primary" data-ac="choose-video">'+T.chooseVideo+'</button><input type="file" accept=".mp4,.m4v,.mov,.webm,video/mp4,video/webm,video/quicktime" data-video-file hidden><p class="pose-capture-note">'+T.videoLimit+'</p><p data-video-info class="pose-capture-note"></p>'+
 '<div class="pose-capture-fields"><label>'+T.start+'<input type="number" min="0" max="0" step=".1" value="0" data-trim-start></label><label>'+T.end+'<input type="number" min="0" max="0" step=".1" value="0" data-trim-end></label><label>'+T.rate+'<select data-fps><option>10</option><option selected>12</option><option>15</option></select></label></div><p data-trim-info class="pose-capture-note"></p></div>'+
 '<div data-photo-fields hidden><button type="button" class="btn primary" data-ac="choose-photos">'+T.addPhotos+'</button><input type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" multiple data-photo-file hidden><p class="pose-capture-note">'+T.photoLimit+'</p><div class="pose-capture-list"></div><label>'+T.duration+'<input type="number" min="3" max="60" step=".5" value="6" data-photo-duration></label><p data-photo-info class="pose-capture-note"></p></div>'+
 '<div class="pose-capture-row"><label><input type="checkbox" data-mirror> '+T.mirror+'</label><label><input type="checkbox" data-smooth checked> '+T.smooth+'</label></div><details class="pose-capture-offline" data-capture-quality open><summary>'+Q.title+'</summary><label>'+Q.roll+' <output data-roll-value>0°</output><div class="pose-capture-row"><input type="range" min="-180" max="180" step="1" value="0" data-camera-roll aria-label="'+Q.roll+'" style="flex:1;min-width:80px"><button type="button" class="btn" data-ac="roll-minus90" title="-90°">−90°</button><button type="button" class="btn" data-ac="roll-plus90" title="+90°">+90°</button><button type="button" class="btn" data-ac="roll-zero">'+Q.zero+'</button></div></label><label><input type="checkbox" data-auto-roll> '+Q.auto+'</label><p class="pose-capture-note">'+Q.manual+'</p><label><input type="checkbox" data-stabilize-feet checked> '+Q.feet+'</label><p class="pose-capture-note">'+Q.feetNote+'</p><label><input type="checkbox" data-hips> '+Q.hips+'</label><p class="pose-capture-note">'+Q.hipsNote+'</p><p class="pose-capture-note">'+Q.raw+'</p></details><p class="pose-capture-note">'+T.motionNote+'</p><button class="btn" data-ac="clear" type="button">'+T.clear+'</button></div></div>'+
 '<div class="pose-capture-row"><button type="button" class="btn primary" data-ac="analyze">'+T.analyze+'</button><button type="button" class="btn" data-ac="cancel" hidden>'+T.cancel+'</button>'+(hasSetup?((startSetup||onSetup)?'<button type="button" class="btn" data-ac="setup">'+T.setup+'</button>':'')+'<button type="button" class="btn" data-ac="cancel-setup" hidden>'+T.setupCancel+'</button>'+(getSetup?'<button type="button" class="btn" data-ac="setup-refresh">'+T.setupRefresh+'</button>':''):'')+'</div>'+(hasSetup?'<div class="pose-capture-note pose-capture-setup-status" data-setup-status role="status" aria-live="polite">'+T.setupHint+'</div><progress data-setup-progress max="1" value="0" hidden></progress><p class="pose-capture-note" data-setup-probe-warning role="status" hidden></p><details class="pose-capture-offline" data-setup-diag><summary>'+SD.title+'</summary><p class="pose-capture-note">'+SD.hint+'</p><textarea data-setup-history readonly rows="5" aria-label="'+SD.title+'" style="width:100%;max-width:100%;box-sizing:border-box;resize:vertical;font:11px monospace"></textarea><div class="pose-capture-row"><button type="button" class="btn" data-ac="setup-copy-diag">'+SD.copy+'</button><span data-setup-copy-result role="status" class="pose-capture-note"></span></div></details>':'')+offlineHtml+'<progress data-capture-progress max="1" value="0" hidden></progress><div class="pose-capture-status" role="status" aria-live="polite"></div>'+

 '<div class="pose-capture-result" hidden><h4>'+T.result+'</h4><p data-result-summary></p><p data-result-warning class="pose-capture-note"></p><label>'+T.name+'<input type="text" maxlength="80" data-title></label><button type="button" class="btn primary" data-ac="confirm">'+T.confirm+'</button></div></section>';
 parent.append(el);
 const $=s=>el.querySelector(s),$$=s=>[...el.querySelectorAll(s)],dialog=$('.pose-capture-dialog'),video=$('video'),img=$('img'),canvas=$('canvas'),statusEl=$('.pose-capture-status'),progress=$('[data-capture-progress]'),resultEl=$('.pose-capture-result'),review=$('[data-review]'),reviewRow=$('.pose-capture-review'),photoList=$('.pose-capture-list');
 let qualityDirty=false,mode='video',videoFile=null,videoUrl=null,videoDuration=0,photos=[],index=0,frames=[],result=null,displayFrame=null,busy=false,closed=false,controller=null,previewController=null,detector=null,setupBusy=false,confirming=false,loadId=0,setupState=hasSetup?{state:'idle',done:0,total:SETUP_TOTAL,phase:'',error:''}:{state:'ready'},setupOwned=false,setupTimer=null,setupSeq=0,setupController=null,setupActionError='',offlineFiles={sdk:null,model:null},setupKind=null;
 const setupHistory=[],setupClock=Date.now(),methods={status:'captureSetupV2Status',start:'captureSetupV2Start',pick:'captureSetupV2Pick',cancel:'captureSetupV2Cancel',offline:'captureSetupV2Offline',probe:'captureSetupV2Probe',...setupMethodNames},safePhase=p=>['starting','sdk','model','verify','offline','pick','offline-pick','ready','download','install',''].includes(p)?p||'-':'other';
 function logSetup(method,status,shape,kind='error'){
  if(closed)return;
  const summary=method+' '+(status?status.state+' phase='+safePhase(status.phase)+' bytes='+Math.round(status.done)+'/'+Math.round(status.total)+' protocol='+(status.protocol||'missing')+' backend='+(status.backend||'missing'):kind)+(shape?' '+shape:'');
  if(setupHistory.at(-1)?.summary===summary)return;
  const entry={summary,time:Math.round((Date.now()-setupClock)/100)/10};setupHistory.push(entry);if(setupHistory.length>24)setupHistory.shift();
  const area=$('[data-setup-history]');if(area)area.value=setupHistory.map(x=>'+'+x.time.toFixed(1)+'s '+x.summary).join('\n');if((kind==='invalid'||kind==='bridge-error')&&$('[data-setup-diag]'))$('[data-setup-diag]').open=true;
 }
 function decodeSetup(raw,method){try{const decoded=readCaptureSetupResponse(raw);logSetup(method,decoded,describeCaptureSetupResponse(raw));return decoded;}catch(e){logSetup(method,null,e.setupShape||describeCaptureSetupResponse(raw),'invalid');throw e;}}
 let probeWarning='';
 async function checkSetupProbe(){if(!probeSetup||closed)return;try{
  const result=decodeSetup(await probeSetup(),methods.probe);if(closed)return;
  if(result.protocol!==setupProtocol||result.backend!==setupBackend)probeWarning=(lang==='ru'?'Версия локального модуля не совпадает. Ожидается ':'Local module version mismatch. Expected ')+setupProtocol+' / '+setupBackend+'; '+(result.protocol||'missing')+' / '+(result.backend||'missing');
  else probeWarning='';
 }catch(e){if(closed)return;setupFailure(methods.probe,e);probeWarning=(lang==='ru'?'Не удалось проверить версию локального модуля. ':'Could not verify local module version. ')+methods.probe;}
 if(!closed)controls();
 }
 function setupFailure(method,e){if(e?.setupShape)logSetup(method,null,e.setupShape,'invalid');else logSetup(method,null,'','bridge-error');return method+' · '+(shortError(e)||T.setupError);}
 async function copySetupDiagnostics(){const area=$('[data-setup-history]'),msg=$('[data-setup-copy-result]');try{if(!navigator.clipboard?.writeText)throw Error();await navigator.clipboard.writeText(area.value);msg.textContent=SD.copied;}catch{area.focus();area.select();msg.textContent=SD.fallback;}}
 const status=(msg,err=false)=>{statusEl.textContent=msg||'';statusEl.classList.toggle('error',!!err);};
 const message=e=>T[e?.message]||(/No reliable body landmarks/i.test(String(e?.message||''))?T.noPose:T.recover+(e?.message?' · '+String(e.message).slice(0,160):''));
 const qualityOptions=()=>captureQualityOptions({cameraRollDegrees:$('[data-camera-roll]').value,autoCameraRoll:$('[data-auto-roll]').checked,stabilizeFeet:$('[data-stabilize-feet]').checked,hipsMotion:$('[data-hips]').checked});
 function qualityChanged(){const options=qualityOptions();$('[data-roll-value]').textContent=(options.cameraRollDegrees>0?'+':'')+options.cameraRollDegrees+'°';if(frames.length&&result){qualityDirty=true;status(Q.reapply);}controls();}
 const draw=()=>drawCaptureSkeleton(canvas,displayFrame?.landmarks,mode==='video'?video:img,$('[data-skeleton]').checked);
 const observer=typeof ResizeObserver==='function'?new ResizeObserver(draw):null;observer?.observe(canvas);
 function validTrim(){const a=Number($('[data-trim-start]').value),b=Number($('[data-trim-end]').value),d=b-a;return videoDuration>=3&&Number.isFinite(a)&&Number.isFinite(b)&&a>=0&&b<=videoDuration+1e-7&&d>=3-1e-7&&d<=30+1e-7;}
 function validPhotoDuration(){const d=Number($('[data-photo-duration]').value);return Number.isFinite(d)&&d>=3&&d<=60;}
 function ready(){return mode==='video'?!!videoFile&&validTrim():!!photos.length&&validPhotoDuration();}
 function controls(){
  const installing=setupState.state==='downloading';
  const blocked=busy||setupBusy||confirming;
  $$('[data-mode],[data-ac="choose-video"],[data-ac="choose-photos"],[data-ac="clear"],[data-ac="setup"],[data-trim-start],[data-trim-end],[data-fps],[data-photo-duration],[data-mirror],[data-smooth],[data-hips],[data-auto-roll],[data-camera-roll],[data-stabilize-feet],[data-ac="roll-zero"],[data-ac="roll-minus90"],[data-ac="roll-plus90"],.pose-capture-item button').forEach(n=>{n.disabled=blocked||n.dataset.limit==='1';});
  $('[data-ac="analyze"]').disabled=blocked||!ready()||setupState.state!=='ready';$('[data-ac="analyze"]').textContent=qualityDirty&&frames.length?Q.reapply:result?T.retry:T.analyze;
  $('[data-ac="cancel"]').hidden=!busy;$('[data-ac="cancel"]').disabled=confirming;
  $('[data-ac="confirm"]').disabled=blocked||!result||qualityDirty;
  $('[data-title]').disabled=blocked;review.disabled=blocked;
  $('[data-ac="close"]').disabled=confirming;
  if(hasSetup){
   const b=$('[data-ac="setup"]'),refresh=$('[data-ac="setup-refresh"]'),cancel=$('[data-ac="cancel-setup"]'),box=$('[data-setup-status]'),p=$('[data-setup-progress]');
   if(b){b.textContent=setupBusy&&setupState.phase==='starting'?T.setupStarting:installing||setupBusy?T.setupBusy:setupState.state==='ready'?T.setupDone:setupState.state==='error'||setupActionError?T.setupRetry:T.setup;b.disabled=blocked||installing||setupState.state==='ready';}
   if(refresh)refresh.disabled=busy||setupBusy||confirming;
   if(cancel){cancel.hidden=!setupOwned;cancel.disabled=!setupOwned||confirming;}
   const total=Number(setupState.total)||SETUP_TOTAL,done=Math.max(0,Math.min(Number(setupState.done)||0,total)),mb=v=>(v/1024/1024).toFixed(1),phase=({starting:T.setupPhaseStart,sdk:T.setupPhaseSdk,model:T.setupPhaseModel,verify:T.setupPhaseVerify,offline:T.setupPhaseOffline,pick:T.setupPhasePick,'offline-pick':T.setupPhasePick})[setupState.phase]||T.setupBusy;
   p.hidden=!installing&&!setupBusy;p.max=total;p.value=done;
   const detail=setupActionError||setupState.error;
   const warning=$('[data-setup-probe-warning]');if(warning){warning.textContent=probeWarning;warning.hidden=!probeWarning;}
   box.textContent=installing||setupBusy?phase+' · '+mb(done)+' / '+mb(total)+' MB ('+Math.round(done/total*100)+'%)':setupState.state==='ready'?T.setupDone+(detail?' · '+shortError(detail):''):setupState.state==='cancelled'?T.setupCancelled:setupState.state==='error'||detail?T.setupError+(detail?' · '+shortError(detail):''):T.setupHint;
   box.classList.toggle('error',setupState.state==='error'||!!setupActionError&&!installing);
   const offline=$('[data-offline-box]');if(offline){if((setupState.state==='error'||setupActionError)&&!installing)offline.open=true;for(const id of ['sdk','model']){const f=offlineFiles[id],name=$('[data-offline-name="'+id+'"]'),pick=$('[data-ac="choose-'+id+'"]');if(name)name.textContent=f?f.name+' · '+(f.size/1024/1024).toFixed(1)+' MB':T.setupNoFiles;if(pick)pick.disabled=blocked||installing||setupState.state==='ready';}const install=$('[data-ac="offline-setup"]'),native=$('[data-ac="offline-pick"]');if(install)install.disabled=blocked||installing||setupState.state==='ready'||!offlineFiles.sdk||!offlineFiles.model;if(native)native.disabled=blocked||installing||setupState.state==='ready';}
  }
  progress.hidden=!busy;resultEl.hidden=!result;reviewRow.hidden=!frames.length||busy;
 }
 function resetResult(){qualityDirty=false;result=null;frames=[];displayFrame=null;review.max='0';review.value='0';draw();controls();}
 function cancelPreview(){previewController?.abort();previewController=null;}
 function releaseDetector(){const d=detector;detector=null;try{d?.close?.();}catch{}}
 function clearVideo(){video.pause();video.removeAttribute('src');video.load();if(videoUrl)URL.revokeObjectURL(videoUrl);videoUrl=null;videoFile=null;videoDuration=0;video.hidden=true;}
 function clearPhotos(){img.removeAttribute('src');img.hidden=true;for(const p of photos)URL.revokeObjectURL(p.url);photos=[];index=0;}
 function clear(){++loadId;cancelPreview();clearVideo();clearPhotos();resetResult();render();}
 function render(){
  const v=mode==='video';$('[data-video-fields]').hidden=!v;$('[data-photo-fields]').hidden=v;$$('[data-mode]').forEach(n=>{const selected=n.dataset.mode===mode;n.classList.toggle('active',selected);n.setAttribute('aria-pressed',String(selected));});
  video.hidden=!v||!videoUrl;img.hidden=v||!photos.length;$('.pose-capture-placeholder').hidden=v?!!videoUrl:!!photos.length;
  $('[data-video-info]').textContent=videoFile?videoFile.name+(videoDuration?' · '+videoDuration.toFixed(2)+' s':''):'';
  const d=Number($('[data-trim-end]').value)-Number($('[data-trim-start]').value);$('[data-trim-info]').textContent=videoDuration?(validTrim()?T.trimDuration+': '+d.toFixed(2)+' s':T.badTrim):'';
  $('[data-photo-info]').textContent=photos.length?(T.photoCount+': '+photos.length+'. '+(photos.length===1?T.single:T.sequence)):T.emptyPhoto;
  photoList.replaceChildren();
  photos.forEach((p,i)=>{
   const row=document.createElement('div');row.className='pose-capture-item';const name=document.createElement('button');name.type='button';name.className='btn pose-capture-pick'+(i===index?' active':'');name.dataset.pick=String(i);name.textContent=(i+1)+'. '+p.file.name;name.title=p.file.name;row.append(name);
   for(const [key,caption,label,disabled] of [['up','↑',T.up,i===0],['down','↓',T.down,i===photos.length-1],['remove','×',T.remove,false]]){const b=document.createElement('button');b.type='button';b.className='btn';b.dataset.photoAction=key;b.dataset.index=String(i);b.dataset.limit=disabled?'1':'0';b.textContent=caption;b.title=label;b.setAttribute('aria-label',label+' '+(i+1));row.append(b);}photoList.append(row);
  });
  controls();draw();
 }
 async function preview(indexOrTime){
  cancelPreview();const c=new AbortController();previewController=c;
  try{
   if(mode==='video'&&videoDuration){await seekVideo(video,indexOrTime,c.signal);}
   else if(mode==='photo'&&photos[indexOrTime]){index=indexOrTime;await loadPicture(img,photos[index].url,c.signal);render();}
   if(previewController===c)draw();
  }catch(e){if(e.name!=='AbortError'&&previewController===c&&!closed)status(message(e),true);}
 }
 async function chooseVideo(files){
  const v=validateCaptureFiles(files,'video');if(!v.ok){status(T[v.reason],true);return;}
  const id=++loadId;cancelPreview();clearVideo();resetResult();videoFile=v.files[0];videoUrl=URL.createObjectURL(videoFile);const c=new AbortController();previewController=c;status(T.loading);render();
  try{const duration=await loadVideo(video,videoUrl,c.signal);if(closed||id!==loadId)return;videoDuration=duration;$('[data-trim-start]').max=String(duration);$('[data-trim-end]').max=String(duration);$('[data-trim-start]').value='0';$('[data-trim-end]').value=String(Math.min(30,duration));
   status('');render();await preview(0);
  }catch(e){if(e.name!=='AbortError'&&id===loadId&&!closed){clearVideo();status(message(e),true);render();}}
 }
 function addPhotos(files){
  const v=validateCaptureFiles(files,'photo',photos.map(p=>p.file));if(!v.ok){status(T[v.reason],true);return;}
  resetResult();for(const f of v.files)photos.push({file:f,url:URL.createObjectURL(f)});index=photos.length-v.files.length;status('');render();void preview(index);
 }
 function editPhoto(i,a){if(!photos[i])return;cancelPreview();resetResult();if(a==='remove'){URL.revokeObjectURL(photos[i].url);photos.splice(i,1);index=Math.max(0,Math.min(i,photos.length-1));if(!photos.length)img.removeAttribute('src');}
  else {const j=i+(a==='up'?-1:1);if(j<0||j>=photos.length)return;[photos[i],photos[j]]=[photos[j],photos[i]];index=j;}render();if(photos.length)void preview(index);
 }
 function selectMode(next){if(mode===next)return;clear();mode=next;status('');render();}
 function cancel(){controller?.abort();status(T.cancelled);}
 function close(){if(closed||confirming)return;closed=true;controller?.abort();clearTimeout(setupTimer);if(setupOwned)void stopSetup();cancelPreview();releaseDetector();observer?.disconnect();clearVideo();clearPhotos();frames=[];result=null;displayFrame=null;offlineFiles={sdk:null,model:null};el.remove();try{onClose();}finally{if(focusBefore?.isConnected)focusBefore.focus({preventScroll:true});}}
 async function showFrame(i){
  if(!frames[i])return;displayFrame=frames[i];review.value=String(i);$('[data-review-value]').textContent=(i+1)+'/'+frames.length+' · '+frames[i].time.toFixed(2)+' s';
  await preview(mode==='video'?Number($('[data-trim-start]').value)+frames[i].time:frames[i].photoIndex);
 }
 async function retargetFrames({duration,useVideo,found,signal,resetTitle=false}){
  status(T.retargeting);await yieldUI();checkAbort(signal);
  const value=await retarget(frames,{mode:useVideo?'video':photos.length===1?'photo':'sequence',duration,maxKeys,smoothing:useVideo&&$('[data-smooth]').checked,mirror:$('[data-mirror]').checked,...qualityOptions()});
  checkAbort(signal);if(!value||!Array.isArray(value.keys)||value.keys.length<2||!Number.isFinite(value.duration))throw Error('noPose');
  result=value;qualityDirty=false;const diagnostic=value.diagnostics||{},usable=Number.isFinite(diagnostic.usableFrames)?Math.max(0,Math.min(frames.length,diagnostic.usableFrames)):found;
  $('[data-result-summary]').textContent=T.detected+': '+usable+'/'+frames.length+' · '+T.keys+': '+value.keys.length+' · '+value.duration.toFixed(2)+' s';
  const details=captureDiagnosticSummary(diagnostic,lang),hasWarning=usable<frames.length||Number(diagnostic.skippedFrames)>0;
  $('[data-result-warning]').textContent=[hasWarning?T.resultWarning:'',details,T.motionNote].filter(Boolean).join(' ');
  if(resetTitle)$('[data-title]').value=T.titleDefault;review.max=String(frames.length-1);status('');
 }
 async function reapplyQuality(){
  if(!qualityDirty||!frames.length||!result||busy||setupBusy||confirming||closed)return;
  busy=true;const c=new AbortController();controller=c;progress.value=0;controls();
  const useVideo=mode==='video',duration=useVideo?Number($('[data-trim-end]').value)-Number($('[data-trim-start]').value):Number($('[data-photo-duration]').value);
  try{await retargetFrames({duration,useVideo,found:frames.filter(hasPose).length,signal:c.signal});}
  catch(e){if(!closed)status(e.name==='AbortError'||c.signal.aborted?T.cancelled:message(e),e.name!=='AbortError'&&!c.signal.aborted);}
  finally{if(controller===c)controller=null;if(!closed){busy=false;controls();}}
 }
 async function analyze(){
  if(!ready()||setupState.state!=='ready'||busy||setupBusy||confirming||closed)return;cancelPreview();resetResult();busy=true;const c=new AbortController();controller=c;progress.value=0;status(T.preparing);controls();
  const useVideo=mode==='video',start=Number($('[data-trim-start]').value),end=Number($('[data-trim-end]').value),fps=Number($('[data-fps]').value),duration=useVideo?end-start:Number($('[data-photo-duration]').value);
  try{
   const times=useVideo?captureVideoTimes(start,end,fps):capturePhotoTimes(photos.length,duration);
   const d=await createDetector({signal:c.signal});if(c.signal.aborted||closed){try{d?.close?.();}catch{}throw abortError();}
   if(!d||typeof d.detect!=='function')throw Error('setupError');detector=d;
   let found=0;
   for(let i=0;i<times.length;i++){
    checkAbort(c.signal);const time=times[i];
    if(useVideo)await seekVideo(video,start+time,c.signal);else await loadPicture(img,photos[i].url,c.signal);
    checkAbort(c.signal);
    const prediction=await detector.detect(useVideo?video:img,useVideo?Math.round(time*1000):undefined,{signal:c.signal,mode:useVideo?'VIDEO':'IMAGE'});
    checkAbort(c.signal);const frame={time,worldLandmarks:validPoints(prediction?.worldLandmarks)?prediction.worldLandmarks:null,landmarks:validPoints(prediction?.landmarks)?prediction.landmarks:null,...(!useVideo?{photoIndex:i}:{})};
    frames.push(frame);if(hasPose(frame))found++;displayFrame=frame;draw();progress.value=(i+1)/times.length;status(T.working+' '+(i+1)+' / '+times.length);await yieldUI();
   }
   checkAbort(c.signal);releaseDetector();if(!found)throw Error('noPose');await retargetFrames({duration,useVideo,found,signal:c.signal,resetTitle:true});
  }catch(e){if(!closed){frames=[];result=null;displayFrame=null;draw();status(e.name==='AbortError'||c.signal.aborted?T.cancelled:message(e),e.name!=='AbortError'&&!c.signal.aborted);}}
  finally{releaseDetector();if(controller===c)controller=null;if(!closed){busy=false;controls();if(result)void showFrame(0);else void pollSetup();}}
 }
 async function commit(){if(!result||qualityDirty||busy||confirming||closed)return;const title=$('[data-title]').value.trim().slice(0,80)||T.titleDefault;confirming=true;controls();status(T.creating);
  try{const accepted=await onConfirm({title,duration:result.duration,keys:result.keys,diagnostics:result.diagnostics});confirming=false;if(accepted===false){status(T.declined);controls();return;}close();}
  catch(e){confirming=false;status(message(e),true);controls();}
 }
 function applySetup(status,{fromStart=false}={}){
  if(closed)return;setupState=status;
  if(status.state==='idle'&&fromStart){setupActionError=T.setupNoStart;setupState={...status,state:'error',error:setupActionError};setupOwned=false;}
  else if(['ready','error','cancelled'].includes(status.state)){setupOwned=false;if(status.state==='ready'||status.state==='cancelled')setupActionError='';else if(status.error)setupActionError=status.error;}
  else if(status.state==='downloading')setupActionError='';
  else if(status.state==='idle'&&setupActionError)setupState={...status,state:'error',error:setupActionError};
  controls();
 }
 async function pollSetup({fromStart=false,allowBusy=false}={}){
  if(!getSetup||closed||setupBusy&&!allowBusy)return;clearTimeout(setupTimer);const id=++setupSeq;
  try{const raw=await getSetup();if(closed||id!==setupSeq||setupBusy&&!allowBusy)return;const next=decodeSetup(raw,methods.status);if(!setupBusy||next.state==='downloading')applySetup(next,{fromStart});}
  catch(e){if(!closed&&id===setupSeq){const failure=setupFailure(methods.status,e);if(!setupBusy){if(!setupActionError)setupActionError=failure;setupState={...setupState,state:'error',error:setupActionError};controls();}}}
  if(!closed&&id===setupSeq&&(setupState.state==='downloading'||setupBusy&&allowBusy))setupTimer=setTimeout(()=>void pollSetup({allowBusy}),750);
 }
 async function stopSetup(){
  if(!setupOwned||!cancelSetup)return;setupOwned=false;setupController?.abort();++setupSeq;clearTimeout(setupTimer);
  try{const raw=await cancelSetup();if(!closed){if(raw!==undefined&&raw!==null)applySetup(decodeSetup(raw,methods.cancel));else{setupState={...setupState,state:'cancelled'};setupActionError='';controls();}}}
  catch(e){if(!closed){setupActionError=setupFailure(methods.cancel,e);setupState={...setupState,state:'error',error:setupActionError};controls();}}
  if(!closed&&!setupBusy)void pollSetup();
 }
 async function setup(kind='online'){
  const action=kind==='offline'?startOfflineSetup:kind==='native'?pickOfflineSetup:(startSetup||onSetup);
  if(!action||busy||setupBusy||confirming||setupState.state==='downloading'||setupState.state==='ready')return;
  if(kind==='offline'&&(!validOfflineCaptureFile(offlineFiles.sdk,'sdk')||!validOfflineCaptureFile(offlineFiles.model,'model'))){status(T.offlineMissing,true);return;}
  ++setupSeq;clearTimeout(setupTimer);setupBusy=true;setupOwned=true;setupKind=kind;setupActionError='';const c=new AbortController();setupController=c;setupState={state:'downloading',done:0,total:SETUP_TOTAL,phase:kind==='offline'?'offline':kind==='native'?'pick':'starting',error:''};controls();status('');
  let needsPoll=false,failed=false;const method=kind==='offline'?methods.offline:kind==='native'?methods.pick:methods.start;
  try{
   const pending=kind==='offline'?action({sdkFile:offlineFiles.sdk,modelFile:offlineFiles.model},{signal:c.signal,onStatus:v=>{if(!closed&&!c.signal.aborted)applySetup(decodeSetup(v,methods.offline+'Progress'));}}):action();if(kind!=='offline'&&getSetup)setupTimer=setTimeout(()=>void pollSetup({allowBusy:true}),600);const raw=await pending;++setupSeq;clearTimeout(setupTimer);
   if(closed||c.signal.aborted)return;
   if(raw!==undefined&&raw!==null){applySetup(decodeSetup(raw,method),{fromStart:true});needsPoll=setupState.state==='downloading';}
   else if(getSetup){logSetup(method,null,describeCaptureSetupResponse(raw),'invalid');setupActionError=method+' · Invalid or empty setup response';needsPoll=true;}
   else if(kind==='online'&&onSetup&&!startSetup)applySetup({state:'ready',done:SETUP_TOTAL,total:SETUP_TOTAL,phase:'ready',error:''});
   else throw Error(T.setupNoStart);
  }catch(e){if(!closed&&!c.signal.aborted){failed=true;needsPoll=!!getSetup;setupActionError=setupFailure(method,e);setupState={...setupState,state:'error',error:setupActionError};setupOwned=false;}}
  finally{
   ++setupSeq;clearTimeout(setupTimer);if(setupController===c)setupController=null;setupBusy=false;setupKind=null;
   if(!closed){if(c.signal.aborted&&setupState.state==='downloading')setupState={...setupState,state:'cancelled',error:''};controls();if(needsPoll&&!c.signal.aborted)void pollSetup({fromStart:!failed&&!setupActionError});}
  }
 }
 function selectOffline(id,file){
  const area=$('[data-offline-status]');if(!file)return;
  if(!validOfflineCaptureFile(file,id)){offlineFiles[id]=null;area.textContent=T.offlineWrongSize+' '+CAPTURE_OFFLINE_FILES[id].name+' ('+CAPTURE_OFFLINE_FILES[id].size+' bytes).';controls();return;}
  offlineFiles[id]=file;area.textContent='';controls();
 }
 async function openOfflineSource(id){if(!openSetupSource||!Object.hasOwn(CAPTURE_OFFLINE_FILES,id))return;const area=$('[data-offline-status]');try{const r=await openSetupSource(id);if(r===false||r?.ok===false||r?.success===false)throw Error(r?.error||r?.message||T.openSourceFailed);if(!closed)area.textContent=T.openSourceDone;}catch(e){if(!closed)area.textContent=T.openSourceFailed+(e?.message?' · '+shortError(e):'');}}
 async function copyOffline(id){const input=$('[data-offline-url="'+id+'"]'),area=$('[data-offline-status]');try{if(!navigator.clipboard?.writeText)throw Error();await navigator.clipboard.writeText(input.value);area.textContent=T.copied;}catch{input.focus();input.select();area.textContent=T.copyFallback;}}

 el.addEventListener('click',ev=>{
  const b=ev.target.closest('button');if(!b||b.disabled)return;ev.stopPropagation();const a=b.dataset.ac;
  if(b.dataset.mode&&!busy&&!setupBusy&&!confirming)selectMode(b.dataset.mode);
  else if(a==='close')close();else if(a==='choose-video')$('[data-video-file]').click();else if(a==='choose-photos')$('[data-photo-file]').click();
  else if(a==='analyze')void (qualityDirty&&frames.length?reapplyQuality():analyze());else if(['roll-zero','roll-minus90','roll-plus90'].includes(a)){$('[data-camera-roll]').value=({ 'roll-zero':'0','roll-minus90':'-90','roll-plus90':'90'})[a];$('[data-auto-roll]').checked=false;qualityChanged();}else if(a==='cancel')cancel();else if(a==='clear'){clear();status('');}
  else if(a==='confirm')void commit();else if(a==='setup')void setup();else if(a==='setup-copy-diag')void copySetupDiagnostics();else if(a==='setup-refresh'){void checkSetupProbe();void pollSetup();}else if(a==='cancel-setup')void stopSetup();else if(a==='offline-setup')void setup('offline');else if(a==='offline-pick')void setup('native');else if(a==='copy-sdk'||a==='copy-model')void copyOffline(a.slice(5));else if(a==='offline-source')void openOfflineSource(b.dataset.source);else if(a==='choose-sdk'||a==='choose-model')$('[data-offline-file="'+a.slice(7)+'"]').click();else if(b.dataset.photoAction)editPhoto(Number(b.dataset.index),b.dataset.photoAction);
  else if(b.dataset.pick!==undefined){index=Number(b.dataset.pick);displayFrame=null;draw();void preview(index);}
 });
 el.addEventListener('change',ev=>{
  const n=ev.target;ev.stopPropagation();if(busy||setupBusy||confirming)return;
  if(n.matches('[data-offline-file]')){const f=n.files?.[0];n.value='';if(f)selectOffline(n.dataset.offlineFile,f);}
  else if(n.matches('[data-video-file]')){const f=[...n.files];n.value='';if(f.length)void chooseVideo(f);}
  else if(n.matches('[data-photo-file]')){const f=[...n.files];n.value='';if(f.length)addPhotos(f);}
  else if(n.matches('[data-mirror],[data-smooth],[data-hips],[data-camera-roll],[data-auto-roll],[data-stabilize-feet]'))qualityChanged();
  else if(n.matches('[data-trim-start],[data-trim-end],[data-fps],[data-photo-duration]')){resetResult();status('');render();if(n.matches('[data-trim-start],[data-trim-end]')&&validTrim())void preview(Number($('[data-trim-start]').value));}
  else if(n.matches('[data-skeleton]'))draw();
 });
 el.addEventListener('input',ev=>{ev.stopPropagation();if(ev.target===review&&!busy&&!confirming)void showFrame(Number(review.value));else if(ev.target.matches('[data-camera-roll]')&&!busy)qualityChanged();else if(ev.target.matches('[data-trim-start],[data-trim-end],[data-photo-duration]')&&!busy){resetResult();render();}});
 el.addEventListener('keydown',ev=>{
  ev.stopPropagation();if(ev.key==='Escape'){ev.preventDefault();if(busy)cancel();else close();return;}
  if(ev.key==='Tab'){const nodes=$$('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),summary').filter(n=>n.getClientRects().length&&n.type!=='hidden');const i=nodes.indexOf(document.activeElement);if(!nodes.length){ev.preventDefault();dialog.focus();}else if(ev.shiftKey&&i<=0){ev.preventDefault();nodes.at(-1).focus();}else if(!ev.shiftKey&&i===nodes.length-1){ev.preventDefault();nodes[0].focus();}}
 });
 render();dialog.focus({preventScroll:true});void checkSetupProbe();void pollSetup();return {element:el,close};
}
