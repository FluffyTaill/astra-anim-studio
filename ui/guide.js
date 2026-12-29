// Navigation and first-use help. Does not change saved animation or behavior settings.
let guidePage="start", libraryTab="my", communityTab="community", labTab="editor", labClip="", autoView="companion";
const guideOpen=new Set();
const GTABLE={
ru:{start:"Начало",library:"Анимации",automation:"Автоматизация",advanced:"Дополнительно",community:"Сообщество",lab:"Лаборатория",
tag:"Движения твоего аватара",intro:"Выбери движение, посмотри его на своей модели, затем подключи к аватару.",
current:"Текущая модель",pack:"Набор",attached:"Подключён",detached:"Не подключён",builtin:"Встроенный",noModel:"Модель не выбрана",declared:"Объявлено в наборе",enabled:"Включено в библиотеке",pending:"Есть новые движения для применения",dirty:"Есть изменения. Нажми «Применить».",clean:"После изменений нажимай «Применить».",
attach:"Подключить к текущей модели",modelHelp:"Выбери VRM в Astra → Модель → Персонажи. Предпросмотр встроенного аватара может потребовать его VRM-файл.",
step1:"Выбери движение",step1body:"Возьми готовый вариант из библиотеки или свой VRMA, FBX, GLB, Unity .anim.",browse:"Выбрать готовое движение",import:"Импорт своего файла",step2:"Посмотри и настрой",step2body:"«Предпросмотр» открывает модель в окне, не меняя рабочий стол. «Настроить» отвечает за то, когда движение будет играть.",my:"Мои анимации",step3:"Примени к аватару",step3body:"Кнопка «Применить» подключает изменения. Аватар на рабочем столе перезапустится; это не меняет выбранную модель.",apply:"Применить",applying:"Применяю…",assign:"Назначить занятие",next:"Что дальше?",nextbody:"Чтобы аватар двигался сам, настрой реакции или свяжи движение с занятием Companion Life.",
help:"Как пользоваться",guideTitle:"Быстрый старт",q1:"Чем отличаются «Предпросмотр», «Сохранить» и «Применить»?",a1:"Предпросмотр в окне только показывает движение на модели. Сохранить в редакторе записывает изменения в файл анимации. Применить обновляет набор движений аватара и перезапускает его. Пока не применишь, новые настройки могут не работать на рабочем столе.",
q2:"Почему нет персонажа в предпросмотре?",a2:"Проверь, что в Astra выбран VRM. В редакторе нажми «Текущий аватар», а если файл не найден — «Выбрать VRM». Это только локальный предпросмотр, модель в Astra не заменяется.",
q3:"Как сделать, чтобы она играла анимацию сама?",a3:"Анимации → Мои анимации → Настроить. Включи «Сама, от скуки» или выбери темп музыки; затем «Применить». Для конкретных занятий используй Автоматизация → Companion Life.",
q4:"Не появились значки/мимика над моделью?",a4:"Дополнительно → Набор и эффекты. Для нативных эффектов нужен совместимый собственный набор персонажа. Диагностика проверяет файл, а не картинку на экране; проверь на своей модели. Родные эффекты не заменяются.",
q5:"Куда делись все настройки?",a5:"Прогулки, сон, реакции, время суток и наряд находятся в Автоматизация → Реакции Astra. Персонажи, танцы, стикеры, файлы и диагностика — в Дополнительно. Редактор движения — в Настроить у каждой анимации.",
q6:"Как показать движение на рабочем столе сейчас?",a6:"Анимации → Мои анимации → Настроить → Показать на рабочем столе. Этот режим перезапускает аватар; для обычной проверки используй Предпросмотр.",
libraryHint:"Найди нужное движение. Готовые сначала добавь в библиотеку. Изменения в библиотеке вступят в силу после «Применить».",
autoHint:"Выбери, чем управлять. Для занятий Companion Life не включай параллельно похожую автоматическую реакцию Anim Studio без необходимости.",
cl:"Занятия Companion Life",astra:"Реакции Astra",clHint:"Выбери движение → «В набор персонажа» → «Применить». Если собственного набора нет, сначала создай его. Затем обнови список в Companion Life → Настройки → Анимации → Занятия и реакции, выбери движение или вставь его ID у нужного занятия и нажми «Назначить». Только собственный набор работает с командой Companion Life; одного ID из дополнения недостаточно.",
reactIntro:"Эти правила управляют самостоятельным поведением Astra, независимо от настроек отдельного движения.",
characters:"Персонажи и подключение",effects:"Набор и нативные эффекты",effectsHint:"Диагностика совместимости текущего набора. Создание собственного набора — отдельное действие, исходный сохраняется.",
dance:"Настройки танцев",stickers:"Стикеры",files:"Файлы и полная справка",moreFilters:"Другие фильтры",batch:"Выбрать несколько",cancelBatch:"Обычный список",settings:"Настроить",preview:"Предпросмотр",desktop:"Показать на рабочем столе",desktopHint:"Аватар перезапустится, чтобы сыграть выбранное движение. Продолжить?",desktopGo:"Показать",available:"Доступна",unavailable:"Выключена",when:"Когда играть",whenHint:"Включи только нужные варианты. Если ничего не выбрано, движение запускается вручную или из другого плагина.",
enable:"Разрешить для аватара",expert:"Дополнительные параметры",edit:"Редактировать движение",editHint:"Редактор позволяет менять ключи, позы и время. Сохранить записывает изменения, Применить обновляет аватар.",
applyHint:"Сначала настрой, затем примени",quick:"Три шага",done:"Список движений",copyHint:"Копирование и подключение других моделей",nativeHint:"Проверка нативных эффектов",filterSummary:"Активные фильтры",showMy:"Открыть мои анимации",addedHint:"Движение в библиотеке. Нажми «Применить», чтобы оно появилось в наборе аватара."},
en:{start:"Start",library:"Animations",automation:"Automation",advanced:"Advanced",community:"Community",lab:"Laboratory",
tag:"Your avatar's motions",intro:"Choose a motion, preview it on your model, then apply it to your avatar.",
current:"Current model",pack:"Pack",attached:"Attached",detached:"Not attached",builtin:"Built-in",noModel:"No model selected",declared:"Declared in pack",enabled:"Enabled in library",pending:"New motions need Apply",dirty:"Changes pending — click Apply.",clean:"Click Apply after making changes.",
attach:"Attach to current model",modelHelp:"Choose a VRM in Astra → Model → Characters. A built-in avatar may require its local VRM file for preview.",
step1:"Choose a motion",step1body:"Pick a ready-made motion or import your own VRMA, FBX, GLB or Unity .anim.",browse:"Browse ready-made motions",import:"Import my file",step2:"Preview and configure",step2body:"Preview shows the model in a window without changing the desktop. Configure controls when a motion plays.",my:"My animations",step3:"Apply to avatar",step3body:"Apply updates your avatar's animation pack and restarts the desktop avatar. It does not change the selected model.",apply:"Apply",applying:"Applying…",assign:"Assign activity",next:"What next?",nextbody:"To make the avatar move on its own, set up reactions or link a motion to a Companion Life activity.",
help:"How to use",guideTitle:"Quick start",q1:"What is Preview vs Save vs Apply?",a1:"Preview in a window only plays the motion on the model. Save in the editor writes edits to the animation file. Apply updates the avatar's animation pack and restarts it. New settings may not work on the desktop until applied.",
q2:"Why is the avatar missing in preview?",a2:"Check that Astra has a VRM selected. Click Current avatar in the editor, or Choose VRM if the model file cannot be found. That only changes the local preview, not the Astra model.",
q3:"How do I make it play on its own?",a3:"Animations → My animations → Configure. Enable idle movement or choose music bands, then Apply. For specific activities, use Automation → Companion Life.",
q4:"Icons/expressions do not show?",a4:"Advanced → Pack and native effects. Native effects need a compatible local character pack. Diagnostics inspect files, not the rendered avatar; check on your model. Native effects are not replaced.",
q5:"Where are all other settings?",a5:"Walks, sleep, reactions, time of day and outfits are in Automation → Astra reactions. Characters, dances, stickers, files and diagnostics are in Advanced. The motion editor is under Configure for each motion.",
q6:"Play a motion on the desktop right now?",a6:"Animations → My animations → Configure → Show on desktop. That restarts the avatar. Use Preview for normal checking.",
libraryHint:"Find a motion. Add ready-made motions to your library first. Changes take effect after Apply.",
autoHint:"Choose which system to configure. Avoid enabling the same autonomous behavior in both Anim Studio and Companion Life unless intended.",
cl:"Companion Life activities",astra:"Astra reactions",clHint:"Choose a motion → Into the character's pack → Apply. If there is no local pack, create one first. Refresh the list in Companion Life → Settings → Animations → Activities and reactions, select the motion or paste the ID for an activity and click Assign. An add-on ID alone cannot be triggered by Companion Life.",
reactIntro:"These rules control Astra's autonomous behavior independently of each motion's settings.",
characters:"Characters and attachment",effects:"Pack and native effects",effectsHint:"Compatibility diagnostics for the current pack. Creating a local pack is separate; the original is preserved.",
dance:"Dance settings",stickers:"Stickers",files:"Files and full help",moreFilters:"More filters",batch:"Select multiple",cancelBatch:"Normal list",settings:"Configure",preview:"Preview",desktop:"Show on desktop",desktopHint:"The desktop avatar will restart to play this motion. Continue?",desktopGo:"Show",available:"Enabled",unavailable:"Disabled",when:"When to play",whenHint:"Enable only what you need. With nothing selected, the motion plays manually or from another plugin.",
enable:"Enable for avatar",expert:"Extra settings",edit:"Edit motion",editHint:"Edit keys, poses and time. Save writes your edits; Apply updates the avatar.",
applyHint:"Configure first, then Apply",quick:"Three steps",done:"Motion list",copyHint:"Attachment and copying to other models",nativeHint:"Native effect diagnostics",filterSummary:"Active filters",showMy:"Open my animations",addedHint:"Motion added to the library. Click Apply to make it available in the avatar's pack."}
};
const GT=k=>(GTABLE[lang]||GTABLE.en)[k]||k;
function guideGo(page,sub) {
 // Preserve existing internal deep-links while moving their destination to the new section.
 if(page==="library"&&["community","sources"].includes(sub))page="community";
 if(page==="library"&&sub==="scenes")page="lab";
 if(!["start","library","community","automation","advanced","lab"].includes(page))return;
 guidePage=page;
 if(page==="library"){if(["starter","my"].includes(sub))libraryTab=sub;cat.mode=libraryTab;}
 if(page==="community"){if(["community","sources"].includes(sub))communityTab=sub;cat.mode=communityTab;}
 if(page==="lab"){if(["editor","scenes"].includes(sub))labTab=sub;}
 if(page==="automation"){if(sub==="companion"||sub==="astra")autoView=sub;cat.mode="integration";}
 if(page==="advanced"&&sub)guideOpen.add(sub);
 Object.assign(cat,{query:"",category:"",format:"",status:"",source:"",fav:false,page:0,activity:"",ready:false});
 render();window.scrollTo({top:0,behavior:"instant"});
 document.getElementById("guide-heading")?.focus({preventScroll:true});
 if(page==="automation"&&autoView==="astra")checkWalkPlace();
}
function guideImport(){guideGo("library","my");startImport();}
function guideCreateLabel(){return lang==="ru"?"Создать анимацию":"Create animation";}
function guideLabEdit(id){labClip=id;guideGo("lab","editor");}
let guideCreating=false;
async function guideCreate(importId=null,captureFromMedia=false){
 if(guideCreating||document.querySelector(".pose-shell"))return;guideCreating=true;
 try{const ed=await loadEditor();await ed.create({lang,call,esc,toast,ask,importId,captureFromMedia,onCreated:async a=>{dirty=true;banner=null;guideGo("library","my");await refresh();openAnim=a.id;cat.query=a.id;render();}});}
 catch(e){toast(e.message||String(e));}finally{guideCreating=false;}
}
function guideDetail(key,title,body,hint=""){
 return `<details class="guide-detail" ${guideOpen.has(key)?"open":""} data-guide-panel="${key}" ontoggle="guideRemember('${key}',this.open)"><summary><span>${esc(title)}</span><small>${esc(hint)}</small></summary><div class="guide-detail-body">${body}</div></details>`;
}
function guideRemember(key,open){if(open)guideOpen.add(key);else guideOpen.delete(key);}
function guideStatus(){
 const ch=st.characters||{list:[]};const active=ch.list.find(x=>x.active),declared=Object.values(st.catalog?.readiness||{}).filter(r=>r.status==="declared").length,enabled=st.anims.filter(a=>a.enabled).length;
 const pending=Object.values(st.catalog?.readiness||{}).some(r=>["pending","detached"].includes(r.status));
 const text=dirty?GT("dirty"):pending?GT("pending"):GT("clean");
 return `<section class="guide-status" aria-label="${GT("current")}"><div class="guide-status-model"><span class="guide-status-k">${GT("current")}</span><strong>${esc(active?.name || (ch.activeIsBuiltin ? GT("builtin") : GT("noModel")))}</strong></div>
 <div><span class="guide-status-k">${GT("pack")}</span><strong>${active ? GT(active.attached?"attached":"detached") : ch.activeIsBuiltin ? GT("builtin") : "—"}</strong>${active?`<small class="guide-pack-label">${lang==="ru"?"База:":"Base:"} ${st.basePack?(lang==="ru"?"свой набор":"local pack"):esc(active.animpack||GT("builtin"))}</small>`:""}</div>
 <div><span class="guide-status-k">${GT("declared")}</span><strong>${declared} <small>/ ${enabled}</small></strong></div>
 <div class="guide-status-action ${dirty||pending?"guide-pending":""}"><span role="status">${esc(text)}</span>${active&&!active.attached?`<button class="btn" onclick="setChar('${esc(active.id)}',true)">${GT("attach")}</button>`:""}</div></section>
 ${!active?`<div class="notice guide-model-hint">${GT("modelHelp")}</div>`:""}`;
}
function guideHeader(){
 return `<header class="guide-header"><div class="guide-brand"><div class="guide-logo" aria-hidden="true">AS</div><div><h1><span>Anim Studio</span></h1><small>${GT("tag")}</small></div></div>
 <div class="guide-header-actions"><button class="btn" aria-label="${lang==="ru"?"English":"Русский"}" onclick="toggleLang()">${lang==="ru"?"EN":"RU"}</button><button class="btn" onclick="guideGo('start')">${GT("help")}</button><button class="btn apply ${dirty?"dirty":""}" id="applyBtn" onclick="apply()" ${busy?"disabled":""}>${busy?GT("applying"):GT("apply")}</button></div></header>
 <nav class="guide-nav" aria-label="${lang==="ru"?"Разделы Anim Studio":"Anim Studio sections"}">${[["start","⌂"],["library","▤"],["community","◎"],["automation","◷"],["advanced","⚙"],["lab","⚗"]].map(([p,i])=>`<button type="button" class="guide-nav-item ${p==="lab"?"guide-nav-lab":""} ${guidePage===p?"active":""}" aria-current="${guidePage===p?"page":"false"}" onclick="guideGo('${p}')"><span aria-hidden="true">${i}</span>${GT(p)}${p==="lab"?` <b class="guide-test-label">${lang==="ru"?"ТЕСТ":"TEST"}</b>`:""}</button>`).join("")}</nav>`;
}
function guideStep(n,title,body,actions){return `<article class="guide-step"><span class="guide-number">${n}</span><div class="guide-step-main"><h3>${GT(title)}</h3><p>${GT(body)}</p><div class="guide-step-actions">${actions}</div></div></article>`;}
function guideStart(){
 const primary=`<button class="btn primary" onclick="guideGo('library','starter')">${GT("browse")}</button><button class="btn" onclick="guideImport()">${GT("import")}</button>`;
 return `<section class="guide-intro"><div><div class="guide-kicker">${GT("guideTitle")}</div><h2 id="guide-heading" tabindex="-1">${GT("intro")}</h2></div><div class="guide-orbit" aria-hidden="true">✦</div></section>
 <div class="guide-steps">${guideStep(1,"step1","step1body",primary)}${guideStep(2,"step2","step2body",`<button class="btn" onclick="guideGo('library','my')">${GT("my")} · ${st.anims.length}</button>`)}${guideStep(3,"step3","step3body",`<button class="btn apply" onclick="apply()" ${busy?"disabled":""}>${GT("apply")}</button>`)}</div>
 <section class="card guide-next"><div><h2>${GT("next")}</h2><p class="muted">${GT("nextbody")}</p></div><button class="btn" onclick="guideGo('automation','companion')">${GT("assign")}</button></section>
 <section class="card guide-faq"><h2>${GT("help")}</h2>${[1,2,3,4,5,6].map(i=>guideDetail("faq"+i,GT("q"+i),`<p>${GT("a"+i)}</p>`)).join("")}</section>`;
}
function guideLibrary(){
 return `<section class="card guide-library"><div class="guide-page-head"><div><h2 id="guide-heading" tabindex="-1">${GT("library")}</h2><p class="muted">${GT("libraryHint")}</p></div><div class="row"><button class="btn primary" onclick="guideImport()">${GT("import")}</button>${cat.mode==="my"?`<button class="btn" onclick="shareCommunityCollection()">${cText("Поделиться набором","Share collection")}</button>`:""}</div></div>${catalogSelector()}</section>`;
}
function guideCommunity(){return `<section class="card guide-library"><h2 id="guide-heading" tabindex="-1">${GT("community")}</h2><p class="muted">${cText("Открой работы сообщества или найди анимации у авторов. Поделиться своей работой можно из «Мои анимации».","Browse community works or find motions from creators. Share your own from My animations.")}</p>${catalogSelector()}</section>`;}
function guideLab(){
 const ru=lang==="ru",clips=st.anims.filter(a=>["vrma","fbx"].includes(a.kind));if(!clips.some(a=>a.id===labClip))labClip="";
 return `<section class="card guide-lab"><h2 id="guide-heading" tabindex="-1">${GT("lab")}</h2><aside class="guide-lab-warning" aria-label="${ru?"Экспериментальные функции":"Experimental features"}"><strong><span aria-hidden="true">⚠</span> ${ru?"ТЕСТ · Экспериментальные функции":"TEST · Experimental features"}</strong><p>${ru?"Возможны ошибки и различия между моделями. Проверяй движения в предпросмотре, не заменяй исходники. На рабочем столе результат появится только после добавления и «Применить». Предметы в редакторе — только предпросмотр; фото/видео не всегда точно определяют позу.":"Errors and model-specific differences are possible. Preview results and keep originals. Desktop playback requires adding and applying the result. Editor props are preview-only; photo/video pose estimates are approximate."}</p></aside><div class="catalog-tabs" role="tablist" aria-label="${GT("lab")}"><button role="tab" aria-selected="${labTab==='editor'}" class="btn ${labTab==='editor'?'primary':''}" onclick="guideGo('lab','editor')">${ru?"Создание и редактор":"Creation and editor"}</button><button role="tab" aria-selected="${labTab==='scenes'}" class="btn ${labTab==='scenes'?'primary':''}" onclick="guideGo('lab','scenes')">${ru?"Сцены · Тест":"Scenes · Experimental"}</button></div>${labTab==="scenes"?scenePanel():`<div class="guide-lab-grid"><article class="guide-lab-tool"><h3>${ru?"Редактор поз":"Pose editor"}</h3><p>${ru?"Создавай ключевые позы, движения, мимику и пробуй предметы в 3D.":"Create key poses, motions, expressions and try props in 3D."}</p><button class="btn primary" onclick="guideCreate()">${guideCreateLabel()}</button></article><article class="guide-lab-tool"><h3>${ru?"Захват по фото и видео":"Photo and video capture"}</h3><p>${ru?"Локальное распознавание позы и перенос движения на VRM. Результат можно исправить вручную.":"Local pose estimation and motion retargeting to VRM. Refine the result manually."}</p><button class="btn" onclick="guideCreate(null,true)">${ru?"По фото / видео":"From photo / video"}</button></article><article class="guide-lab-tool"><h3>${ru?"Редактировать готовое движение":"Edit an existing motion"}</h3><p>${ru?"Открой копию VRMA или FBX. Исходная анимация останется неизменной.":"Open a VRMA or FBX copy. The original animation stays unchanged."}</p><select class="text" aria-label="${ru?"Анимация для редактора":"Motion to edit"}" onchange="labClip=this.value;document.getElementById('lab-edit-btn').disabled=!labClip"><option value="">${ru?"Выбери анимацию":"Choose an animation"}</option>${clips.map(a=>`<option value="${esc(a.id)}" ${a.id===labClip?'selected':''}>${esc(a.title||a.id)}</option>`).join('')}</select><button id="lab-edit-btn" class="btn" ${labClip?'':'disabled'} onclick="guideCreate(labClip)">${ru?"Открыть в редакторе поз":"Open in pose editor"}</button></article></div>`}</section>`;
}
function guideAutomation(){
 return `<section class="card guide-automation"><h2 id="guide-heading" tabindex="-1">${GT("automation")}</h2><p class="muted">${GT("autoHint")}</p><div class="catalog-tabs" role="tablist"><button role="tab" aria-selected="${autoView==="companion"}" class="btn ${autoView==="companion"?"primary":""}" onclick="guideGo('automation','companion')">${GT("cl")}</button><button role="tab" aria-selected="${autoView==="astra"}" class="btn ${autoView==="astra"?"primary":""}" onclick="guideGo('automation','astra')">${GT("astra")}</button></div>${autoView==="companion"?`<p class="guide-soft">${GT("clHint")}</p>${catalogSelector()}`:`<p class="guide-soft">${GT("reactIntro")}</p>${guideDetail("time",T("life"),lifeCard())}${guideDetail("walk",T("walk"),walkCard())}${guideDetail("work",T("work"),workCard())}${guideDetail("mood",T("mood"),moodCard())}${guideDetail("outfit",T("outfit"),outfitCard())}`}</section>`;
}
function guideAdvanced(){
 const effectAction=st.ownPackable?`<div class="notice">${esc(T("ownPackNeed"))}<button class="btn primary" onclick="makeOwnPack()" ${busy?"disabled":""}>${T("ownPackBtn")}</button></div>`:"";
 return `<section class="card guide-advanced"><h2 id="guide-heading" tabindex="-1">${GT("advanced")}</h2>${guideDetail("characters",GT("characters"),characterCard(),GT("copyHint"))}${guideDetail("effects",GT("effects"),`<p class="muted">${GT("effectsHint")}</p>${effectAction}${catalogFxStatus()}`,GT("nativeHint"))}${guideDetail("dance",GT("dance"),danceSettingsCard())}${guideDetail("stickers",GT("stickers"),stickerCard())}${guideDetail("files",GT("files"),`<button class="btn" onclick="call('openFolder')">${T("folder")}</button><div class="guide-help-full">${T("helpBody")}</div>`)}`+'</section>';
}
function guideShell(){
 return `${guideHeader()}${guideStatus()}${banner?`<div role="status" class="${banner.cls} guide-banner">${banner.html??esc(banner.text)}</div>`:""}<main>${guidePage==="start"?guideStart():guidePage==="library"?guideLibrary():guidePage==="community"?guideCommunity():guidePage==="lab"?guideLab():guidePage==="automation"?guideAutomation():guideAdvanced()}</main>`;
}
async function openReadOnlyPreview(id){
 const a=st.anims.find(x=>x.id===id);if(!a)return;
 try{const ed=await loadEditor();await ed.open(a,{lang,call,esc,toast,ask,previewOnly:true,onSaved(){}});}catch(e){toast(e.message||String(e));}
}
async function guideDesktop(id){if(await ask(GT("desktopHint"),GT("desktopGo")))await preview(id);}
