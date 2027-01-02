// Anim Studio page. Talks to the plugin through window.astra.callBackend(method, params).
const I18N = {
  ru: {
    sub: "Свои анимации аватара: добавь файл и выбери, когда она его играет",
    add: "＋ Добавить анимацию", apply: "Применить", applying: "Применяю…", folder: "Папка",
    chars: "Кто носит анимации студии", charsHint: "Отметь персонажей — студия подключается к ним как дополнение, их собственный набор не меняется.",
    builtin: "Сейчас надет встроенный персонаж — к нему нельзя подключить дополнение. В Astra → Модель → Персонажи нажми «Добавить персонажа» (копия встроенного) и надень её, затем отметь её здесь.",
    noChars: "Персонажей VRM не найдено. Создай персонажа в Astra → Модель → Персонажи.",
    copyTitle: "Все анимации от другого персонажа", copyFrom: "взять у", copyTo: "для", copyBtn: "Скопировать",
    copyHint: "Новому персонажу — весь набор другого: состояния, клипы, мимика, значки, работа, сон. Файлы не копируются, а связываются (место не тратится); прежний набор персонажа сохраняется в папке студии backups. Потом — «Применить».",
    copyDone: (p) => `Готово: у персонажа свой набор «${p}». Нажми «Применить».`,
    forWhom: "Кому",
    active: "сейчас надет",
    anims: "Анимации", none: "Пока пусто. Нажми «Добавить анимацию» — подойдут .vrma, .fbx (Mixamo) и .glb.",
    show: "▶ Показать", showing: "Показываю…", shown: "Аватар перезапущен и играет анимацию (вместо приветствия). Изменения применены.",
    enabled: "Включена", bored: "Сама, от скуки", rare: "редко", often: "часто", music: "Под музыку",
    slow: "медленная", mid: "средняя", fast: "быстрая", inplace: "На месте", speed: "Скорость", del: "Удалить",
    state: "состояние", stateHint: "Нажми, чтобы скопировать. Посмотреть: Astra → Модель → Анимации → «Показать». Реакция на событие: Модель → Триггеры.",
    copied: "Скопировано", sec: "с",
    dirty: "Есть изменения — нажми «Применить», аватар перезапустится на пару секунд.",
    applied: (r) => `Готово: набор «${r.pack}» загружен, ${r.clips} анимаций.`,
    problems: "Движок сообщил о проблемах:", timeout: "Аватар не ответил за 90 с — проверь, что Astra запущена.",
    confirmDel: (t) => `Удалить «${t}»?`,
    imp: "Добавить анимацию", impTitle: "Название", impPick: "Какие анимации взять из файла", impInplace: "Закрепить на месте (не уходит за край окна) — рекомендуется для танцев",
    impNotHuman: "В файле не найден человеческий скелет (Hips). Анимация может не подойти аватару.",
    impOk: "Добавить", cancel: "Отмена", added: (n) => `Добавлено: ${n}. Теперь выбери, когда играть, и нажми «Применить».`,
    unsupported: "Этот файл не подходит: нужен .vrma, .fbx (Binary), .glb с анимациями или Humanoid-анимация Unity (.anim, .unitypackage).",
    impUnity: "Анимации Unity (Humanoid) переводятся в VRMA. Поза станет клипом на 3 секунды — длину и скорость можно поменять потом.",
    impPose: "поза", impHands: "только пальцы — жест рук", impAll: "все", impNone: "ни одной",
    settings: "Танцы под музыку", reroll: "Менять танец каждые", to: "–",
    times: "Время", morning: "утро", day: "день", evening: "вечер", night: "ночь", anyTime: "в любое время",
    impTimes: "Когда играть (от скуки и под музыку)", lastTime: "Хотя бы одна часть суток должна остаться",
    timesHint: "утро 5–12 · день 12–18 · вечер 18–24 · ночь 0–5. Когда наступает другая часть суток, аватар перезапускается сам — как только ты минуту не трогаешь компьютер.",
    walk: "Прогулки", walkOn: "Иногда гуляет и выглядывает",
    walkHint: "Когда она стоит без дела (не сидит, не танцует), то иногда проходит немного вбок — окно плавно едет вместе с ней, — или прячется за нижний край окна и выглядывает. Походок может быть несколько — каждый раз берётся случайная. Походка — анимация «на месте»: шаг вбок остаётся шагом вбок, обычную ходьбу вперёд плагин сам разворачивает в профиль — куда она идёт, плагин определяет по ногам, вторая сторона делается зеркально. Схватишь её мышкой — остановится. Нужны свой набор персонажа и команды Astra (карточка «Время суток»). После изменений — «Применить».",
    walkAnim: "Походки", walkAdd: "＋ походка", walkPeek: "Выглядывать (оглядывается)", walkNone: "— нет —", walkFlip: "наоборот",
    walkFlipHint: "Идёт не в ту сторону — отразить",
    walkEvery: "Раз в", walkMin: "мин", walkPace: "Скорость окна", walkTest: "▶ Пройтись", peekTest: "▶ Выглянуть",
    walkNeedPack: "Прогулкам нужен свой набор персонажа: со встроенным они не работают.",
    walkFailed: (n) => `Не получилось: ${n}`,
    walkBuiltin: "Ходьба (встроенная, Quaternius)",
    mood: "Мышь и сон", mouseOn: "Реагирует на мышь",
    moodHint: "Задержишь курсор на ней пару секунд — помашет; потрясёшь мышью — оживится. Ночью, если долго ничего не трогать, зевает и засыпает стоя (Z z z над головой); тронешь мышь или клавиатуру — проснётся и потянется. Только из её собственного набора; после включения или выключения сна — «Применить».",
    mouseNear: "Курсор на ней", mouseShake: "Трясёшь мышью", mouseRandom: "— случайная: машет или короткая из набора —", sleepOn: "Засыпает ночью", sleepFrom: "с", sleepTo: "до", sleepAfter: "если не трогать", sleepMin: "мин", sleepTest: "▶ Уснуть", sleepIgnoreInput: "Не просыпаться от движения мыши и клавиатуры", sleepIgnoreHint: "Фоновый сон: обычный ввод в других программах не будит. Пробуждение от прямого клика по аватару, взаимодействия с окном Astra (включая чат) или окончания ночного расписания. Засыпание по-прежнему после заданного бездействия. Настройка относится ко сну Anim Studio, а не к встроенным функциям Astra.", peekPending: "Сначала нажми «Применить»: состояние выглядывания ещё не обновлено.",
    work: "Работа", workOn: "Пока Astra выполняет задачу — работает, а не танцует",
    workHint: "Когда Astra что-то делает (ищет, открывает, читает файлы, включает музыку), она перестаёт танцевать и играть случайные анимации и работает: в руках голографическое окно под задачу — браузер, папки, окно программы или плеер; для остального — клавиатура. Когда задача закончена — снова стоит, танцует под музыку. Нужен свой набор персонажа; после изменений — «Применить».",
    workKinds: { browser: "Браузер — поиск, ссылки", files: "Папки — файлы", app: "Окно программы — запуск, клики, команды", music: "Плеер — музыка", video: "Видео — YouTube, Twitch, плееры", code: "Код — GitHub, редакторы кода" },
    workTest: "▶",
    walkPinned: "Она стоит на панели задач или сидит на краю окна — там окно держит сама Astra и сдвинуть его нельзя. Перетащи её мышкой повыше, в свободное место экрана.",
    outfit: "Наряд", outfitOn: "Менять наряд по времени суток и погоде",
    outfitHint: "Выбери, какой из её вариантов (персонажей) надевать. Погода важнее времени. Если переоденешь её сам, твой выбор остаётся до следующей смены времени суток или погоды.",
    outfitByTime: "По времени суток", outfitByWeather: "По погоде", outfitKeep: "— не менять —",
    outfitCity: "Город для погоды", outfitFind: "Найти", outfitFromAstra: "из настроек Astra", outfitNow: "сейчас", outfitNotFound: "Такой город не найден.",
    outfitRestart: "Переодевание — это перезапуск аватара: он ждёт, пока ты минуту не трогаешь компьютер. Погода — Open-Meteo, туда уходят только координаты города.",
    wx_clear: "ясно", wx_cloud: "облачно", wx_rain: "дождь", wx_snow: "снег", wx_storm: "гроза",
    now: "сейчас", faceKeys: "по ключам редактора", faceKeysClear: "Сбросить ключи", expand: "Открыть настройки", collapse: "Свернуть",
    edit: "✎ Редактор", face: "Мимика", faceNone: "нет", happy: "радость", angry: "злость", sad: "грусть", relaxed: "спокойствие", surprised: "удивление",
    inPack: "В набор персонажа", inPackShort: "в наборе персонажа",
    inPackHint: "Анимация станет обычным состоянием её собственного набора: появится в Astra → Модель → Анимации, её можно повесить на триггеры и команды Astra, и она запускается сразу, без перезапуска аватара. Лицо и значок тоже работают. После включения нажми «Применить».",
    inPackNone: "У надетого персонажа встроенный набор анимаций — в него ничего не добавить. Нажми «Сделать свой набор» над списком анимаций.",
    ownPackNeed: "У надетого персонажа встроенный набор анимаций Astra — в него нельзя добавить анимации, поэтому «В набор персонажа» серый (копия персонажа тоже берёт встроенный). Плагин может сделать ему свой набор: те же анимации, но в него можно добавлять свои.",
    ownPackBtn: "Сделать свой набор", ownPackDone: (n) => `Готово: у персонажа «${n}» свой набор. Нажми «Применить» — аватар перезапустится с ним.`,
    beat: "Танцы в такт музыке",
    beatHint: "Танец идёт в такт: под медленную, среднюю и быструю музыку каждый танец ускоряется или замедляется под её обычный темп и играется целиком, потом сменяется следующим. Темп самого танца плагин определяет сам по движению бёдер; если ошибся — поправь в танце («Темп»). После изменения нажми «Применить».",
    tempo: "Темп", tempoAuto: (n) => (n ? `авто: ${n}` : "авто: не определён, 120"), tempoHint: "Темп, под который анимация сделана (BPM). Пусто — определённый автоматически. Если она в два раза быстрее или медленнее такта, поставь вдвое больше или меньше.",
    smooth: "Плавные танцы",
    smoothHint: "Танцы сменяют друг друга плавно, без стойки ожидания между ними: из танцевальных состояний набора убираются «вход» и «выход» (dance_in / dance_out) и бесконечный танец под темп, добавляются плавный переход и смена танца по интервалу ниже. Свой набор персонажа правится обратимо — выключи, и он станет как был. После изменения нажми «Применить».",
    fxLbl: "Значок", fxNone: "нет", fx_hearts: "💕 сердечки", fx_sparkle: "✨ искорки", fx_sweat: "💧 капля пота", fx_zzz: "💤 Z z z", fx_question: "❓ вопросики", fx_tears: "😢 слёзки", fx_notes: "🎵 ноты", fx_anger: "💢 злость",
    fxHint: "Лицо и значок над головой видны, когда анимация играет сама: «▶ Показать», поведение по времени суток, реакции на события. В случайных движениях от скуки и в танцах движок не различает, какой клип играет, — там их нет.",
    fxNoHub: "Набор этого персонажа не даёт подключить лицо и значок: в нём нет эффекта [interactions.none].",
    fingersLbl: "Пальцы", fingersStraight: "как в анимации", fingersHint: "Насколько согнуть пальцы к ладони поверх анимации — у Mixamo они часто прямые, как доска.",
    impFace: "Мимика лица (FBX станет VRMA)", impFingers: "Расслабить пальцы",
    life: "Время суток", lifeOn: "Поведение по времени суток", lifeVoice: "Говорить фразы",
    lifeHint: "Утром потягивается и здоровается, после долгого отсутствия машет, вечером иногда зевает, после полуночи зевает и намекает, что пора спать. В играх молчит.",
    lifeMorning: "Утро, первый раз за день", lifeBack: "Вернулся после 20+ минут", lifeEvening: "Вечер, после 22:00", lifeNight: "После полуночи",
    lifeNone: "— ничего —", lifeOwn: "из набора персонажа", lifeTest: "▶",
    cmds: "Команды Astra", cmdsOk: "Команды на месте — аватар будет реагировать и говорить.",
    cmdsMissing: "Чтобы аватар реагировал и говорил, нужны две команды Astra. Плагин может создать их сам.",
    cmdsRestart: "Команды записаны. Перезапусти Astra (значок в трее → Выход, затем открой снова), чтобы она их подхватила. До перезапуска не меняй команды в Astra — она перезапишет файл.",
    cmdsCreate: "Создать команды", cmdsCreated: (n) => `Создано команд: ${n}. Перезапусти Astra.`,
    help: "Где взять анимации и как это работает",
    helpBody: `<ul>
<li><b>Mixamo</b> (бесплатно, вход через Adobe): <a href="https://www.mixamo.com" target="_blank">mixamo.com</a> → Animations → Download: <i>FBX Binary, Without Skin, 30 fps</i>.</li>
<li><b>VRoid</b>: бесплатный набор VRMA-движений на BOOTH (VRoid Project).</li>
<li><b>Quaternius Universal Animation Library</b> (CC0): .glb с десятками анимаций — при добавлении выбери нужные.</li>
<li>Unity-файлы <code>.anim</code> не подходят.</li>
</ul>
<p>Каждая анимация получает своё состояние <code>as_…</code>: его видно в Astra → Модель → Анимации (кнопка «Показать»), его можно привязать к событиям в Модель → Триггеры. Команды Astra («Анимация компаньона») запускают только состояния набора самого персонажа, поэтому «Показать» и реакции со своими анимациями работают через быстрый перезапуск аватара.</p>
<p>«От скуки» — она сама иногда играет анимацию, когда стоит без дела. «Под музыку» — когда Astra слышит музыку нужного темпа.</p>`
  },
  en: {
    sub: "Your own avatar animations: add a file and choose when she plays it",
    add: "＋ Add animation", apply: "Apply", applying: "Applying…", folder: "Folder",
    chars: "Who wears the studio animations", charsHint: "Tick characters — the studio is attached to them as an add-on, their own pack stays untouched.",
    builtin: "A built-in character is worn now — add-ons can't be attached to it. In Astra → Model → Characters click “Add character” (a copy of the built-in), wear it, then tick it here.",
    noChars: "No VRM characters found. Create one in Astra → Model → Characters.",
    copyTitle: "All animations from another character", copyFrom: "take from", copyTo: "for", copyBtn: "Copy",
    copyHint: "Give a new character another one's whole pack: states, clips, faces, icons, work, sleep. Files are linked, not copied (no room taken); the character's old pack is kept in the studio's backups folder. Then — Apply.",
    copyDone: (p) => `Done: the character has a pack of her own, “${p}”. Click Apply.`,
    forWhom: "For",
    active: "worn now",
    anims: "Animations", none: "Nothing yet. Click “Add animation” — .vrma, .fbx (Mixamo) and .glb work.",
    show: "▶ Show", showing: "Showing…", shown: "The avatar restarted and plays the animation (instead of the greeting). Changes applied.",
    enabled: "Enabled", bored: "On her own, when bored", rare: "rare", often: "often", music: "To music",
    slow: "slow", mid: "mid", fast: "fast", inplace: "In place", speed: "Speed", del: "Delete",
    state: "state", stateHint: "Click to copy. Preview: Astra → Model → Animations → “Show”. React to an event: Model → Triggers.",
    copied: "Copied", sec: "s",
    dirty: "There are changes — click “Apply”, the avatar restarts for a couple of seconds.",
    applied: (r) => `Done: pack “${r.pack}” loaded, ${r.clips} animations.`,
    problems: "The engine reported problems:", timeout: "The avatar did not answer in 90 s — check that Astra is running.",
    confirmDel: (t) => `Delete “${t}”?`,
    imp: "Add animation", impTitle: "Title", impPick: "Which animations to take from the file", impInplace: "Lock in place (does not slide out of the window) — recommended for dances",
    impNotHuman: "No humanoid skeleton (Hips) found in the file. It may not fit the avatar.",
    impOk: "Add", cancel: "Cancel", added: (n) => `Added: ${n}. Now choose when to play it and click “Apply”.`,
    unsupported: "This file won't work: use .vrma, .fbx (Binary), .glb with animations or a Unity Humanoid animation (.anim, .unitypackage).",
    impUnity: "Unity (Humanoid) animations become VRMA. A pose becomes a 3-second clip — change its length and speed later.",
    impPose: "pose", impHands: "fingers only — a hand gesture", impAll: "all", impNone: "none",
    settings: "Dancing to music", reroll: "Switch dance every", to: "–",
    times: "Time", morning: "morning", day: "day", evening: "evening", night: "night", anyTime: "any time",
    impTimes: "When to play it (when bored and to music)", lastTime: "At least one part of the day has to stay",
    timesHint: "morning 5–12 · day 12–18 · evening 18–24 · night 0–5. When another part of the day begins the avatar restarts by itself — once you leave the computer alone for a minute.",
    walk: "Walks", walkOn: "Walks and peeks now and then",
    walkHint: "While she stands idle (not sitting or dancing) she now and then walks a little to the side — her window glides with her — or hides below the bottom edge of her window and peeks out. Add several walks and each time one is picked at random. A walk is an in-place animation: a side step stays a side step, an ordinary forward walk is turned into profile — the plugin tells where it goes from her feet — and the other side is mirrored. Grab her with the mouse and she stops. Needs the character's own pack and the Astra commands (Time of day card). After changes — Apply.",
    walkAnim: "Walks", walkAdd: "＋ walk", walkPeek: "Peek (looks around)", walkNone: "— none —", walkFlip: "reverse",
    walkFlipHint: "Goes the wrong way — mirror it",
    walkEvery: "Every", walkMin: "min", walkPace: "Window speed", walkTest: "▶ Walk", peekTest: "▶ Peek",
    walkNeedPack: "Walks need the character's own pack: they do not work with a built-in one.",
    walkFailed: (n) => `Did not work: ${n}`,
    walkBuiltin: "Walk (built in, Quaternius)",
    mood: "Pointer and sleep", mouseOn: "Reacts to the pointer",
    moodHint: "Hold the pointer over her for a couple of seconds and she waves; shake the mouse and she perks up. At night, when nothing is touched for a while, she yawns and dozes off standing (Z z z over her head); touch the mouse or the keyboard and she wakes up and stretches. Her own pack's states only; Apply after enabling or disabling sleep.",
    mouseNear: "Pointer over her", mouseShake: "Mouse shaken", mouseRandom: "— random: a wave or a short one from her pack —", sleepOn: "Falls asleep at night", sleepFrom: "from", sleepTo: "to", sleepAfter: "when untouched for", sleepMin: "min", sleepTest: "▶ Sleep", sleepIgnoreInput: "Do not wake on mouse or keyboard activity", sleepIgnoreHint: "Background sleep: input in other programs does not wake her. Direct avatar clicks, interaction with the Astra window (including chat), or the end of scheduled sleep wake her. Falling asleep still requires the configured idle time. This setting controls Anim Studio sleep, not native Astra sleep.", peekPending: "Apply first: the peek state has not been updated.",
    work: "Work", workOn: "While Astra carries out a task — she works instead of dancing",
    workHint: "While Astra does something (searches, opens, reads files, plays music), she stops dancing and playing random animations and works: a holographic window for the task in her hands — a browser, folders, an app window or a player; a keyboard for the rest. When the task is done she stands again and dances to the music. Needs the character's own pack; after changes — Apply.",
    workKinds: { browser: "Browser — search, links", files: "Folders — files", app: "App window — launching, clicks, commands", music: "Player — music", video: "Video — YouTube, Twitch, players", code: "Code — GitHub, code editors" },
    workTest: "▶",
    walkPinned: "She stands on the taskbar or sits on a window edge — there Astra itself holds her window and it cannot be moved. Drag her higher up, to a free part of the screen.",
    outfit: "Outfit", outfitOn: "Change her outfit by the time of day and the weather",
    outfitHint: "Pick which of her versions (characters) to wear. The weather wins over the time. If you change her yourself, your pick stays until the next part of the day or weather.",
    outfitByTime: "By the time of day", outfitByWeather: "By the weather", outfitKeep: "— keep —",
    outfitCity: "City for the weather", outfitFind: "Find", outfitFromAstra: "from Astra's settings", outfitNow: "now", outfitNotFound: "No such city found.",
    outfitRestart: "Changing her outfit restarts the avatar: it waits until you leave the computer alone for a minute. Weather is Open-Meteo; only the city's coordinates are sent.",
    wx_clear: "clear", wx_cloud: "cloudy", wx_rain: "rain", wx_snow: "snow", wx_storm: "storm",
    now: "now", faceKeys: "by the editor’s keys", faceKeysClear: "Clear the keys", expand: "Open the settings", collapse: "Collapse",
    edit: "✎ Editor", face: "Face", faceNone: "none", happy: "happy", angry: "angry", sad: "sad", relaxed: "relaxed", surprised: "surprised",
    inPack: "Into the character's pack", inPackShort: "in the character's pack",
    inPackHint: "The animation becomes an ordinary state of her own pack: it shows in Astra → Model → Animations, Astra's triggers and commands can play it, and it starts at once, with no avatar restart. The face and the icon work too. Click “Apply” after turning it on.",
    inPackNone: "The character worn now has a built-in animation pack — nothing can be added to it. Press \"Make its own pack\" above the animations.",
    ownPackNeed: "The character worn now plays Astra's built-in animation pack — nothing can be added to it, so \"Into the character's pack\" is grey (a copy of the character uses the built-in one too). The plugin can make it a pack of its own: the same animations, and yours can be added.",
    ownPackBtn: "Make its own pack", ownPackDone: (n) => `Done: "${n}" has a pack of its own. Press Apply — the avatar restarts with it.`,
    beat: "Dances to the beat",
    beatHint: "A dance plays on the beat: to slow, mid and fast music each dance speeds up or slows down to its usual tempo and plays whole, then the next one comes. The plugin works out the dance's own tempo from how the hips move; if it is wrong, set it in the dance (“Tempo”). Click “Apply” after changing it.",
    tempo: "Tempo", tempoAuto: (n) => (n ? `auto: ${n}` : "auto: not found, 120"), tempoHint: "The tempo the animation was made at (BPM). Empty: the one measured. If it moves twice too fast or slow for the beat, set double or half.",
    smooth: "Smooth dances",
    smoothHint: "Dances flow into each other with no idle stance between them: the intro and outro (dance_in / dance_out) and the endless tempo-paced dance are taken out of the pack's dance states, and a crossfade and the switch interval below are added. Her own pack is edited reversibly — turn it off and it is as it was. Click “Apply” after changing it.",
    fxLbl: "Icon", fxNone: "none", fx_hearts: "💕 hearts", fx_sparkle: "✨ sparkles", fx_sweat: "💧 sweat drop", fx_zzz: "💤 Z z z", fx_question: "❓ question marks", fx_tears: "😢 tears", fx_notes: "🎵 notes", fx_anger: "💢 anger",
    fxHint: "The face and the icon over her head show while the animation plays as itself: “▶ Show”, behaviour by the time of day, reactions to events. Among the random idle moves and the dances the engine can't tell which clip plays, so they don't show there.",
    fxNoHub: "This character's pack has no [interactions.none] effect to attach a face and an icon to.",
    fingersLbl: "Fingers", fingersStraight: "as animated", fingersHint: "How far the fingers bend towards the palm on top of the animation — Mixamo often leaves them straight as a board.",
    impFace: "Face expression (an FBX becomes a VRMA)", impFingers: "Relax the fingers",
    life: "Time of day", lifeOn: "Behaviour by the time of day", lifeVoice: "Say phrases",
    lifeHint: "In the morning she stretches and says hello, after a long absence she waves, in the evening she yawns now and then, after midnight she yawns and hints it is time to sleep. Silent in games.",
    lifeMorning: "Morning, first time that day", lifeBack: "Back after 20+ minutes", lifeEvening: "Evening, after 22:00", lifeNight: "After midnight",
    lifeNone: "— nothing —", lifeOwn: "from the character's pack", lifeTest: "▶",
    cmds: "Astra commands", cmdsOk: "The commands are in place — the avatar will react and talk.",
    cmdsMissing: "For the avatar to react and talk, two Astra commands are needed. The plugin can create them.",
    cmdsRestart: "The commands are written. Restart Astra (tray icon → Exit, then open it again) so it picks them up. Don't change commands in Astra before that — it would overwrite the file.",
    cmdsCreate: "Create commands", cmdsCreated: (n) => `Commands created: ${n}. Restart Astra.`,
    help: "Where to get animations and how it works",
    helpBody: `<ul>
<li><b>Mixamo</b> (free, Adobe sign-in): <a href="https://www.mixamo.com" target="_blank">mixamo.com</a> → Animations → Download: <i>FBX Binary, Without Skin, 30 fps</i>.</li>
<li><b>VRoid</b>: the free VRMA motion set on BOOTH (VRoid Project).</li>
<li><b>Quaternius Universal Animation Library</b> (CC0): .glb with dozens of animations — pick the ones you want when adding.</li>
<li>Unity <code>.anim</code> files don't work.</li>
</ul>
<p>Each animation gets its own state <code>as_…</code>: see it in Astra → Model → Animations (“Show”), bind it to events in Model → Triggers. Astra commands (“Companion animation”) only cue the states of the character’s own pack, so Show and reactions with studio animations go through a quick avatar restart.</p>
<p>“When bored” — she sometimes plays it by herself while idle. “To music” — when Astra hears music of that tempo.</p>`
  }
};
let lang = (() => {
  try { return localStorage.getItem("as-lang") || (navigator.language || "ru").slice(0, 2); } catch { return "ru"; }
})();
if (!I18N[lang]) lang = "en";
const T = (k) => I18N[lang][k];

let st = { anims: [], characters: { list: [] }, reroll: [20, 35], life: {}, commands: {} };
const PERIODS = ["morning", "day", "evening", "night"];
const EXPRESSIONS = ["happy", "angry", "sad", "relaxed", "surprised"];
const OWN_STATES = { morning: "stretch", back: "hello", evening: "yawn", night: "yawn" };
// no `times` = all four parts of the day
const timesOf = (a) => (Array.isArray(a.times) && a.times.length ? a.times : PERIODS);
let dirty = false;
let banner = null; // {cls, text}
let busy = false;
let previewing = null;

const call = (m, p = {}) => window.astra.callBackend(m, p);
const esc = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function toast(t) {
  const el = document.getElementById("toast");
  el.textContent = t;
  el.style.display = "block";
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (el.style.display = "none"), 2600);
}
// 0.01 … 1.0 (a plain idle pose weighs 1.0)
const weightToSlider = (w) => Math.max(0, Math.min(100, Math.round(Math.log(w / 0.01) / Math.log(100) * 100)));
const sliderToWeight = (v) => Math.round(0.01 * Math.pow(100, v / 100) * 1000) / 1000;

async function refresh() {
  st = await call("getState");
  render();
  if (st.outfit?.on && !wx) {
    wx = { place: null, kind: "" };
    call("outfitWeather").then((w) => { wx = w; render(); }).catch(() => {});
  }
}

function characterCard() {
  const ch=st.characters||{list:[]};
  return `<div class="card">
    <h2>${T("chars")}</h2>
    <div class="muted" style="margin-bottom:10px">${T("charsHint")}</div>
    ${ch.activeIsBuiltin ? `<div class="notice">${T("builtin")}</div>` : ""}
    ${ch.list.length ? `<div class="chars">${ch.list.map((c) => `
      <div class="char ${c.attached ? "on" : ""}" onclick="setChar('${esc(c.id)}', ${!c.attached})">
        <div class="switch ${c.attached ? "on" : ""}"></div>
        <div>${esc(c.name)} ${c.active ? `<small>· ${T("active")}</small>` : ""}</div>
      </div>`).join("")}</div>` : `<div class="muted">${T("noChars")}</div>`}
    ${ch.list.length > 1 ? `<div class="row" style="margin-top:10px;flex-wrap:wrap" title="${esc(T("copyHint"))}"><b>${T("copyTitle")}:</b>
      ${T("copyFrom")} <select class="text" style="width:auto" id="copySrc">${ch.list.filter((c) => c.animpack && !c.animpack.includes(":")).map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("")}</select>
      ${T("copyTo")} <select class="text" style="width:auto" id="copyDst">${ch.list.map((c) => `<option value="${esc(c.id)}" ${c.active ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select>
      <button class="btn" onclick="copyAnims()">${T("copyBtn")}</button></div>
      <div class="muted" style="margin-top:4px">${T("copyHint")}</div>` : ""}
  </div>`;
}
function danceSettingsCard() { return `<div class="card">
    <h2>${T("settings")}</h2>
    <div class="opts" style="margin-bottom:10px">
      <div class="opt" title="${esc(T("beatHint"))}"><div class="switch ${st.beatSync !== false ? "on" : ""}" onclick="setBeat(${st.beatSync === false})"></div>${T("beat")}</div>
      <div class="opt" title="${esc(T("smoothHint"))}"><div class="switch ${st.smoothDance !== false ? "on" : ""}" onclick="setSmooth(${st.smoothDance === false})"></div>${T("smooth")}</div>
    </div>
    <div class="row">${T("reroll")}
      <input class="text" style="width:70px" type="number" min="5" value="${st.reroll[0]}" onchange="setReroll(this.value, null)"> ${T("to")}
      <input class="text" style="width:70px" type="number" min="6" value="${st.reroll[1]}" onchange="setReroll(null, this.value)"> ${T("sec")}
    </div>
  </div>`; }
function render() {
  const catalogFocused=catalogFocus();
  document.getElementById("root").innerHTML=guideShell();
  catalogRestore(catalogFocused);
}
// One open at a time: a click on an animation's header opens its settings under it, a second closes them.
let openAnim = (() => {
  try { return localStorage.getItem("as-open") || null; } catch { return null; }
})();
function toggleAnim(id) {
  openAnim = openAnim === id ? null : id;
  try { localStorage.setItem("as-open", openAnim || ""); } catch {}
  render();
}

// what the closed header says about when she plays it
function animSummary(a) {
  const parts = [];
  if (a.base) parts.push(T("inPackShort"));
  if (a.idle?.on) parts.push(T("bored"));
  const bands = ["slow", "mid", "fast"].filter((b) => a.music?.[b]);
  if (bands.length) parts.push(`${T("music")}: ${bands.map((b) => T(b)).join(", ")}`);
  const times = timesOf(a);
  parts.push(times.length === PERIODS.length ? T("anyTime") : times.map((p) => T(p)).join(", "));
  if (hasFaceKeys(a)) parts.push(T("faceKeys"));
  else if (a.expr) parts.push(T(a.expr));
  if (a.fx) parts.push(T("fx_" + a.fx));
  return parts.join(" · ");
}

// face keys set in the editor take the place of the expression picked in the list
const hasFaceKeys = (a) => Object.values(a.edit?.face || {}).some((k) => k?.length);
async function clearFaceKeys(id) {
  const a = st.anims.find((x) => x.id === id);
  try {
    await call("editorSave", { id, edit: { ...(a.edit || {}), face: {} } });
    dirty = true;
    banner = null;
  } catch (e) {
    banner = { cls: "err", text: e.message };
  }
  await refresh();
}

// The contents of a VRMA are claims made by the file, never verified identity.
async function showAnimationMetadata(el,id){
 if(!el.open||el.dataset.loaded)return;el.dataset.loaded="1";
 const target=el.querySelector(".anim-metadata-body"),ru=lang==="ru";
 target.textContent=ru?"Читаю метаданные…":"Reading metadata…";
 try{
  const r=await call("animationMetadata",{id});if(!el.isConnected)return;
  if(!r?.available){target.textContent=ru?"Метаданные VRMA недоступны для этого файла.":"VRMA metadata is unavailable for this file.";return;}
  const labels=ru?{generator:"Программа из файла",copyright:"Авторские права",author:"Автор (указан в файле)",creator:"Создатель (указан в файле)",credits:"Благодарности / credits",contributor:"Автор правок (указан в файле)"}:{generator:"File generator",copyright:"Copyright",author:"Author (file claim)",creator:"Creator (file claim)",credits:"Credits",contributor:"Edit contributor (file claim)"};
  target.replaceChildren();function line(k,v){if(!v)return;const d=document.createElement("div"),b=document.createElement("b");b.textContent=k+": ";d.append(b,document.createTextNode(v));target.append(d);}
  if(r.tool){line(ru?"Метка инструмента":"Tool label",[r.tool,r.version].filter(Boolean).join(" · "));line(ru?"Операция из файла":"File operation",({created:ru?"Создано":"Created",edited:ru?"Отредактировано":"Edited",converted:ru?"Конвертировано":"Converted"})[r.operation]||r.operation);line(ru?"Репозиторий инструмента":"Tool repository",r.sourceUrl);}
  for(const [k,v] of Object.entries(r.fields||{}))line(labels[k]||k,v);
  for(const [i,source] of (r.sourceCredits||[]).entries()){line(ru?"Сведения об исходнике":"Source credit",String(i+1));for(const [k,v] of Object.entries(source))line(labels[k]||k,v);}
  for(const [i,source] of (r.sceneSources||[]).entries()){line(ru?"Клип сцены":"Scene source",source.title);if(source.license)line(ru?"Лицензия":"Licence",source.license);for(const credit of source.credits||[])for(const [k,v] of Object.entries(credit))line(labels[k]||k,v);}
  if(!target.children.length)line(ru?"Сведения":"Details",ru?"Файл не содержит известных сведений об авторе или инструменте.":"No recognized creator or tool metadata in this file.");
  const note=document.createElement("p");note.className="muted";note.textContent=ru?"Метки из файла не проверены и могут быть изменены. Метка инструмента не доказывает авторство; автор указывается добровольно.":"File claims are unverified and editable. A tool label does not prove authorship; author credit is optional.";target.append(note);
 }catch{target.textContent=ru?"Не удалось прочитать метаданные.":"Could not read metadata.";delete el.dataset.loaded;}
}
function animRow(a) {
  const w=a.idle?.weight??.15,open=openAnim===a.id;
  const canPreview=a.kind!=="glb";
  return `<article class="anim ${a.enabled?"":"off"} ${open?"open":""}">
    <div class="anim-head" onclick="toggleAnim('${a.id}')">
      <div class="anim-name"><div class="name">${esc(a.title)}</div>
        <div class="meta">${esc(a.kind.toUpperCase())} · ${a.duration||"?"} ${T("sec")} · <span class="anim-status ${a.enabled?"active":""}">${GT(a.enabled?"available":"unavailable")}</span></div>
        <div class="meta anim-when-summary">${esc(animSummary(a))}</div>${a.community?.collection?`<div class="meta">${cText("Набор: ","Collection: ")}${esc(a.community.collection.title)}</div>`:""}</div>
      <div class="row anim-main-actions" onclick="event.stopPropagation()">
      <button class="catalog-star ${a.favorite?"on":""}" aria-label="${CT("fav")}" aria-pressed="${!!a.favorite}" title="${CT("fav")}" onclick="catalogFavorite('${a.id}')">${a.favorite?"★":"☆"}</button>
      ${canPreview?`<button class="btn primary" onclick="openReadOnlyPreview('${a.id}')">${GT("preview")}</button>`:`<button class="btn" onclick="guideDesktop('${a.id}')" ${busy?"disabled":""}>${GT("desktop")}</button>`}
      <button class="btn" aria-expanded="${open}" onclick="toggleAnim('${a.id}')">${open?T("collapse"):GT("settings")}</button>
      </div>
    </div>
    ${open?`<div class="anim-body guide-anim-body">
      ${a.kind==="vrma"||a.kind==="fbx"?`<details class="guide-playwhen anim-metadata" ontoggle="showAnimationMetadata(this,'${a.id}')"><summary>${lang==="ru"?"Происхождение и авторство файла":"File origin and credits"}</summary><div class="anim-metadata-body" style="overflow-wrap:anywhere;white-space:normal"></div></details>`:""}
      <label class="guide-enable"><input type="checkbox" ${a.enabled?"checked":""} onchange="upd('${a.id}',{enabled:this.checked})"> ${GT("enable")}</label>
      <div class="guide-playwhen"><label class="guide-enable"><input type="checkbox" ${a.base?"checked":""} ${st.basePack?"":"disabled"} onchange="upd('${a.id}',{base:this.checked})"> ${T("inPack")}</label><p class="muted">${lang==="ru"?"Нужно для запуска из Companion Life и команд Astra. После изменения нажми «Применить».":"Required for Companion Life and Astra commands. Apply after changing."}</p>${!st.basePack&&st.ownPackable?`<button class="btn" onclick="makeOwnPack()">${T("ownPackBtn")}</button>`:""}</div>
      <div class="guide-playwhen"><h3>${GT("when")}</h3><p class="muted">${GT("whenHint")}</p>
      <div class="opts">
        <div class="opt"><label class="catalog-toggle"><input type="checkbox" ${a.idle?.on?"checked":""} onchange="upd('${a.id}',{idle:{on:this.checked}})">${T("bored")}</label>
          ${a.idle?.on ? `<span class="muted">${T("rare")}</span><input type="range" min="0" max="100" value="${weightToSlider(w)}" onchange="upd('${a.id}', {idle: {weight: sliderToWeight(this.value)}})"><span class="muted">${T("often")}</span>` : ""}
        </div>
        <div class="opt">${T("music")}:
          ${["slow", "mid", "fast"].map((b) => `<button type="button" class="chip ${a.music?.[b]?"on":""}" aria-pressed="${!!a.music?.[b]}" onclick="upd('${a.id}',{music:{${b}:${!a.music?.[b]}}})">${T(b)}</button>`).join("")}
        </div>
        ${st.beatSync !== false && ["slow", "mid", "fast"].some((b) => a.music?.[b]) ? `<div class="opt" title="${esc(T("tempoHint"))}">${T("tempo")}
          <input class="text" type="number" min="40" max="240" style="width:70px" value="${a.bpm ?? ""}" placeholder="${a.bpmAuto || 120}" onchange="upd('${a.id}', {bpm: this.value})"> BPM
          <span class="muted">${T("tempoAuto")(a.bpmAuto)}</span></div>` : ""}
        <div class="opt" title="${esc(T("timesHint"))}">${T("times")}:
          ${PERIODS.map((p) => `<button type="button" class="chip ${timesOf(a).includes(p)?"on":""}" aria-pressed="${timesOf(a).includes(p)}" onclick="toggleTime('${a.id}','${p}')">${T(p)}</button>`).join("")}
        </div>
        ${st.characters.list.filter((c) => c.attached).length > 1 ? `<div class="opt">${T("forWhom")}:
          ${st.characters.list.filter((c) => c.attached).map((c) => `<span class="chip ${(a.skip || []).includes(c.id) ? "" : "on"}" onclick="toggleWho('${a.id}', '${esc(c.id)}')">${esc(c.name)}</span>`).join("")}
        </div>` : ""}
      </div>
      </div>
      <div class="guide-motion-actions">
      ${a.kind==="vrma"&&!a.community?`<button class="btn" onclick="shareCommunityAnimation('${a.id}')">${cText("Поделиться","Share")}</button>`:""}
      ${a.community?`<small class="muted">${cText("Сообщество: ","Community: ")}${esc(a.community.author)} · ${esc(a.community.license)}</small>`:""}
      ${canPreview?`<button class="btn primary" onclick="openEditor('${a.id}')">${GT("edit")}</button>`:""}
      ${["vrma","fbx"].includes(a.kind)?`<button class="btn" onclick="guideLabEdit('${esc(a.id)}')">${lang==="ru"?"Лаборатория · ТЕСТ":"Laboratory · TEST"}</button>`:""}
      ${canPreview?`<button class="btn" onclick="guideDesktop('${a.id}')" ${busy?"disabled":""}>${GT("desktop")}</button>`:""}
      </div>
      ${canPreview?`<p class="muted guide-edit-hint">${GT("editHint")}</p>`:""}
      ${guideDetail("animation-"+a.id,GT("expert"),`<div class="opts">
        <label class="opt">${CT("category")} <select class="text" style="width:auto" onchange="catalogCategory('${a.id}',this.value)">${CAT_TYPES.map(c=>catOption(c,CT(c),a.category)).join("")}</select></label>
        <div class="opt">${T("impTitle")} <input class="text" style="width:260px" value="${esc(a.title)}" onchange="upd('${a.id}', {title: this.value})"></div>
        <div class="opt muted">${T("state")} <code title="${esc(T("stateHint"))}" onclick="copyState('as_${a.id}')">as_${esc(a.id)}</code>${a.source ? ` · ${esc(a.source)}` : ""}</div>
      </div>
      <div class="opts">
        <div class="opt"><div class="switch ${a.inplace ? "on" : ""}" onclick="upd('${a.id}', {inplace: ${!a.inplace}})"></div>${T("inplace")}</div>

        <div class="opt">${T("speed")} <input type="range" min="50" max="150" value="${Math.round((a.speed || 1) * 100)}" onchange="upd('${a.id}', {speed: this.value / 100})"><span class="muted">×${(a.speed || 1).toFixed(2)}</span></div>
        ${a.kind === "glb" ? "" : `
        <div class="opt">${T("face")}
          ${hasFaceKeys(a) ? `<span class="muted">${T("faceKeys")}</span><button class="btn" onclick="clearFaceKeys('${a.id}')">${T("faceKeysClear")}</button>` : `
          <select class="text" style="width:auto" onchange="upd('${a.id}', {expr: this.value})">
            ${["", ...EXPRESSIONS].map((e) => `<option value="${e}" ${(a.expr || "") === e ? "selected" : ""}>${e ? T(e) : T("faceNone")}</option>`).join("")}
          </select>`}</div>
        <div class="opt" title="${esc(T(st.fxHub ? "fxHint" : "fxNoHub"))}">${T("fxLbl")}
          <select class="text" style="width:auto" ${st.fxHub ? "" : "disabled"} onchange="upd('${a.id}', {fx: this.value})">
            ${["", ...(st.fxIcons || [])].map((f) => `<option value="${f}" ${(a.fx || "") === f ? "selected" : ""}>${f ? T("fx_" + f) : T("fxNone")}</option>`).join("")}
          </select></div>
        <div class="opt" title="${esc(T("fingersHint"))}">${T("fingersLbl")} <input type="range" min="0" max="60" value="${a.fingers || 0}" onchange="upd('${a.id}', {fingers: Number(this.value)})"><span class="muted">${a.fingers ? `${a.fingers}°` : T("fingersStraight")}</span></div>`}
      </div>
      <div class="row" style="justify-content:flex-end"><button class="btn danger" onclick="del('${a.id}')">${T("del")}</button></div>`)}
      <div class="muted">${GT("applyHint")}</div>
    </div>`:""}
  </article>`;
}

// ── outfit: which character (her outfits) by the part of the day and the weather ──
let wx = null; // { place, kind } — asked for once per refresh while the rules are on
function outfitCard() {
  const o = st.outfit || { time: {}, weather: {} };
  const chars = st.characters?.list || [];
  const sel = (group, k) => `<select class="text" style="width:auto;min-width:190px" onchange="setOutfit({${group}: {${k}: this.value}})">
      <option value="">${T("outfitKeep")}</option>
      ${chars.map((c) => `<option value="${esc(c.id)}" ${o[group]?.[k] === c.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}
    </select>`;
  const row = (label, html) => `<div class="opt" style="justify-content:space-between;min-width:min(460px,100%)"><span>${label}</span>${html}</div>`;
  const place = wx?.place;
  return `<div class="card">
    <h2>${T("outfit")}</h2>
    <div class="muted" style="margin-bottom:10px">${T("outfitHint")}</div>
    <div class="opts" style="margin-bottom:10px">
      <div class="opt"><div class="switch ${o.on ? "on" : ""}" onclick="setOutfit({on: ${!o.on}})"></div>${T("outfitOn")}</div>
    </div>
    ${o.on ? `
    <div style="display:grid;gap:8px;margin-bottom:12px">
      <div class="muted">${T("outfitByTime")}</div>
      ${PERIODS.map((p) => row(T(p), sel("time", p))).join("")}
    </div>
    <div style="display:grid;gap:8px">
      <div class="muted">${T("outfitByWeather")}</div>
      <div class="row">
        ${place?.fromAstra ? `<span class="muted">${esc(place.name)} (${T("outfitFromAstra")})</span>` : `
        <input class="text" id="outfitCity" style="width:220px" placeholder="${esc(T("outfitCity"))}" value="${esc(o.place?.name || "")}">
        <button class="btn" onclick="setOutfit({city: document.getElementById('outfitCity').value})">${T("outfitFind")}</button>`}
        ${place ? `<span class="muted">${T("outfitNow")}: ${wx?.kind ? T("wx_" + wx.kind) : "…"}</span>` : ""}
      </div>
      ${["clear", "cloud", "rain", "snow", "storm"].map((k) => row(T("wx_" + k), sel("weather", k))).join("")}
    </div>
    <div class="muted" style="margin-top:10px">${T("outfitRestart")}</div>` : ""}
  </div>`;
}
async function setOutfit(patch) {
  try {
    await call("setOutfit", { patch });
    banner = null;
  } catch (e) {
    banner = { cls: "err", text: patch.city !== undefined ? T("outfitNotFound") : e.message };
  }
  wx = null;
  await refresh();
}

function lifeCard() {
  const L = st.life || {};
  const c = st.commands || {};
  const all = ["anim_play", "anim_say"];
  const listening = all.every((t) => c[t]?.listening);
  const inFile = all.every((t) => c[t]?.inFile);
  const cmds = listening ? `<div class="ok">${T("cmdsOk")}</div>`
    : inFile ? `<div class="notice">${T("cmdsRestart")}</div>`
    : `<div class="notice">${T("cmdsMissing")} <button class="btn primary" style="margin-left:8px" onclick="createCommands()">${T("cmdsCreate")}</button></div>`;
  // what she can play: the state her own pack has for it, or any of the studio's animations
  const select = (k) => {
    const opts = [[OWN_STATES[k], `${OWN_STATES[k]} (${T("lifeOwn")})`], ["", T("lifeNone")], ...st.anims.map((a) => [`as_${a.id}`, a.title])];
    if (L[k] && !opts.some(([v]) => v === L[k])) opts.push([L[k], L[k]]);
    return `<select class="text" style="width:auto;min-width:200px" onchange="setLife({${k}: this.value})">
      ${opts.map(([v, t]) => `<option value="${esc(v)}" ${v === (L[k] ?? "") ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>`;
  };
  const row = (k, label, phrase) => `<div class="opt" style="justify-content:space-between;min-width:min(460px,100%)">
    <span>${label}</span><span class="row">${select(k)}<button class="btn" title="${esc(label)}" onclick="testLife('${phrase}', '${k}')">${T("lifeTest")}</button></span></div>`;
  return `<div class="card">
    <h2>${T("life")} <span class="muted">· ${T("now")}: ${T(st.period || "day")}</span></h2>
    <div class="muted" style="margin-bottom:10px">${T("lifeHint")}</div>
    ${cmds}
    <div class="opts" style="margin-bottom:10px">
      <div class="opt"><div class="switch ${L.on ? "on" : ""}" onclick="setLife({on: ${!L.on}})"></div>${T("lifeOn")}</div>
      <div class="opt"><div class="switch ${L.voice ? "on" : ""}" onclick="setLife({voice: ${!L.voice}})"></div>${T("lifeVoice")}</div>
    </div>
    ${L.on ? `<div style="display:grid;gap:8px">
      ${row("morning", T("lifeMorning"), "morning")}${row("back", T("lifeBack"), "back")}
      ${row("evening", T("lifeEvening"), "")}${row("night", T("lifeNight"), "night")}</div>` : ""}
    <div class="muted" style="margin-top:10px">${T("timesHint")}</div>
  </div>`;
}

async function toggleTime(id, p) {
  const a = st.anims.find((x) => x.id === id);
  const cur = timesOf(a);
  const next = cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p];
  if (!next.length) return toast(T("lastTime"));
  await upd(id, { times: next });
}
function walkCard() {
  const W = st.walk || {};
  const usable = st.anims.filter((a) => a.kind !== "glb");
  const styles = W.styles || [];
  const animSel = (on) => usable.map((a) => `<option value="${esc(a.id)}" ${a.id === on ? "selected" : ""}>${esc(a.title)}</option>`).join("");
  const styleSel = (on) => `<option value="builtin" ${on === "builtin" ? "selected" : ""}>${T("walkBuiltin")}</option>${animSel(on)}`;
  const styleRow = (s, i) => `<div class="opt" style="justify-content:space-between;min-width:min(560px,100%)">
    <span class="row"><select class="text" style="width:auto;min-width:180px" onchange="setStyle(${i}, {id: this.value})">${styleSel(s.id)}</select>
      ${s.id === "builtin" ? "" : `<span class="opt" title="${esc(T("walkFlipHint"))}"><div class="switch ${s.flip ? "on" : ""}" onclick="setStyle(${i}, {flip: ${!s.flip}})"></div>${T("walkFlip")}</span>`}</span>
    <span class="row"><button class="btn" onclick="testWalk('walk', '${esc(s.id)}')">${T("walkTest")}</button><button class="btn" onclick="delStyle(${i})">✕</button></span></div>`;
  const every = W.every || [3, 8];
  return `<div class="card">
    <h2>${T("walk")}</h2>
    <div class="muted" style="margin-bottom:10px">${T("walkHint")}</div>
    ${st.basePack ? "" : `<div class="notice">${T("walkNeedPack")}</div>`}
    ${W.on && walkWhere === "pinned" ? `<div class="notice">${T("walkPinned")}</div>` : ""}
    <div class="opts" style="margin-bottom:10px">
      <div class="opt"><div class="switch ${W.on ? "on" : ""}" onclick="setWalk({on: ${!W.on}})"></div>${T("walkOn")}</div>
    </div>
    ${W.on ? `<div style="display:grid;gap:8px">
      <div class="row" style="justify-content:space-between"><b>${T("walkAnim")}</b>
        <button class="btn" onclick="addStyle()">${T("walkAdd")}</button></div>
      ${styles.map(styleRow).join("")}
      <div class="opt" style="justify-content:space-between;min-width:min(560px,100%)"><span>${T("walkPeek")}</span>
        <span class="row"><select class="text" style="width:auto;min-width:200px" onchange="setWalk({peek: this.value})">
          <option value="">${T("walkNone")}</option>${animSel(W.peek || "")}</select>
          <button class="btn" onclick="testWalk('peek')">${T("peekTest")}</button></span></div>
      <div class="opts">
        <div class="opt">${T("walkEvery")}
          <input class="text" style="width:60px" type="number" min="1" value="${every[0]}" onchange="setWalk({every: [this.value, ${every[1]}]})"> –
          <input class="text" style="width:60px" type="number" min="1" value="${every[1]}" onchange="setWalk({every: [${every[0]}, this.value]})"> ${T("walkMin")}</div>
        <div class="opt">${T("walkPace")}
          <input type="range" min="30" max="300" value="${Math.round((W.pace || 1) * 100)}" onchange="setWalk({pace: this.value / 100})"> ${Math.round((W.pace || 1) * 100)}%</div>
      </div></div>` : ""}
  </div>`;
}
const WORK_UI={
 ru:{ready:"Состояния подготовлены. Для фактического проигрывания проверь аватар.",off:"Реакции на работу выключены.",pending:"Нажми «Применить», чтобы записать рабочие состояния в собственный набор персонажа.",no_pack:"Нужен собственный набор текущего VRM. Подключи персонажа и создай набор.",no_idle:"В наборе нет совместимого состояния ожидания (idle). Нельзя безопасно создать рабочие состояния.",no_command:"Команда anim_play не активна. В разделе «Время суток» создай команды и перезапусти Astra.",blocked:"Набор не удалось безопасно обновить. Проверь диагностику.",unknown:"Статус не получен. Обнови проверку.",custom:"Назначенное движение",native:"Движение из собственного набора",idle:"Поза ожидания (не отдельная рабочая анимация)",choose:"Выбери движение",default:"Автоматически / поза ожидания",missing:"Недоступно",refresh:"Обновить проверку",requested:"Команда отправлена; ждём подтверждения от Astra",confirmed:"Astra сообщила о рабочем состоянии",idlePhase:"Рабочее состояние не подтверждено",hint:"Реакции запускаются, когда сама Astra выполняет действия с файлами, кодом и другими инструментами, а не просто при открытом на рабочем столе приложении. Панели и отдельные движения зависят от набора модели.",assignHint:"Можно назначить своё тело/движение для каждого вида работы. Чтобы оно появилось здесь, импортируй VRMA, включи «В набор персонажа» и примени. Если не назначать, используется подходящая нативная поза или idle.",testSent:"Команда отправлена. Проверь аватар; это не подтверждение проигрывания.",testError:"Не удалось запустить тест.",panelsOn:"Панели доступны в наборе.",panelsOff:"Нативная панель не поддерживается этим набором; движение можно настроить отдельно."},
 en:{ready:"Work states are prepared. Check actual playback on your avatar.",off:"Work reactions are off.",pending:"Click Apply to write work states into the character's local pack.",no_pack:"The active VRM needs a local pack. Attach the character and create a pack.",no_idle:"No compatible idle state in the pack. Work states cannot be safely created.",no_command:"The anim_play command is inactive. Create commands in Time of day and restart Astra.",blocked:"The pack could not be safely updated. Check diagnostics.",unknown:"Status not received. Refresh the check.",custom:"Assigned movement",native:"Movement from own pack",idle:"Idle pose (not a distinct work animation)",choose:"Choose movement",default:"Automatic / idle pose",missing:"Unavailable",refresh:"Refresh diagnostics",requested:"Command sent; waiting for Astra confirmation",confirmed:"Astra reported a work state",idlePhase:"No confirmed work state",hint:"Work reactions run while Astra performs file, code or other tool actions, not simply when a desktop application is open. Panels and distinct body motions depend on the model's pack.",assignHint:"Assign a body motion for each type of work. Import a VRMA, enable Into the character's pack, then Apply. Without an assignment, use a compatible native motion or idle.",testSent:"Command sent. Check the avatar; this does not confirm playback.",testError:"Could not start the test.",panelsOn:"Panels are available in the pack.",panelsOff:"This pack has no compatible native panel; body motions can still be configured separately."}
};
const WT=k=>(WORK_UI[lang]||WORK_UI.en)[k]||k;
async function guideTestWork(kind){
 try{const result=await call("testWork",{kind});if(!result?.ok)throw Error(result?.issue||WT("testError"));toast(WT("testSent"));await refresh();}
 catch(error){banner={cls:"notice",text:WT("testError")+" "+String(error.message||error)};render();}
}
function workCard() {
 const W=st.work||{},D=st.workDiagnostic||{},kinds=["browser","video","code","files","app","music"];
 const status=D.status||"unknown",phase=D.current?.phase||"idle",ready=status==="ready";
 const choices=Array.isArray(D.choices)?D.choices:[];
 const selector=k=>{
  const wanted=W.animations?.[k]||"",body=D.body?.[k],opts=[["",WT("default")],...choices.map(c=>[c.state,c.title||c.state])];
  if(wanted&&!opts.some(([v])=>v===wanted))opts.push([wanted,WT("missing")+": "+wanted]);
  const source=body?.source&&["custom","native","idle"].includes(body.source)?WT(body.source):"",unavailable=body?.requested&&(body.source!=="custom"||body.requestedMissing);
  return `<div class="guide-work-choice"><label>${WT("choose")} <select class="text" aria-label="${esc(WT("choose")+": "+T("workKinds")[k])}" onchange="setWork({animations:{${k}:this.value}})">${opts.map(([v,t])=>`<option value="${esc(v)}" ${v===wanted?"selected":""}>${esc(t)}</option>`).join("")}</select></label>${source?`<small class="muted">${esc(source)}${body.clip?" · "+esc(body.clip):""}${unavailable?" · "+esc(WT("missing"))+": "+esc(body.requested):""}</small>`:""}${typeof body?.panel==="boolean"?`<small class="muted">${WT(body.panel?"panelsOn":"panelsOff")}</small>`:""}</div>`;
 };
 return `<div class="card"><h2>${T("work")}</h2><p class="muted">${WT("hint")}</p>
 <div class="notice guide-work-status" role="status"><b>${esc(WT(status))}</b>${D.issue?`<div class="muted">${esc(D.issue)}</div>`:""}${typeof D.panels==="boolean"?`<div class="muted">${WT(D.panels?"panelsOn":"panelsOff")}</div>`:""}
 <div>${WT(phase==="confirmed"?"confirmed":phase==="requested"?"requested":"idlePhase")}${D.current?.kind?" · "+esc(T("workKinds")[D.current.kind]||D.current.kind):""}</div><button class="btn" onclick="refresh()">${WT("refresh")}</button></div>
 ${!st.basePack&&st.ownPackable?`<button class="btn primary" onclick="makeOwnPack()">${T("ownPackBtn")}</button>`:""}
 <div class="opts"><label class="catalog-toggle"><input type="checkbox" ${W.on?"checked":""} onchange="setWork({on:this.checked})"> ${T("workOn")}</label></div>
 ${W.on?`<p class="muted">${WT("assignHint")}</p><div class="guide-work-list">${kinds.map(k=>`<article class="guide-work-item"><div class="row"><label class="catalog-toggle"><input type="checkbox" ${W.kinds?.[k]?"checked":""} onchange="setWork({kinds:{${k}:this.checked}})"> ${T("workKinds")[k]}</label><button class="btn" onclick="guideTestWork('${k}')" ${!ready||!W.kinds?.[k]?"disabled":""}>${T("workTest")}</button></div>${W.kinds?.[k]?selector(k):""}</article>`).join("")}</div>`:""}</div>`;
}

function sleepStatusMessage(status) {
  const table = lang === "ru" ? {
    ready:"Сон настроен. Можно проверить на рабочем столе.",
    off:"Сон выключен.",
    pending:"Нажми «Применить», чтобы подготовить сон.",
    no_pack:"Для сна на VRM нужен собственный набор. Дополнительно → Набор и нативные эффекты.",
    no_idle:"В наборе нет совместимого состояния покоя (interaction-none). Проверь набор модели.",
    no_command:"Команда сна не найдена. Примени изменения, проверь команды в разделе «Время суток» и перезапусти Astra.",
    blocked:"Набор не удалось безопасно обновить. Исходные эффекты не изменены. Подробности в диагностике."
  } : {
    ready:"Sleep is configured. You can test it on the desktop.",
    off:"Sleep is turned off.",
    pending:"Click Apply to prepare sleep.",
    no_pack:"VRM sleep requires a local pack. Advanced → Pack and native effects.",
    no_idle:"No compatible idle state (interaction-none) exists. Check the character pack.",
    no_command:"The sleep command is missing. Apply, check commands under Time of day, and restart Astra.",
    blocked:"The pack could not be updated safely. Existing effects were preserved. See diagnostics."
  };
  return table[status] || "";
}
async function guideTestSleep() {
  try { const result = await call("testSleep");
    if (result && result.ok === false) throw new Error(sleepStatusMessage(result.status) || result.error || (lang==="ru"?"Не удалось запустить сон":"Could not start sleep"));
    toast(lang==="ru"?"Команда сна отправлена. Проверь аватар.":"Sleep command sent. Check the avatar.");
  } catch (error) {
    banner = { cls:"notice", text: sleepStatusMessage(st.sleepDiagnostic?.status) && st.sleepDiagnostic?.status !== "ready" ? sleepStatusMessage(st.sleepDiagnostic.status) : String(error.message||error).includes("Avatar is busy") ? (lang==="ru"?"Аватар занят. Останови текущее занятие или выйди из игры.":"The avatar is busy. Stop the current activity or leave the game.") : error.message || String(error) };
    render();
  }
}
function moodCard() {
  const M = st.mouse || {}, S = st.sleep || {}, sleepDiag = st.sleepDiagnostic;
  // what she can play right away: a state of her own pack, or a studio animation put in it
  const select = (k) => {
    const own = ["hello", "excited", "shy", "clap", "peace", "kiss", "laugh", "celebrate"];
    const opts = [["random", T("mouseRandom")], ["", T("lifeNone")], ...own.map((x) => [x, `${x} (${T("lifeOwn")})`]), ...st.anims.filter((a) => a.base).map((a) => [`as_${a.id}`, a.title])];
    if (M[k] && !opts.some(([v]) => v === M[k])) opts.push([M[k], M[k]]);
    return `<select class="text" style="width:auto;min-width:180px" onchange="setMouse({${k}: this.value})">
      ${opts.map(([v, t]) => `<option value="${esc(v)}" ${v === (M[k] ?? "") ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>`;
  };
  const hour = (k) => `<input class="text" style="width:56px" type="number" min="0" max="23" value="${S[k] ?? 0}" onchange="setSleep({${k}: this.value})">`;
  return `<div class="card">
    <h2>${T("mood")}</h2>
    <div class="muted" style="margin-bottom:10px">${T("moodHint")}</div>
    <div class="opts" style="margin-bottom:10px">
      <div class="opt"><div class="switch ${M.on ? "on" : ""}" onclick="setMouse({on: ${!M.on}})"></div>${T("mouseOn")}</div>
      <div class="opt"><div class="switch ${S.on ? "on" : ""}" onclick="setSleep({on: ${!S.on}})"></div>${T("sleepOn")}</div>
    </div>
    ${M.on ? `<div style="display:grid;gap:8px;margin-bottom:10px">
      <div class="opt" style="justify-content:space-between;min-width:min(460px,100%)"><span>${T("mouseNear")}</span>${select("near")}</div>
      <div class="opt" style="justify-content:space-between;min-width:min(460px,100%)"><span>${T("mouseShake")}</span>${select("shake")}</div></div>` : ""}
    ${S.on ? `<div class="opts" style="margin:0 0 10px"><div class="opt"><div class="switch ${S.ignoreGlobalInput ? "on" : ""}" role="switch" tabindex="0" aria-checked="${!!S.ignoreGlobalInput}" aria-label="${esc(T("sleepIgnoreInput"))}" onclick="setSleep({ignoreGlobalInput: ${!S.ignoreGlobalInput}})" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();setSleep({ignoreGlobalInput: ${!S.ignoreGlobalInput}})}"></div>${T("sleepIgnoreInput")}</div></div><div class="muted" style="margin-bottom:10px">${T("sleepIgnoreHint")}</div><div class="row">${T("sleepFrom")} ${hour("from")} ${T("sleepTo")} ${hour("to")} · ${T("sleepAfter")}
      <input class="text" style="width:56px" type="number" min="1" max="120" value="${S.after ?? 5}" onchange="setSleep({after: this.value})"> ${T("sleepMin")}
      <button class="btn" onclick="guideTestSleep()" ${sleepDiag&&sleepDiag.status!=="ready"?"disabled":""}>${T("sleepTest")}</button></div>
      ${sleepDiag?`<div role="status" class="notice">${esc(sleepStatusMessage(sleepDiag.status))}${sleepDiag.issue?`<div class="muted">${esc(sleepDiag.issue)}</div>`:""}</div>`:""}` : ""}
  </div>`;
}
async function setMouse(patch) {
  await call("setMouse", { patch });
  await refresh();
}
async function setSleep(patch) {
  await call("setSleep", { patch });
  if ("on" in patch) dirty = true;
  await refresh();
}
async function setWork(patch) {
  await call("setWork", { patch });
  dirty = true;
  await refresh();
}
const walkStylesNow = () => (st.walk?.styles || []).map((s) => ({ ...s }));
async function setStyle(i, patch) {
  const styles = walkStylesNow();
  Object.assign(styles[i], patch);
  await setWalk({ styles });
}
async function addStyle() {
  const used = new Set(walkStylesNow().map((s) => s.id));
  const a = st.anims.find((x) => x.kind !== "glb" && !used.has(x.id));
  await setWalk({ styles: [...walkStylesNow(), { id: a ? a.id : "builtin", flip: false }] });
}
async function delStyle(i) {
  await setWalk({ styles: walkStylesNow().filter((_, k) => k !== i) });
}
async function setWalk(patch) {
  await call("setWalk", { patch });
  if (patch.on) checkWalkPlace();
  if (["on", "peek", "styles"].some((k) => k in patch)) dirty = true;
  await refresh();
}
// whether Astra holds her window (taskbar, a window edge): asked when the page opens and after a walk test
let walkWhere = "";
function checkWalkPlace() {
  if (!st.walk?.on) return;
  call("walkPlace").then((w) => { if (w !== "busy" && w !== walkWhere) { walkWhere = w; render(); } }).catch(() => {});
}
async function testWalk(what, id) {
  const r = await call("testWalk", { what, id });
  if (r?.note === "pinned") walkWhere = "pinned";
  else if (r?.ok) walkWhere = "free";
  if (r && r.ok === false) {
    banner = r.note === "pinned" ? { cls: "notice", text: T("walkPinned") } : r.note === "peek_pending" ? { cls: "notice", text: T("peekPending") } : { cls: "err", text: T("walkFailed")(r.note) };
    render();
  }
}
async function setLife(patch) {
  await call("setLife", { patch });
  await refresh();
}
async function testLife(phrase, k) {
  await call("testLife", { phrase, state: st.life?.[k] || "" });
}
async function makeOwnPack() {
  try {
    const r = await call("makeOwnPack");
    banner = { cls: "ok", text: T("ownPackDone")(r.name) };
    dirty = true;
  } catch (e) {
    banner = { cls: "err", text: e.message };
  }
  await refresh();
}
async function createCommands() {
  try {
    const r = await call("createCommands");
    banner = { cls: "ok", text: T("cmdsCreated")(r.added) };
  } catch (e) {
    banner = { cls: "err", text: e.message };
  }
  await refresh();
}

async function upd(id, patch) {
  await call("updateAnim", { id, patch });
  dirty = true;
  banner = null;
  await refresh();
}
// Astra shows plugin pages in a sandboxed frame where window.confirm() is blocked (it silently
// answers "no"), so questions are asked with an in-page dialog.
function ask(text, okLabel) {
  return new Promise((resolve) => {
    const bg = document.createElement("div");
    bg.className = "modal-bg";
    bg.innerHTML = `<div class="modal"><h3>${esc(text)}</h3>
      <div class="row" style="justify-content:flex-end;margin-top:14px">
        <button class="btn" data-a="0">${T("cancel")}</button>
        <button class="btn danger" data-a="1">${esc(okLabel)}</button>
      </div></div>`;
    bg.onclick = (e) => {
      const a = e.target.dataset?.a;
      if (a === undefined && e.target !== bg) return;
      bg.remove();
      resolve(a === "1");
    };
    document.body.appendChild(bg);
  });
}

// The editor (three.js + three-vrm, ~0.8 MB) is loaded the first time it is opened.
function loadEditor() {
  if (window.AnimEditor) return Promise.resolve(window.AnimEditor);
  return (loadEditor.p ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "editor.js";
    s.onload = () => resolve(window.AnimEditor);
    s.onerror = () => reject(new Error("editor.js did not load"));
    document.head.appendChild(s);
  }));
}
async function openEditor(id) {
  const a = st.anims.find((x) => x.id === id);
  try {
    const ed = await loadEditor();
    await ed.open(a, {
      lang, call, esc, toast, ask,
      onSaved: () => { dirty = true; banner = null; refresh(); }
    });
  } catch (e) {
    banner = { cls: "err", text: e.message };
    render();
  }
}

async function del(id) {
  const a = st.anims.find((x) => x.id === id);
  if (!(await ask(T("confirmDel")(a?.title || id), T("del")))) return;
  try {
    await call("deleteAnim", { id });
    dirty = true;
    banner = null;
  } catch (e) {
    banner = { cls: "err", text: e.message };
  }
  await refresh();
}
async function toggleWho(id, who) {
  const a = st.anims.find((x) => x.id === id);
  const skip = a.skip || [];
  await upd(id, { skip: skip.includes(who) ? skip.filter((x) => x !== who) : [...skip, who] });
}
async function copyAnims() {
  const source = document.getElementById("copySrc").value, target = document.getElementById("copyDst").value;
  if (!source || !target || source === target) return;
  try {
    const r = await call("copyAnims", { source, target });
    banner = { cls: "ok", text: T("copyDone")(r.pack) };
    dirty = true;
  } catch (e) {
    banner = { cls: "err", text: e.message };
  }
  await refresh();
}
async function setChar(id, on) {
  await call("setCharacter", { id, on });
  dirty = true;
  banner = null;
  await refresh();
}
async function setBeat(on) {
  await call("setBeat", { on });
  dirty = true;
  banner = null;
  await refresh();
}
async function setSmooth(on) {
  await call("setSmooth", { on });
  dirty = true;
  banner = null;
  await refresh();
}
async function setReroll(lo, hi) {
  await call("setReroll", { lo: lo ?? st.reroll[0], hi: hi ?? st.reroll[1] });
  dirty = true;
  await refresh();
}
function copyState(s) {
  navigator.clipboard?.writeText(s).catch(() => {});
  toast(`${T("copied")}: ${s}`);
}
function toggleLang() {
  lang = lang === "ru" ? "en" : "ru";
  try { localStorage.setItem("as-lang", lang); } catch {}
  render();
}

// Apply and Show restart the avatar, which can take longer than a call may wait (Astra brings the
// engine back after up to 30 s when it was restarted a few times in a row): the backend answers at
// once with a job, and the page asks how it went.
async function runJob(method, params) {
  const started = await call(method, params);
  for (let i = 0; i < 150; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    const j = await call("job");
    if (j && j.id === started.id && j.done) return j.result;
  }
  return { ok: false, note: "timeout" };
}

async function apply() {
  busy = true;
  render();
  try {
    const r = await runJob("apply");
    if (!r.ok) banner = { cls: "err", text: r.note === "timeout" ? T("timeout") : String(r.note || T("timeout")) };
    else if (r.problems?.length) banner = { cls: "err", text: `${T("problems")}\n${r.problems.join("\n")}` };
    else banner = { cls: "ok", text: T("applied")(r) };
    if (r.ok && !r.problems?.length) dirty = false;
  } catch (e) {
    banner = { cls: "err", text: e.message };
  }
  busy = false;
  await refresh();
}

async function preview(id) {
  busy = true;
  previewing = id;
  render();
  try {
    const r = await runJob("preview", { id });
    banner = r.ok ? (r.problems?.length ? { cls: "err", text: `${T("problems")}\n${r.problems.join("\n")}` } : { cls: "ok", text: T("shown") })
      : { cls: "err", text: T("timeout") };
  } catch (e) {
    banner = { cls: "err", text: e.message };
  }
  busy = false;
  previewing = null;
  await refresh();
}

// ── import dialog ──
async function startImport() {
  const { path } = await call("pickFile");
  if (!path) return;
  let info;
  try {
    info = await call("inspectFile", { path });
  } catch (e) {
    const why = String(e?.message || "");
    banner = { cls: "err", text: /unsupported|noanims/.test(why) ? T("unsupported") : `${T("unsupported")}
${why}` };
    return render();
  }
  const name = path.split(/[\\/]/).pop().replace(/\.[^.]+$/, "");
  // several animations in one file: pick which
  const multi = info.kind === "glb" || info.kind === "unity";
  const bg = document.createElement("div");
  bg.className = "modal-bg";
  bg.innerHTML = `<div class="modal">
    <h3>${T("imp")}</h3>
    <div class="muted" style="margin-bottom:10px">${esc(path)}</div>
    ${info.humanoid ? "" : `<div class="notice">${T("impNotHuman")}</div>`}
    ${info.kind === "unity" ? `<div class="notice">${T("impUnity")}</div>` : ""}
    ${multi ? `<div class="row" style="justify-content:space-between"><span class="muted">${T("impPick")}</span>
        ${info.animations.length > 3 ? `<span class="row"><button class="btn" id="impAll">${T("impAll")}</button><button class="btn" id="impNone">${T("impNone")}</button></span>` : ""}</div>
      <div style="max-height:300px;overflow:auto;margin:6px 0 10px">${info.animations.map((a, i) => `
        <label><input type="checkbox" class="pick" value="${esc(a.name)}" ${i < 1 ? "checked" : ""}> ${esc(a.name)} <span class="muted">${a.pose ? T("impPose") : `${a.duration} ${T("sec")}`}${a.hands ? ` · ${T("impHands")}` : ""}</span></label>`).join("")}</div>`
      : `<div class="muted">${T("impTitle")}</div><input class="text" id="impTitle" value="${esc(name)}" style="margin:6px 0 10px">`}
    <div class="muted">${T("impTimes")}</div>
    <div class="row" style="margin:6px 0 4px">${PERIODS.map((p) => `<span class="chip on" data-time="${p}">${T(p)}</span>`).join("")}</div>
    <div class="muted" style="margin-bottom:10px">${T("timesHint")}</div>
    ${info.kind === "glb" ? "" : `
    <div class="row" style="margin:6px 0">${T("impFace")}
      <select class="text" style="width:auto" id="impExpr">${["", ...EXPRESSIONS].map((e) => `<option value="${e}">${e ? T(e) : T("faceNone")}</option>`).join("")}</select></div>
    <label><input type="checkbox" id="impFingers" ${info.kind === "unity" ? "" : "checked"}> ${T("impFingers")}</label>`}
    <label><input type="checkbox" id="impInplace" checked> ${T("impInplace")}</label>
    <div class="row" style="justify-content:flex-end;margin-top:14px">
      <button class="btn" id="impCancel">${T("cancel")}</button>
      <button class="btn primary" id="impOk">${T("impOk")}</button>
    </div></div>`;
  document.body.appendChild(bg);
  bg.querySelector("#impCancel").onclick = () => bg.remove();
  const all = (on) => bg.querySelectorAll(".pick").forEach((x) => (x.checked = on));
  if (bg.querySelector("#impAll")) {
    bg.querySelector("#impAll").onclick = () => all(true);
    bg.querySelector("#impNone").onclick = () => all(false);
  }
  for (const chip of bg.querySelectorAll("[data-time]")) {
    chip.onclick = () => {
      if (chip.classList.contains("on") && bg.querySelectorAll("[data-time].on").length === 1) return toast(T("lastTime"));
      chip.classList.toggle("on");
    };
  }
  bg.querySelector("#impOk").onclick = async () => {
    const picks = [...bg.querySelectorAll(".pick:checked")].map((x) => x.value);
    const times = [...bg.querySelectorAll("[data-time].on")].map((x) => x.dataset.time);
    const params = { path, title: bg.querySelector("#impTitle")?.value, inplace: bg.querySelector("#impInplace")?.checked, times,
      expr: bg.querySelector("#impExpr")?.value || undefined, fingers: bg.querySelector("#impFingers")?.checked ? 20 : 0 };
    if (multi) {
      if (!picks.length) return;
      params.picks = picks;
    }
    bg.querySelector("#impOk").disabled = true;
    try {
      const r = await call("importFile", params);
      banner = { cls: "ok", text: T("added")(r.added.length)+" "+GT("addedHint") };
      dirty = true;
    } catch (e) {
      banner = { cls: "err", text: e.message };
    }
    bg.remove();
    await refresh();
  };
}

refresh().catch((e) => {
  document.getElementById("root").innerHTML = `<div class="err">Anim Studio: ${esc(e.message)}</div>`;
});
