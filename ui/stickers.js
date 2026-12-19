// Anim Studio — stickers of the avatar for Telegram: choose poses and captions, she plays each one and is
// shot with a transparent background. Loaded before app.js; uses its call / esc / toast / lang.
const STK_I18N = {
  ru: {
    title: "Стикеры из аватара", hint: "Аватар встаёт в позу, плагин снимает его с прозрачным фоном — получается набор стикеров 512×512 для Telegram. Аватар должен быть на экране.",
    open: "Сделать стикеры", poses: "Позы", own: "Твои анимации", crop: "Кадр", crops: { full: "во весь рост", waist: "по пояс", face: "лицо" },
    hold: "Снимать через, сек", holdHint: "через сколько после начала позы делать снимок: короткие позы (привет) — 0.6–1, долгие — больше", text: "Подпись", emoji: "Эмодзи", other: "Своя поза (имя состояния)", add: "Добавить",
    go: "Сделать", going: (a, b) => `Снимаю ${a} из ${b}… не трогай аватара`, done: (n) => `Готово: ${n} стикеров.`, folder: "Открыть папку", close: "Закрыть", none: "Выбери хотя бы одну позу.",
    builtIn: "У персонажа встроенный набор анимаций: позы ниже — обычные имена, какой-то может не найтись (тогда будет стоять как есть). С собственным набором список точный.",
    tgTitle: "Как добавить в Telegram", tg: "1) Напиши боту @Stickers команду /newpack и дай имя набору. 2) Отправь первый PNG <b>файлом</b> (не как фото). 3) Отправь эмодзи из файла emoji.txt в той же папке. 4) Повтори для остальных, в конце /publish.",
    stateErr: "Не получилось: ", saved: "Сохраняются в:", paused: "Пока идёт съёмка, Anim Studio и Companion Life не включают свои движения."
  },
  en: {
    title: "Stickers of your avatar", hint: "The avatar strikes a pose and the plugin shoots it with a transparent background — a 512×512 sticker set for Telegram. The avatar must be on screen.",
    open: "Make stickers", poses: "Poses", own: "Your animations", crop: "Framing", crops: { full: "full figure", waist: "to the waist", face: "face" },
    hold: "Shoot after, s", holdHint: "how long after the pose starts to shoot: short poses (hello) 0.6–1, long ones more", text: "Caption", emoji: "Emoji", other: "Own pose (state name)", add: "Add",
    go: "Make", going: (a, b) => `Shooting ${a} of ${b}… don't touch the avatar`, done: (n) => `Done: ${n} stickers.`, folder: "Open the folder", close: "Close", none: "Choose at least one pose.",
    builtIn: "The character uses a built-in animation pack: the poses below are the usual names, some may be missing (she then stays as she is). With an own pack the list is exact.",
    tgTitle: "Adding them to Telegram", tg: "1) Send /newpack to the @Stickers bot and name the set. 2) Send the first PNG <b>as a file</b> (not as a photo). 3) Send the emoji from emoji.txt in the same folder. 4) Repeat for the rest, then /publish.",
    stateErr: "It didn't work: ", saved: "Saved to:", paused: "While shooting, Anim Studio and Companion Life play none of their own moves."
  }
};
const SK = (k) => (STK_I18N[lang] || STK_I18N.ru)[k];
let stk = { open: false, states: null, rows: [], crop: "waist", hold: 0.9, job: null, imgs: {}, timer: null };

function stickerCard() {
  return `<div class="card"><h2>${SK("title")}</h2><div class="muted" style="margin-bottom:10px">${SK("hint")}</div>
    <button class="btn primary" onclick="openStickers()">${SK("open")}</button></div>`;
}
async function openStickers() {
  stk.open = true;
  stk.states = await call("stickerStates");
  if (!stk.rows.length) stk.rows = stk.states.ideas.slice(0, 8).map((x) => ({ ...x, on: true }));
  stk.job = await call("stickerJob");
  drawStickers();
}
function closeStickers() { stk.open = false; clearInterval(stk.timer); stk.timer = null; drawStickers(); }
function stkRow(r, i) {
  return `<div class="row" style="gap:8px;margin:4px 0;flex-wrap:wrap"><label class="row" style="gap:6px;min-width:150px"><input type="checkbox" ${r.on ? "checked" : ""} onchange="stk.rows[${i}].on=this.checked"><b>${esc(r.title || r.state)}</b></label>
    <input class="text" style="width:140px" maxlength="24" value="${esc(r.text)}" placeholder="${esc(SK("text"))}" aria-label="${esc(SK("text"))}" onchange="stk.rows[${i}].text=this.value">
    <input class="text" style="width:60px" maxlength="8" value="${esc(r.emoji)}" aria-label="${esc(SK("emoji"))}" onchange="stk.rows[${i}].emoji=this.value"></div>`;
}
function drawStickers() {
  let box = document.getElementById("stkWin");
  if (!stk.open) { if (box) box.remove(); return; }
  if (!box) { box = document.createElement("div"); box.id = "stkWin"; document.body.appendChild(box); }
  const S = stk.states || { ideas: [], own: [], builtIn: false }, J = stk.job || {}, run = J.state === "running";
  const extra = [...S.ideas, ...S.own.map((o) => ({ state: o.state, title: o.title, text: "", emoji: "✨" }))].filter((x) => !stk.rows.some((r) => r.state === x.state));
  box.innerHTML = `<div style="position:fixed;inset:0;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;z-index:50" onmousedown="event.target===this&&closeStickers()">
   <div class="card" role="dialog" aria-modal="true" aria-label="${esc(SK("title"))}" style="width:min(760px,94vw);max-height:90vh;overflow:auto;margin:0">
    <div class="row" style="justify-content:space-between"><h2 style="margin:0">${SK("title")}</h2><button class="btn" onclick="closeStickers()" aria-label="${esc(SK("close"))}">✕</button></div>
    ${S.builtIn ? `<div class="notice" style="margin-top:10px">${SK("builtIn")}</div>` : ""}
    <h3>${SK("poses")}</h3>${stk.rows.map(stkRow).join("")}
    <div class="row" style="gap:8px;margin-top:8px;flex-wrap:wrap"><select class="text" id="stkMore" style="width:auto" aria-label="${esc(SK("add"))}">${extra.map((x) => `<option value="${esc(x.state)}">${esc(x.title || x.state)}</option>`).join("")}<option value="">${esc(SK("other"))}…</option></select>
      <input class="text" id="stkOther" style="width:160px" placeholder="${esc(SK("other"))}" aria-label="${esc(SK("other"))}"><button class="btn" onclick="addStickerRow()">${SK("add")}</button></div>
    <div class="row" style="gap:14px;margin-top:14px;flex-wrap:wrap"><label class="row" style="gap:6px">${SK("crop")} <select class="text" style="width:auto" onchange="stk.crop=this.value">${Object.entries(SK("crops")).map(([k, v]) => `<option value="${k}" ${k === stk.crop ? "selected" : ""}>${v}</option>`).join("")}</select></label>
      <label class="row" style="gap:6px" title="${esc(SK("holdHint"))}">${SK("hold")} <input class="text" type="number" min="0.2" max="5" step="0.1" style="width:70px" value="${stk.hold}" onchange="stk.hold=Number(this.value)||0.9"></label>
      <button class="btn primary" ${run ? "disabled" : ""} onclick="makeStickersNow()">${run ? SK("going")(J.done + 1, J.total) : SK("go")}</button></div>
    ${J.state === "error" ? `<div class="err" style="margin-top:10px">${SK("stateErr")}${esc(J.error)}</div>` : ""}
    ${J.state === "done" ? `<div class="ok" style="margin-top:10px">${SK("done")(J.files.length)} <button class="btn" onclick="call('openStickers')">${SK("folder")}</button></div>` : ""}
    ${(J.files || []).length ? `<div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:12px">${J.files.map((f) => `<figure style="margin:0;text-align:center"><img alt="${esc(f.text || f.name)}" src="${stk.imgs[f.name] ? "data:image/png;base64," + stk.imgs[f.name] : ""}" style="width:128px;height:128px;border-radius:10px;background:repeating-conic-gradient(#8884 0 25%,transparent 0 50%) 0 0/16px 16px"><figcaption class="muted">${esc(f.emoji)}</figcaption></figure>`).join("")}</div>` : ""}
    <div class="row" style="margin-top:12px;gap:8px;flex-wrap:wrap"><span class="muted">${SK("saved")} <code>${esc(J.folder || S.folder || "")}</code></span><button class="btn" onclick="call('openStickers')">${SK("folder")}</button></div>
    <div class="muted" style="margin-top:6px">${SK("paused")}</div>
    <details style="margin-top:14px"><summary>${SK("tgTitle")}</summary><div class="muted" style="margin-top:6px">${SK("tg")}</div></details>
   </div></div>`;
}
function addStickerRow() {
  const v = document.getElementById("stkMore").value || document.getElementById("stkOther").value.trim();
  if (!v) return;
  const S = stk.states, known = [...S.ideas, ...S.own.map((o) => ({ state: o.state, title: o.title, text: "", emoji: "✨" }))].find((x) => x.state === v);
  stk.rows.push({ ...(known || { state: v, text: "", emoji: "🙂" }), on: true });
  drawStickers();
}
async function makeStickersNow() {
  const items = stk.rows.filter((r) => r.on);
  if (!items.length) return toast(SK("none"));
  stk.imgs = {};
  await call("makeStickers", { items, crop: stk.crop, hold: Math.round(stk.hold * 1000) });
  clearInterval(stk.timer);
  stk.timer = setInterval(pollStickers, 800);
  pollStickers();
}
async function pollStickers() {
  stk.job = await call("stickerJob");
  for (const f of stk.job.files || []) if (!stk.imgs[f.name]) stk.imgs[f.name] = await call("stickerImage", { name: f.name });
  if (stk.job.state !== "running") { clearInterval(stk.timer); stk.timer = null; }
  drawStickers();
}
