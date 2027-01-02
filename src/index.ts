// @ts-nocheck — plain JavaScript in a .ts file: esbuild bundles it, nothing here is type-checked.
// Anim Studio — Astra plugin: install your own avatar animations without editing TOML by hand.
//
// It keeps ONE add-on animation pack, `animpacks/anim-studio/`, generated from `studio.json`, and
// lists it in `addons = [...]` of the characters you pick. The engine stacks an add-on on top of
// the character's own pack, so nothing of the user's pack is touched:
//   * every animation gets its own state `as_<id>` (preview it in Astra → Model → Animations,
//     bind it to events in Model → Triggers);
//   * "when bored" adds it to `idle` as a rare variant (merge = "extend");
//   * "to music" adds it to dance_slow / dance_mid / dance_fast (merge = "extend");
//   * "time of day" limits both to some of morning / day / evening / night. The engine has no clock,
//     so the pack is written for the part of the day it is now and rewritten when that changes.
// After a change the avatar engine is restarted (Astra brings it back by itself).
//
// Life: she stretches in the morning, waves when you come back, yawns in the evening and hints it
// is time to sleep after midnight. Animations and phrases go out as this plugin's triggers; the two
// Astra commands that act on them are created by the page (button "Create commands").
import * as import_node_fs from "node:fs";
import * as import_node_path from "node:path";
import * as import_node_zlib from "node:zlib";
import * as import_node_child_process from "node:child_process";
import { plugin, s, tool } from "astra-plugin-sdk";
import { FX_SPRITES } from "./fx_sprites";
import STICKER_PS from "./sticker.ps1";
import { unitypackageAnims, parseAnim, animToVrma, movedBones } from "./unityanim";
import {createCommunityLibrary, makeCommunityShare, makeCommunityCollection, parseCommunityCatalog, validateCommunityVrma, boundedCommunityFetch, COMMUNITY_REPO, COMMUNITY_FORM} from "./community-library";
import {motionAsset, motionMetadata, creditsFromFile, cleanSourceCredits, plainCredit} from "./vrma-metadata";
import {compileScene,cleanSceneSpec,SCENE_LIMITS} from "./scene-builder";
import {createSceneProjects} from "./scene-projects";
import { createPoseLibrary } from "./pose-library";
import { posePropNativeStatus } from "./pose-prop-native";
import { createPoseExpressionProfiles } from "./pose-expression-profile";
import { poseToVrma, validatePoseCreate, POSE_BONES, POSE_FACES, POSE_LIMITS } from "./posecreate";
import { importPoseVrma } from "./pose-import";
import { createCaptureAssets,CAPTURE_SDK,CAPTURE_MODEL } from "./capture-assets";
import * as import_node_os from "node:os";
import { createHash } from "node:crypto";
import {inSleepHours,sleepWakeReason,directEngineWake} from "./sleep-policy";
import { STARTER_CATALOG, STARTER_ASSETS, STARTER_LICENSE } from "./starter";
import { MOTION_SOURCES, motionSourceUrl } from "./motion_sources";
// Quaternius' Universal Animation Library, Walk_Loop alone (CC0 1.0): the walk that works out of the box
import WALK_GLB from "../assets/walk_ual.glb";
// the holographic panels she works on (tools/gen_work_props.py)
import WORK_BROWSER_GLB from "../assets/props/browser.glb";
import WORK_FILES_GLB from "../assets/props/files.glb";
import WORK_APP_GLB from "../assets/props/app.glb";
import WORK_MUSIC_GLB from "../assets/props/music.glb";
import WORK_VIDEO_GLB from "../assets/props/video.glb";
import WORK_CODE_GLB from "../assets/props/code.glb";

var CFG = import_node_path.join(process.env.APPDATA || "", "astra", "astra", "config");
var PACK_ROOT = import_node_path.join(CFG, "companion", "pack");
var STUDIO = import_node_path.join(PACK_ROOT, "animpacks", "anim-studio");
const community=createCommunityLibrary((url,opts)=>fetch(url,opts));
const communityBlobTokens=new Map();
var CLIPS = import_node_path.join(STUDIO, "clips");
var ORIG = import_node_path.join(CLIPS, "orig");
var DB_PATH = import_node_path.join(STUDIO, "studio.json");
const poseLibrary = createPoseLibrary(STUDIO);
const sceneProjects=createSceneProjects(STUDIO);
const sceneSessions=new Map();
const poseExpressionProfiles = createPoseExpressionProfiles(STUDIO,editorModel);
const captureAssets=createCaptureAssets(import_node_path.join(process.env.APPDATA||"", "astra","anim-studio-capture","0.10.35"));
const captureBlobTokens=new Set();
var PACK_ID = "anim-studio";
var BANDS = ["slow", "mid", "fast"];
var EXTS = [".vrma", ".fbx", ".glb", ".anim", ".unitypackage"];
// parts of the day, by the hour they start: morning 5–12, day 12–18, evening 18–24, night 0–5
var PERIODS = ["morning", "day", "evening", "night"];
var PERIOD_HOURS = { morning: [5, 12], day: [12, 18], evening: [18, 24], night: [0, 5] };

// ── small helpers ───────────────────────────────────────────────────────────

// SDK 0.7.3 treats any returned object with a top-level "error" property
// as its transport UiCallResult, discarding the normal payload. Keep setup
// status nested in a versioned envelope; never expose "error" at top level.
const CAPTURE_SETUP_PROTOCOL="anim-capture-setup/2";
const CAPTURE_SETUP_BUILD="1.6.6";
const CAPTURE_SETUP_TOTAL=CAPTURE_SDK.size+CAPTURE_MODEL.size;
function captureSetupMessage(error){
  let text=String(error?.message||error||"").replace(/[\u0000-\u001f\u007f]/g," ");
  if(process.env.APPDATA)text=text.split(process.env.APPDATA).join("<local app data>");
  return text.slice(0,240);
}
async function captureSetupV2(operation,action){
  let raw,code="";
  try{raw=await action();}
  catch(e){raw={state:"error",done:0,total:CAPTURE_SETUP_TOTAL,phase:operation,error:captureSetupMessage(e)||"Setup operation failed."};code="SETUP_"+operation.toUpperCase()+"_FAILED";}
  const states=["idle","downloading","ready","error","cancelled"];
  if(!raw||!states.includes(raw.state)){raw={state:"error",done:0,total:CAPTURE_SETUP_TOTAL,phase:operation,error:"Backend returned invalid setup state."};code="SETUP_INVALID_STATE";}
  const setup={state:raw.state,done:Number.isFinite(raw.done)?Math.max(0,Math.min(CAPTURE_SETUP_TOTAL,raw.done)):0,total:CAPTURE_SETUP_TOTAL,phase:String(raw.phase||"").slice(0,50),error:captureSetupMessage(raw.error),...(typeof raw.token==="string"&&/^[a-f0-9-]{36}$/.test(raw.token)?{token:raw.token}:{}),...(code?{code}:{})};
  return {protocol:CAPTURE_SETUP_PROTOCOL,backend:CAPTURE_SETUP_BUILD,setup};
}
async function captureSetupLegacy(action){ return {resultJson:JSON.stringify(await action()),error:""}; }
async function captureSetupPickNative(){
        if(process.platform!=="win32")throw Error("Native setup picker is available on Windows; use browser file selection instead.");
        const output=await powershell("[Console]::OutputEncoding=[Text.Encoding]::UTF8; Add-Type -AssemblyName System.Windows.Forms; $o=New-Object System.Windows.Forms.Form -Property @{TopMost=$true;ShowInTaskbar=$false;WindowState='Minimized'}; $d=New-Object System.Windows.Forms.OpenFileDialog; $d.Title='Select both official MediaPipe files'; $d.Multiselect=$true; $d.CheckFileExists=$true; $d.Filter='Official setup files (*.tgz;*.task)|*.tgz;*.task'; try{if($d.ShowDialog($o) -eq 'OK'){$j=ConvertTo-Json -InputObject @($d.FileNames) -Compress; [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($j))}}finally{$d.Dispose();$o.Dispose()}",600000);
        if(!output)return captureAssets.offlinePick([]);
        let selected;try{selected=JSON.parse(Buffer.from(output,"base64").toString("utf8"));}catch{throw Error("Invalid native file picker response");}
        return captureAssets.offlinePick(selected);
}
function powershell(script, timeoutMs = 120000) {
  return new Promise((resolve, reject) => {
    const encoded = Buffer.from(script, "utf16le").toString("base64");
    import_node_child_process.execFile("powershell.exe",
      ["-NoProfile", "-NonInteractive", "-STA", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded],
      { windowsHide: true, timeout: timeoutMs },
      (err, stdout, stderr) => (err ? reject(new Error((stderr || err.message).trim())) : resolve(stdout.trim())));
  });
}

function slug(name) {
  const base = String(name).toLowerCase().replace(/\.[^.]+$/, "").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return (base || "anim").slice(0, 32);
}

function tomlStr(v) {
  return JSON.stringify(String(v));
}

var sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function periodOf(hour) {
  return PERIODS.find((p) => hour >= PERIOD_HOURS[p][0] && hour < PERIOD_HOURS[p][1]);
}

function currentPeriod() {
  return periodOf(new Date().getHours());
}

// no `times` (added before 1.1) or all four ticked = at any time
function atTime(anim, period) {
  return !Array.isArray(anim.times) || !anim.times.length || anim.times.includes(period);
}

// ── studio.json ─────────────────────────────────────────────────────────────

// What she plays at each moment of the day: a state of the character's own pack (when it has them)
// or one of the studio's `as_<id>`; "" = nothing.
// Which character (one of her outfits) to wear by the part of the day and by the weather; "" = keep.
// A weather rule wins over the time one. `last` is what the rules asked for last time: she is changed
// only when that changes, so an outfit picked by hand stays until the next part of the day or weather.
var OUTFIT_DEFAULTS = { on: false, time: { morning: "", day: "", evening: "", night: "" },
  weather: { clear: "", cloud: "", rain: "", snow: "", storm: "" }, place: null, last: "" };
var LIFE_DEFAULTS = { on: true, voice: true, morning: "stretch", back: "hello", evening: "yawn", night: "yawn" };

// ── the tempo a dance was animated at ───────────────────────────────────────
// A dance follows the music when it plays as a blend over Astra's `bpm` (rate = "match": the clip
// runs at bpm / at), and `at` is the tempo the clip itself moves to. Dancers bob, sway and turn on
// the beat, so the hips' movement repeats once a beat or once in two: the tempo is where that
// movement is most like itself again, 0.3–1.6 s on, folded into 80–160 BPM. null when no axis of
// the hips repeats clearly enough to tell.

// the hips' translation and rotation channels, one curve per axis: [{ times (s), vals }]
function hipsCurves(b, kind, source) {
  const curves = [];
  if (kind === "fbx") {
    const f = fbxRead(b);
    const { objs, conns, label } = fbxIndex(f);
    const hips = new Set([...objs].filter(([, o]) => o.name === "Model" && /(^|:)Hips$/i.test(label(o))).map(([id]) => id));
    const nodes = conns.filter((c) => c[0].toString() === "OP" && hips.has(c[2]) && /^Lcl (Translation|Rotation)$/.test(c[3].toString())).map((c) => c[1]);
    for (const cn of nodes) {
      for (const c of conns) {
        if (c[0].toString() !== "OP" || c[2] !== cn || !/^d\|[XYZ]$/.test(c[3].toString())) continue;
        const o = objs.get(c[1]);
        const kt = o?.children.find((ch) => ch.name === "KeyTime")?.props[0][1];
        const kv = o?.children.find((ch) => ch.name === "KeyValueFloat")?.props[0][1];
        if (kt && kv && kt.length === kv.length && kt.length > 8) curves.push({ times: kt.map((t) => Number(t) / FBX_TICKS), vals: kv });
      }
    }
    return curves;
  }
  const { json, bin } = readGlb(b);
  const hips = new Set();
  const hb = json.extensions?.VRMC_vrm_animation?.humanoid?.humanBones?.hips?.node;
  if (Number.isInteger(hb)) hips.add(hb);
  (json.nodes || []).forEach((n, i) => {
    if (/(^|[:_\s])(hips|pelvis)$/i.test(n.name || "")) hips.add(i);
  });
  const anim = (json.animations || []).find((a) => !source || a.name === source) || json.animations?.[0];
  for (const ch of anim?.channels || []) {
    if (!hips.has(ch.target?.node) || !["translation", "rotation"].includes(ch.target?.path)) continue;
    const smp = anim.samplers[ch.sampler];
    const times = readAccessor(json, bin, smp.input);
    let vals = readAccessor(json, bin, smp.output);
    if (!times || !vals || !Array.isArray(vals[0])) continue;
    if (smp.interpolation === "CUBICSPLINE") vals = vals.filter((_, k) => k % 3 === 1);
    for (let c = 0; c < vals[0].length; c++) curves.push({ times, vals: vals.map((v) => v[c]) });
  }
  return curves;
}

function danceBpm(b, kind, source) {
  const FPS = 60;
  let best = null;
  for (const cv of hipsCurves(b, kind, source)) {
    const t0 = cv.times[0], n = Math.floor((cv.times[cv.times.length - 1] - t0) * FPS);
    if (n < FPS * 3) continue; // under 3 s there is no beat to hear
    const x = [];
    for (let i = 0, k = 0; i < n; i++) {
      const t = t0 + i / FPS;
      while (k < cv.times.length - 2 && cv.times[k + 1] < t) k++;
      const span = cv.times[k + 1] - cv.times[k] || 1;
      const f = Math.max(0, Math.min(1, (t - cv.times[k]) / span));
      x.push(cv.vals[k] + (cv.vals[k + 1] - cv.vals[k]) * f);
    }
    // without the slow drift (a 1.5 s moving average), only what repeats is left
    const w = Math.round(FPS * 0.75), d = [];
    for (let i = 0; i < n; i++) {
      let s = 0, c = 0;
      for (let j = Math.max(0, i - w); j <= Math.min(n - 1, i + w); j++) { s += x[j]; c++; }
      d.push(x[i] - s / c);
    }
    if (d.reduce((s, v) => s + v * v, 0) < 1e-9) continue; // a flat axis (in place, or not animated)
    const rs = [];
    for (let lag = Math.round(0.3 * FPS) - 1; lag <= Math.round(1.6 * FPS) + 1 && lag < n / 2; lag++) {
      let s = 0, a = 0, q = 0;
      for (let i = 0; i + lag < n; i++) { s += d[i] * d[i + lag]; a += d[i] * d[i]; q += d[i + lag] * d[i + lag]; }
      rs.push({ lag, r: a && q ? s / Math.sqrt(a * q) : 0 });
    }
    // a real repeat is a PEAK: a curve that only falls away from the shortest lag repeats nothing,
    // and its maximum would sit on the edge of the range (0.3 s: a fake 200 → 100 BPM)
    let top = { r: 0, lag: 0 };
    for (let k = 1; k < rs.length - 1; k++) {
      if (rs[k].r > rs[k - 1].r && rs[k].r >= rs[k + 1].r && rs[k].r > top.r) top = rs[k];
    }
    if (top.r > (best?.r ?? 0)) best = top;
  }
  if (!best || best.r < 0.25) return null;
  let bpm = (60 * FPS) / best.lag;
  while (bpm < 80) bpm *= 2;
  while (bpm >= 160) bpm /= 2;
  return Math.round(bpm);
}

// the file a studio animation plays from, and its kind for hipsCurves
function clipSourceOf(a) {
  const f = a.clipFile || a.file;
  return { path: import_node_path.join(CLIPS, f), kind: /\.fbx$/i.test(f) ? "fbx" : "gltf" };
}

// Measures the dances that have no tempo yet, or one measured by an older way of measuring (once;
// 0 = could not tell). True when any changed. 2: peaks only (1.1.5 took the edge of the range).
var TEMPO_V = 2;
function measureTempos(db) {
  let changed = false;
  for (const a of db.anims) {
    if ((a.bpmAuto !== undefined && a.bpmAutoV === TEMPO_V) || !BANDS.some((band) => a.music?.[band])) continue;
    try {
      const { path, kind } = clipSourceOf(a);
      a.bpmAuto = danceBpm(import_node_fs.readFileSync(path), kind, a.source) || 0;
    } catch {
      a.bpmAuto = 0;
    }
    a.bpmAutoV = TEMPO_V;
    changed = true;
  }
  return changed;
}

// the tempo a dance moves to: the one set on the page, else the measured one, else 120
var tempoOf = (a) => Number(a.bpm) || Number(a.bpmAuto) || 120;

// One variant of a dance state. In time with the music it plays a copy of the clip of its own for the
// band, sped to the band's usual tempo: of the dance's tempo, half of it and double it — all on the
// beat — the one nearest the band's tempo, so a slow track is danced in double time (as Astra's own
// dance does) rather than in slow motion, and a fast one is not danced at a hurried 1.6×.
// (1.1.5 made it a one-point blend over Astra's `bpm`, which followed the track exactly — but the
// engine never finishes a blend, `loop = false` or not, so the first studio dance picked was danced
// for as long as the music played.)
var BAND_TEMPO = { slow: 80, mid: 115, fast: 150 };
var bandClip = (a, band) => `as_${a.id}__${band}`;
// A dance sped up past a quarter or slowed past a fifth stops looking like itself (and a tempo
// measured a little wrong makes it worse): out of that range it plays at its own pace.
var BAND_RATE = [0.8, 1.25];
function bandRate(a, band) {
  const t = tempoOf(a), want = BAND_TEMPO[band] || 115;
  const at = [t / 2, t, t * 2].reduce((x, y) => (Math.abs(Math.log(y / want)) < Math.abs(Math.log(x / want)) ? y : x));
  const r = want / at;
  return r < BAND_RATE[0] || r > BAND_RATE[1] ? 1 : r;
}

// The dance states' switch interval: the one set on the page, but never shorter than the longest
// studio dance takes to play — `reroll_secs` cuts a dance mid-way (a one-minute dance was danced for
// twenty seconds). Her own dances play once and pick the next themselves, so they lose nothing.
function danceReroll(db, now) {
  const [lo, hi] = db.reroll || [20, 35];
  let longest = 0;
  for (const a of now.filter((x) => BANDS.some((b) => x.music?.[b]))) {
    const slowest = Math.min(...BANDS.filter((b) => a.music?.[b]).map((b) => (db.beatSync !== false ? bandRate(a, b) : 1)));
    longest = Math.max(longest, (Number(a.duration) || 0) / ((Number(a.speed) || 1) * slowest));
  }
  const need = Math.min(100, Math.ceil(longest) + 1);
  const l = Math.max(lo, need);
  return [l, Math.max(hi, l + 10)];
}
function danceVariant(st, a, band, sync) {
  return [`[[states.${st}.variants]]`, `clip = ${tomlStr(sync ? bandClip(a, band) : "as_" + a.id)}`];
}
// the band copies the dances in time with the music play
function danceClips(now, sync) {
  if (!sync) return [];
  const L = [];
  for (const band of BANDS) {
    for (const a of now.filter((x) => x.music?.[band])) {
      const speed = (Number(a.speed) || 1) * bandRate(a, band);
      L.push("[[clips]]", `name = ${tomlStr(bandClip(a, band))}   # ${String(a.title).replace(/[\r\n]/g, " ")}, ${band}`,
        `file = ${tomlStr("clips/" + (a.clipFile || a.file))}`);
      if (a.source) L.push(`source = ${tomlStr(a.source)}`);
      L.push("loop = false", `fade = ${Math.max(0, Math.min(2, Number(a.fade ?? 0.5))).toFixed(2)}`, `speed = ${speed.toFixed(3)}`, "");
    }
  }
  return L;
}

function loadDb() {
  let db;
  try {
    db = JSON.parse(import_node_fs.readFileSync(DB_PATH, "utf8"));
    db.anims = db.anims || [];
  } catch {
    db = { version: 1, anims: [], reroll: [20, 35] };
  }
  catalogMigrate(db);
  db.life = { ...LIFE_DEFAULTS, ...db.life };
  db.smoothDance = db.smoothDance !== false;
  db.beatSync = db.beatSync !== false;
  db.walk = cleanWalk(db.walk);
  db.work = cleanWork(db.work);
  db.mouse = { ...MOUSE_DEFAULTS, ...db.mouse };
  db.sleep = { ...SLEEP_DEFAULTS, ...db.sleep, ignoreGlobalInput: db.sleep?.ignoreGlobalInput === true };
  db.outfit = { ...OUTFIT_DEFAULTS, ...db.outfit, time: { ...OUTFIT_DEFAULTS.time, ...db.outfit?.time }, weather: { ...OUTFIT_DEFAULTS.weather, ...db.outfit?.weather } };
  return db;
}

// Catalog metadata never changes animation behavior, files, order or active pack.
const CATEGORIES = ["emotion","daily","pose","motion","dance","fun","misc"];
const CATALOG_SORTS = ["recent","oldest","title","format","duration","favorites"];
function guessCategory(a) {
  const t=[a.title,a.source,a.id].join(" ").toLowerCase();
  if (/dance|танец|танц|пляс/.test(t)||BANDS.some(b=>a.music?.[b]))return "dance";
  if (/hello|greet|wave|cheer|laugh|smile|cry|angry|sad|heart|shy|clap|joy|yes|nod|привет|улыб|сердц|плач|груст|злост|сме[хё]|радост|кив|хлоп/.test(t))return "emotion";
  if (/phone|smartphone|drink|consume|eat|snack|read|think|water|work|write|coffee|tea|телефон|пить|напит|перекус|чита|дума|работ|пиш|кофе|чай/.test(t))return "daily";
  if (/zombie|fun|silly|зомби|забав|гримас/.test(t))return "fun";
  if (/walk|run|jump|step|turn|twirl|spin|climb|ходь|бег|прыж|шаг|поворот|круж/.test(t))return "motion";
  if (/pose|idle|rest|relax|sleep|sit|lay|fold|stretch|yawn|поз[аы]|отдых|сон|спит|сид|л[её]жа|потяг|зева|скрест/.test(t))return "pose";
  return "misc";
}
function sanitizeCatalogView(v={}) {if(!v||typeof v!=="object")v={};return {sort:CATALOG_SORTS.includes(v.sort)?v.sort:"recent",grouped:v.grouped!==false};}
function catalogMigrate(db) {
  // Legacy mtime is best-effort; actual import timestamp for new entries.
  const dates=new Map();
  for(const a of db.anims){
    if(!Number.isFinite(a.addedAt)){
      const file=import_node_path.basename(String(a.file||""));
      if(!dates.has(file)){let t=0;try{const stat=import_node_fs.statSync(import_node_path.join(ORIG,file));t=stat.isFile()?stat.mtimeMs:0;}catch{}dates.set(file,t);}
      a.addedAt=dates.get(file);
    }
    if(!CATEGORIES.includes(a.category))a.category=guessCategory(a);
    if(typeof a.favorite!=="boolean")a.favorite=false;
  }
  db.catalogView=sanitizeCatalogView(db.catalogView);
}
function catalogMeta(p={}) {
  const db=loadDb(),a=db.anims.find(x=>x.id===p.id);if(!a)throw new Error("not found");
  if("favorite" in p)a.favorite=!!p.favorite;
  if("category" in p&&CATEGORIES.includes(p.category))a.category=p.category;
  saveDb(db);return {id:a.id,category:a.category,favorite:a.favorite,addedAt:a.addedAt};
}
function catalogView(p={}) {const db=loadDb();db.catalogView=sanitizeCatalogView({...db.catalogView,...p});saveDb(db);return db.catalogView;}
function importStarter(p={}) {
  const requested=new Set(Array.isArray(p.ids)?p.ids.filter(id=>typeof id==="string"):[]);
  if(!requested.size||[...requested].some(id=>!Object.hasOwn(STARTER_ASSETS,id)))throw new Error("unknown starter");
  const db=loadDb(),added=[],existing=[],created=[],lang=p.lang==="ru"?"ru":"en";
  import_node_fs.mkdirSync(ORIG,{recursive:true});
  try {
    for(const item of STARTER_CATALOG.filter(e=>requested.has(e.id))){
      const asset=Buffer.from(STARTER_ASSETS[item.id]);
      let duplicate=db.anims.find(a=>a.starterId===item.id);
      if(!duplicate)duplicate=db.anims.find(a=>{
        if(a.kind!=="vrma"||import_node_path.basename(String(a.file))!==a.file)return false;
        try{const f=import_node_path.join(ORIG,a.file),stat=import_node_fs.statSync(f);return stat.isFile()&&stat.size===asset.length&&createHash("sha256").update(import_node_fs.readFileSync(f)).digest("hex")===item.sha256;}catch{return false;}
      });
      if(duplicate){duplicate.starterId=item.id;existing.push(duplicate.id);continue;}
      if(createHash("sha256").update(asset).digest("hex")!==item.sha256)throw new Error("starter digest mismatch");
      const base="starter_"+item.id;let id=uniqueId(db,base),n=2;
      while(import_node_fs.existsSync(import_node_path.join(ORIG,id+".vrma"))||import_node_fs.existsSync(import_node_path.join(CLIPS,id+".vrma")))id=uniqueId(db,base+"_"+n++);
      const file=id+".vrma",orig=import_node_path.join(ORIG,file),dst=import_node_path.join(CLIPS,file);
      const anim={id,title:item[lang],file,kind:"vrma",duration:item.duration,enabled:true,speed:1,inplace:true,exprWeight:1,fingers:0,
        idle:{on:false,weight:.15},music:{slow:false,mid:false,fast:false},starterId:item.id,category:item.category,favorite:false,addedAt:Date.now()};
      import_node_fs.writeFileSync(orig,asset,{flag:"wx"});created.push(orig);
      import_node_fs.writeFileSync(dst,gltfInPlace(asset).buf,{flag:"wx"});created.push(dst);
      anim.clipFile=file;db.anims.push(anim);added.push(anim);
    }
    saveDb(db);
  }catch(e){for(const f of created)try{import_node_fs.rmSync(f,{force:true});}catch{}throw e;}
  return {added,existing};
}
function catalogState(db,characters) {
  const active=characters.list.find(c=>c.active),have=new Set(),own=new Set(),sources=new Map();
  let ownSource="",hasOwn=false;
  if(active)try{
    const c=readCharacter(active.id),base=packOf(c);
    for(const p of [...new Set([base,...c.addons])]){
      if(!p||!/^[\w.-]+$/.test(p)||p==="."||p==="..")continue;
      try{
        const text=import_node_fs.readFileSync(import_node_path.join(PACK_ROOT,"animpacks",p,"animpack.toml"),"utf8");
        const isOwn=p===base&&!isStudioAddon(p);
        if(isOwn){hasOwn=true;ownSource=p;}
        for(const m of text.matchAll(/^\s*\[states\.([\w-]+)\]\s*(?:#.*)?$/gm)){
          have.add(m[1]);if(!sources.has(m[1]))sources.set(m[1],p);
          if(isOwn)own.add(m[1]);
        }
      }catch{}
    }
  }catch{}
  const readiness=Object.fromEntries(db.anims.map(a=>{
    const state="as_"+a.id,status=!active?"no_model":!a.enabled?"disabled":skipped(a,active.id)?"excluded":have.has(state)?"declared":!active.attached?"detached":"pending";
    // Astra's native animation command resolves the current character's own
    // pack, not add-on-only states. Keep declaration diagnostics separate.
    const commandStatus=["no_model","disabled","excluded"].includes(status)?status:!active.attached?"detached":!hasOwn?"no_pack":!a.base?"needs_base":own.has(state)?"ready":"pending";
    return [a.id,{state,status,source:sources.get(state)||"",commandStatus,ownSource:own.has(state)?ownSource:""}];
  }));
  return {starters:STARTER_CATALOG.map(e=>({...e,installed:db.anims.find(a=>a.starterId===e.id)?.id||""})),prefs:db.catalogView,character:active?.name||"",readiness,license:STARTER_LICENSE,sources:MOTION_SOURCES};
}

function saveDb(db) {
  import_node_fs.mkdirSync(STUDIO, { recursive: true });
  import_node_fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}

// ── glTF / VRMA ─────────────────────────────────────────────────────────────

function readGlbJson(file) {
  const b = import_node_fs.readFileSync(file);
  if (b.readUInt32LE(0) !== 0x46546c67) throw new Error("not a GLB/VRMA file");
  const len = b.readUInt32LE(12);
  return JSON.parse(b.subarray(20, 20 + len).toString("utf8"));
}

function gltfAnimations(json) {
  return (json.animations || []).map((a, i) => {
    let dur = 0;
    for (const smp of a.samplers || []) {
      const acc = json.accessors?.[smp.input];
      if (acc?.max?.[0] > dur) dur = acc.max[0];
    }
    return { name: a.name || `animation_${i}`, duration: Math.round(dur * 100) / 100 };
  });
}

// ── FBX (binary 7.x): read, write, lock hips in place ───────────────────────

var FBX_MAGIC = Buffer.from("Kaydara FBX Binary  \0", "latin1");
var FBX_TICKS = 46186158000;

function fbxRead(b) {
  if (!b.subarray(0, 21).equals(FBX_MAGIC)) throw new Error("not a binary FBX (ASCII FBX is not supported — re-export as FBX Binary)");
  const version = b.readUInt32LE(23);
  const v64 = version >= 7500;
  const head = v64 ? 25 : 13;
  function node(pos) {
    const end = v64 ? Number(b.readBigUInt64LE(pos)) : b.readUInt32LE(pos);
    const nprops = v64 ? Number(b.readBigUInt64LE(pos + 8)) : b.readUInt32LE(pos + 4);
    const nlen = b[pos + (v64 ? 24 : 12)];
    pos += head;
    if (end === 0) return [null, pos];
    const name = b.toString("latin1", pos, pos + nlen);
    pos += nlen;
    const props = [];
    for (let i = 0; i < nprops; i++) {
      const t = String.fromCharCode(b[pos++]);
      if ("YCIFDL".includes(t)) {
        const v = t === "Y" ? b.readInt16LE(pos) : t === "C" ? b[pos] !== 0 : t === "I" ? b.readInt32LE(pos)
          : t === "F" ? b.readFloatLE(pos) : t === "D" ? b.readDoubleLE(pos) : b.readBigInt64LE(pos);
        pos += { Y: 2, C: 1, I: 4, F: 4, D: 8, L: 8 }[t];
        props.push([t, v]);
      } else if ("fdlib".includes(t)) {
        const n = b.readUInt32LE(pos), enc = b.readUInt32LE(pos + 4), clen = b.readUInt32LE(pos + 8);
        pos += 12;
        let raw = b.subarray(pos, pos + clen);
        pos += clen;
        if (enc) raw = import_node_zlib.inflateSync(raw);
        const arr = [];
        for (let k = 0; k < n; k++) {
          arr.push(t === "f" ? raw.readFloatLE(k * 4) : t === "d" ? raw.readDoubleLE(k * 8) : t === "l" ? raw.readBigInt64LE(k * 8)
            : t === "i" ? raw.readInt32LE(k * 4) : raw[k] !== 0);
        }
        props.push([t, arr]);
      } else if (t === "S" || t === "R") {
        const n = b.readUInt32LE(pos);
        pos += 4;
        props.push([t, Buffer.from(b.subarray(pos, pos + n))]);
        pos += n;
      } else {
        throw new Error(`FBX: unknown property type ${t}`);
      }
    }
    const children = [];
    while (pos < end) {
      const [child, next] = node(pos);
      pos = next;
      if (!child) break;
      children.push(child);
    }
    return [{ name, props, children }, end];
  }
  let pos = 27;
  const nodes = [];
  for (;;) {
    const [n, next] = node(pos);
    pos = next;
    if (!n) break;
    nodes.push(n);
  }
  return { v64, head, nodes, header: b.subarray(0, 27), footer: b.subarray(pos) };
}

function fbxWrite(f) {
  const out = [Buffer.from(f.header)];
  let offset = f.header.length;
  function propsBuf(props) {
    const parts = [];
    for (const [t, v] of props) {
      parts.push(Buffer.from(t, "latin1"));
      if ("YCIFDL".includes(t)) {
        const size = { Y: 2, C: 1, I: 4, F: 4, D: 8, L: 8 }[t];
        const x = Buffer.alloc(size);
        if (t === "Y") x.writeInt16LE(v); else if (t === "C") x[0] = v ? 1 : 0; else if (t === "I") x.writeInt32LE(v);
        else if (t === "F") x.writeFloatLE(v); else if (t === "D") x.writeDoubleLE(v); else x.writeBigInt64LE(BigInt(v));
        parts.push(x);
      } else if ("fdlib".includes(t)) {
        const size = { f: 4, d: 8, l: 8, i: 4, b: 1 }[t];
        const raw = Buffer.alloc(v.length * size);
        v.forEach((x, k) => {
          if (t === "f") raw.writeFloatLE(x, k * 4); else if (t === "d") raw.writeDoubleLE(x, k * 8);
          else if (t === "l") raw.writeBigInt64LE(BigInt(x), k * 8); else if (t === "i") raw.writeInt32LE(x, k * 4); else raw[k] = x ? 1 : 0;
        });
        const comp = import_node_zlib.deflateSync(raw);
        const h = Buffer.alloc(12);
        h.writeUInt32LE(v.length, 0); h.writeUInt32LE(1, 4); h.writeUInt32LE(comp.length, 8);
        parts.push(h, comp);
      } else {
        const h = Buffer.alloc(4);
        h.writeUInt32LE(v.length);
        parts.push(h, v);
      }
    }
    return Buffer.concat(parts);
  }
  function nodeBuf(n, at) {
    const name = Buffer.from(n.name, "latin1");
    const pb = propsBuf(n.props);
    const kids = [];
    let cur = at + f.head + name.length + pb.length;
    for (const c of n.children) {
      const cb = nodeBuf(c, cur);
      kids.push(cb);
      cur += cb.length;
    }
    if (n.children.length || !n.props.length) kids.push(Buffer.alloc(f.head));
    const body = Buffer.concat(kids);
    const end = at + f.head + name.length + pb.length + body.length;
    const h = Buffer.alloc(f.head);
    if (f.v64) {
      h.writeBigUInt64LE(BigInt(end), 0); h.writeBigUInt64LE(BigInt(n.props.length), 8); h.writeBigUInt64LE(BigInt(pb.length), 16); h[24] = name.length;
    } else {
      h.writeUInt32LE(end, 0); h.writeUInt32LE(n.props.length, 4); h.writeUInt32LE(pb.length, 8); h[12] = name.length;
    }
    return Buffer.concat([h, name, pb, body]);
  }
  for (const n of f.nodes) {
    const nb = nodeBuf(n, offset);
    out.push(nb);
    offset += nb.length;
  }
  out.push(Buffer.alloc(f.head), Buffer.from(f.footer));
  return Buffer.concat(out);
}

function fbxIndex(f) {
  const top = Object.fromEntries(f.nodes.map((n) => [n.name, n]));
  const objs = new Map();
  for (const o of top.Objects?.children || []) if (o.props[0]?.[0] === "L") objs.set(o.props[0][1], o);
  const conns = (top.Connections?.children || []).map((c) => c.props.map((p) => p[1]));
  const label = (o) => o.props[1][1].toString("latin1").split("\0")[0];
  return { objs, conns, label };
}

function fbxInfo(b) {
  const f = fbxRead(b);
  const { objs, label } = fbxIndex(f);
  let dur = 0;
  let hips = false;
  for (const o of objs.values()) {
    if (o.name === "Model" && /(^|:)Hips$/i.test(label(o))) hips = true;
    if (o.name === "AnimationCurve") {
      const kt = o.children.find((c) => c.name === "KeyTime");
      const last = kt?.props[0][1].at(-1);
      if (last !== undefined) dur = Math.max(dur, Number(last) / FBX_TICKS);
    }
  }
  return { duration: Math.round(dur * 100) / 100, humanoid: hips };
}

// Makes the hips' horizontal track constant (its first key): no sliding out of the window.
function fbxInPlace(b) {
  const f = fbxRead(b);
  const { objs, conns, label } = fbxIndex(f);
  const hips = new Set([...objs].filter(([, o]) => o.name === "Model" && /(^|:)Hips$/i.test(label(o))).map(([id]) => id));
  const tnodes = conns.filter((c) => c[0].toString() === "OP" && hips.has(c[2]) && c[3].toString() === "Lcl Translation").map((c) => c[1]);
  let fixed = 0;
  for (const cn of tnodes) {
    for (const c of conns) {
      if (c[0].toString() !== "OP" || c[2] !== cn || !["d|X", "d|Z"].includes(c[3].toString())) continue;
      const kv = objs.get(c[1])?.children.find((ch) => ch.name === "KeyValueFloat");
      if (kv) {
        const vals = kv.props[0][1];
        kv.props[0] = [kv.props[0][0], vals.map(() => vals[0])];
        fixed++;
      }
    }
  }
  return { buf: fixed ? fbxWrite(f) : b, fixed };
}

// Same for glTF/VRMA: the hips' translation keys keep their height but take the first key's X/Z.
// `only` limits it to one animation of a multi-animation .glb. The BIN chunk is edited in place.
function gltfInPlace(b, only) {
  const jsonLen = b.readUInt32LE(12);
  const json = JSON.parse(b.subarray(20, 20 + jsonLen).toString("utf8"));
  const binStart = 20 + jsonLen + 8;
  const hips = new Set();
  const vrma = json.extensions?.VRMC_vrm_animation;
  const hb = vrma?.humanoid?.humanBones?.hips?.node;
  // VRMA expressions encode weight as X translation, even if a custom
  // expression is named "root", "Face_root", or "hips". Never freeze them.
  const expressionNodes = new Set<number>();
  for (const map of [vrma?.expressions?.preset, vrma?.expressions?.custom])
    for (const value of Object.values(map || {}) as any[]) if (Number.isInteger(value?.node)) expressionNodes.add(value.node);
  if (Number.isInteger(hb) && !expressionNodes.has(hb)) hips.add(hb);
  (json.nodes || []).forEach((n, i) => {
    if (!expressionNodes.has(i) && /(^|[:_\s])(hips|pelvis|root)$/i.test(n.name || "")) hips.add(i); // root motion lives on one of these
  });
  const out = Buffer.from(b);
  let fixed = 0;
  for (const anim of json.animations || []) {
    if (only && anim.name !== only) continue;
    for (const ch of anim.channels || []) {
      if (expressionNodes.has(ch.target?.node) || !hips.has(ch.target?.node) || ch.target?.path !== "translation") continue;
      const acc = json.accessors?.[anim.samplers?.[ch.sampler]?.output];
      if (!acc || acc.sparse || acc.componentType !== 5126 || acc.type !== "VEC3" || acc.bufferView === undefined) continue;
      const bv = json.bufferViews[acc.bufferView];
      if ((bv.buffer || 0) !== 0) continue;
      const start = binStart + (bv.byteOffset || 0) + (acc.byteOffset || 0);
      const stride = bv.byteStride || 12;
      const x0 = out.readFloatLE(start), z0 = out.readFloatLE(start + 8);
      for (let k = 1; k < acc.count; k++) {
        out.writeFloatLE(x0, start + k * stride);
        out.writeFloatLE(z0, start + k * stride + 8);
      }
      fixed++;
    }
  }
  return { buf: out, fixed };
}

// ── Mixamo FBX → VRMA, and touching up a VRMA: a face expression, relaxed fingers ─
// Ported from DotaHelper/tools/fbx2vrma.py. A VRMA keeps each bone's rest rotation on its node,
// and the player maps a key q onto the normalized (T-pose, world-aligned) bone as P·q·S⁻¹
// (P, S — the world rest rotations of the parent and the bone itself).

var GLB_FPS = 30;
var MIXAMO_HUMAN = {
  Hips: "hips", Spine: "spine", Spine1: "chest", Spine2: "upperChest", Neck: "neck", Head: "head",
  LeftShoulder: "leftShoulder", LeftArm: "leftUpperArm", LeftForeArm: "leftLowerArm", LeftHand: "leftHand",
  RightShoulder: "rightShoulder", RightArm: "rightUpperArm", RightForeArm: "rightLowerArm", RightHand: "rightHand",
  LeftUpLeg: "leftUpperLeg", LeftLeg: "leftLowerLeg", LeftFoot: "leftFoot", LeftToeBase: "leftToes",
  RightUpLeg: "rightUpperLeg", RightLeg: "rightLowerLeg", RightFoot: "rightFoot", RightToeBase: "rightToes"
};
var FINGERS = [["Index", "Index"], ["Middle", "Middle"], ["Ring", "Ring"], ["Pinky", "Little"]];
for (const side of ["Left", "Right"]) {
  const s = side.toLowerCase();
  Object.assign(MIXAMO_HUMAN, { [`${side}HandThumb1`]: `${s}ThumbMetacarpal`, [`${side}HandThumb2`]: `${s}ThumbProximal`, [`${side}HandThumb3`]: `${s}ThumbDistal` });
  for (const [fbx, vrm] of FINGERS) {
    Object.assign(MIXAMO_HUMAN, { [`${side}Hand${fbx}1`]: `${s}${vrm}Proximal`, [`${side}Hand${fbx}2`]: `${s}${vrm}Intermediate`, [`${side}Hand${fbx}3`]: `${s}${vrm}Distal` });
  }
}
var EXPRESSIONS = ["happy", "angry", "sad", "relaxed", "surprised"];

function qmul(a, b) {
  const [ax, ay, az, aw] = a, [bx, by, bz, bw] = b;
  return [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];
}
var qinv = (q) => [-q[0], -q[1], -q[2], q[3]];

function qaxis(axis, deg) {
  const h = (deg * Math.PI) / 360, v = [0, 0, 0, Math.cos(h)];
  v[axis] = Math.sin(h);
  return v;
}

// FBX eEulerXYZ: R = Rz·Ry·Rx (X is applied first)
var qeuler = (e) => qmul(qmul(qaxis(2, e[2]), qaxis(1, e[1])), qaxis(0, e[0]));

function sampleCurve([times, values], t) {
  if (t <= times[0]) return values[0];
  if (t >= times[times.length - 1]) return values[values.length - 1];
  let lo = 0, hi = times.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t) lo = mid; else hi = mid;
  }
  return values[lo] + ((values[hi] - values[lo]) * (t - times[lo])) / (times[hi] - times[lo]);
}

function readGlb(b) {
  if (b.readUInt32LE(0) !== 0x46546c67) throw new Error("not a GLB/VRMA file");
  const jsonLen = b.readUInt32LE(12);
  const json = JSON.parse(b.subarray(20, 20 + jsonLen).toString("utf8"));
  const binAt = 20 + jsonLen;
  const bin = binAt + 8 <= b.length ? Buffer.from(b.subarray(binAt + 8, binAt + 8 + b.readUInt32LE(binAt))) : Buffer.alloc(0);
  return { json, bin };
}

function writeGlb(json, bin) {
  json.buffers = [{ byteLength: bin.length }];
  let js = Buffer.from(JSON.stringify(json));
  js = Buffer.concat([js, Buffer.alloc(-js.length % 4 & 3, 0x20)]);
  const pad = Buffer.concat([bin, Buffer.alloc(-bin.length % 4 & 3)]);
  const h = Buffer.alloc(12), jh = Buffer.alloc(8), bh = Buffer.alloc(8);
  h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + js.length + 8 + pad.length, 8);
  jh.writeUInt32LE(js.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
  bh.writeUInt32LE(pad.length, 0); bh.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([h, jh, js, bh, pad]);
}

// Appends float data as a new accessor; `parts` collects the BIN pieces.
function glbAdder(json, bin) {
  const parts = [bin];
  let size = bin.length;
  json.accessors = json.accessors || [];
  json.bufferViews = json.bufferViews || [];
  return {
    add(data, type, minmax) {
      const flat = data.flat();
      const buf = Buffer.alloc(flat.length * 4);
      flat.forEach((x, k) => buf.writeFloatLE(x, k * 4));
      json.bufferViews.push({ buffer: 0, byteOffset: size, byteLength: buf.length });
      parts.push(buf);
      size += buf.length;
      const acc = { bufferView: json.bufferViews.length - 1, componentType: 5126, count: data.length, type };
      if (minmax) Object.assign(acc, { min: [Math.min(...flat)], max: [Math.max(...flat)] });
      json.accessors.push(acc);
      return json.accessors.length - 1;
    },
    bin: () => Buffer.concat(parts)
  };
}

function readAccessor(json, bin, index) {
  const acc = json.accessors[index];
  const n = { SCALAR: 1, VEC3: 3, VEC4: 4 }[acc.type];
  if (!n || acc.componentType !== 5126 || acc.sparse || acc.bufferView === undefined) return null;
  const bv = json.bufferViews[acc.bufferView];
  const start = (bv.byteOffset || 0) + (acc.byteOffset || 0), stride = bv.byteStride || n * 4;
  const out = [];
  for (let k = 0; k < acc.count; k++) {
    const v = [];
    for (let c = 0; c < n; c++) v.push(bin.readFloatLE(start + k * stride + c * 4));
    out.push(n === 1 ? v[0] : v);
  }
  return out;
}

function fbxToVrma(b, { inplace }) {
  const f = fbxRead(b);
  const { objs, conns, label } = fbxIndex(f);
  const models = new Map([...objs].filter(([, o]) => o.name === "Model"));
  const nameOf = (id) => label(models.get(id)).split(":").pop();
  const parent = new Map();
  for (const c of conns) if (c[0].toString() === "OO" && models.has(c[1]) && models.has(c[2])) parent.set(c[1], c[2]);
  const hips = [...models.keys()].find((id) => nameOf(id) === "Hips");
  if (hips === undefined) throw new Error("FBX: no Hips bone — not a humanoid (Mixamo) animation");
  const props70 = (node) => {
    const out = {};
    for (const ch of node.children) if (ch.name === "Properties70")
      for (const p of ch.children) out[p.props[0][1].toString("latin1")] = p.props.slice(4).map((x) => Number(x[1]));
    return out;
  };
  const curves = new Map(); // model → { T|R: { X|Y|Z: [times, values] } }
  for (const c of conns) {
    const what = c[3]?.toString();
    if (c[0].toString() !== "OP" || !models.has(c[2]) || (what !== "Lcl Translation" && what !== "Lcl Rotation")) continue;
    const kind = what === "Lcl Translation" ? "T" : "R";
    for (const c2 of conns) {
      const ax = c2[3]?.toString();
      if (c2[0].toString() !== "OP" || c2[2] !== c[1] || !["d|X", "d|Y", "d|Z"].includes(ax)) continue;
      const cv = objs.get(c2[1]);
      const kt = cv?.children.find((ch) => ch.name === "KeyTime")?.props[0][1];
      const kv = cv?.children.find((ch) => ch.name === "KeyValueFloat")?.props[0][1];
      if (!kt || !kv) continue;
      const m = curves.get(c[2]) || {};
      (m[kind] = m[kind] || {})[ax.slice(-1)] = [kt.map((x) => Number(x) / FBX_TICKS), kv];
      curves.set(c[2], m);
    }
  }
  let end = 0;
  for (const m of curves.values()) for (const k of Object.values(m)) for (const [ts] of Object.values(k)) end = Math.max(end, ts[ts.length - 1]);
  const frames = Array.from({ length: Math.floor(end * GLB_FPS) + 1 }, (_, i) => i / GLB_FPS);

  const nodes = [], index = new Map(), rest = new Map();
  const walk = (id) => {
    const p = props70(models.get(id));
    const t = p["Lcl Translation"] || [0, 0, 0], r = p["Lcl Rotation"] || [0, 0, 0], pre = p.PreRotation || [0, 0, 0];
    rest.set(id, { t, r, pre });
    index.set(id, nodes.length);
    const node = { name: nameOf(id), translation: t.map((x) => x / 100), rotation: qmul(qeuler(pre), qeuler(r)) };
    nodes.push(node);
    const kids = [...models.keys()].filter((j) => parent.get(j) === id);
    if (kids.length) node.children = [];
    for (const j of kids) {
      node.children.push(nodes.length);
      walk(j);
    }
  };
  walk(hips);

  const json = { asset: motionAsset("converted"), scene: 0, scenes: [{ nodes: [0] }], nodes };
  const glb = glbAdder(json, Buffer.alloc(0));
  const time = glb.add(frames, "SCALAR", true);
  const samplers = [], channels = [];
  for (const [id, i] of index) {
    const name = nameOf(id);
    if (!MIXAMO_HUMAN[name] || !curves.has(id)) continue;
    const { t, r, pre } = rest.get(id);
    const cr = curves.get(id).R;
    if (cr) {
      const qs = frames.map((fr) => qmul(qeuler(pre), qeuler([0, 1, 2].map((a) => (cr["XYZ"[a]] ? sampleCurve(cr["XYZ"[a]], fr) : r[a])))));
      for (let k = 1; k < qs.length; k++) if (qs[k].reduce((s, x, c) => s + x * qs[k - 1][c], 0) < 0) qs[k] = qs[k].map((x) => -x); // keep the sign continuous
      samplers.push({ input: time, output: glb.add(qs, "VEC4"), interpolation: "LINEAR" });
      channels.push({ sampler: samplers.length - 1, target: { node: i, path: "rotation" } });
    }
    const ct = curves.get(id).T;
    if (ct && name === "Hips") {
      const ts = frames.map((fr) => {
        const v = [0, 1, 2].map((a) => (ct["XYZ"[a]] ? sampleCurve(ct["XYZ"[a]], fr) : t[a]));
        if (inplace) [v[0], v[2]] = [t[0], t[2]];
        return v.map((x) => x / 100);
      });
      samplers.push({ input: time, output: glb.add(ts, "VEC3"), interpolation: "LINEAR" });
      channels.push({ sampler: samplers.length - 1, target: { node: i, path: "translation" } });
    }
  }
  const human = {};
  for (const [id, i] of index) if (MIXAMO_HUMAN[nameOf(id)]) human[MIXAMO_HUMAN[nameOf(id)]] = { node: i };
  json.extensionsUsed = ["VRMC_vrm_animation"];
  json.extensions = { VRMC_vrm_animation: { specVersion: "1.0", humanoid: { humanBones: human } } };
  json.animations = [{ name: "anim", samplers, channels }];
  return writeGlb(json, glb.bin());
}

// ── editing a VRMA: mirror, bone offsets, relaxed fingers, face keys, trim ──
// The clip is taken apart into tracks, edited in the normalized (T-pose, world-aligned) space where
// "raise the arm" means the same on every rig, and written back as a fresh GLB. Keys are in the
// clip's own time before the trim, so moving the trim never moves a key.
//
// edit: { mirror, trim: [start, end], bones: { <humanBone>: [[t, x°, y°, z°], …] },
//         face: { <expression>: [[t, weight], …] } }
// expr / exprWeight: a single expression that fades in over 0.3 s and out by the end (when no face keys);
// fingers: degrees each finger joint bends towards the palm, on top of what the clip does.

var mirrorBone = (name) => (name.startsWith("left") ? "right" + name.slice(4) : name.startsWith("right") ? "left" + name.slice(5) : name);

function qnorm(q) {
  const l = Math.hypot(...q) || 1;
  return q.map((x) => x / l);
}

function qrotate(q, v) {
  const r = qmul(qmul(q, [v[0], v[1], v[2], 0]), qinv(q));
  return [r[0], r[1], r[2]];
}

function sampleTrack(tr, t) {
  const { times, vals } = tr;
  if (t <= times[0]) return vals[0];
  const n = times.length - 1;
  if (t >= times[n]) return vals[n];
  let lo = 0, hi = n;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t) lo = mid; else hi = mid;
  }
  const f = (t - times[lo]) / (times[hi] - times[lo]), a = vals[lo], b = vals[hi];
  if (typeof a === "number") return a + (b - a) * f;
  if (a.length === 4) {
    const s = a.reduce((acc, x, c) => acc + x * b[c], 0) < 0 ? -1 : 1; // the short way round
    return qnorm(a.map((x, c) => x + (s * b[c] - x) * f));
  }
  return a.map((x, c) => x + (b[c] - x) * f);
}

// [[t, ...values]] keys → the value at t, linear between keys, held past the ends
function sampleKeys(keys, t) {
  const k = [...keys].sort((x, y) => x[0] - y[0]);
  return sampleTrack({ times: k.map((x) => x[0]), vals: k.map((x) => (x.length === 2 ? x[1] : x.slice(1))) }, t);
}

function decodeVrma(b) {
  const { json, bin } = readGlb(b);
  const ext = json.extensions?.VRMC_vrm_animation;
  const anim = json.animations?.[0];
  if (!ext || !anim) throw new Error("not a VRM animation (no VRMC_vrm_animation)");
  const parentOf = new Map();
  json.nodes.forEach((n, i) => (n.children || []).forEach((c) => parentOf.set(c, i)));
  const memo = new Map();
  const world = (i) => {
    if (i === undefined) return [0, 0, 0, 1];
    if (!memo.has(i)) memo.set(i, qmul(world(parentOf.get(i)), json.nodes[i].rotation || [0, 0, 0, 1]));
    return memo.get(i);
  };
  const exprNode = new Map(); // node → [kind, name]
  for (const kind of ["preset", "custom"]) for (const [name, v] of Object.entries(ext.expressions?.[kind] || {})) exprNode.set(v.node, [kind, name]);
  const rot = new Map(), pos = new Map(), expr = new Map();
  let end = 0;
  for (const ch of anim.channels) {
    const smp = anim.samplers[ch.sampler];
    const node = ch.target?.node, path = ch.target?.path;
    if (node === undefined || !smp) continue;
    const times = readAccessor(json, bin, smp.input);
    let vals = readAccessor(json, bin, smp.output);
    if (!times || !vals) continue;
    if (smp.interpolation === "CUBICSPLINE") vals = vals.filter((_, k) => k % 3 === 1); // the values, not the tangents
    end = Math.max(end, times[times.length - 1]);
    if (exprNode.has(node) && path === "translation") expr.set(exprNode.get(node)[1], { kind: exprNode.get(node)[0], times, vals: vals.map((x) => x[0]) });
    else if (path === "rotation") rot.set(node, { times, vals });
    else if (path === "translation") pos.set(node, { times, vals });
  }
  return { json, ext, human: ext.humanoid?.humanBones || {}, parentOf, world, rot, pos, expr, end };
}

// what the editor needs to know about a clip
function vrmaInfo(b) {
  const v = decodeVrma(b);
  return { duration: Math.round(v.end * 1000) / 1000, bones: Object.keys(v.human), expressions: [...v.expr.keys()] };
}

// aliases: expression → the name the worn model keeps it under when that is not the standard one
// (VRM 0.x models often carry "Surprised" as a custom expression); the track is written under both.
function vrmaEdit(b, { expr, exprWeight = 1, fingers = 0, mirror, trim, bones, face, rise, aliases = {} } = {}) {
  const hasBones = bones && Object.values(bones).some((k) => k?.length);
  const hasFace = face && Object.values(face).some((k) => k?.length);
  const hasTrim = Array.isArray(trim) && trim.length === 2;
  const hasRise = Array.isArray(rise) && rise.length > 0;
  if (!expr && !fingers && !mirror && !hasBones && !hasFace && !hasTrim && !hasRise) return b;
  const v = decodeVrma(b);
  const { json, human, world, parentOf, end } = v;
  let { rot, pos, expr: exprs } = v;
  // strictly ascending, ending exactly at the end: the engine drops a channel with two keys at one time
  const frames = [];
  for (let i = 0; i / GLB_FPS < end - 1e-4; i++) frames.push(i / GLB_FPS);
  frames.push(end);
  if (frames.length < 2) frames.unshift(0);
  const nodeOf = (bone) => human[bone]?.node;
  const P = (node) => world(parentOf.get(node));
  const S = (node) => world(node);
  const humanNodes = new Set(Object.values(human).map((h) => h.node));
  // a bone without a track holds its rest pose
  const trackOf = (node) => rot.get(node) || { times: frames, vals: frames.map(() => json.nodes[node].rotation || [0, 0, 0, 1]) };

  if (mirror) {
    // n = P·q·S⁻¹ is the bone's normalized rotation; across the body's middle plane it becomes (x, −y, −z, w)
    const out = new Map();
    for (const [bone, { node }] of Object.entries(human)) {
      const src = rot.get(node), dst = nodeOf(mirrorBone(bone));
      if (!src || dst === undefined) continue;
      out.set(dst, {
        times: src.times,
        vals: src.vals.map((q) => {
          const n = qmul(qmul(P(node), q), qinv(S(node)));
          return qnorm(qmul(qmul(qinv(P(dst)), [n[0], -n[1], -n[2], n[3]]), S(dst)));
        })
      });
    }
    for (const [node, tr] of rot) if (!humanNodes.has(node)) out.set(node, tr);
    rot = out;
    const hips = nodeOf("hips");
    if (pos.has(hips)) {
      const Ph = P(hips), tr = pos.get(hips);
      pos.set(hips, { times: tr.times, vals: tr.vals.map((t) => { const w = qrotate(Ph, t); return qrotate(qinv(Ph), [-w[0], w[1], w[2]]); }) });
    }
  }

  // a rotation d(t) in the bone's normalized frame, on top of the clip: q' = q·S⁻¹·d·S
  const addOffset = (bone, dAt) => {
    const node = nodeOf(bone);
    if (node === undefined) return;
    const tr = trackOf(node), Sn = S(node), Si = qinv(Sn);
    rot.set(node, { times: tr.times, vals: tr.vals.map((q, k) => qnorm(qmul(q, qmul(qmul(Si, dAt(tr.times[k])), Sn)))) });
  };
  if (fingers) {
    for (const side of ["left", "right"]) {
      FINGERS.forEach(([, finger], fi) => {
        ["Proximal", "Intermediate", "Distal"].forEach((joint, ji) => {
          // a softer bend at the tip, a little more towards the little finger — a hand at rest
          const deg = fingers * [1, 1.1, 0.75][ji] * [0.85, 1, 1.08, 1.18][fi];
          // normalized T-pose: the left fingers point +X, the right −X; the palm faces down
          const d = qaxis(2, side === "left" ? -deg : deg);
          addOffset(`${side}${finger}${joint}`, () => d);
        });
      });
    }
  }
  if (hasBones) for (const [bone, keys] of Object.entries(bones)) if (keys?.length) addOffset(bone, (t) => qeuler(sampleKeys(keys, t)));
  // rise: [[t, metres]] added to the hips' height — down past her soles, the window's bottom edge
  // hides her (as Astra's own jump out of the window does)
  if (hasRise) {
    const hips = nodeOf("hips");
    if (hips !== undefined) {
      const Ph = P(hips);
      const tr = pos.get(hips) || { times: frames, vals: frames.map(() => json.nodes[hips].translation || [0, 0, 0]) };
      pos.set(hips, { times: frames, vals: frames.map((t) => {
        const v = sampleTrack(tr, t), up = qrotate(qinv(Ph), [0, sampleKeys(rise, t), 0]);
        return [v[0] + up[0], v[1] + up[1], v[2] + up[2]];
      }) });
    }
  }

  if (hasFace) {
    for (const [name, keys] of Object.entries(face)) {
      if (!keys?.length) continue;
      const k = [...keys].sort((x, y) => x[0] - y[0]);
      exprs.set(name, { kind: EXPRESSIONS.includes(name) ? "preset" : "custom", times: k.map((x) => Math.max(0, x[0])), vals: k.map((x) => Math.max(0, Math.min(1, x[1]))) });
    }
  } else if (expr && EXPRESSIONS.includes(expr)) {
    const ramp = 0.3;
    exprs.set(expr, { kind: "preset", times: frames, vals: frames.map((t) => exprWeight * Math.max(0, Math.min(1, t / ramp, (end - t) / ramp))) });
  }

  if (hasTrim) {
    const s = Math.max(0, Math.min(trim[0], trim[1])), e = Math.min(end, Math.max(trim[0], trim[1]));
    if (e - s > 0.05) {
      const cut = (tr) => {
        const ts = [s, ...tr.times.filter((t) => t > s && t < e), e];
        return { ...tr, times: ts.map((t) => t - s), vals: ts.map((t) => sampleTrack(tr, t)) };
      };
      rot = new Map([...rot].map(([n, tr]) => [n, cut(tr)]));
      pos = new Map([...pos].map(([n, tr]) => [n, cut(tr)]));
      exprs = new Map([...exprs].map(([n, tr]) => [n, cut(tr)]));
    }
  }

  // write it back: the same skeleton, one fresh animation
  const nodes = json.nodes.map((n) => ({ ...n }));
  const exprMap = { preset: {}, custom: {} };
  for (const [name, tr] of exprs) {
    let ni = nodes.findIndex((n) => n.name === "expr_" + name);
    if (ni < 0) {
      ni = nodes.length;
      nodes.push({ name: "expr_" + name });
    }
    exprMap[tr.kind][name] = { node: ni };
    if (aliases[name] && aliases[name] !== name) exprMap.custom[aliases[name]] = { node: ni };
    tr.node = ni;
  }
  const scene = json.scenes?.[json.scene || 0]?.nodes || [];
  const roots = [...new Set([...scene, ...[...exprs.values()].map((tr) => tr.node)])];
  const asset=motionAsset("edited",creditsFromFile(json));const sceneSources=motionMetadata(json).sceneSources;if(sceneSources?.length)asset.extras.animStudio.sceneSources=sceneSources;
  const out = { asset, scene: 0, scenes: [{ nodes: roots }], nodes };
  const glb = glbAdder(out, Buffer.alloc(0));
  const samplers = [], channels = [];
  const inputs = new Map();
  const input = (times) => {
    const key = times.join(",");
    if (!inputs.has(key)) inputs.set(key, glb.add(times, "SCALAR", true));
    return inputs.get(key);
  };
  const push = (node, path, tr, type, map = (x) => x) => {
    // keys must go strictly forward in time (the engine skips the whole channel otherwise)
    const keep = tr.times.map((t, k) => k === 0 || t > tr.times[k - 1] + 1e-6);
    tr = { times: tr.times.filter((_, k) => keep[k]), vals: tr.vals.filter((_, k) => keep[k]) };
    if (tr.times.length < 1) return;
    samplers.push({ input: input(tr.times), output: glb.add(tr.vals.map(map), type), interpolation: "LINEAR" });
    channels.push({ sampler: samplers.length - 1, target: { node, path } });
  };
  for (const [node, tr] of rot) push(node, "rotation", tr, "VEC4");
  for (const [node, tr] of pos) push(node, "translation", tr, "VEC3");
  for (const tr of exprs.values()) push(tr.node, "translation", tr, "VEC3", (w) => [w, 0, 0]);
  const ext = { ...v.ext };
  delete ext.lookAt; // its node and track are not carried over
  const used = Object.fromEntries(Object.entries(exprMap).filter(([, m]) => Object.keys(m).length));
  if (Object.keys(used).length) ext.expressions = used; else delete ext.expressions;
  out.extensionsUsed = ["VRMC_vrm_animation"];
  out.extensions = { VRMC_vrm_animation: ext };
  out.animations = [{ name: json.animations[0].name || "anim", samplers, channels }];
  return writeGlb(out, glb.bin());
}

// ── inspecting a file the user picked ───────────────────────────────────────

function inspectFile(path) {
  const ext = import_node_path.extname(path).toLowerCase();
  if (!import_node_fs.existsSync(path)) throw new Error(`file not found: ${path}`);
  if (!EXTS.includes(ext)) throw new Error("unsupported");
  if (ext === ".anim" || ext === ".unitypackage") {
    const animations = unityAnims(path).map(({ name, anim }) => {
      const moved = movedBones(anim);
      return { name, duration: Math.round(anim.length * 100) / 100, pose: anim.length < 0.05, hands: ![...moved].some((b) => !/(Thumb|Index|Middle|Ring|Little)/.test(b)) };
    });
    if (!animations.length) throw new Error("noanims");
    return { kind: "unity", animations, humanoid: true };
  }
  if (ext === ".fbx") {
    const info = fbxInfo(import_node_fs.readFileSync(path));
    return { kind: "fbx", animations: [{ name: import_node_path.basename(path, ext), duration: info.duration }], humanoid: info.humanoid };
  }
  const json = readGlbJson(path);
  const vrma = !!json.extensions?.VRMC_vrm_animation;
  const anims = gltfAnimations(json);
  if (!anims.length) throw new Error("noanims");
  // some exporters leave out the times' `max`: then the keys themselves say how long it is
  if (vrma) {
    let duration = anims[0].duration;
    if (!duration) {
      try {
        duration = vrmaInfo(import_node_fs.readFileSync(path)).duration;
      } catch {}
    }
    return { kind: "vrma", animations: [{ name: import_node_path.basename(path, ext), duration }], humanoid: true };
  }
  return { kind: "glb", animations: anims, humanoid: true };
}

// The humanoid animations of a Unity file: one .anim, or every .anim in a .unitypackage (by file
// name; a repeated name gets a number). Ones that are not Humanoid (generic, blend shapes) are left out.
function unityAnims(path) {
  const buf = import_node_fs.readFileSync(path);
  const texts = import_node_path.extname(path).toLowerCase() === ".anim" ? [{ path, text: buf.toString("utf8") }] : unitypackageAnims(buf);
  const out = [], seen = new Map();
  for (const t of texts) {
    let anim;
    try {
      anim = parseAnim(t.text);
    } catch {
      continue;
    }
    const base = import_node_path.basename(t.path).replace(/\.anim$/i, "");
    const n = (seen.get(base) || 0) + 1;
    seen.set(base, n);
    out.push({ name: n > 1 ? `${base} (${n})` : base, anim });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

function uniqueId(db, base) {
  let id = slug(base);
  let n = 2;
  while (db.anims.some((a) => a.id === id)) id = `${slug(base)}_${n++}`;
  return id;
}

// A face expression, relaxed fingers or an editor edit need a VRMA: a Mixamo FBX is converted for them.
var hasEdit = (e) => !!e && !!(e.mirror || Array.isArray(e.trim) || Object.values(e.bones || {}).some((k) => k?.length)
  || Object.values(e.face || {}).some((k) => k?.length));
var touchedUp = (anim) => anim.kind !== "glb" && !!(EXPRESSIONS.includes(anim.expr) || anim.fingers > 0 || hasEdit(anim.edit));
var editOf = (anim) => ({ expr: anim.expr, exprWeight: anim.exprWeight ?? 1, fingers: anim.fingers || 0, ...anim.edit, aliases: modelAliases() });

// What the worn model calls each standard expression. VRM 1.0 names them as VRMA does; VRM 0.x has
// joy / sorrow / fun / angry presets and no "surprised" one, so a model adds that as a custom group
// ("Surprised"). An expression the model has no preset for is matched by its name.
var EXPRESSION_NAMES = { happy: /^(happy|joy|smile)/i, sad: /^(sad|sorrow)/i, relaxed: /^(relax|fun)/i, angry: /^angry/i, surprised: /^surpris/i };
var VRM0_PRESETS = { joy: "happy", sorrow: "sad", fun: "relaxed", angry: "angry", surprised: "surprised" };
var aliasMemo = { key: "", value: {} };

function modelAliases() {
  try {
    const { file } = editorModel();
    const key = `${file}:${import_node_fs.statSync(file).mtimeMs}`;
    if (aliasMemo.key === key) return aliasMemo.value;
    // only the JSON chunk is needed, not the 20–75 MB of meshes
    const fd = import_node_fs.openSync(file, "r");
    let json;
    try {
      const head = Buffer.alloc(20);
      import_node_fs.readSync(fd, head, 0, 20, 0);
      const len = head.readUInt32LE(12);
      const buf = Buffer.alloc(len);
      import_node_fs.readSync(fd, buf, 0, len, 20);
      json = JSON.parse(buf.toString("utf8"));
    } finally {
      import_node_fs.closeSync(fd);
    }
    const presets = new Set(), custom = [];
    const v1 = json.extensions?.VRMC_vrm?.expressions;
    if (v1) {
      for (const n of Object.keys(v1.preset || {})) presets.add(n);
      custom.push(...Object.keys(v1.custom || {}));
    }
    for (const g of json.extensions?.VRM?.blendShapeMaster?.blendShapeGroups || []) {
      const p = VRM0_PRESETS[g.presetName];
      if (p) presets.add(p);
      else if (g.name) custom.push(g.name);
    }
    const value = {};
    for (const [name, re] of Object.entries(EXPRESSION_NAMES)) {
      if (presets.has(name)) continue;
      const hit = custom.find((c) => re.test(c));
      if (hit) value[name] = hit;
    }
    aliasMemo = { key, value };
    return value;
  } catch {
    return {};
  }
}

// The clip before any edit, as a VRMA: an FBX converted, locked in place when asked.
function rawVrma(anim) {
  const buf = import_node_fs.readFileSync(import_node_path.join(ORIG, anim.file));
  if (anim.kind === "fbx") return fbxToVrma(buf, { inplace: anim.inplace });
  if (anim.kind === "vrma") return anim.inplace ? gltfInPlace(buf).buf : buf;
  throw new Error("only FBX and VRMA animations can be edited");
}

// The file the pack plays: the original, or — "in place" on — a copy with the hips locked.
// Several animations can share one .glb, so a locked one gets a copy of its own.
function clipFileOf(anim) {
  if (anim.kind === "fbx" && touchedUp(anim)) return `${anim.id}.vrma`;
  return anim.kind === "glb" && anim.inplace ? `${anim.id}.glb` : anim.file;
}

function writeClipFile(anim, srcFile) {
  import_node_fs.mkdirSync(ORIG, { recursive: true });
  const orig = import_node_path.join(ORIG, anim.file);
  if (srcFile) import_node_fs.copyFileSync(srcFile, orig);
  const dst = import_node_path.join(CLIPS, clipFileOf(anim));
  let buf;
  if (touchedUp(anim)) buf = vrmaEdit(rawVrma(anim), editOf(anim));
  else {
    buf = import_node_fs.readFileSync(orig);
    if (anim.inplace) buf = (anim.kind === "fbx" ? fbxInPlace(buf) : gltfInPlace(buf, anim.kind === "glb" ? anim.source : undefined)).buf;
  }
  import_node_fs.writeFileSync(dst, buf);
  anim.clipFile = clipFileOf(anim);
}

function cleanTimes(times) {
  const t = PERIODS.filter((p) => Array.isArray(times) && times.includes(p));
  return t.length && t.length < PERIODS.length ? t : undefined;
}

function importFile({ path, picks, inplace, title, times, expr, fingers }) {
  const info = inspectFile(path);
  if (info.kind === "unity") {
    const dir = import_node_fs.mkdtempSync(import_node_path.join(import_node_os.tmpdir(), "anim-studio-unity-"));
    const added = [];
    try {
      for (const { name, anim } of unityAnims(path)) {
        if (picks && !picks.includes(name)) continue;
        const file = import_node_path.join(dir, `${slug(name) || "pose"}.vrma`);
        import_node_fs.writeFileSync(file, animToVrma(anim, { glbAdder, writeGlb }));
        added.push(...importFile({ path: file, inplace, title: name, times, expr, fingers }).added);
      }
    } finally {
      import_node_fs.rmSync(dir, { recursive: true, force: true });
    }
    return { added, humanoid: true };
  }
  const db = loadDb();
  const ext = import_node_path.extname(path).toLowerCase();
  const fileBase = uniqueId(db, import_node_path.basename(path));
  const file = `${fileBase}${ext}`;
  const chosen = info.kind === "glb" ? info.animations.filter((a) => !picks || picks.includes(a.name)) : info.animations;
  const added = [];
  chosen.forEach((a, i) => {
    const id = uniqueId(db, info.kind === "glb" ? `${fileBase}_${a.name}` : fileBase);
    const anim = {
      id, title: (info.kind === "glb" ? a.name : title || a.name), file, kind: info.kind,
      source: info.kind === "glb" ? a.name : undefined, duration: a.duration,
      inplace: inplace !== false, enabled: true, speed: 1, times: cleanTimes(times),
      expr: EXPRESSIONS.includes(expr) ? expr : undefined, exprWeight: 1, fingers: Math.max(0, Math.min(60, Number(fingers) || 0)),
      idle: { on: false, weight: 0.15 }, music: { slow: false, mid: false, fast: false }, addedAt: Date.now(), favorite: false
    };
    anim.category = guessCategory(anim);
    writeClipFile(anim, i === 0 ? path : undefined);
    db.anims.push(anim);
    added.push(anim);
  });
  saveDb(db);
  return { added, humanoid: info.humanoid };
}

// ── generating the add-on pack ──────────────────────────────────────────────

// previewId: that animation replaces `greet` — what she plays the moment the avatar starts — so
// "Show" = write the pack with it, restart the avatar, and write the normal pack back right after it
// loaded (the engine reads the pack once on start, so the next start greets as usual).
// period: the part of the day the pack is for — "when bored" and "to music" only take the animations
// ticked for it. Every enabled one keeps its clip and its own state either way.
// quietGreet: a clip of the character's own idle to play instead of her greeting, for a restart
// she should not visibly react to (a new part of the day).
function buildToml(db, previewId, period = currentPeriod(), quietGreet = "", ownPack = !!basePackFile(), packId = PACK_ID) {
  const L = [
    "# Generated by the Anim Studio plugin from studio.json — edit animations in Astra → Anim Studio,",
    "# changes made here by hand are overwritten.",
    `# time of day: ${period}`,
    "[animpack]", 'kind = "vrm"', `name = ${tomlStr(packId === PACK_ID ? "Anim Studio" : `Anim Studio (${packId.slice(PACK_ID.length + 1)})`)}`,
    `uid = "local:${packId}"`, ""
  ];
  const sync = db.beatSync !== false;
  const on = db.anims.filter((a) => a.enabled || a.id === previewId);
  const now = on.filter((a) => atTime(a, period));
  for (const a of on) {
    L.push("[[clips]]", `name = ${tomlStr("as_" + a.id)}   # ${String(a.title).replace(/[\r\n]/g, " ")}`,
      `file = ${tomlStr("clips/" + (a.clipFile || a.file))}`);
    if (a.source) L.push(`source = ${tomlStr(a.source)}`);
    L.push("loop = false", `fade = ${Math.max(0, Math.min(2, Number(a.fade ?? 0.5))).toFixed(2)}`);
    if (a.speed && a.speed !== 1) L.push(`speed = ${Number(a.speed).toFixed(2)}`);
    L.push("");
  }
  L.push(...danceClips(now, sync));
  // idle and drag are always declared (as empty extensions when nothing is added): the engine checks
  // an add-on on its own too, and every state's `→ idle` / `→ drag` edge must name a state it knows.
  const idle = now.filter((a) => a.idle?.on);
  L.push("[states.idle]", 'merge = "extend"');
  for (const a of idle) L.push("[[states.idle.variants]]", `clip = ${tomlStr("as_" + a.id)}`, `weight = ${Math.max(0.005, Number(a.idle.weight) || 0.15).toFixed(3)}`);
  L.push("", "[states.drag]", 'merge = "extend"', "");
  const [lo, hi] = danceReroll(db, now);
  if (db.smoothDance !== false && !ownPack) L.push(...smoothDanceAddon(now, [lo, hi], sync));
  else for (const band of BANDS) {
    const list = now.filter((a) => a.music?.[band]);
    if (!list.length) continue;
    L.push(`[states.dance_${band}]`, 'merge = "extend"', 'pick = "random"', `reroll_secs = [${lo}, ${hi}]`);
    for (const a of list) L.push(...danceVariant(`dance_${band}`, a, band, sync));
    L.push("");
  }
  if (previewId || quietGreet) {
    L.push("[states.greet]", 'merge = "replace"', `clip = ${tomlStr(previewId ? "as_" + previewId : quietGreet)}`, "loop = false",
      "[[states.greet.transitions]]", 'on = "clip_finished"', 'to = "idle"',
      "[[states.greet.transitions]]", 'on = "dragged"', 'to = "drag"', "");
  }
  // an animation put in her own pack has its state there
  for (const a of on.filter((x) => !x.base)) {
    const st = "as_" + a.id;
    L.push(`[states.${st}]`, `clip = ${tomlStr(st)}`, "loop = false",
      `[[states.${st}.transitions]]`, 'on = "clip_finished"', 'to = "idle"',
      `[[states.${st}.transitions]]`, 'on = "dragged"', 'to = "drag"', "");
  }
  return L.join("\n");
}

function writePack(db, previewId, quietGreet) {
  const migrated=migratePeekClip(db);
  if (measureTempos(db)||migrated) saveDb(db);
  import_node_fs.mkdirSync(CLIPS, { recursive: true });
  import_node_fs.writeFileSync(import_node_path.join(STUDIO, "animpack.toml"), buildToml(db, previewId, undefined, quietGreet));
  syncCharAddons(db, previewId, quietGreet);
  writeBaseFx(db, previewId);
}

// ── for whom: an animation can be left out for some characters ──
// The add-on is one pack, the same for every character that wears it. A character some animations are
// left out for wears an add-on of its own, `anim-studio-<character>`, written from the same studio
// without them; its clips are hard links to the studio's (a copy where links cannot be made), so it
// costs no room.
var isStudioAddon = (a) => a === PACK_ID || a.startsWith(PACK_ID + "-");
var skipped = (a, charId) => Array.isArray(a.skip) && a.skip.includes(charId);
var addonFor = (db, charId) => (db.anims.some((a) => skipped(a, charId)) ? `${PACK_ID}-${charId}` : PACK_ID);

// a file linked in at `dst` (replacing what is there), or copied when it cannot be
function linkFile(src, dst) {
  import_node_fs.rmSync(dst, { force: true });
  try {
    import_node_fs.linkSync(src, dst);
  } catch {
    import_node_fs.copyFileSync(src, dst);
  }
}

// The studio's pack chosen in Astra as a character's whole animation set (Settings → Characters → ⋯)
// leaves her with the studio's animations alone: no sitting on a window's edge, no stroking. It is an
// add-on, so she gets her set back — the one named before, else the built-in — and wears it on top.
function unwearStudioPack(id) {
  const c = readCharacter(id);
  if (!isStudioAddon(c.animpack)) return false;
  let before = "";
  try {
    before = /^\s*animpack\s*=\s*"([^"]*)"/m.exec(import_node_fs.readFileSync(c.file + ".before-anim-studio", "utf8"))?.[1] || "";
  } catch {}
  if (isStudioAddon(before)) before = "";
  if (!import_node_fs.existsSync(c.file + ".before-anim-studio")) import_node_fs.copyFileSync(c.file, c.file + ".before-anim-studio");
  const text = before ? c.text.replace(/^(\s*animpack\s*=\s*)"[^"]*"/m, `$1${tomlStr(before)}`) : c.text.replace(/^\s*animpack\s*=.*\r?\n?/m, "");
  import_node_fs.writeFileSync(c.file, text);
  setAttached(id, true);
  return true;
}

function syncCharAddons(db, previewId, quietGreet) {
  for (const c of listCharacters().list) {
    if (unwearStudioPack(c.id)) c.attached = true;
    if (!c.attached) continue;
    const want = addonFor(db, c.id);
    if (want !== PACK_ID) {
      const dir = import_node_path.join(PACK_ROOT, "animpacks", want), clips = import_node_path.join(dir, "clips");
      const fdb = { ...db, anims: db.anims.filter((a) => !skipped(a, c.id) || a.id === previewId) };
      const text = buildToml(fdb, previewId, undefined, quietGreet, undefined, want);
      import_node_fs.mkdirSync(clips, { recursive: true });
      const used = new Set([...text.matchAll(/^file = "clips\/([^"]+)"/gm)].map((m) => m[1]));
      for (const n of used) {
        try {
          linkFile(import_node_path.join(CLIPS, n), import_node_path.join(clips, n));
        } catch {}
      }
      for (const n of import_node_fs.readdirSync(clips)) if (!used.has(n)) import_node_fs.rmSync(import_node_path.join(clips, n), { force: true, recursive: true });
      import_node_fs.writeFileSync(import_node_path.join(dir, "animpack.toml"), text);
    }
    if (!readCharacter(c.id).addons.includes(want)) setAttached(c.id, true, want);
  }
}

// ── all the animations of one character for another ──
// The source character's own pack is copied for the target, file by file as hard links: her states,
// clips, faces and icons, props. The target gets a pack of her own (`<target>-anims`) unless her
// pack is hers alone already; that one is moved aside into the studio's `backups/` first. The
// studio's block in it is rewritten for her at the next Apply.
function copyTree(src, dst) {
  import_node_fs.mkdirSync(dst, { recursive: true });
  for (const e of import_node_fs.readdirSync(src, { withFileTypes: true })) {
    const s = import_node_path.join(src, e.name), d = import_node_path.join(dst, e.name);
    if (e.isDirectory()) copyTree(s, d);
    else if (!e.name.endsWith(".before-anim-studio")) linkFile(s, d);
  }
}

function copyAnimsFrom(targetId, sourceId) {
  const src = readCharacter(sourceId), dst = readCharacter(targetId);
  if (!src.animpack || src.animpack.includes(":")) throw new Error("the source character wears a built-in pack");
  const srcDir = import_node_path.join(PACK_ROOT, "animpacks", src.animpack);
  if (!import_node_fs.existsSync(import_node_path.join(srcDir, "animpack.toml"))) throw new Error("the source pack is missing");
  const chars = listCharacters().list;
  const own = dst.animpack && !dst.animpack.includes(":") && dst.animpack !== src.animpack
    && !chars.some((c) => c.id !== targetId && c.animpack === dst.animpack);
  const packId = own ? dst.animpack : `${targetId}-anims`;
  const dstDir = import_node_path.join(PACK_ROOT, "animpacks", packId);
  if (import_node_fs.existsSync(dstDir)) {
    const backups = import_node_path.join(STUDIO, "backups");
    import_node_fs.mkdirSync(backups, { recursive: true });
    import_node_fs.renameSync(dstDir, import_node_path.join(backups, `${packId}-${new Date().toISOString().replace(/[:.]/g, "-")}`));
  }
  copyTree(srcDir, dstDir);
  const toml = import_node_path.join(dstDir, "animpack.toml");
  const text = import_node_fs.readFileSync(toml, "utf8")
    .replace(/^(\s*uid\s*=\s*)"[^"]*"/m, `$1"local:${packId}"`)
    .replace(/^(\s*name\s*=\s*)"[^"]*"/m, `$1${tomlStr(`${dst.name} (${src.name})`)}`);
  import_node_fs.rmSync(toml, { force: true }); // her own file now, not a link to the source's
  import_node_fs.writeFileSync(toml, text);
  if (dst.animpack !== packId) {
    const ctext = readCharacter(targetId).text;
    if (!import_node_fs.existsSync(dst.file + ".before-anim-studio")) import_node_fs.copyFileSync(dst.file, dst.file + ".before-anim-studio");
    import_node_fs.writeFileSync(dst.file, /^\s*animpack\s*=.*$/m.test(ctext)
      ? ctext.replace(/^(\s*animpack\s*=\s*)"[^"]*"/m, `$1"${packId}"`)
      : ctext.replace(/^\[character\]\s*$/m, `[character]\nanimpack = "${packId}"`));
  }
  setAttached(targetId, true);
  return { pack: packId };
}

// ── smooth dances ───────────────────────────────────────────────────────────
// A dance state with `start`/`end` (an intro and an outro, like the built-in dance_in / dance_out)
// replays them between two dances. Native BPM blends may be the only usable dance variant,
// particularly in Astra 0.2.9. Never remove them or native entry/exit clips. Smooth only bands
// with an active Studio dance, and always undo markers from older versions before applying.
var SMOOTH_MARK = "# anim-studio smooth: ";
var SMOOTH_ADD = "   # anim-studio smooth";

function smoothDanceText(text, on, reroll = [20, 35], activeBands = []) {
  // undo first: the pack as it was, then smooth it again if asked
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/).filter((l) => !l.endsWith(SMOOTH_ADD)).map((l) => (l.startsWith(SMOOTH_MARK) ? l.slice(SMOOTH_MARK.length) : l));
  if (!on) return lines.join(eol);
  for (const band of BANDS.filter((b) => activeBands.includes(b))) {
    const name = `dance_${band}`;
    const at = lines.findIndex((l) => l.trim() === `[states.${name}]`);
    if (at < 0) continue;
    let end = lines.findIndex((l, i) => i > at && /^\s*\[/.test(l) && !l.trim().startsWith(`[[states.${name}.`));
    if (end < 0) end = lines.length;
    const isTable = (l) => /^\s*\[/.test(l);
    let hasFade = false;
    for (let i = at + 1; i < end; i++) {
      const l = lines[i];
      if (isTable(l)) break; // the state's own keys end at its first sub-table
      // her own interval gives way to the studio's, which lets the longest dance finish
      if (/^\s*reroll_secs\s*=/.test(l)) lines[i] = SMOOTH_MARK + l;
      if (/^\s*fade\s*=/.test(l)) hasFade = true;
    }
    const add = [];
    add.push(`reroll_secs = [${reroll[0]}, ${reroll[1]}]${SMOOTH_ADD}`);
    if (!hasFade) add.push(`fade = 0.9${SMOOTH_ADD}`);
    lines.splice(at + 1, 0, ...add);
  }
  return lines.join(eol);
}

// A built-in pack: extend only the bands that have studio dances. Native variants and edges
// (including BPM transitions to bands with no Studio dance) belong to the base pack.
function smoothDanceAddon(now, reroll, sync) {
  const L = [];
  const bands = BANDS.filter((b) => now.some((a) => a.music?.[b]));
  for (const band of bands) {
    const st = `dance_${band}`;
    L.push(`[states.${st}]`, 'merge = "extend"', 'pick = "random"', `reroll_secs = [${reroll[0]}, ${reroll[1]}]`, "fade = 0.9");
    for (const a of now.filter((x) => x.music?.[band])) L.push(...danceVariant(st, a, band, sync));
    L.push("");
  }
  return L;
}

// ── a face and an icon over her head while an animation plays ───────────────
// The engine shows neither from a clip: a face comes from a pack effect's `face`, an icon from its
// particles. An effect shows while the body is in one of its `pet_states`, and the engine only
// reaches it through the effect `[interactions.none]` plays (the "hub"). And an add-on may not carry
// effects at all ("those come from the base pack only"), so the studio keeps a block of its own in
// the worn character's OWN pack — between two marker lines, rewritten each time — and adds its
// effects to that pack's hub. A state, not a clip, is what gates them: she has the face and the
// icon when the animation plays as itself (its state `as_<id>`), not as one of the random idle moves
// or dances.
var FX_ICONS = {
  hearts: { prop: "builtin:nayu-anims/heart.png", emit: { offset: [0, 0.02, 0.1], radius: 0.08, arc: [30, 150], depth: 0.05, rate: [3, 4], burst: 3, max: 16, life: [1.2, 1.8], speed: [0.05, 0.1], rise: 0.12, drag: 1, size: [0.045, 0.065], pop: 0.2, fade: 0.45, tilt: [-20, 20], sway: 12, sway_hz: 1.4 } },
  sparkle: { prop: "sparkle", emit: { axes: "view", shape: "box", offset: [0, 0.08, 0.05], area: [0.42, 0.3], depth: 0.08, rate: [5, 7], burst: 4, max: 14, life: [0.5, 0.9], speed: [0, 0], rise: 0.03, size: [0.05, 0.08], pop: 0.25, fade: 0.25, tilt: [0, 0] } },
  sweat: { prop: "sweat", emit: { axes: "view", shape: "box", offset: [0.1, 0.08, 0.12], area: [0.01, 0.01], depth: 0, rate: [0.7, 0.9], burst: 1, max: 2, life: [1.6, 2], speed: [0, 0], rise: -0.03, size: [0.06, 0.07], pop: 0.15, fade: 0.4, tilt: [-10, -10] } },
  zzz: { prop: "zzz", emit: { axes: "view", shape: "box", offset: [0.1, 0.12, 0.12], area: [0.02, 0.02], depth: 0, rate: [1.2, 1.5], burst: 1, max: 5, life: [1.8, 2.2], speed: [0, 0], rise: 0.1, wind: [0.04, 0.06], size: [0.06, 0.09], pop: 0.2, fade: 0.5, tilt: [-15, 15], sway: 8, sway_hz: 0.8 } },
  question: { prop: "question", emit: { axes: "view", shape: "box", offset: [0, 0.22, 0.1], area: [0.16, 0.03], depth: 0, rate: [0.9, 1.2], burst: 1, max: 3, life: [1.5, 2], speed: [0, 0], rise: 0.03, size: [0.08, 0.1], pop: 0.3, fade: 0.4, tilt: [-15, 15], sway: 10, sway_hz: 1 } },
  tears: { prop: "builtin:nayu-anims/rain_drop.png", emit: { axes: "view", shape: "box", offset: [0, 0, 0.13], area: [0.07, 0.005], depth: 0, rate: [2.5, 3.5], max: 8, life: [0.6, 0.8], speed: [0, 0], rise: 0, fall: [0.25, 0.4], size: [0.035, 0.045], pop: 0, appear: 0.1, fade: 0.2, tilt: [0, 0] } },
  notes: { prop: "note", emit: { offset: [0, 0.06, 0.02], radius: 0.2, arc: [10, 170], depth: 0.05, rate: [1.5, 2.2], burst: 2, max: 8, life: [1.6, 2.2], speed: [0.02, 0.05], rise: 0.1, drag: 1, size: [0.06, 0.08], pop: 0.2, fade: 0.5, tilt: [-25, 25], sway: 15, sway_hz: 1.2 } },
  anger: { prop: "anger", emit: { axes: "view", shape: "box", offset: [0.11, 0.14, 0.14], area: [0.03, 0.03], depth: 0, rate: [1.6, 2], burst: 1, max: 2, life: [0.55, 0.7], speed: [0, 0], rise: 0, size: [0.1, 0.12], pop: 0.35, fade: 0.2, tilt: [-10, 10] } }
};
// counts are integers in the engine's schema, every other number a float (a TOML `1` is not a float)
var FX_INTS = new Set(["burst", "max"]);
var fnum = (x) => { const t = String(Math.round(Number(x) * 1000) / 1000); return t.includes(".") ? t : t + ".0"; };
var tomlVal = (v, k = "") => (typeof v === "string" ? tomlStr(v) : FX_INTS.has(k) ? String(Math.round(v))
  : Array.isArray(v) ? `[${v.map(fnum).join(", ")}]` : fnum(v));
var fxPropName = (p) => "as_fx_" + (p.startsWith("builtin:") ? p.replace(/^.*\/(\w+)\.png$/, "$1") : p);
// Built-in pictures Astra stopped carrying (sparkle.png left in 0.2.8), drawn by the studio instead: a
// pack that still names one keeps the row but shows nothing.
var RETIRED_BUILTINS = { "builtin:nayu-anims/sparkle.png": "sparkle" };
var unretire = (text) => text.replace(/^(\s*file\s*=\s*")(builtin:[^"]+)"/gm, (m, head, f) => (RETIRED_BUILTINS[f] ? `${head}${FX_DIR}/${RETIRED_BUILTINS[f]}.png"` : m));

// The face an effect can hold: one preset for the whole animation — the strongest of the editor's
// face keys when it has them (they are written into the VRMA too, which the engine does not show),
// else the expression picked in the list.
function fxFace(a) {
  let best = null;
  for (const [preset, keys] of Object.entries(a.edit?.face || {})) {
    if (!EXPRESSIONS.includes(preset)) continue;
    for (const [, w] of keys || []) if (!best || w > best.weight) best = { preset, weight: w };
  }
  if (best) return best.weight > 0 ? { preset: best.preset, weight: Math.min(1, best.weight) } : null;
  return EXPRESSIONS.includes(a.expr) ? { preset: a.expr, weight: Math.max(0.1, Math.min(1, Number(a.exprWeight) || 1)) } : null;
}

// the own pack a character plays from — null when it is built in or missing
function basePackFile(charId = activeCharacter()) {
  try {
    const c = readCharacter(charId);
    if (!c.animpack || c.animpack.includes(":")) return null;
    const f = import_node_path.join(PACK_ROOT, "animpacks", c.animpack, "animpack.toml");
    return import_node_fs.existsSync(f) ? f : null;
  } catch {
    return null;
  }
}

// ── a character's own pack ──────────────────────────────────────────────────
// A character on a built-in pack (compiled into Astra) cannot take animations into it, and a copy of
// the character still names that pack. It gets one of its own the way Astra's forks are made: the
// built-in pack's text, read from the avatar engine, every clip named by reference
// (builtin:<pack>/<clip> — the same bytes play), saved as a pack on disk beside the others.

// the pack a character plays: "" for none named, which for a VRM body is the built-in 3D one
const packOf = (c) => c.animpack || (c.kind === "vrm" ? "builtin:nayu-anims" : "");

// whether the worn character can be given its own pack (it is on disk and plays a built-in one)
function canMakeOwnPack(charId = activeCharacter()) {
  try {
    const c = readCharacter(charId);
    return c.kind === "vrm" && packOf(c).startsWith("builtin:");
  } catch {
    return false;
  }
}

// Astra's avatar engine, where the built-in packs live: next to Astra's own program (this plugin's
// parent), else where Astra installs itself
function engineFile() {
  const dirs = [];
  try {
    const exe = import_node_child_process.execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
      `(Get-CimInstance Win32_Process -Filter "ProcessId=${process.ppid}").ExecutablePath`],
      { encoding: "utf8", windowsHide: true, timeout: 20000 }).trim();
    if (exe) dirs.push(import_node_path.dirname(exe));
  } catch {}
  dirs.push(import_node_path.join(process.env.LOCALAPPDATA || "", "Programs", "Astra"));
  for (const d of dirs) {
    const f = import_node_path.join(d, "astra-avatar-engine.exe");
    if (import_node_fs.existsSync(f)) return f;
  }
  throw new Error("Не нашёл программу аватара Astra (astra-avatar-engine.exe)");
}

// Every built-in pack's text is stored in the engine as is, and opens with "# The built-in …". Up to
// Astra 0.2.7 its id and name came right before it; from 0.2.8 they need not, and then the pack is
// the one built-in 3D (vrm) pack there is.
function builtinPackText(pack, bin = import_node_fs.readFileSync(engineFile())) {
  const id = Buffer.from(pack), marker = Buffer.from("# The built-in ");
  const isText = (b) => b === 9 || b === 10 || b === 13 || (b >= 32 && b !== 127);
  const vrmPack = (text) => /^\[animpack\]/m.test(text) && /^\[\[clips\]\]/m.test(text) && /^kind\s*=\s*"vrm"/m.test(text);
  const textAt = (start) => {
    let end = start;
    while (end < bin.length && isText(bin[end])) end++;
    const next = bin.indexOf(marker, start + 1);
    if (next > 0 && next < end) end = next;
    let text = bin.subarray(start, end).toString("utf8");
    // the next pack's id and name run on after this one's last line
    const nl = text.lastIndexOf("\n");
    if (nl > 0 && !/[=#\]]/.test(text.slice(nl + 1))) text = text.slice(0, nl + 1);
    return text;
  };
  for (let from = 0; ; ) {
    const at = bin.indexOf(id, from);
    if (at < 0) break;
    from = at + 1;
    const start = bin.indexOf(marker, at);
    if (start < 0 || start - at > 200) continue;
    const text = textAt(start);
    if (vrmPack(text)) return text;
  }
  const found = [];
  for (let at = bin.indexOf(marker); at >= 0; at = bin.indexOf(marker, at + 1)) {
    const text = textAt(at);
    if (vrmPack(text)) found.push(text);
  }
  if (pack === "builtin:nayu-anims" && found.length === 1) return found[0];
  throw new Error("Не нашёл встроенный набор в Astra — возможно, у тебя другая версия Astra");
}

function makeOwnPack(charId = activeCharacter()) {
  const c = readCharacter(charId);
  const pack = packOf(c);
  if (c.kind !== "vrm" || !pack.startsWith("builtin:")) throw new Error("У этого персонажа уже свой набор анимаций");
  const base = builtinPackText(pack);
  const stem = (charId.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || "character") + "-anims";
  let id = stem;
  for (let n = 2; import_node_fs.existsSync(import_node_path.join(PACK_ROOT, "animpacks", id)); n++) id = `${stem}-${n}`;
  const text = `# ${c.name}: its own copy of Astra's built-in pack "${pack}", made by Anim Studio. Every clip is\n`
    + `# taken from the built-in pack by reference (${pack}/<clip>), so it plays exactly the same; the studio's\n`
    + `# animations can be added to it.\n\n`
    + unretire(base.replace(/^(\s*file\s*=\s*")clips\//gm, `$1${pack}/`))
      .replace(/^(\[animpack\][\s\S]*?^name\s*=\s*)"[^"]*"/m, `$1${tomlStr(c.name + " (Anim Studio)")}\nuid = ${tomlStr("local:" + id)}`);
  const dir = import_node_path.join(PACK_ROOT, "animpacks", id);
  import_node_fs.mkdirSync(dir, { recursive: true });
  import_node_fs.writeFileSync(import_node_path.join(dir, "animpack.toml"), text);
  // the character plays it from now on; its file as it was is kept beside it
  const backup = c.file + ".before-own-pack";
  if (!import_node_fs.existsSync(backup)) import_node_fs.writeFileSync(backup, c.text);
  const next = /^\s*animpack\s*=/m.test(c.text)
    ? c.text.replace(/^(\s*animpack\s*=\s*)"[^"]*"/m, `$1${tomlStr(id)}`)
    : c.text.replace(/^(\s*kind\s*=\s*"[^"]*"[^\n]*\n)/m, `$1animpack = ${tomlStr(id)}\n`);
  import_node_fs.writeFileSync(c.file, next);
  return { id, name: c.name };
}

var FX_BEGIN = "# ── Anim Studio: faces and icons (written by the plugin, rewritten on every Apply) ──";
var FX_END = "# ── end of Anim Studio ──";
var FX_DIR = "clips/anim-studio-fx";

// The default interaction plays an effect, not a body clip. Existing native
// interaction transitions and the effect they name must remain intact. If a
// local pack has no effect hub, create an inert studio-owned hub; never replace
// a native effect clip (that would disable its petting/hearts behaviour).
const AUTO_HUB = "as_studio_hub";
const AUTO_HUB_MARK = "# anim-studio-owned interaction hub";
function tableRegion(text, name) {
  const heads=[...text.matchAll(new RegExp(`^[ \\t]*\\[${reEscape(name)}\\][ \\t]*(?:#[^\\r\\n]*)?$`,"gm"))];
  if(heads.length>1)throw new Error(`Duplicate ${name} table; original pack not changed`);
  if(!heads.length)return null;
  const head=heads[0],from=head.index+head[0].length;
  const next=text.slice(from).search(/^[ \t]*\[\[?[\w"'_-]/m);
  return {from,until:next<0?text.length:from+next};
}
function interactionRoot(text) {
  const region=tableRegion(text,"interactions");
  return region?characterValue(text.slice(region.from,region.until),"default")||"none":"none";
}
function rootEffect(text) {
  const name=interactionRoot(text);
  const region=tableRegion(text,`interactions.${name}`);
  if(!region)return "";
  return characterValue(text.slice(region.from,region.until),"clip");
}
function fxHub(text = "") {
  if (!text) {
    try { const f=basePackFile(); text=f?import_node_fs.readFileSync(f,"utf8"):""; } catch { text=""; }
  }
  if(!text)return "";
  try{return rootEffect(text);}catch{return "";}
}
function isVrmPack(text) {
  const r=tableRegion(text,"animpack");
  return !!r&&characterValue(text.slice(r.from,r.until),"kind")==="vrm";
}
// Return graph plan without mutating anything. A missing native effect cannot
// safely be invented; only absent roots and the studio's old/manual root are
// eligible for synthesis. The actual pack is written after files are staged.
function prepareFxHub(text, want) {
  let t=text;
  const nl=t.includes("\r\n")?"\r\n":"\n";
  const root=interactionRoot(t),tableName=`interactions.${root}`,region=tableRegion(t,tableName);
  const clip=rootEffect(t);
  if(clip&&effectRegion(t,clip))return {text:t,hub:clip,rows:[]};
  if(clip&&clip!==AUTO_HUB&&clip!=="as_hub")return {text:t,hub:"",rows:[],reason:`Missing native interaction effect: ${clip}`};
  if((!want&&!clip)||!isVrmPack(t))return {text:t,hub:"",rows:[]};
  if(!region&&root!=="none")return {text:t,hub:"",rows:[],reason:`Missing default interaction: ${root}`};
  const hub=clip||AUTO_HUB,rows=[];
  if(effectRegion(t,hub))throw new Error("Effect hub collision; original pack not changed");
  if(region&&!clip){
    const part=t.slice(region.from,region.until),empty=/^[ \t]*clip[ \t]*=[ \t]*(?:""|'')[ \t]*(?:#[^\r\n]*)?$/m.exec(part);
    if(!empty&&/^[ \t]*clip[ \t]*=/m.test(part))return {text:t,hub:"",rows:[],reason:"Unrecognised interaction clip"};
    // Reversible edit in the existing root only. Preserve all other fields,
    // and all separate petting/drag/action interaction tables byte for byte.
    if(empty){const line=empty[0].replace(/(?:""|'')/,tomlStr(hub));t=t.slice(0,region.from)+part.replace(empty[0],line)+t.slice(region.until);}
    else{const boundary=part.startsWith("\r\n")?2:part.startsWith("\n")?1:0;const at=region.from+boundary;t=t.slice(0,at)+(boundary?"":nl)+`clip = ${tomlStr(hub)} ${AUTO_HUB_MARK}`+nl+t.slice(at);}
  } else if(!region){
    if(!tableRegion(t,"interactions"))rows.push("[interactions]",`default = ${tomlStr(root)}`,"");
    rows.push(`[${tableName}]`,`clip = ${tomlStr(hub)}`,"");
  }
  rows.push("[[props]]",`name = ${tomlStr(hub+"_prop")}`,`file = ${tomlStr(`${FX_DIR}/zzz.png`)}`,"",`[effects.${hub}]`,'kind = "emit"',`prop = ${tomlStr(hub+"_prop")}`,"");
  return {text:t,hub,rows};
}
function fxCanUse(text) {
  try{return !!prepareFxHub(text,true).hub;}catch{return false;}
}

// the rows that give each animation its face and icon
function fxToml(anims, previewId = "") {
  const withFx = anims.filter((a) => FX_ICONS[a.fx] || fxFace(a));
  if (!withFx.length) return [];
  const L = [];
  // Astra's effect instances can conflict when they point to the same prop.
  // Each animation receives a distinct prop node; PNG bytes may be shared.
  for (const a of withFx) {
    const fx = FX_ICONS[a.fx];
    const name = `as_fx_${a.id}`;
    const p=fx ? fx.prop : FX_ICONS.hearts.prop;
    const prop=`as_studio_prop_${a.id}`;
    L.push("[[props]]",`name = ${tomlStr(prop)}`,`file = ${tomlStr(p.startsWith("builtin:") ? p : `${FX_DIR}/${p}.png`)}`,"");
    // with no `emit` table nothing is thrown: the face alone
    // shown instead of the greeting (▶, a reaction, the time of day), it plays in `greet`
    const states = [`as_${a.id}`, ...(a.id === previewId ? ["greet"] : [])];
    L.push(`[effects.${name}]`, 'kind = "emit"', `prop = ${tomlStr(prop)}`,
      `pet_states = [${states.map(tomlStr).join(", ")}]`, "fade_in = 0.3", "fade_out = 0.6");
    if (fx) {
      L.push(`[effects.${name}.emit]`, 'bone = "head"');
      for (const [k, v] of Object.entries(fx.emit)) L.push(`${k} = ${tomlVal(v, k)}`);
    }
    const face = fxFace(a);
    if (face) L.push(`[effects.${name}.face]`, `preset = ${tomlStr(face.preset)}`, `weight = ${tomlVal(face.weight)}`);
    L.push("");
  }
  return L;
}

var reEscape = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
var BASE_DIR = "clips/anim-studio";

// "В набор персонажа": the animation as a clip and a state of her OWN pack, so Astra lists it (Model →
// Animations) and its triggers and commands cue it live — they only know the states of that pack.
// The clip is named `asb_<id>` (the add-on keeps `as_<id>` for its idle and dance variants); the
// state is the same `as_<id>` the add-on would have declared, so nothing that names it changes.
function baseToml(anims, text) {
  const L = [];
  const has = (st) => new RegExp(`^\\[states\\.${st}\\]`, "m").test(text);
  for (const a of anims.filter((x) => x.base)) {
    L.push("[[clips]]", `name = ${tomlStr("asb_" + a.id)}   # ${String(a.title).replace(/[\r\n]/g, " ")}`,
      `file = ${tomlStr(`${BASE_DIR}/${a.clipFile || a.file}`)}`);
    if (a.source) L.push(`source = ${tomlStr(a.source)}`);
    L.push("loop = false", `fade = ${Math.max(0, Math.min(2, Number(a.fade ?? 0.5))).toFixed(2)}`);
    if (a.speed && a.speed !== 1) L.push(`speed = ${Number(a.speed).toFixed(2)}`);
    const st = "as_" + a.id;
    L.push("", `[states.${st}]`, `clip = ${tomlStr("asb_" + a.id)}`, "loop = false");
    if (has("idle")) L.push(`[[states.${st}.transitions]]`, 'on = "clip_finished"', 'to = "idle"');
    if (has("drag")) L.push(`[[states.${st}.transitions]]`, 'on = "dragged"', 'to = "drag"');
    L.push("");
  }
  return L;
}

// A base pack's text with the studio's part as it should be: the old block cut out, "as_fx_…" names
// dropped from the hub's `with`, then today's put back. Faces and icons need the hub; animations put
// in the pack do not. "" when the pack can take nothing.
function withBaseFx(text, anims, previewId = "", walkMade = {}, workKinds = [], sleepOn = false, workAnimations = {}) {
  let t = text;
  const b = t.indexOf(FX_BEGIN), end = t.indexOf(FX_END);
  const previousOwned = b>=0&&end>b ? declaredNames(t.slice(b,end),"effects") : [];
  if ((b<0)!==(end<0) || b>=0 && (end<b || t.indexOf(FX_BEGIN,b+FX_BEGIN.length)>=0 || t.indexOf(FX_END,end+FX_END.length)>=0))
    throw new Error("Anim Studio effect block is incomplete; original pack not changed");
  if (b >= 0) {
    t = t.slice(0, b).replace(/\n+$/, "\n") + t.slice(end + FX_END.length).replace(/^\n+/, "");
  }
  const fxRows=fxToml(anims,previewId);
  const want=fxRows.length>0 || !!sleepOn || !!workKinds.length;
  // Clean an old studio-owned clip only when there is no feature requesting it;
  // never remove a user's own explicitly set clip or a native interaction.
  if(!want)t=t.replace(new RegExp(`^[ \\t]*clip[ \\t]*=[ \\t]*"${AUTO_HUB}"[ \\t]*${reEscape(AUTO_HUB_MARK)}[ \\t]*\\r?\\n?`,"m"),"");
  const plan=prepareFxHub(t,want);
  t=plan.text;
  const hub=plan.hub;
  // Work and sleep rows do not depend on whether the native pack already had
  // an idle effect or a Zzz prop. Their generated states are in the BASE pack.
  const imported=baseToml(anims,t);
  const job=workToml(workKinds,`${t}\n${imported.join("\n")}`,workAnimations,!!hub);
  const nap=sleepOn ? sleepToml(t,job.rows.length>0,!!hub,sleepStateFor(anims)) : {names:[], rows:[]};
  const natives=anims.filter(a=>FX_ICONS[a.fx]||fxFace(a)).map(a=>`as_fx_${a.id}`);
  if(!hub&&fxRows.length&&plan.reason)throw new Error(plan.reason+"; original pack not changed");
  const names=[...natives,...job.names,...nap.names];
  // Legacy orphaned Studio links may remain after a user deleted an older block.
  // A defined native effect (even one using an as_* name) is never removed.
  const ownedRefs=(effect)=>{
    const region=effectRegion(t,effect);
    const dangling=region?(readWithArray(t.slice(region.from,region.until))?.names||[]).filter(n=>/^(as_fx_|as_work_|as_sleep_)|^as_headphones$/.test(n)&&!effectRegion(t,n)):[];
    return [...new Set([...previousOwned,...dangling])];
  };

  let generated=plan.rows.join("\n");
  if(hub){
    if(generated)generated=withNames(generated,hub,[],names);
    else t=withNames(t,hub,[],names,ownedRefs(hub));
    const wh=workHub(t);
    if(wh&&wh!==hub)t=withNames(t,wh,[],job.names,ownedRefs(wh));
  }
  if(!hub&&b<0&&!anims.some(a=>a.base)&&!walkMade.walks?.length&&!walkMade.peek&&!nap.rows.length&&!job.rows.length)return "";
  const rows=[...imported,...walkToml(walkMade,t+"\n"+imported.join("\n"),anims),...job.rows,...nap.rows,...(hub?fxRows:[])];
  if(generated)rows.unshift(generated);
  // A user may have hand-edited an older generated effect outside its marker.
  // Reject duplicate tables, rather than making the whole VRM pack invalid.
  const seenEffects=new Set();for(const m of rows.join("\n").matchAll(/^\[effects\.([\w-]+)\][ \t]*$/gm)){const n=m[1];if(seenEffects.has(n)||effectRegion(t,n))throw new Error(`Effect already defined outside studio block: ${n}`);seenEffects.add(n);}
  if(hub)for(const n of names)if(!seenEffects.has(n))throw new Error(`Missing studio effect definition: ${n}`);
  for(const kind of ["states","clips","props"]){
    const namesInNative=new Set(declaredNames(t,kind)),seen=new Set();
    for(const n of declaredNames(rows.join("\n"),kind)){
      if(seen.has(n)||namesInNative.has(n))throw new Error(`Duplicate generated ${kind} name: ${n}; original pack not changed`);
      seen.add(n);
    }
  }
  if(rows.length)t=`${t.replace(/\n+$/,"\n")}\n${FX_BEGIN}\n${rows.join("\n")}\n${FX_END}\n`;
  return t;
}

// The packs the studio once wrote (its block in them, or the copy it keeps beside them) still name a
// picture Astra no longer carries when they were written before it left, and the engine complains
// about every one of them, worn or not. Point them at the studio's own drawing. Others' packs stay
// as they are.
function repairRetired(root = PACK_ROOT) {
  const fixed = [];
  const dir = import_node_path.join(root, "animpacks");
  let ids = [];
  try {
    ids = import_node_fs.readdirSync(dir);
  } catch {
    return fixed;
  }
  for (const id of ids) {
    const f = import_node_path.join(dir, id, "animpack.toml");
    try {
      const text = import_node_fs.readFileSync(f, "utf8");
      if (!Object.keys(RETIRED_BUILTINS).some((b) => text.includes(b))) continue;
      if (!text.includes(FX_BEGIN) && !import_node_fs.existsSync(`${f}.before-anim-studio`) && !/made by Anim Studio/.test(text)) continue;
      const next = unretire(text);
      if (next === text) continue;
      const fx = import_node_path.join(dir, id, ...FX_DIR.split("/"));
      import_node_fs.mkdirSync(fx, { recursive: true });
      for (const n of new Set(Object.values(RETIRED_BUILTINS))) {
        const png = import_node_path.join(fx, `${n}.png`);
        if (!import_node_fs.existsSync(png)) import_node_fs.writeFileSync(png, Buffer.from(FX_SPRITES[n], "base64"));
      }
      const backup = `${f}.before-anim-studio`;
      if (!import_node_fs.existsSync(backup)) import_node_fs.copyFileSync(f, backup);
      replacePackAtomic(f,next,text,false);
      fixed.push(id);
    } catch {} // a pack that cannot be read or written is left as it was
  }
  return fixed;
}

// Replacing a pack is atomic within the same folder. Keep both the original
// first backup and last known previous text, and don't overwrite concurrent manual edits.
function replacePackAtomic(file, next, expected, latest=true) {
  if (import_node_fs.readFileSync(file,"utf8")!==expected)throw new Error("Pack changed while preparing update; retry Apply");
  const backup=file+".before-anim-studio";
  if(!import_node_fs.existsSync(backup))import_node_fs.copyFileSync(file,backup,import_node_fs.constants.COPYFILE_EXCL);
  const temp=file+".anim-studio-"+globalThis.crypto.randomUUID()+".tmp";
  try {
    import_node_fs.writeFileSync(temp,next,{flag:"wx"});
    if(import_node_fs.readFileSync(file,"utf8")!==expected)throw new Error("Pack changed while preparing update; retry Apply");
    if(latest)import_node_fs.copyFileSync(file,file+".before-anim-studio-latest");
    import_node_fs.renameSync(temp,file);
  }finally{import_node_fs.rmSync(temp,{force:true});}
}
const fxWriteIssues=new Map();
function fxDiagnostic(db) {
  const f=basePackFile();if(!f)return {status:"no_pack",native:0,declared:0,requested:0,missing:[],issue:""};
  try {
    const text=import_node_fs.readFileSync(f,"utf8"),hub=fxHub(text),region=effectRegion(text,hub);
    if(!hub||!region)return {status:fxCanUse(text)?"pending":"no_hub",native:0,declared:0,requested:0,missing:[],issue:fxWriteIssues.get(f)||""};
    const withs=readWithArray(text.slice(region.from,region.until))?.names||[];
    const native=withs.filter(n=>!n.startsWith("as_fx_")&&!n.startsWith("as_work_")&&!n.startsWith("as_sleep_")&&n!=="as_headphones");
    const want=db.anims.filter(a=>a.enabled&&FX_ICONS[a.fx]&&!skipped(a,activeCharacter())).map(a=>"as_fx_"+a.id);
    const missing=want.filter(n=>!withs.includes(n)||!effectRegion(text,n));
    const issue=fxWriteIssues.get(f)||"";
    return {status:issue?"blocked":missing.length?"pending":"declared",native:native.length,declared:want.length-missing.length,requested:want.length,missing,issue};
  }catch(e){return {status:"blocked",native:0,declared:0,requested:0,missing:[],issue:String(e.message||e)};}
}

// Write the block into the own pack of every character wearing the studio (a pack two of them share
// gets it once), with the files it names: icons, and the clips of the animations put in it. The
// first time a pack is touched, a copy of it is kept beside it.
function writeBaseFx(db, previewId) {
  const anims = db.anims.filter((a) => a.enabled || a.id === previewId);
  let walkMade = {}, workKinds = [];
  try {
    walkMade = writeWalkClips(db);
  } catch {} // a walk that cannot be made is left out, the rest is written
  try {
    workKinds = writeWorkProps(db);
  } catch {}
  // pack file → the characters wearing it (an animation goes in unless all of them are skipped)
  const files = new Map();
  for (const c of listCharacters().list) {
    if (!c.attached) continue;
    const f = basePackFile(c.id);
    if (f) files.set(f, [...(files.get(f) || []), c.id]);
  }
  for (const [f, who] of files) {
    try {
      const text = import_node_fs.readFileSync(f, "utf8");
      const mine = anims.filter((a) => !who.every((id) => skipped(a, id)));
      const active = mine.filter((a) => a.enabled && atTime(a, currentPeriod()));
      const activeBands = BANDS.filter((band) => active.some((a) => a.music?.[band]));
      const walkForPack=walkMade.peek&&walkMade.peekSource&&!mine.some(a=>a.id===walkMade.peekSource)?{...walkMade,peek:0}:walkMade;
      const next = unretire(smoothDanceText(withBaseFx(text, mine, previewId, walkForPack, workKinds, db.sleep.on,db.work.animations) || text, db.smoothDance !== false,
        danceReroll(db, active), activeBands));
      const root = import_node_path.dirname(f);
      // her clips first, so the pack never names a file that is not there yet
      const clipDir = import_node_path.join(root, ...BASE_DIR.split("/"));
      const want = new Set([...next.matchAll(new RegExp(`^file = "${reEscape(BASE_DIR)}/([^"]+)"`, "gm"))].map((m) => m[1]));
      if (want.size) import_node_fs.mkdirSync(clipDir, { recursive: true });
      for (const n of want) {
        const src = import_node_path.join(CLIPS, n), dst = import_node_path.join(clipDir, n);
        const s = import_node_fs.statSync(src);
        const d = import_node_fs.existsSync(dst) ? import_node_fs.statSync(dst) : null;
        if (!d || d.size !== s.size || d.mtimeMs < s.mtimeMs) import_node_fs.copyFileSync(src, dst);
      }
      // Repair missing studio sprite files even when the TOML was already
      // up-to-date (e.g. folders were moved or restored from an old backup).
      const dir = import_node_path.join(root, ...FX_DIR.split("/"));
      const used = [...next.matchAll(new RegExp(`^file = "${reEscape(FX_DIR)}/(\\w+)\\.png"`, "gm"))].map((m) => m[1]);
      if (used.length) import_node_fs.mkdirSync(dir, { recursive: true });
      for (const n of used) {
        const png = import_node_path.join(dir, `${n}.png`);
        if (!import_node_fs.existsSync(png)) {
          if(!FX_SPRITES[n])throw new Error(`Unknown studio sprite: ${n}`);
          import_node_fs.writeFileSync(png, Buffer.from(FX_SPRITES[n], "base64"));
        }
      }
      if (next !== text) replacePackAtomic(f,next,text);
      fxWriteIssues.delete(f);
      // clips of animations no longer in the pack go (only from the studio's own folder)
      if (import_node_fs.existsSync(clipDir)) {
        for (const n of import_node_fs.readdirSync(clipDir)) if (!want.has(n)) import_node_fs.rmSync(import_node_path.join(clipDir, n), { force: true });
      }
    } catch (e) {
      fxWriteIssues.set(f,String(e.message||e));
      // the pack stays as it was: these are not worth breaking her own pack for
    }
  }
}

// The first clip of the idle of the pack the worn character plays — "" when it is built in or unreadable.
function ownIdleClip() {
  try {
    const c = readCharacter(activeCharacter());
    if (!c.animpack || c.animpack.includes(":")) return "";
    const t = import_node_fs.readFileSync(import_node_path.join(PACK_ROOT, "animpacks", c.animpack, "animpack.toml"), "utf8");
    const at = t.search(/^\[states\.idle\]/m);
    if (at < 0) return "";
    const rest = t.slice(at + 1);
    const end = rest.search(/^\[(?!\[?states\.idle[.\]])/m);
    return /^\s*clip\s*=\s*"([^"]+)"/m.exec(end < 0 ? rest : rest.slice(0, end))?.[1] || "";
  } catch {
    return "";
  }
}

// the part of the day the pack on disk was written for ("" — none yet, or written before 1.1)
function packPeriod() {
  try {
    return /^# time of day: (\w+)/m.exec(import_node_fs.readFileSync(import_node_path.join(STUDIO, "animpack.toml"), "utf8"))?.[1] || "";
  } catch {
    return "";
  }
}

// Does moving from one part of the day to another change what she plays when bored / to music?
function timeMatters(db, from, to) {
  return db.anims.some((a) => a.enabled && (a.idle?.on || BANDS.some((b) => a.music?.[b])) && (from ? atTime(a, from) !== atTime(a, to) : !!cleanTimes(a.times)));
}

// first use: nobody wears the studio yet — attach it to the character worn now
function ensureAttached(db) {
  const chars = listCharacters();
  if ((db.anims.length || db.sleep?.on) && !chars.list.some((c) => c.attached) && chars.list.some((c) => c.active)) setAttached(chars.active, true);
}

// ── characters ──────────────────────────────────────────────────────────────

// TOML basic strings can contain escaped backslashes; literal strings are also valid.
function characterValue(text, key) {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = new RegExp(String.raw`^\s*${escaped}\s*=\s*("(?:[^"\\]|\\.)*"|'[^']*')`, "m").exec(text);
  if (!m) return "";
  if (m[1][0] === "'") return m[1].slice(1, -1);
  try { return JSON.parse(m[1]); } catch { return m[1].slice(1, -1); }
}

function activeCharacter() {
  try {
    const t = import_node_fs.readFileSync(import_node_path.join(PACK_ROOT, "companion.toml"), "utf8");
    return characterValue(t, "character");
  } catch {
    return "";
  }
}

function readCharacter(id) {
  const file = import_node_path.join(PACK_ROOT, "characters", id, "character.toml");
  const text = import_node_fs.readFileSync(file, "utf8");
  const get = (k) => characterValue(text, k);
  const addonsLine = /^\s*addons\s*=\s*\[([^\]]*)\]/m.exec(text);
  const addons = addonsLine ? [...addonsLine[1].matchAll(/"([^"]*)"/g)].map((m) => m[1]) : [];
  return { id, file, text, name: get("name") || id, kind: get("kind"), animpack: get("animpack"), model: get("model"), addons };
}

function listCharacters() {
  const dir = import_node_path.join(PACK_ROOT, "characters");
  const active = activeCharacter();
  let ids = [];
  try {
    ids = import_node_fs.readdirSync(dir).filter((d) => import_node_fs.existsSync(import_node_path.join(dir, d, "character.toml")));
  } catch {}
  const list = [];
  for (const id of ids) {
    try {
      const c = readCharacter(id);
      if (c.kind !== "vrm") continue;
      list.push({ id, name: c.name, animpack: c.animpack, attached: c.addons.some(isStudioAddon), active: id === active });
    } catch {}
  }
  return { list, active, activeIsBuiltin: !!active && !ids.includes(active) };
}

function setAttached(id, on, addon = PACK_ID) {
  const c = readCharacter(id);
  const addons = c.addons.filter((a) => !isStudioAddon(a));
  if (on) addons.push(addon);
  const line = `addons = [${addons.map((a) => tomlStr(a)).join(", ")}]`;
  let text;
  if (/^\s*addons\s*=\s*\[[^\]]*\]/m.test(c.text)) text = c.text.replace(/^\s*addons\s*=\s*\[[^\]]*\]/m, line);
  else if (/^\s*animpack\s*=.*$/m.test(c.text)) text = c.text.replace(/^(\s*animpack\s*=.*)$/m, `$1\n${line}`);
  else text = c.text.replace(/^\[character\]\s*$/m, `[character]\n${line}`);
  if (!import_node_fs.existsSync(c.file + ".before-anim-studio")) import_node_fs.copyFileSync(c.file, c.file + ".before-anim-studio");
  import_node_fs.writeFileSync(c.file, text);
}

// ── restart the avatar and read what the engine said ────────────────────────

function latestLog() {
  const dir = import_node_path.join(CFG, "logs");
  const files = import_node_fs.readdirSync(dir).filter((f) => f.startsWith("daemon.log")).map((f) => import_node_path.join(dir, f));
  files.sort((a, b) => import_node_fs.statSync(b).mtimeMs - import_node_fs.statSync(a).mtimeMs);
  return files[0];
}

// where the daemon log ends now, to read what it says from here on
function logMark() {
  try {
    const log = latestLog();
    return { log, start: import_node_fs.statSync(log).size };
  } catch {
    return null;
  }
}

function logSince(mark) {
  try {
    const fd = import_node_fs.openSync(mark.log, "r");
    const size = import_node_fs.fstatSync(fd).size;
    const buf = Buffer.alloc(Math.max(0, size - mark.start));
    import_node_fs.readSync(fd, buf, 0, buf.length, mark.start);
    import_node_fs.closeSync(fd);
    return buf.toString("utf8");
  } catch {
    return "";
  }
}

async function restartAvatar() {
  const mark = logMark();
  await powershell("Stop-Process -Name astra-avatar-engine -Force -ErrorAction SilentlyContinue").catch(() => {});
  if (!mark) return { ok: true, note: "" };
  // Astra spaces restarts out — 20-30 s after a few in a row — so the engine may take a while
  for (let i = 0; i < 120; i++) {
    await new Promise((r) => setTimeout(r, 750));
    const fresh = logSince(mark);
    const loaded = /\[manifest\] loaded .*playing '([^']*)' \((\d+) clips\)/.exec(fresh);
    if (loaded) {
      const problems = fresh.split(/\r?\n/).filter((l) => /as_|anim-studio/.test(l) && /(warn|error|invalid|unknown|cannot|refused|missing|skipped)/i.test(l))
        .map((l) => l.replace(/^.*?\[(anim|manifest|animpacks)\]/, "[$1]").slice(0, 300));
      return { ok: true, pack: loaded[1], clips: Number(loaded[2]), problems };
    }
  }
  return { ok: false, note: "timeout" };
}

// One avatar restart at a time: Apply, Show and the time-of-day switch all write the pack first.
var avatarBusy = false;

async function withAvatar(fn) {
  while (avatarBusy) await sleep(300);
  avatarBusy = true;
  try {
    return await fn();
  } finally {
    avatarBusy = false;
  }
}

// The avatar restart running for the page, if any: { id, done, result }.
var job = null;

function startJob(fn) {
  if (job && !job.done) return { id: job.id, busy: true };
  const j = { id: globalThis.crypto.randomUUID(), done: false, result: null };
  job = j;
  Promise.resolve().then(fn).then((r) => (j.result = r), (e) => (j.result = { ok: false, note: String(e?.message || e) }))
    .finally(() => (j.done = true));
  return { id: j.id };
}

// The engine plays `greet` the moment it starts: write the pack with this animation as the greeting,
// restart, and put the normal pack back once it has loaded.
function showInsteadOfGreeting(id) {
  return withAvatar(async () => {
    const db = loadDb();
    if (!db.anims.some((x) => x.id === id)) throw new Error("not found");
    ensureAttached(db);
    writePack(db, id);
    try {
      return await restartAvatar();
    } finally {
      writePack(db);
    }
  });
}

// ── watching activity: time since the last input, the foreground process and the pointer ─
// Only these are read — never the keys themselves. A long-lived PowerShell child reports them every
// 2 s; the same watcher drives Dota Coach's work mode. Over those 2 s the pointer is looked at 20
// times: how far it went, how often it turned back (a shake), and how much of the time it was over
// her window.
var GAMES = new Set(["dota2", "cs2", "valorant", "valorant-win64-shipping", "deadlock", "project8", "genshinimpact",
  "cyberpunk2077", "robloxplayerbeta", "javaw", "eldenring"]);
var WATCH_PS = `
Add-Type @'
using System; using System.Runtime.InteropServices;
public class AI {
  [StructLayout(LayoutKind.Sequential)] public struct L { public uint cb; public uint t; }
  [StructLayout(LayoutKind.Sequential)] public struct P { public int X, Y; }
  [StructLayout(LayoutKind.Sequential)] public struct R { public int L, T, Ri, B; }
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool GetLastInputInfo(ref L l);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out P p);
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(P p);
  [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int k);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc p, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  public static IntPtr Find(uint pid) {
    IntPtr best = IntPtr.Zero; long area = 0;
    EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p);
      if (p == pid && IsWindowVisible(h)) { R r; GetWindowRect(h, out r); long a = (long)(r.Ri - r.L) * (r.B - r.T); if (a > area) { area = a; best = h; } }
      return true; }, IntPtr.Zero);
    return best;
  }
 }
'@
$lastInput = New-Object AI+L; $lastInput.cb = 8; [AI]::GetLastInputInfo([ref]$lastInput) | Out-Null
$lastTick = $lastInput.t
$wasLeft = (([AI]::GetAsyncKeyState(1) -band 0x8000) -ne 0)
$lastInputX = $null; $lastInputY = $null
while ($true) {
  $l = New-Object AI+L; $l.cb = 8; [AI]::GetLastInputInfo([ref]$l) | Out-Null
  $idle = ([uint32]([Environment]::TickCount -band 0xFFFFFFFF) - $l.t) -band 0xFFFFFFFF
  $fp = 0; [AI]::GetWindowThreadProcessId([AI]::GetForegroundWindow(), [ref]$fp) | Out-Null
  $n = (Get-Process -Id $fp -ErrorAction SilentlyContinue).ProcessName
  $av = Get-Process astra-avatar-engine -ErrorAction SilentlyContinue | Select-Object -First 1
  $h = if ($av) { [AI]::Find([uint32]$av.Id) } else { [IntPtr]::Zero }
  $r = New-Object AI+R; if ($h -ne [IntPtr]::Zero) { [AI]::GetWindowRect($h, [ref]$r) | Out-Null }
  $path = 0; $turns = 0; $over = 0; $direct = 0; $px = $null; $py = 0; $dx0 = 0
  for ($i = 0; $i -lt 20; $i++) {
    $p = New-Object AI+P; [AI]::GetCursorPos([ref]$p) | Out-Null
    $left = (([AI]::GetAsyncKeyState(1) -band 0x8000) -ne 0)
    if ($left -and -not $wasLeft -and $av) {
      $hitPid = [uint32]0; [AI]::GetWindowThreadProcessId([AI]::WindowFromPoint($p), [ref]$hitPid) | Out-Null
      if ($hitPid -eq [uint32]$av.Id) { $direct = 1 }
    }
    $wasLeft = $left
    $sample = New-Object AI+L; $sample.cb = 8
    if ([AI]::GetLastInputInfo([ref]$sample) -and $sample.t -ne $lastTick) {
      $lastTick = $sample.t
      $samplePid = [uint32]0; [AI]::GetWindowThreadProcessId([AI]::GetForegroundWindow(), [ref]$samplePid) | Out-Null
      $appName = (Get-Process -Id $samplePid -ErrorAction SilentlyContinue).ProcessName
      if ($appName -match '^astra(?:[-_]ui|[-_]desktop)?$' -and $null -ne $lastInputX -and $p.X -eq $lastInputX -and $p.Y -eq $lastInputY) { $direct = 1 }
    }
    if ($null -ne $px) {
      $dx = $p.X - $px; $path += [Math]::Abs($dx) + [Math]::Abs($p.Y - $py)
      if ([Math]::Abs($dx) -gt 15) { if ($dx0 -ne 0 -and [Math]::Sign($dx) -ne [Math]::Sign($dx0)) { $turns++ }; $dx0 = $dx }
    }
    $lastInputX = $p.X; $lastInputY = $p.Y
    $px = $p.X; $py = $p.Y
    if ($p.X -ge $r.L -and $p.X -lt $r.Ri -and $p.Y -ge $r.T -and $p.Y -lt $r.B -and $r.Ri -gt $r.L) { $over++ }
    Start-Sleep -Milliseconds 100
  }
  [Console]::Out.WriteLine("$idle|$n|$path|$turns|$over|$direct"); [Console]::Out.Flush()
}`;
var activity = { idleSec: 0, proc: "", seen: false, path: 0, turns: 0, over: 0, directAt: 0 };

function startWatch(ctx) {
  const child = import_node_child_process.spawn("powershell.exe",
    ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", WATCH_PS],
    { windowsHide: true, stdio: ["ignore", "pipe", "ignore"] });
  child.unref(); // the watcher never keeps the plugin process alive by itself
  child.stdout.unref?.();
  let buf = "";
  child.stdout.on("data", (chunk) => {
    buf += chunk.toString();
    const lines = buf.split(/\r?\n/);
    buf = lines.pop();
    for (const line of lines) {
      const [idleStr, proc = "", path, turns, over, direct] = line.trim().split("|");
      const idleSec = Number(idleStr) / 1000;
      if (!Number.isFinite(idleSec)) continue;
      activity = { idleSec, proc: proc.toLowerCase(), seen: true, path: Number(path) || 0, turns: Number(turns) || 0, over: Number(over) || 0, directAt: direct === "1" ? Date.now() : activity.directAt };
      lifeTick(ctx).catch(() => {});
      walkTick(ctx).catch(() => {});
      mouseTick(ctx).catch(() => {});
      sleepTick(ctx).catch(() => {});
    }
  });
  child.on("exit", () => setTimeout(() => startWatch(ctx), 10000).unref()); // died — start again
}

// ── time of day: rewrite the pack when the part of the day changes ──────────
// The engine reads the pack once on start, so a new part of the day costs an avatar restart. It waits
// until nobody has touched the computer for a minute, and her greeting is swapped for her own idle
// for that one start, so she does not wave at nobody.
var TIME_SWITCH_IDLE_SEC = 60;

async function timeTick() {
  if (avatarBusy || dozing.on || peekInProgress() || !standing()) return;
  const db = loadDb();
  const now = currentPeriod();
  const was = packPeriod();
  const outfit = await outfitWanted(db, now).catch(() => "");
  const packChange = was !== now && timeMatters(db, was, now);
  if (!packChange && !outfit) return;
  const worn = listCharacters().list.some((c) => c.active && c.attached);
  if ((worn || outfit) && activity.seen && activity.idleSec < TIME_SWITCH_IDLE_SEC) return;
  await withAvatar(async () => {
    if (outfit) wearOutfit(db, outfit);
    const onNow = listCharacters().list.some((c) => c.active && c.attached);
    if (!onNow && !outfit) return writePack(db);
    writePack(db, undefined, ownIdleClip());
    try {
      await restartAvatar();
    } finally {
      writePack(db);
    }
  });
}

// ── outfit: another character (her other outfits) by the part of the day and the weather ──
// Weather comes from Open-Meteo (free, no key): only the coordinates of the place are sent. The place
// is Astra's own weather location when one is set, else the city typed on the page.
var WEATHER_EVERY_MS = 20 * 60000;
var weather = { at: 0, kind: "", key: "" };

function weatherKind(code) {
  if (code >= 95) return "storm";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
  if (code <= 1) return "clear";
  return "cloud"; // 2-3 cloudy, 45/48 fog
}

function weatherPlace(db) {
  try {
    const g = JSON.parse(import_node_fs.readFileSync(import_node_path.join(CFG, "settings.json"), "utf8")).general || {};
    if (g.weather_location_lat || g.weather_location_lon) return { name: g.weather_location_name || "Astra", lat: g.weather_location_lat, lon: g.weather_location_lon, fromAstra: true };
  } catch {}
  return db.outfit.place;
}

async function weatherNow(db) {
  const place = weatherPlace(db);
  if (!place) return "";
  const key = `${place.lat},${place.lon}`;
  if (weather.key === key && Date.now() - weather.at < WEATHER_EVERY_MS) return weather.kind;
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${Number(place.lat).toFixed(3)}&longitude=${Number(place.lon).toFixed(3)}&current=weather_code`;
  const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
  const code = (await r.json())?.current?.weather_code;
  weather = { at: Date.now(), kind: Number.isFinite(code) ? weatherKind(code) : "", key };
  return weather.kind;
}

// the character the rules ask for now, when that differs from what they asked for last time; else ""
async function outfitWanted(db, period) {
  const o = db.outfit;
  if (!o.on) return "";
  const kind = Object.values(o.weather).some(Boolean) ? await weatherNow(db).catch(() => "") : "";
  const want = (kind && o.weather[kind]) || o.time[period] || "";
  if (!want || want === o.last) return "";
  if (want === activeCharacter()) {
    o.last = want;
    saveDb(db);
    return "";
  }
  return listCharacters().list.some((c) => c.id === want) ? want : "";
}

// companion.toml `[pet] character = "…"` — the one place the worn character is written
function wearOutfit(db, id) {
  const file = import_node_path.join(PACK_ROOT, "companion.toml");
  const text = import_node_fs.readFileSync(file, "utf8");
  const before = activeCharacter();
  if (!/^\s*character\s*=\s*"[^"]*"/m.test(text)) throw new Error("companion.toml has no `character =` line");
  if (!import_node_fs.existsSync(file + ".before-anim-studio")) import_node_fs.copyFileSync(file, file + ".before-anim-studio");
  import_node_fs.writeFileSync(file, text.replace(/^(\s*character\s*=\s*)"[^"]*"/m, `$1${tomlStr(id)}`));
  // the studio's animations go with her to the new outfit when the old one wore them
  const chars = listCharacters().list;
  if (chars.find((c) => c.id === before)?.attached && !chars.find((c) => c.id === id)?.attached) setAttached(id, true);
  db.outfit.last = id;
  saveDb(db);
}

// a city typed on the page → its coordinates (Open-Meteo geocoding)
async function findPlace(name) {
  const lang = /[а-яё]/i.test(name) ? "ru" : "en";
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=1&language=${lang}`;
  const hit = (await (await fetch(url, { signal: AbortSignal.timeout(10000) })).json())?.results?.[0];
  if (!hit) throw new Error("not found");
  return { name: [hit.name, hit.country].filter(Boolean).join(", "), lat: hit.latitude, lon: hit.longitude };
}

// ── life: behaviour by the time of day (moved here from Dota Coach) ─────────
// In the morning (the first time that day) she stretches and says good morning, after a long absence
// she waves, in the evening she yawns now and then, after midnight she yawns and hints it is time to
// sleep. Silent in games; in Dota Coach's work mode she only talks and does not get up.
var LIFE_PHRASES = {
  ru: {
    morning: ["Доброе утро! Потягушки — и за дела.", "Утро доброе! Я уже проснулась… почти.", "Привет! Как спалось?",
      "С добрым утром! Чай или кофе для начала?"],
    back: ["О, ты вернулся! Я скучала.", "С возвращением!", "А вот и ты. Без тебя тут скучно.", "Наконец-то! Я уже заждалась."],
    night: ["Уже поздно… может, спать?", "За полночь. Глаза не устали?", "Я зеваю — значит, и тебе пора отдыхать.",
      "Завтра будет новый день. Может, на сегодня хватит?", "Сова ты моя… Давай ещё чуть-чуть — и спать?"]
  },
  en: {
    morning: ["Good morning! A little stretch — and let's go.", "Morning! I'm awake… almost.", "Hi! Did you sleep well?",
      "Good morning! Tea or coffee to start?"],
    back: ["Oh, you're back! I missed you.", "Welcome back!", "There you are. It's boring here without you.", "Finally! I've been waiting."],
    night: ["It's late… maybe bed?", "Past midnight. Eyes not tired?", "I'm yawning — so you should rest too.",
      "Tomorrow is a new day. Maybe that's enough for today?", "My night owl… a little more and then sleep?"]
  }
};
var AWAY_SEC = 1200;
var WORK_FLAG = import_node_path.join(process.env.APPDATA || "", "astra", "work_mode.on");
var life = { away: true, morningDay: "", lastBack: 0, nextYawn: 0 };
var pick = (a) => a[Math.floor(Math.random() * a.length)];
var minutes = (lo, hi) => (lo + Math.random() * (hi - lo)) * 60000;

async function lifeReact(ctx, cfg, phrase, state) {
  if (posing()||workLockActive()||dozing.on||peekInProgress()||!standing()) return;  // native or studio activity owns the avatar
  const words = LIFE_PHRASES[ctx.language === "ru" ? "ru" : "en"];
  if (phrase && cfg.voice) await ctx.fireTrigger("anim_say", { text: pick(words[phrase]) }).catch(() => {});
  // in work mode she sits and types — standing up for a stretch would break that
  const working = import_node_fs.existsSync(WORK_FLAG) && activity.idleSec < 30;
  if (!state || working) return;
  // Astra's commands cue only the states of her own pack; a studio animation is shown the way Show does
  // it — a quick restart with it in place of her greeting (not awaited: the watcher must not stall)
  const inPack = loadDb().anims.some((a) => "as_" + a.id === state && a.base && a.enabled);
  if (state.startsWith("as_") && !inPack) showInsteadOfGreeting(state.slice(3)).catch(() => {});
  else await ctx.fireTrigger("anim_play", { state }).catch(() => {});
}

async function lifeTick(ctx) {
  if (posing() || dozing.on || peekInProgress() || !standing()) return;  // never interrupt native sleep/hiding/interaction
  const cfg = loadDb().life;
  if (!cfg.on) return;
  const { idleSec, proc } = activity;
  if (idleSec >= AWAY_SEC) {
    life.away = true;
    return;
  }
  if (idleSec > 60) return;
  const now = Date.now();
  const d = new Date();
  const h = d.getHours();
  const day = d.toDateString();
  if (GAMES.has(proc)) {
    life.away = false;
    return;
  }
  if (life.away) {
    life.away = false;
    if (periodOf(h) === "morning" && life.morningDay !== day) {
      life.morningDay = day;
      await lifeReact(ctx, cfg, "morning", cfg.morning);
    } else if (now - life.lastBack > 2 * 3600000) {
      life.lastBack = now;
      await lifeReact(ctx, cfg, "back", cfg.back);
    }
    return;
  }
  const late = periodOf(h) === "night";
  const evening = h >= 22;
  if (!late && !evening) {
    life.nextYawn = 0;
    return;
  }
  if (!life.nextYawn) {
    life.nextYawn = now + (late ? minutes(50, 70) : minutes(60, 90));
    return;
  }
  if (now < life.nextYawn) return;
  life.nextYawn = now + (late ? minutes(50, 70) : minutes(60, 90));
  if (late) await lifeReact(ctx, cfg, "night", cfg.night);
  else await lifeReact(ctx, cfg, "", cfg.evening);
}

// ── walks and peeks ──────────────────────────────────────────────────────────
// Now and then, while she stands idle, she walks a little along the screen — her window moves while
// she plays a step to that side — or ducks below the bottom edge of her window and peeks out.
// Each walk style is one animation played in place, made to go to the right of the screen (see
// walkHeading: a side step stays a side step, a forward walk is turned into profile) and mirrored for
// the left. Every walk picks one of the styles. The engine reports a few of its states in the log, never all of them:
// she is taken to be standing when the last one it named is not a sitting, dancing or listening one.
// styles: [{ id, flip (mirror it once more, should it still go the wrong way) }]. The id BUILTIN_WALK is
// the walk shipped with the plugin: a forward walk the engine turns into profile (`rotate`, ±90°) —
// it is a .glb, which the studio cannot mirror or turn itself.
var BUILTIN_WALK = "builtin";
var BUILTIN_FILE = "walk_builtin.glb";
var WALK_DEFAULTS = { on: true, styles: [{ id: BUILTIN_WALK, flip: false }], peek: "", every: [3, 8], pace: 1 };
// Private walker assets are never an imported animation named "peek".
var PEEK_STATE = "as_animstudio_walk_peek", PEEK_FILE = "_animstudio_walk_peek.vrma";
const PEEK_MARK="# anim-studio private walk-peek";
function reservedName(stem,taken){let n=stem;while(taken.has(n))n+="_auto";return n;}
function declaredNames(text,kind){
  if(kind==="states"||kind==="effects")return [...text.matchAll(new RegExp(`^[ \\t]*\\[${kind}\\.([\\w-]+)\\][ \\t]*(?:#[^\\r\\n]*)?$`,"gm"))].map(m=>m[1]);
  const result=[];
  for(const m of text.matchAll(new RegExp(`^[ \\t]*\\[\\[${kind}\\]\\][ \\t]*(?:#[^\\r\\n]*)?$`,"gm"))){
    const from=m.index+m[0].length,end=text.slice(from).search(/^[ \t]*\[\[?[\w"'_-]/m);
    const n=characterValue(text.slice(from,end<0?text.length:from+end),"name");if(n)result.push(n);
  }
  return result;
}
// Proven old collision: version <=1.6.6 wrote the walker clip to clips/peek.vrma.
// Rebuild only a registered import at exactly that path from its saved original.
// Keep the previous bytes if they differ; never overwrite the user's original.
function migratePeekClip(db){
  if(!db.walk||db.walk.peekStorageVersion===2)return false;
  for(const a of db.anims.filter(x=>clipFileOf(x)==="peek.vrma")){
    const orig=import_node_path.join(ORIG,a.file),dest=import_node_path.join(CLIPS,"peek.vrma");
    if(!import_node_fs.existsSync(orig))throw new Error("Cannot restore imported peek.vrma: original file missing");
    if(import_node_fs.existsSync(dest)){
      const backup=import_node_path.join(ORIG,"peek.vrma.before-1.6.6");
      if(!import_node_fs.existsSync(backup))import_node_fs.copyFileSync(dest,backup);
    }
    writeClipFile(a);
  }
  db.walk.peekStorageVersion=2;return true;
}
function peekStateOf(text,sourceId=""){
  const b=text.indexOf(FX_BEGIN),e=text.indexOf(FX_END);
  if(b<0||e<=b)return "";
  const block=text.slice(b,e);
  const m=/^# anim-studio private walk-peek: ([\w-]+)\r?\n[ \t]*\[states\.([\w-]+)\]/m.exec(block);
  if(!m||sourceId&&m[1]!==sourceId)return "";
  const state=m[2],clip=stateClipOf(block,state);
  if(!clip)return "";
  const matching=[...block.matchAll(/^\[\[clips\]\]\s*\r?\n((?:(?![ \t]*\[).*\r?\n?)*)/gm)].filter(x=>characterValue(x[1],"name")===clip);
  return matching.length===1&&characterValue(matching[0][1],"file")===`${BASE_DIR}/${PEEK_FILE}`?state:"";
}
var walkState = (id, dir) => `as_walk_${id}_${dir}`;
var walkFile = (id, dir) => `walk_${id}_${dir}.vrma`;
// metres per second a typical in-place walk steps at; her window height ≈ 2 m of the scene
var WALK_MPS = 0.55;
var BUILTIN_MPS = 0.85;
// the peek, over the clip's own length: under the edge, then only her head and shoulders, then back
var PEEK_RISE = [[0, 0], [0.1, -2.2], [0.22, -2.2], [0.32, -1.2], [0.72, -1.2], [0.8, -2.2], [0.88, -2.2], [1, 0]];
var PEEK_SPEED = 0.6;

function walkSource(db, id) {
  if (id === BUILTIN_WALK) return { id, kind: "builtin", title: "Walk (Quaternius)", speed: 1 };
  const a = db.anims.find((x) => x.id === id);
  return a && a.kind !== "glb" ? a : null;
}

// the first test builds kept one walk in `anim` (and `flip`)
function cleanWalk(w = {}) {
  const out = { ...WALK_DEFAULTS, ...w };
  if (!Array.isArray(out.styles)) out.styles = [];
  if (w.anim && !Array.isArray(w.styles)) out.styles = [{ id: w.anim, flip: false }];
  delete out.anim;
  delete out.flip;
  out.styles = out.styles.filter((s) => s && s.id).map((s) => ({ id: String(s.id), flip: !!s.flip }));
  return out;
}

var walkStyles = (db) => db.walk.styles.filter((s) => walkSource(db, s.id));

// The clips the walks and the peek play, made from the chosen animations.
// made: { walks: [{ id, speed }], peek: speed | 0 }
function writeWalkClips(db) {
  const w = db.walk, made = { walks: [], peek: 0 };
  if (!w.on) return made;
  for (const s of walkStyles(db)) {
    const step = walkSource(db, s.id);
    if (step.kind === "builtin") {
      import_node_fs.writeFileSync(import_node_path.join(CLIPS, BUILTIN_FILE), WALK_GLB);
      made.walks.push({ id: s.id, speed: 1, builtin: true });
      continue;
    }
    const raw = rawVrma({ ...step, inplace: true });
    let right = touchedUp(step) ? vrmaEdit(raw, editOf(step)) : raw;
    // made to go to her left — the right of the screen, as she faces you: a step that goes the other
    // way is mirrored, one that goes forward is turned into profile
    let to = walkHeading(right);
    if (to !== null && to < 0) {
      right = vrmaEdit(right, { mirror: true });
      to = -to;
    }
    if (s.flip) right = vrmaEdit(right, { mirror: true });
    // a yaw on the hips turns her and where her steps go alike (+ towards her left)
    const turn = to === null ? 0 : 90 - to;
    if (Math.abs(turn) > 5) {
      const end = decodeVrma(right).end || 1;
      right = vrmaEdit(right, { bones: { hips: [[0, 0, turn, 0], [end, 0, turn, 0]] } });
    }
    import_node_fs.writeFileSync(import_node_path.join(CLIPS, walkFile(s.id, "right")), right);
    import_node_fs.writeFileSync(import_node_path.join(CLIPS, walkFile(s.id, "left")), vrmaEdit(right, { mirror: true }));
    made.walks.push({ id: s.id, speed: Math.max(0.25, Number(step.speed) || 1) });
  }
  const look = walkSource(db, w.peek);
  if (look) {
    const raw = rawVrma({ ...look, inplace: true });
    const d = decodeVrma(raw).end || 1;
    import_node_fs.writeFileSync(import_node_path.join(CLIPS, PEEK_FILE), vrmaEdit(raw, { rise: PEEK_RISE.map(([t, y]) => [t * d, y]) }));
    made.peek = PEEK_SPEED; made.peekSource=look.id;
  }
  return made;
}

// Where an in-place walk goes: the foot on the ground slides back under her, so she goes the other
// way. Degrees from straight at you (0) towards her left (+90, the clip's +X), −90 her right; null
// when the feet never stand still long enough to tell.
function walkHeading(b) {
  const { json, rot, pos, parentOf, human, end } = decodeVrma(b);
  const at = (node, t) => {
    const n = json.nodes[node];
    const q = rot.has(node) ? sampleTrack(rot.get(node), t) : n.rotation || [0, 0, 0, 1];
    const p = pos.has(node) ? sampleTrack(pos.get(node), t) : n.translation || [0, 0, 0];
    if (!parentOf.has(node)) return [p, q];
    const [pp, pq] = at(parentOf.get(node), t), r = qrotate(pq, p);
    return [[pp[0] + r[0], pp[1] + r[1], pp[2] + r[2]], qmul(pq, q)];
  };
  let dx = 0, dz = 0;
  for (const side of ["leftFoot", "rightFoot"]) {
    const node = human[side]?.node;
    if (node === undefined) continue;
    const ps = [];
    for (let t = 0; t <= end; t += 1 / GLB_FPS) ps.push(at(node, t)[0]);
    const low = Math.min(...ps.map((p) => p[1]));
    for (let k = 1; k < ps.length; k++) {
      if (ps[k][1] > low + 0.02 || ps[k - 1][1] > low + 0.02) continue;
      dx -= ps[k][0] - ps[k - 1][0];
      dz -= ps[k][2] - ps[k - 1][2];
    }
  }
  if (Math.hypot(dx, dz) < 0.05) return null;
  return Math.atan2(dx, dz) * 180 / Math.PI;
}

// rows for her own pack: a looping state for each style and side, a peek that goes back to idle
function walkToml(made = {}, text, reservedAnims = []) {
  const L = [];
  const has = (st) => new RegExp(`^\\[states\\.${st}\\]`, "m").test(text);
  const add = (st, clip, file, loop, speed, extra = []) => {
    L.push("[[clips]]", `name = ${tomlStr(clip)}`, `file = ${tomlStr(`${BASE_DIR}/${file}`)}`, ...extra, `loop = ${loop}`, `fade = ${loop ? "0.40" : "0.30"}`);
    if (speed !== 1) L.push(`speed = ${speed.toFixed(2)}`);
    L.push("", `[states.${st}]`, `clip = ${tomlStr(clip)}`, `loop = ${loop}`);
    if (!loop && has("idle")) L.push(`[[states.${st}.transitions]]`, 'on = "clip_finished"', 'to = "idle"');
    if (has("drag")) L.push(`[[states.${st}.transitions]]`, 'on = "dragged"', 'to = "drag"');
    L.push("");
  };
  for (const { id, speed, builtin } of made.walks || []) {
    for (const dir of ["right", "left"]) {
      if (builtin) add(walkState(id, dir), `asw_${id}_${dir}`, BUILTIN_FILE, true, speed, ['source = "Walk_Loop"', `rotate = ${dir === "right" ? 90 : -90}`]);
      else add(walkState(id, dir), `asw_${id}_${dir}`, walkFile(id, dir), true, speed);
    }
  }
  if (made.peek) {
    const taken=new Set([...declaredNames(text,"states"),...L.join("\n").matchAll(/^\[states\.([\w-]+)\]/gm)].map(x=>typeof x==="string"?x:x[1]));
    for(const a of reservedAnims)taken.add("as_"+a.id);
    const state=reservedName(PEEK_STATE,taken);
    const clips=new Set(declaredNames(text+"\n"+L.join("\n"),"clips"));
    const clip=reservedName("asw_animstudio_walk_peek",clips);
    const pos=L.length;add(state,clip,PEEK_FILE,false,made.peek);
    // A comment in our own marked block identifies which selected clip was applied.
    const at=L.findIndex((line,i)=>i>=pos&&line===`[states.${state}]`);
    L.splice(at,0,`${PEEK_MARK}: ${made.peekSource||"unknown"}`);
  }
  return L;
}

// The avatar's window, moved by a small PowerShell helper: it finds the window, checks the engine lets
// it move ("pinned" when she stands on the taskbar or sits on a window edge — there the engine holds
// the window, and only Astra's own stroll along the edge moves her), says where it is
// and how much room the screen has ("ready|x|width|height|left|right"), then waits for one line
// "dx|px per second" and slides it there, speeding up and slowing down at the ends ("slow" when it starts to). It stops early when the window is grabbed or moved by
// anyone else, and says how it ended.
var MOVER_PS = `
Add-Type @'
using System; using System.Runtime.InteropServices;
public class AW {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc p, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [StructLayout(LayoutKind.Sequential)] public struct R { public int L, T, Ri, B; }
  [StructLayout(LayoutKind.Sequential)] public struct P { public int X, Y; }
  [StructLayout(LayoutKind.Sequential)] public struct MI { public int cb; public R m; public R w; public uint f; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);
  [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int k);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out P p);
  [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
  [DllImport("user32.dll")] public static extern IntPtr MonitorFromWindow(IntPtr h, uint f);
  [DllImport("user32.dll")] public static extern bool GetMonitorInfo(IntPtr m, ref MI i);
  public static IntPtr Find(uint pid) {
    IntPtr best = IntPtr.Zero; long area = 0;
    EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p);
      if (p == pid && IsWindowVisible(h)) { R r; GetWindowRect(h, out r); long a = (long)(r.Ri - r.L) * (r.B - r.T); if (a > area) { area = a; best = h; } }
      return true; }, IntPtr.Zero);
    return best;
  }
}
'@
[AW]::SetThreadDpiAwarenessContext([IntPtr]-4) | Out-Null
$e = Get-Process astra-avatar-engine -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $e) { [Console]::Out.WriteLine('none'); exit }
$h = [AW]::Find([uint32]$e.Id)
if ($h -eq [IntPtr]::Zero) { [Console]::Out.WriteLine('none'); exit }
$r = New-Object AW+R; [AW]::GetWindowRect($h, [ref]$r) | Out-Null
$mi = New-Object AW+MI; $mi.cb = [Runtime.InteropServices.Marshal]::SizeOf($mi)
[AW]::GetMonitorInfo([AW]::MonitorFromWindow($h, 2), [ref]$mi) | Out-Null
# standing on the taskbar or sitting on a window edge, the engine holds her window where it is
[AW]::SetWindowPos($h, [IntPtr]::Zero, $r.L + 1, $r.T, 0, 0, 0x15) | Out-Null; Start-Sleep -Milliseconds 120
$q = New-Object AW+R; [AW]::GetWindowRect($h, [ref]$q) | Out-Null
if ($q.L -ne $r.L + 1) { [Console]::Out.WriteLine('pinned'); exit }
[AW]::SetWindowPos($h, [IntPtr]::Zero, $r.L, $r.T, 0, 0, 0x15) | Out-Null
[Console]::Out.WriteLine("ready|$($r.L)|$($r.Ri - $r.L)|$($r.B - $r.T)|$($mi.w.L)|$($mi.w.Ri)"); [Console]::Out.Flush()
$line = [Console]::In.ReadLine()
if (-not $line) { exit }
$dx, $v = $line.Split('|') | ForEach-Object { [double]$_ }
$d = [Math]::Abs($dx); $sg = [Math]::Sign($dx)
$ease = [Math]::Min(0.7, [Math]::Sqrt($d / $v))
$dur = $d / $v + $ease; $slow = $false
$x0 = $r.L; $y0 = $r.T; $last = $x0
$sw = [Diagnostics.Stopwatch]::StartNew()
while ($true) {
  $t = [Math]::Min($dur, $sw.Elapsed.TotalSeconds)
  $c = New-Object AW+R; [AW]::GetWindowRect($h, [ref]$c) | Out-Null
  if ([Math]::Abs($c.L - $last) -gt 3 -or [Math]::Abs($c.T - $y0) -gt 3) { [Console]::Out.WriteLine('moved'); exit }
  $p = New-Object AW+P; [AW]::GetCursorPos([ref]$p) | Out-Null
  if (([AW]::GetAsyncKeyState(1) -band 0x8000) -and $p.X -ge $c.L -and $p.X -lt $c.Ri -and $p.Y -ge $c.T -and $p.Y -lt $c.B) { [Console]::Out.WriteLine('grabbed'); exit }
  if ($t -lt $ease) { $s = $v * $t * $t / (2 * $ease) }
  elseif ($t -lt $dur - $ease) { $s = $v * $ease / 2 + $v * ($t - $ease) }
  else { $s = $d - $v * ($dur - $t) * ($dur - $t) / (2 * $ease) }
  if (-not $slow -and $t -ge $dur - $ease) { $slow = $true; [Console]::Out.WriteLine('slow'); [Console]::Out.Flush() }
  $last = [int][Math]::Round($x0 + $sg * $s)
  [AW]::SetWindowPos($h, [IntPtr]::Zero, $last, $y0, 0, 0, 0x15) | Out-Null
  if ($t -ge $dur) { [Console]::Out.WriteLine('done'); exit }
  Start-Sleep -Milliseconds 15
}`;

function startMover() {
  const child = import_node_child_process.spawn("powershell.exe",
    ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", Buffer.from(MOVER_PS, "utf16le").toString("base64")],
    { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });
  const lines = [];
  let buf = "", wake = null, ended = false;
  child.stdout.on("data", (d) => {
    buf += d.toString();
    const parts = buf.split(/\r?\n/);
    buf = parts.pop();
    lines.push(...parts.map((x) => x.trim()).filter(Boolean));
    wake?.();
  });
  child.on("exit", () => {
    ended = true;
    wake?.();
  });
  const next = async (ms) => {
    const until = Date.now() + ms;
    while (!lines.length && !ended && Date.now() < until) await new Promise((r) => ((wake = r), setTimeout(r, 200)));
    return lines.shift() || "";
  };
  return { child, next, send: (s) => child.stdin.write(s + "\n"), kill: () => child.kill() };
}

// What the engine last said she is doing: { state, at (ms), music (ms of the last music cue, 0 = none) }
function avatarState() {
  const out = { state: "idle", at: 0, music: 0 };
  try {
    const log = latestLog();
    const fd = import_node_fs.openSync(log, "r");
    const size = import_node_fs.fstatSync(fd).size;
    const n = Math.min(size, 256 * 1024);
    const b = Buffer.alloc(n);
    import_node_fs.readSync(fd, b, 0, n, size - n);
    import_node_fs.closeSync(fd);
    for (const line of b.toString("utf8").split(/\r?\n/)) {
      const at = Date.parse(line.slice(0, 27)) || 0;
      if (/\[manifest\] loaded/.test(line)) Object.assign(out, { state: "greet", at, music: 0 });
      const m = /\[anim\] (\w+) : \S+ -> (\S+)/.exec(line);
      if (!m) continue;
      Object.assign(out, { state: m[2], at });
      if (/^music_(slow|mid|fast)$/.test(m[1])) out.music = at;
      if (m[1] === "music_stop") out.music = 0;
    }
  } catch {}
  return out;
}

// The 0.2.9 host has its own sleep, hiding, waiting and movement states.
 // Never take them over with an automatic idle action; the engine owns those transitions.
function nativeBusyState(state) {
  return /^(?:as_|native_)?(?:animstudio_)?(?:auto_)?(?:sleep|sleeping|doze|dozing|nap|peek|peeking|hide|hiding|hidden|wait|waiting|away|afk|walk|walking|stroll|move|moving|drag|dragged|dragging|sit|sitting|talk|talking|speak|speaking|speech|pet|petting|petted|action|work|star|follow)(?:[_-]|$)/i.test(state);
}
function standing(s = avatarState(), now = Date.now()) {
  if (nativeBusyState(s.state) || s.state.startsWith(WORK_STATE) || s.state.startsWith("as_")) return false;
  // music on (Astra says so again every half a minute or so): she dances; and not straight after it
  if (s.music && now - s.music < 120000) return false;
  if (/^(dance|listen)/.test(s.state) && now - s.at < 120000) return false;
  return true;
}

var walk = { busy: false, next: 0, peekUntil: 0 };
function peekInProgress(now=Date.now()){return walk.peekUntil>now;}
function appliedPeekState(db){
  const f=basePackFile();
  if(!f||fxWriteIssues.has(f))return "";
  try{return peekStateOf(import_node_fs.readFileSync(f,"utf8"),db.walk.peek);}catch{return "";}
}

// One walk to a side with room: `side` forces one ("left"/"right"), else the side with more room;
// `id` forces a style, else a random one. The window speeds up and slows down over EASE_S, and she
// goes back to idle as it starts to slow, so the step fades out while she stops.
async function walkOnce(ctx, db, side, id) {
  const styles = walkStyles(db);
  const style = styles.find((s) => s.id === id) || pick(styles);
  const m = startMover();
  try {
    const ready = await m.next(20000);
    const [tag, x, w, h, lo, hi] = ready.split("|");
    if (tag === "pinned") return { ok: false, note: "pinned" };
    if (tag !== "ready") return { ok: false, note: "no avatar window" };
    const roomL = Number(x) - Number(lo), roomR = Number(hi) - Number(x) - Number(w);
    const dir = side || (roomR >= roomL ? "right" : "left");
    const room = dir === "right" ? roomR : roomL;
    if (room < 80) return { ok: false, note: "no room" };
    const dist = Math.min(room, Math.max(120, room * (0.3 + Math.random() * 0.4)));
    const pace = Math.max(0.3, Math.min(3, Number(db.walk.pace) || 1));
    const step = walkSource(db, style.id);
    // a forward walk covers more ground a step than a side step
    const pxPerSec = (step?.kind === "builtin" ? BUILTIN_MPS : WALK_MPS) * (Number(h) / 2) * (Number(step?.speed) || 1) * pace;
    const mark = logMark();
    await ctx.fireTrigger("anim_play", { state: walkState(style.id, dir) });
    m.send(`${dir === "right" ? dist : -dist}|${pxPerSec}`);
    const limit = Date.now() + Math.ceil(dist / pxPerSec) * 1000 + 15000;
    let how = "";
    while (Date.now() < limit) {
      how = await m.next(Math.min(300, limit - Date.now()));
      if (how === "slow") {
        await ctx.fireTrigger("anim_play", { state: "idle" });
        continue;
      }
      if (how) break;
      // the walk states answer no music, so she would walk on to it: music, Astra's work, a grab or a
      // perch stops the window, and to music she goes straight to that band's dance
      const cut = mark && /\[anim\] (music_(slow|mid|fast)|action_start|dragged|sit|leaving) :/.exec(logSince(mark));
      if (cut) {
        m.kill();
        how = "interrupted";
        if (cut[2]) await ctx.fireTrigger("anim_play", { state: `dance_${cut[2]}` }).catch(() => {});
        break;
      }
    }
    if (!["done", "grabbed", "moved", "interrupted"].includes(how)) await ctx.fireTrigger("anim_play", { state: "idle" });
    return { ok: true, dir, style: style.id, dist: Math.round(dist), how };
  } finally {
    m.kill();
  }
}

// "free" when the engine lets her window move, "pinned" when it holds it (taskbar, a window edge)
async function walkPlace() {
  const m = startMover();
  try {
    const first = await m.next(20000);
    return first === "pinned" ? "pinned" : first.startsWith("ready") ? "free" : "none";
  } finally {
    m.kill();
  }
}

async function walkAct(ctx, what, id) {
  if (posing()) return;  // she is posing for stickers
  if (walk.busy || avatarBusy || peekInProgress() || dozing.on) return { ok: false, note: "busy" };
  walk.busy = true;
  try {
    const db = loadDb();
    if (what === "peek") {
      const source=walkSource(db,db.walk.peek);
      if(!db.walk.on||!source)return {ok:false,note:"no peek animation"};
      const state=appliedPeekState(db);
      if(!state)return {ok:false,note:"peek_pending"};
      await ctx.fireTrigger("anim_play",{state});
      walk.peekUntil=Date.now()+Math.max(1000,Math.min(120000,((Number(source.duration)||3)/PEEK_SPEED)*1000+500));
      return {ok:true,state};
    }
    if (!walkStyles(db).length) return { ok: false, note: "no walk animation" };
    return await walkOnce(ctx, db, what === "left" || what === "right" ? what : "", id);
  } finally {
    walk.busy = false;
  }
}

async function walkTick(ctx) {
  const db = loadDb();
  const w = db.walk;
  if (!w.on || walk.busy || avatarBusy || dozing.on || peekInProgress()) return;
  const now = Date.now();
  const [lo, hi] = w.every;
  if (!walk.next) walk.next = now + minutes(lo, hi);
  if (now < walk.next) return;
  if (workLockActive() || GAMES.has(activity.proc) || (import_node_fs.existsSync(WORK_FLAG) && activity.idleSec < 30)) return;
  if (!standing()) return;
  walk.next = now + minutes(lo, hi);
  const canWalk = walkStyles(db).length > 0, canPeek = !!walkSource(db, w.peek);
  if (!canWalk && !canPeek) return;
  await walkAct(ctx, canPeek && (!canWalk || Math.random() < 0.3) ? "peek" : "walk");
}

// ── work: what she does while Astra carries out a task ─────────────────────────
// The engine raises `action_start` at a turn's first tool call and `action_end` when the turn ends.
// Her pack answers them on its interaction axis only (a holo keyboard), so her body went on dancing
// or playing idle moves under it. Work gives her body a state of its own, `as_work`: from standing,
// dancing or listening she goes into it on `action_start` and back to idle on `action_end`, and it
// answers no music, so she does not dance while she works. The daemon logs each tool it runs
// ("Executing tool: <name>"); by its name the plugin moves her on to a state with a holographic panel
// in her hands — a browser, a file browser, an app window, a music player, a video, code — which her
// fingers tap (the keyboard's `contacts` effect). Anything else keeps a copy of her own keyboard, if
// she has one. When the work is done she nods (her pack's `yes`); when a tool failed, she shrugs.
var WORK_KINDS = ["browser", "files", "app", "music", "video", "code"];
var WORK_GLB = { browser: WORK_BROWSER_GLB, files: WORK_FILES_GLB, app: WORK_APP_GLB, music: WORK_MUSIC_GLB, video: WORK_VIDEO_GLB, code: WORK_CODE_GLB };
var WORK_DEFAULTS = { on: true, kinds: Object.fromEntries(WORK_KINDS.map((k) => [k, true])), animations: {} };
var WORK_STATE = "as_work";
var workState = (kind) => `${WORK_STATE}_${kind}`;
var workFile = (kind) => `work_${kind}.glb`;
// the tool's name → the panel; music first ("search_music" is music), then the web, files, the rest of the desktop
var WORK_MATCH = [
  ["music", /music|media|song|track|playlist|spotify|volume|now_playing|audio/],
  ["browser", /web|url|browse|http|google|youtube|fetch|search_internet|news|weather/],
  ["files", /file|director|folder|path|disk|zip|document/],
  ["app", /launch|application|window|ui_element|screen|click|type_|key|command|process|screenshot|mouse|program|app/]
];
// what the tool's arguments say more precisely: the site a link opens, the program, the file's kind
var WORK_SITES = [
  ["video", /youtube\.|youtu\.be|twitch\.|rutube\.|vkvideo\.|vk\.com\/video|netflix\.|kinopoisk\.|anime/],
  ["code", /github\.|gitlab\.|stackoverflow\.|bitbucket\.|codepen\.|replit\.|habr\./],
  ["music", /music|spotify\.|soundcloud\.|deezer\./]
];
var WORK_PROGRAMS = [
  ["code", /\b(code|vscode|cursor|pycharm|idea|webstorm|rider|sublime|notepad\+\+|devenv|visual studio|android studio)\b/],
  ["video", /\b(vlc|mpc|mpc-hc|potplayer|kodi|media player|obs)\b/],
  ["music", /\b(spotify|aimp|foobar|winamp|yandex music|музык)/]
];
var WORK_FILES = [
  ["video", /\.(mp4|mkv|avi|mov|webm)\b/],
  ["music", /\.(mp3|flac|wav|ogg|m4a)\b/],
  ["code", /\.(py|js|ts|cs|cpp|c|h|rs|go|java|kt|lua|json|toml|yml|yaml|html|css|sh|ps1)\b/]
];
function workKindOf(tool, args = "") {
  const t = String(tool).toLowerCase(), a = String(args).toLowerCase();
  if(/(?:^|[_.:/-])(?:code|coding|git|github|gitlab|repo|repository|terminal|shell|exec|script)(?:$|[_.:/-])/.test(t))return "code";
  const kind = WORK_MATCH.find(([, re]) => re.test(t))?.[0] || "";
  const by = (list) => list.find(([, re]) => re.test(a))?.[0];
  if (kind === "browser" || kind === "music") return (/https?:|www\./.test(a) && by(WORK_SITES)) || kind;
  if (kind === "app" && /launch|application|open_app|program/.test(t)) return by(WORK_PROGRAMS) || kind;
  if (kind === "files") return by(WORK_FILES) || kind;
  return kind;
}
// Which key each hand reaches, and where the hands rest ([left, right]). The panels are drawn
// mirrored for the camera, so what is on the left of a picture is under her right hand.
var WORK_HANDS = {
  browser: { rest: ["key.6", "key.3"], left: [1, 6], right: [2, 3, 4, 5] },
  files: { rest: ["key.4", "key.1"], left: [3, 4, 7, 8], right: [1, 2, 5, 6, 9] },
  app: { rest: ["key.5", "key.4"], left: [5, 7], right: [1, 2, 3, 4, 6] },
  music: { rest: ["key.3", "key.1"], left: [3, 5], right: [1, 2, 4] },
  video: { rest: ["key.4", "key.1"], left: [4, 5, 6], right: [1, 2, 3] },
  code: { rest: ["key.3", "key.2"], left: [3, 5], right: [1, 2, 4] }
};

function cleanWork(w = {}) {
  const animations={};for(const k of ["default",...WORK_KINDS])if(typeof w.animations?.[k]==="string"&&/^[\w-]{1,80}$/.test(w.animations[k]))animations[k]=w.animations[k];
  return { ...WORK_DEFAULTS, ...w, kinds: { ...WORK_DEFAULTS.kinds, ...w.kinds }, animations };
}

// the panels the pack is given; written beside the studio's clips, copied into her pack with them
function writeWorkProps(db) {
  if (!db.work.on) return [];
  const kinds = WORK_KINDS.filter((k) => db.work.kinds[k]);
  for (const k of kinds) import_node_fs.writeFileSync(import_node_path.join(CLIPS, workFile(k)), WORK_GLB[k]);
  return kinds;
}

// a table of a pack's text, header to the next header ("" when there is none)
function tomlTable(text, name) {
  // a header may carry a comment after it
  const head = new RegExp(`^\\[${reEscape(name)}\\][ \\t]*(#[^\\r\\n]*)?$`, "m").exec(text);
  if (!head) return "";
  const from = head.index + head[0].length, next = text.slice(from).search(/^\[/m);
  return text.slice(head.index, next < 0 ? text.length : from + next);
}

// the clip her idle plays first, which her working states stand in
function idleClipOf(text) {
  const head = /^\[states\.idle\][ \t]*(#[^\r\n]*)?$/m.exec(text);
  if (!head) return "";
  // the idle table and its variants, up to the first header that is not one of them
  const rest = text.slice(head.index + head[0].length);
  const end = rest.search(/^\[(?!\[?states\.idle\.)/m);
  return /^\s*clip\s*=\s*"([^"]+)"/m.exec(end < 0 ? rest : rest.slice(0, end))?.[1] || "";
}

// the effect her pack shows while Astra works (`[interactions.none]` → on action_start → its clip)
function workHub(text) {
  const root=interactionRoot(text);
  const re=new RegExp(`^[ \\t]*\\[\\[interactions\\.${reEscape(root)}\\.transitions\\]\\][ \\t]*(?:#[^\\r\\n]*)?\\r?\\n((?:(?![ \\t]*\\[).*\\r?\\n?)*)`,"gm");
  // Check each transition without rewriting the native interaction table.
  for(const m of text.matchAll(re))if(characterValue(m[1],"on")==="action_start"){
    const to=characterValue(m[1],"to"),r=tableRegion(text,`interactions.${to}`);
    if(r)return characterValue(text.slice(r.from,r.until),"clip");
  }
  return "";
}

// The effect names in an effect's `with` that start with one of `ours`, replaced by `names`.
// Parse only a local effect's with array. Do not guess on unfamiliar TOML;
// a duplicate/malformed key aborts the pack write rather than hiding native hearts.
function readWithArray(table) {
  const entries=[...table.matchAll(/^[ \t]*with[ \t]*=[ \t]*/gm)];
  if (!entries.length)return null;
  if (entries.length!==1)throw new Error("Duplicate effect with array");
  const m=entries[0],start=m.index+m[0].length;
  if(table[start]!=="[")throw new Error("Unsupported effect with value");
  let i=start+1, needValue=true, names=[],comments=[];
  const white=()=>{while(i<table.length){if(/\s/.test(table[i])){i++;continue;}if(table[i]==="#"){const n=table.indexOf("\n",i);comments.push(table.slice(i,n<0?table.length:n).replace(/\r$/,""));i=n<0?table.length:n+1;continue;}break;}};
  while(i<table.length){
    white();
    if(table[i]==="]"){return {start,end:i+1,names,comments,m};}
    if(!needValue || !["\"","'"].includes(table[i]))throw new Error("Unsupported effect with array");
    const q=table[i++],from=i-1;
    while(i<table.length && table[i]!==q){
      if(table[i]==="\n"||table[i]==="\r")throw new Error("Unsupported multiline effect name");
      if(q==="\""&&table[i]==="\\")i++;
      i++;
    }
    if(table[i]!==q)throw new Error("Unclosed effect name");
    const token=table.slice(from,++i);
    try { names.push(q==="'"?token.slice(1,-1):JSON.parse(token)); } catch { throw new Error("Unsupported quoted effect name"); }
    white();
    if(table[i]===","){i++;needValue=true;continue;}
    needValue=false;
    if(table[i]!=="]")throw new Error("Malformed effect with array");
  }
  throw new Error("Unclosed effect with array");
}
function effectRegion(t,effect) {
  const head=effect?new RegExp(`^[ \\t]*\\[effects\\.${reEscape(effect)}\\][ \\t]*(?:#[^\\r\\n]*)?$`,"m").exec(t):null;
  if(!head)return null;
  const from=head.index+head[0].length,next=t.slice(from).search(/^[ \t]*\[\[?[\w"'_-]/m);
  return {from,until:next<0?t.length:from+next};
}
function withNames(t, effect, ours, names, exactOwned = []) {
  const r=effectRegion(t,effect);if(!r)return t;
  let table=t.slice(r.from,r.until);
  const w=readWithArray(table), kept=(w?.names||[]).filter(n=>!exactOwned.includes(n)&&!ours.some(p=>n.startsWith(p)));
  const all=[...kept,...new Set(names.filter(n=>!kept.includes(n)))];
  if(w&&w.names.length===all.length&&w.names.every((n,i)=>n===all[i]))return t;
  const nl=t.includes("\r\n")?"\r\n":"\n";
  if(w){
    // Keep untouched native names, trailing comments, and comments from within
    // a multiline array. Rewrite only the array, not the other effect fields.
    const arr=`[${all.map(tomlStr).join(", ")}]`;
    const after=table.slice(w.end);
    const tailEnd=after.indexOf("\n");
    const eol=tailEnd<0?after.length:tailEnd+1;
    table=table.slice(0,w.start)+arr+after.slice(0,eol)+(w.comments.length?(tailEnd<0?nl:"")+w.comments.map(c=>c+nl).join(""):"")+after.slice(eol);
  }else if(all.length){
    const boundary=table.startsWith("\r\n")?2:table.startsWith("\n")?1:0;
    table=table.slice(0,boundary)+(boundary? "":nl)+`with = [${all.map(tomlStr).join(", ")}]`+nl+table.slice(boundary);
  }
  return t.slice(0,r.from)+table+t.slice(r.until);
}

// Resolve the configured own-pack state to its actual clip (including first
// variants). Never trust an add-on-only state or synthesize a missing asset.
function workClipAvailable(text,clip,packDir) {
  if(!clip)return false;
  const blocks=[...text.matchAll(/^[ \t]*\[\[clips\]\][ \t]*(?:#[^\r\n]*)?$/gm)];
  for(const m of blocks){const from=m.index+m[0].length,next=text.slice(from).search(/^[ \t]*\[\[?[\w"'_-]/m),part=text.slice(from,next<0?text.length:from+next);
    if(characterValue(part,"name")!==clip)continue;
    const file=characterValue(part,"file");if(!file)return false;
    if(file.startsWith("builtin:"))return true;
    if(!packDir)return true; // newly generated base clips have not been staged yet
    try{return import_node_fs.statSync(import_node_path.resolve(packDir,file)).isFile();}catch{return false;}
  }
  return false;
}
function workSourceClip(text,state,packDir) {
  if(!state||!tableRegion(text,`states.${state}`))return "";
  const direct=stateClipOf(text,state);
  if(direct)return workClipAvailable(text,direct,packDir)?direct:"";
  const re=new RegExp(`^[ \t]*\\[\\[states\\.${reEscape(state)}\\.variants\\]\\][ \t]*(?:#[^\r\n]*)?$`,"m"),m=re.exec(text);
  if(!m)return "";
  const from=m.index+m[0].length,next=text.slice(from).search(/^[ \t]*\[\[?[\w"'_-]/m);
  const clip=characterValue(text.slice(from,next<0?text.length:from+next),"clip");
  return workClipAvailable(text,clip,packDir)?clip:"";
}
const TRAD_WORK={default:["dance_work","work","typing","type"],browser:["work_browser","browser","browse"],files:["work_files","files","read","reading"],app:["work_app","app"],music:["work_music","music"],video:["work_video","video"],code:["work_code","code","coding","typing"]};
function workBody(kind,text,animations={},packDir) {
  const key=kind||"default",requested=animations[key]||animations.default||"";
  const c=workSourceClip(text,requested,packDir);
  if(c&&!requested.startsWith(WORK_STATE))return {state:requested,clip:c,requested,source:"custom",requestedMissing:false};
  for(const n of [...(TRAD_WORK[key]||[]),...TRAD_WORK.default]){
    const clip=workSourceClip(text,n,packDir);if(clip)return {state:n,clip,requested,source:"native",requestedMissing:!!requested};
  }
  return {state:"idle",clip:idleClipOf(text),requested,source:"idle",requestedMissing:!!requested};
}
// The names of the effects the work rows add (for the hubs' `with`), and the rows.
function workToml(kinds, text, animations = {}, panels = true) {
  const L = [], names = [];
  const idle = idleClipOf(text);
  if (!kinds.length || !idle) return { names, rows: L };
  const has = (st) => new RegExp(`^\\[states\\.${st}\\]`, "m").test(text);
  // her keyboard, for work no panel is for — a copy of her own effect, shown in `as_work`
  const hub = workHub(text);
  let keys = "";
  if (panels && hub && effectRegion(text,hub) && /^kind\s*=\s*"contacts"/m.test(tomlTable(text, `effects.${hub}`))) {
    const parts = [...text.matchAll(new RegExp(`^\\[effects\\.${reEscape(hub)}(\\.[\\w"]+)?\\][ \\t]*$`, "gm"))];
    keys = parts.map((m) => tomlTable(text, m[0].slice(1, m[0].indexOf("]")))).join("\n")
      .replace(new RegExp(`^\\[effects\\.${reEscape(hub)}`, "gm"), `[effects.${WORK_STATE}_keys`)
      .replace(/^pet_states\s*=.*$/m, `pet_states = ["${WORK_STATE}"]`)
      ;
    const keyRegion=effectRegion(keys,`${WORK_STATE}_keys`);
    if(keyRegion){const part=keys.slice(keyRegion.from,keyRegion.until),w=readWithArray(part);if(w)keys=keys.slice(0,keyRegion.from)+part.slice(0,w.m.index)+part.slice(w.end)+keys.slice(keyRegion.until);}
    if (!/^pet_states/m.test(keys)) keys = keys.replace(/^(kind\s*=.*)$/m, `$1\npet_states = ["${WORK_STATE}"]`);
    // a prop of its own from the same file: two effects on one prop take the engine down
    const prop = /^prop\s*=\s*"([^"]+)"/m.exec(keys)?.[1];
    const file = prop && [...text.matchAll(/^\[\[props\]\][ \t]*\r?\n((?:(?!\[).*\r?\n?)*)/gm)]
      .map((m) => m[1]).find((b) => new RegExp(`^name\\s*=\\s*"${reEscape(prop)}"`, "m").test(b));
    const src = file && /^file\s*=\s*"([^"]+)"/m.exec(file)?.[1];
    keys = src ? `[[props]]\nname = "${WORK_STATE}_keys"\nfile = ${tomlStr(src)}\n\n${keys.replace(/^prop\s*=.*$/m, `prop = "${WORK_STATE}_keys"`)}` : "";
  }
  if (keys) names.push(`${WORK_STATE}_keys`);
  const states = [WORK_STATE, ...kinds.map(workState)];
  // done: a nod when her pack has one (a failed tool turns it into a shrug — the plugin cues that)
  const done = has("yes") ? "yes" : "idle";
  for (const st of states) {
    if(has(st))throw new Error(`Work state ${st} already exists outside studio block; no native state overwritten`);
    const kind=st===WORK_STATE?"default":st.slice(WORK_STATE.length+1);
    L.push(`[states.${st}]`, `clip = ${tomlStr(workBody(kind,text,animations).clip)}`, "loop = true",
      `[[states.${st}.transitions]]`, 'on = "action_end"', `to = "${done}"`,
      `[[states.${st}.transitions]]`, 'on = "idle_timeout"', 'to = "idle"');
    if (has("drag")) L.push(`[[states.${st}.transitions]]`, 'on = "dragged"', 'to = "drag"');
    L.push("");
  }
  // in from standing, a dance or listening to music
  const from = ["idle", "dance_slow", "dance_mid", "dance_fast", "dance_linger", "listen_slow", "listen_mid", "listen_fast", "greet"].filter(has);
  for (const st of from) {
    const rx=new RegExp(`^[ \\t]*\\[\\[states\\.${reEscape(st)}\\.transitions\\]\\][ \\t]*(?:#[^\\r\\n]*)?\\r?\\n((?:(?![ \\t]*\\[).*\\r?\\n?)*)`,"gm");
    if(![...text.matchAll(rx)].some(m=>characterValue(m[1],"on")==="action_start"))L.push(`[[states.${st}.transitions]]`, 'on = "action_start"', `to = "${WORK_STATE}"`);
  }
  L.push("");
  for (const k of panels?kinds:[]) {
    const h = WORK_HANDS[k], fx = `${WORK_STATE}_${k}`;
    names.push(fx);
    L.push("[[props]]", `name = ${tomlStr(fx)}`, `file = ${tomlStr(`${BASE_DIR}/${workFile(k)}`)}`, "",
      `[effects.${fx}]`, 'kind = "contacts"', `prop = ${tomlStr(fx)}`, `pet_states = [${tomlStr(workState(k))}]`,
      "fade_in = 0.4", "reach_in = 0.8", "fade_out = 0.6", "stagger = 0.2", "reach_arc = 0.04", `rest = [${h.rest.map(tomlStr).join(", ")}]`,
      `[effects.${fx}.place]`, "forward = 0.55", "down = 0.25", "tilt = 50.0", "ref_arm = 0.45", "scale = 1.3", "follow = 0.3",
      `[effects.${fx}.press]`, "lift = 0.02", "hover = 0.012", "down = 0.12", "up = 0.14", "travel = 0.25", "reach = 0.06", "finger_width = 0.016",
      `[effects.${fx}.rhythm]`, "rate = [0.8, 1.6]", "burst = [1, 3]", "pause = [0.8, 2.0]",
      `[effects.${fx}.glow]`, "gain = 4.0", "decay = 0.35",
      `[effects.${fx}.look]`, "weight = 0.85", "at = [0.0, 0.0, 0.0]", "fade_in = 0.5", "fade_out = 1.0",
      `[effects.${fx}.contacts]`,
      ...h.left.map((n) => `"key.${n}" = "left_index"`), ...h.right.map((n) => `"key.${n}" = "right_index"`), "");
  }
  if (keys) L.push(keys.replace(/\s+$/, ""), "");
  return { names, rows: L };
}

// ── the pointer: she waves when it stays over her, gets excited when it is shaken ──
// Only states of her own pack (or studio animations put in it) are played: a studio animation from
// the add-on would cost an avatar restart, which a pointer passing by is not worth.
var MOUSE_DEFAULTS = { on: true, near: "random", shake: "excited" };
// "random": a wave, or one of the short studio animations put in her pack — a different one each time
var MOUSE_RANDOM = "random";
function mouseChoice(db, state) {
  if (state !== MOUSE_RANDOM) return state;
  const short = db.anims.filter((a) => a.base && a.enabled && (Number(a.duration) || 99) <= 6).map((a) => "as_" + a.id);
  const all = ["hello", ...short].filter((x) => x !== mouse.last);
  return (mouse.last = pick(all.length ? all : ["hello"]));
}
var mouse = { nearSec: 0, nextNear: 0, nextShake: 0, last: "" };

function playableNow(db, state) {
  if (!state) return false;
  if (!state.startsWith("as_")) return true;
  return db.anims.some((a) => "as_" + a.id === state && a.base && a.enabled);
}

async function mouseTick(ctx) {
  if (posing()) return;  // she is posing for stickers
  const db = loadDb(), m = db.mouse;
  if (!m.on || walk.busy || avatarBusy || dozing.on || peekInProgress() || workLockActive() || GAMES.has(activity.proc)) return;
  const now = Date.now();
  // over her window for most of the 2 s: count it up; a shake is a long path that turns back often
  mouse.nearSec = activity.over >= 16 ? mouse.nearSec + 2 : 0;
  let state = "";
  if (activity.path > 2000 && activity.turns >= 3 && now > mouse.nextShake) {
    state = mouseChoice(db, m.shake);
    mouse.nextShake = now + 60000;
  } else if (mouse.nearSec >= 4 && now > mouse.nextNear) {
    state = mouseChoice(db, m.near);
    mouse.nextNear = now + minutes(3, 6);
    mouse.nearSec = 0;
  }
  if (!playableNow(db, state) || !standing()) return;
  await ctx.fireTrigger("anim_play", { state }).catch(() => {});
}

// ── sleep: late, and nobody has touched the computer for a while ──
// She yawns and dozes off standing — eyes closed, Z z z over her head — in a state of her own,
// `as_sleep`, written into her pack: her idle's clip, her yawn on the way in and her stretch on the
// way out when her pack has them. Music does not wake her; Astra's work and any input do.
var SLEEP_DEFAULTS = { on: true, from: 23, to: 6, after: 5, ignoreGlobalInput: false };
var SLEEP_STATE = "as_sleep";
// Importing an animation named Sleep also creates as_sleep; use a distinct
// auto-sleep state in that case so the add-on cannot override it. Preserve
// the widely used as_sleep state name in normal packs (Companion Life).
function sleepStateFor(anims) {
  const ids=new Set(anims.map(a=>`as_${a.id}`));
  if(!ids.has(SLEEP_STATE))return SLEEP_STATE;
  let state="as_animstudio_auto_sleep";while(ids.has(state))state+="_auto";
  return state;
}
var dozing = { on: false, manualUntil: 0, started: 0, scheduled: false, character: "", state: "", mark: null };
let sleepTickBusy=false,lastDirectWake=0;

// the clip a state of her pack plays first ("" when she has no such state)
function stateClipOf(text, st) {
  const t = tomlTable(text, `states.${st}`);
  return t ? /^\s*clip\s*=\s*"([^"]+)"/m.exec(t)?.[1] || "" : "";
}

// her pack's Z z z effect (the one whose picture is a "zzz"), copied under a prop of its own
function zzzEffectOf(text) {
  for (const m of text.matchAll(/^\[\[props\]\][ \t]*\r?\n((?:(?!\[).*\r?\n?)*)/gm)) {
    const name = /^name\s*=\s*"([^"]+)"/m.exec(m[1])?.[1], file = /^file\s*=\s*"([^"]+)"/m.exec(m[1])?.[1];
    if (!name || !file || !/zzz/i.test(file)) continue;
    const fx = [...text.matchAll(/^\[effects\.([\w-]+)\][ \t]*(#[^\r\n]*)?$/gm)].map((e) => e[1])
      .find((e) => new RegExp(`^prop\\s*=\\s*"${reEscape(name)}"`, "m").test(tomlTable(text, `effects.${e}`)));
    if (fx) return { fx, file };
  }
  return null;
}

function sleepToml(text, working, withFx = true, sleepState=SLEEP_STATE) {
  const idle=idleClipOf(text);
  if(!idle)return {names:[],rows:[]};
  const has=st=>new RegExp(`^\\[states\\.${st}\\]`,"m").test(text);
  // Do not overwrite a manually installed state with the same ID.
  if(has(sleepState))return {names:[],rows:[]};
  const yawn=stateClipOf(text,"yawn"),stretch=stateClipOf(text,"stretch");
  const L=[`[states.${sleepState}]`,`[[states.${sleepState}.variants]]`,`clip = ${tomlStr(idle)}`];
  if(yawn)L.push(`start = ${tomlStr(yawn)}`);
  if(stretch)L.push(`end = ${tomlStr(stretch)}`);
  L.push("loop = true");
  if(has("drag"))L.push(`[[states.${sleepState}.transitions]]`,'on = "dragged"','to = "drag"');
  if(working)L.push(`[[states.${sleepState}.transitions]]`,'on = "action_start"',`to = "${WORK_STATE}"`);
  L.push("");
  if(!withFx)return {names:[],rows:L};
  // A 3D pack need not ship a sleeping icon. Use our own licensed PNG and
  // emitter by default. If it has a native Zzz emitter, reuse only its emitter
  // data and image; do not inherit its `with` graph or replace native effects.
  const z=zzzEffectOf(text);
  const nativeEmit=z&&tomlTable(text,`effects.${z.fx}.emit`);
  const useNative=!!nativeEmit;
  L.push("[[props]]",'name = "as_sleep_zzz"',`file = ${tomlStr(useNative?z.file:`${FX_DIR}/zzz.png`)}`,"",
    "[effects.as_sleep_zzz]",'kind = "emit"','prop = "as_sleep_zzz"',`pet_states = [${tomlStr(sleepState)}]`,"fade_in = 0.3","fade_out = 0.6");
  if(useNative)L.push(nativeEmit.replace(new RegExp(`^\\[effects\\.${reEscape(z.fx)}\\.emit\\]`,"m"),"[effects.as_sleep_zzz.emit]").trimEnd());
  else{L.push("[effects.as_sleep_zzz.emit]",'bone = "head"');for(const [k,v] of Object.entries(FX_ICONS.zzz.emit))L.push(`${k} = ${tomlVal(v,k)}`);}
  L.push("[effects.as_sleep_zzz.face]",'preset = "relaxed"',"weight = 1.0","");
  return {names:["as_sleep_zzz"],rows:L};
}

function currentFxAvailability() {
  const f=basePackFile();if(!f)return "";
  try {const t=import_node_fs.readFileSync(f,"utf8");return fxCanUse(t)?fxHub(t)||AUTO_HUB:"";}catch{return "";}
}
function sleepDiagnostic(db,ctx) {
  const f=basePackFile();if(!f)return {status:"no_pack"};
  try {
    const t=import_node_fs.readFileSync(f,"utf8");
    if(fxWriteIssues.has(f))return {status:"blocked",issue:fxWriteIssues.get(f)};
    if(!idleClipOf(t))return {status:"no_idle"};
    if(!db.sleep?.on)return {status:"off"};
    const sleepState=sleepStateFor(db.anims.filter(a=>a.enabled&&!skipped(a,activeCharacter())));
    // Use the declared automatic-sleep effect target when multiple characters
    // share a pack and their own import lists differ.
    const target=/^pet_states\s*=\s*\["(as_(?:sleep|animstudio_auto_sleep(?:_auto)*))"\]/m.exec(tomlTable(t,"effects.as_sleep_zzz"))?.[1]||sleepState;
    if(!tableRegion(t,`states.${target}`))return {status:"pending"};
    if(!commandsStatus(ctx).anim_play.listening)return {status:"no_command"};
    return {status:"ready",state:target};
  }catch(e){return {status:"blocked",issue:String(e.message||e)};}
}
// Reads only new transition metadata; do not replay old log entries on restart/rotation.
function sleepLogWake(d) {
  try {
    const mark=d.mark, next=logMark();d.mark=next;
    if(!mark||!next||mark.log!==next.log||next.start<mark.start)return false;
    const n=Math.min(next.start-mark.start,65536);if(!n)return false;
    const fd=import_node_fs.openSync(next.log,"r");
    try {const buf=Buffer.alloc(n);import_node_fs.readSync(fd,buf,0,n,next.start-n);return directEngineWake(buf.toString("utf8"));}finally{import_node_fs.closeSync(fd);}
  }catch{return false;}
}
function clearDozing(){
  dozing={on:false,manualUntil:0,started:0,scheduled:false,character:"",state:"",mark:null};
  life.away=false;
}
async function cueSleep(ctx,manual=false) {
  const db=loadDb(),check=sleepDiagnostic(db,ctx);
  if(check.status!=="ready")throw new Error(`Sleep unavailable: ${check.status}; enable sleep, Apply and create animation commands if necessary. ${check.issue||""}`);
  if(posing()||walk.busy||peekInProgress()||avatarBusy||GAMES.has(activity.proc)||avatarState().state.startsWith(WORK_STATE))throw new Error("Avatar is busy");
  if(dozing.on)return true;
  const now=Date.now(), character=activeCharacter(), mark=logMark();
  // Reserve before dispatch so the 2s sampler cannot start a duplicate.
  dozing={on:true,started:now,scheduled:nightNow(db.sleep),manualUntil:manual?now+6500:0,character,state:check.state,mark};
  try{await ctx.fireTrigger("anim_play",{state:check.state});}
  catch(e){clearDozing();throw e;}
  return true;
}

function nightNow(s, h = new Date().getHours()) {return inSleepHours(s,h);}

async function sleepTick(ctx) {
  if(sleepTickBusy)return;
  sleepTickBusy=true;
  try{
    const db=loadDb(),s=db.sleep;
    if(dozing.on){
      // Never reset an avatar in a different character or an independently started motion.
      if(dozing.character!==activeCharacter()){clearDozing();return;}
      const observed=avatarState(),nativeDirect=sleepLogWake(dozing),now=Date.now();
      const foreign=observed.state!==dozing.state && !!observed.at && observed.at>dozing.started;
      if(foreign||workLockActive()||observed.state.startsWith(WORK_STATE)){lastDirectWake=now;clearDozing();return;}
      if(posing()||avatarBusy)return;
      const why=sleepWakeReason(s,dozing,{now,hour:new Date().getHours(),idleSec:activity.idleSec,directAt:activity.directAt,nativeDirect,work:false});
      if(!why)return;
      // Release only the sleep we requested; any native work/drag transition takes precedence.
      if(why==="direct"||why==="work")lastDirectWake=now;
      clearDozing();
      await ctx.fireTrigger("anim_play",{state:"idle"}).catch(()=>{});
      return;
    }
    if(posing()||workLockActive()||!s.on||!nightNow(s)||walk.busy||peekInProgress()||avatarBusy||activity.idleSec<s.after*60)return;
    if(GAMES.has(activity.proc)||!standing()||(s.ignoreGlobalInput&&Date.now()-lastDirectWake<s.after*60000))return;
    if(sleepDiagnostic(db,ctx).status!=="ready")return;
    await cueSleep(ctx).catch(()=>{});
  }finally{sleepTickBusy=false;}
}

// ── following actual Astra work on the existing daemon log ──
const WORK_STATUS_FILE=import_node_path.join(process.env.APPDATA||"","astra","anim_studio_work.json");
const WORK_TTL=45000,WORK_MANUAL=8000;
function freshWork() {return {pos:0,log:"",tail:"",character:"",active:false,kind:"",observed:"",requested:"",confirmed:"",lastSignal:0,expiresAt:0,ended:false,failed:false,manual:false};}
let work=freshWork(),workTickBusy=false;
function ownedWorkState(state) {return state===WORK_STATE||WORK_KINDS.some(k=>state===workState(k));}
function workDiagnostic(db,ctx) {
  const out={status:"ready",states:[],choices:[],current:{kind:work.kind,state:work.confirmed||work.requested,phase:work.confirmed?"confirmed":work.requested?"requested":"idle",expiresAt:work.expiresAt},body:{}};
  const f=basePackFile();if(!f)return {...out,status:"no_pack"};
  try{
    const text=import_node_fs.readFileSync(f,"utf8");
    const packDir=import_node_path.dirname(f);
    out.states=[WORK_STATE,...WORK_KINDS.map(workState)].filter(n=>!!workSourceClip(text,n,packDir));
    for(const m of text.matchAll(/^[ \t]*\[states\.([\w-]+)\][ \t]*(?:#[^\r\n]*)?$/gm)){
      if(ownedWorkState(m[1])||!workSourceClip(text,m[1],packDir))continue;
      out.choices.push({state:m[1],title:db.anims.find(a=>`as_${a.id}`===m[1])?.title||m[1]});
    }
    for(const k of ["default",...WORK_KINDS]){const body=workBody(k,text,db.work.animations,packDir);out.body[k]={...body,panel:k==="default"?!!effectRegion(text,`${WORK_STATE}_keys`):!!effectRegion(text,workState(k))&&import_node_fs.existsSync(import_node_path.join(import_node_path.dirname(f),BASE_DIR,workFile(k)))};}
    if(!db.work.on)return {...out,status:"off"};
    if(fxWriteIssues.has(f))return {...out,status:"blocked",issue:fxWriteIssues.get(f)};
    if(!workClipAvailable(text,idleClipOf(text),packDir))return {...out,status:"no_idle"};
    if(!out.states.includes(WORK_STATE)||WORK_KINDS.some(k=>db.work.kinds[k]&&!out.states.includes(workState(k))))return {...out,status:"pending"};
    if(!commandsStatus(ctx).anim_play.listening)return {...out,status:"no_command"};
    return out;
  }catch(e){return {...out,status:"blocked",issue:String(e.message||e)};}
}
function reduceWorkChunk(prev,chunk,config,now=Date.now()) {
  const w={...prev};const lines=(w.tail+chunk).split(/\r?\n/);w.tail=lines.pop().slice(-65536);
  for(const line of lines){
    const call=/Executing tool: (\S+)(?: with args: (.*))?/.exec(line);
    if(call){
      const kind=workKindOf(call[1],call[2]||"");
      w.active=true;w.ended=false;w.manual=false;w.kind=kind&&config.kinds[kind]?kind:"";w.lastSignal=now;w.expiresAt=now+WORK_TTL;
      continue;
    }
    if(/WARN Astra::ai::tools\S*: \d+: \w+ failed/.test(line))w.failed=true;
    const m=/\[(anim|interaction)\] (\w+)\s*:\s*\S+\s*->\s*(\S+)/.exec(line);if(!m)continue;
    const action=m[2],body=m[1]==="anim";if(body)w.observed=m[3];
    if(action==="action_start"){
      w.active=true;w.ended=false;w.manual=false;w.lastSignal=now;w.expiresAt=now+WORK_TTL;w.failed=false;
    }
    if(action==="action_end") {w.active=false;w.ended=true;w.expiresAt=now;}
    if(!body)continue;
    if(ownedWorkState(w.observed)){
      // Native action_start may put the character into the generic state. It
      // is the studio's own pack state and can be refined to a specific panel.
      if(w.active&&(w.requested===w.observed||action==="action_start")) {w.confirmed=w.observed;}
    }else{
      // Don't stomp a game, manual pose, or another plug-in's state. A fresh
      // real tool/action signal is required before we request another cue.
      if(w.confirmed||w.requested){w.confirmed="";w.requested="";if(action!=="action_start"&&action!=="action_end"&&w.active)w.active=false;}
    }
  }
  return w;
}
function allowedWorkStart(state) {return ownedWorkState(state)||/^(idle|dance(?:_|$)|listen(?:_|$))/.test(state);}
function writeWorkStatus(w=work, now=Date.now()) {
  const character=activeCharacter();const state=w.confirmed||w.requested;
  try{
    if(!w.active||!character||w.character!==character||!ownedWorkState(state)||w.expiresAt<=now){import_node_fs.rmSync(WORK_STATUS_FILE,{force:true});return;}
    const json=JSON.stringify({version:1,character,active:true,kind:w.kind,state,phase:w.confirmed?"confirmed":"requested",expiresAt:Math.min(w.expiresAt,now+WORK_TTL)});
    const tmp=WORK_STATUS_FILE+".tmp";import_node_fs.mkdirSync(import_node_path.dirname(tmp),{recursive:true});
    try{import_node_fs.writeFileSync(tmp,json);import_node_fs.renameSync(tmp,WORK_STATUS_FILE);}finally{import_node_fs.rmSync(tmp,{force:true});}
  }catch{}
}
// First read follows the current end of the log instead of replaying old work
// after plugin restart. Follow rotation, preserve split lines and bound reads.
function consumeWorkLog(w=work,config,now=Date.now()) {
  try{
    const log=latestLog(),size=import_node_fs.statSync(log).size;
    if(!w.log)return {...w,log,pos:size,tail:""};
    if(log!==w.log||size<w.pos)return {...freshWork(),character:w.character,log,pos:size};
    if(size===w.pos)return w;
    const fd=import_node_fs.openSync(log,"r");let buf;
    try{const n=Math.min(size-w.pos,1<<20);buf=Buffer.alloc(n);import_node_fs.readSync(fd,buf,0,n,size-n);}finally{import_node_fs.closeSync(fd);}
    return reduceWorkChunk({...w,pos:size,tail:size-w.pos>buf.length?"":w.tail},buf.toString("utf8"),config,now);
  }catch{return {...freshWork(),character:w.character};}
}
function workLockActive() {return work.active&&work.expiresAt>Date.now();}
function workBusyElsewhere() {return posing()||avatarBusy||walk.busy||GAMES.has(activity.proc)||(import_node_fs.existsSync(WORK_FLAG)&&activity.idleSec<30);}
async function driveWork(ctx,db,now=Date.now()) {
  const observed=work.observed||avatarState().state;
  if(!db.work.on||work.expiresAt<=now||!work.active){
    // Release only a state this studio actually observed and still owns.
    // A native action_end transition or another motion wins without override.
    if(work.confirmed&&work.confirmed===observed&&ownedWorkState(observed)&&commandsStatus(ctx).anim_play.listening&&!workBusyElsewhere()){
      const f=basePackFile();let done="idle";
      try {if(work.failed&&f&&tableRegion(import_node_fs.readFileSync(f,"utf8"),"states.shrug"))done="shrug";}catch{}
      await ctx.fireTrigger("anim_play",{state:done}).catch(()=>{});
    }
    work={...work,active:false,requested:"",confirmed:"",kind:"",expiresAt:0,ended:false,failed:false,manual:false};writeWorkStatus();return;
  }
  const diagnostic=workDiagnostic(db,ctx);
  if(diagnostic.status!=="ready"||workBusyElsewhere()){writeWorkStatus({...work,active:false});return;}
  const target=work.kind&&db.work.kinds[work.kind]?workState(work.kind):WORK_STATE;
  if(work.confirmed===target||work.requested===target){writeWorkStatus();return;}
  if(!allowedWorkStart(observed)){writeWorkStatus({...work,active:false});return;}
  work.requested=target;work.confirmed="";writeWorkStatus();
  try{await ctx.fireTrigger("anim_play",{state:target});}
  catch{work.requested="";work.active=false;writeWorkStatus();}
}
async function workTick(ctx) {
  if(workTickBusy)return;workTickBusy=true;
  try{const db=loadDb(),character=activeCharacter();if(work.character!==character){work={...freshWork(),character};writeWorkStatus();}work=consumeWorkLog(work,db.work);await driveWork(ctx,db);}
  finally{workTickBusy=false;}
}
async function cueWorkTest(ctx,kind) {
  const db=loadDb(),diag=workDiagnostic(db,ctx);
  if(diag.status!=="ready")throw new Error(`Work unavailable: ${diag.status}; enable Work, Apply, and create animation commands if needed. ${diag.issue||""}`);
  if(kind&&!db.work.kinds[kind])throw new Error("This work type is disabled");
  if(workBusyElsewhere()||work.active||!allowedWorkStart(avatarState().state))throw new Error("Avatar is busy");
  const target=kind?workState(kind):WORK_STATE,now=Date.now();
  if(!diag.states.includes(target))throw new Error("Work state is missing; Apply first");
  work=consumeWorkLog({...work,character:activeCharacter()},db.work,now);
  work={...work,active:true,kind,requested:target,confirmed:"",manual:true,lastSignal:now,expiresAt:now+WORK_MANUAL,observed:avatarState().state};writeWorkStatus();
  try{await ctx.fireTrigger("anim_play",{state:target});}catch(e){work.active=false;work.requested="";writeWorkStatus();throw e;}
  return {ok:true,status:"dispatched",state:target};
}

// ── the two Astra commands that act on this plugin's triggers ───────────────
// Astra reads commands.json when it starts and does not write it back on its own, so the commands are
// added to the file and appear after Astra is restarted.
var COMMANDS = import_node_path.join(CFG, "commands.json");
var TRIGGER_PREFIX = "plugin__anim_studio__";

function commandSpecs(ru) {
  return [
    { trigger: "anim_play", name: ru ? "Anim Studio: сыграть анимацию" : "Anim Studio: play an animation",
      action: { mode: "state", state: "{state}", trigger: "", type: "companion_animation" } },
    { trigger: "anim_say", name: ru ? "Anim Studio: сказать фразу" : "Anim Studio: say a phrase",
      action: { text: "{text}", tts_pitch: 1, tts_speed: 0.85, type: "speak", use_settings_voice: false, voices: {} } }
  ];
}
var COMMAND_TRIGGERS = ["anim_play", "anim_say"];

function readCommands() {
  try {
    return JSON.parse(import_node_fs.readFileSync(COMMANDS, "utf8").replace(/^﻿/, ""));
  } catch {
    return null;
  }
}

function commandsStatus(ctx) {
  const list = readCommands() || [];
  const active = [...(ctx?.activeTriggers || [])];
  const out = {};
  for (const t of COMMAND_TRIGGERS) {
    const inFile = list.some((c) => (c.triggers || []).some((x) => x.handler_id === TRIGGER_PREFIX + t));
    out[t] = { inFile, listening: active.some((a) => a === t || a === TRIGGER_PREFIX + t) };
  }
  return out;
}

function createCommands(ctx) {
  const list = readCommands();
  if (!Array.isArray(list)) throw new Error(`cannot read ${COMMANDS}`);
  const have = commandsStatus(ctx);
  const stamp = new Date().toISOString();
  let added = 0;
  commandSpecs(ctx?.language === "ru").forEach((spec, i) => {
    if (have[spec.trigger].inFile) return;
    const handler = TRIGGER_PREFIX + spec.trigger;
    const t = Date.now() + i;
    const tn = `node_1_${t}`, an = `node_2_${t}`, edge = `xy-edge__${tn}-${an}`;
    list.push({
      actions: [spec.action], created_at: stamp, description: "Created by the Anim Studio plugin", editor_mode: "graph",
      enabled: true, execution: {}, id: globalThis.crypto.randomUUID(), name: spec.name, priority: 4,
      slash_description: "", slash_enabled: false, tags: [],
      triggers: [{ config: {}, handler_id: handler, type: "dynamic" }], updated_at: stamp,
      workflow: {
        edge_order: [edge],
        edges: { [edge]: { id: edge, source_node: tn, source_port: "default", target_node: an, target_port: "default" } },
        nodes: {
          [tn]: { data: { config: {}, trigger_type: handler }, id: tn, label: "", node_type: "trigger", position_x: 0, position_y: 0 },
          [an]: { data: { action: spec.action, action_type: spec.action.type, config: spec.action, wait_for_completion: "false" },
            id: an, label: "", node_type: "action", position_x: 360, position_y: 0 }
        }
      }
    });
    added++;
  });
  if (added) {
    if (!import_node_fs.existsSync(COMMANDS + ".before-anim-studio")) import_node_fs.copyFileSync(COMMANDS, COMMANDS + ".before-anim-studio");
    import_node_fs.writeFileSync(COMMANDS, JSON.stringify(list, null, 2));
  }
  return { added, commands: commandsStatus(ctx) };
}

// ── the editor: the page previews the clip on her own model ─────────────────
// Files go to the page in pieces (a model can be 75 MB): a blob is a token for a buffer or a file.
var blobs = new Map();
var BLOB_CHUNK = 1 << 20;

function putBlob(value) {
  const token = globalThis.crypto.randomUUID();
  blobs.set(token, value);
  if (blobs.size > 12) blobs.delete(blobs.keys().next().value); // the oldest previews go
  const size = Buffer.isBuffer(value) ? value.length : import_node_fs.statSync(value).size;
  return { token, size };
}

function readBlob({ token, offset = 0 }) {
  const v = blobs.get(String(token));
  if (v === undefined) throw new Error("expired");
  if (!Number.isSafeInteger(offset) || offset < 0) throw new Error("invalid blob offset");
  if (Buffer.isBuffer(v)) return { data: v.subarray(offset, offset + BLOB_CHUNK).toString("base64") };
  const fd = import_node_fs.openSync(v, "r");
  try {
    const buf = Buffer.alloc(BLOB_CHUNK);
    const n = import_node_fs.readSync(fd, buf, 0, BLOB_CHUNK, offset);
    return { data: buf.subarray(0, n).toString("base64") };
  } finally {
    import_node_fs.closeSync(fd);
  }
}

// Resolve only the active character's declared local VRM. Do not silently show another
// avatar when a built-in character or a missing model cannot be read. The editor can
// instead accept a local VRM picked expressly by the user (in the browser).
function editorModel() {
  const chars = listCharacters();
  const id = chars.active || chars.list.find((c) => c.attached)?.id;
  if (!id || !chars.list.some((c) => c.id === id))
    throw new Error("Active character has no local VRM configuration");
  const c = readCharacter(id);
  const model = c.model;
  if (!model || /^builtin:/i.test(model)) throw new Error("Active character has no local VRM file");
  const candidates = import_node_path.isAbsolute(model) ? [model] : [
    import_node_path.resolve(PACK_ROOT, model),
    import_node_path.resolve(import_node_path.dirname(c.file), model)
  ];
  const file = candidates.find((f) => {
    if (!/\.vrm$/i.test(f)) return false;
    try { return import_node_fs.statSync(f).isFile(); } catch { return false; }
  });
  if (!file) throw new Error("Active character's VRM file is missing");
  const stat = import_node_fs.statSync(file);
  // Identify the actual file (including the character id) without leaking its path
  // through the bridge. ctime also changes if a same-size file is overwritten.
  const key = createHash("sha256").update(JSON.stringify([id, file, stat.size, stat.mtimeMs, stat.ctimeMs])).digest("hex");
  return { file, name: c.name, key };
}

// Creating a new standalone animation doesn't need a model. Return the same
// optional local preview descriptor as editorOpen, with a clear missing-model
// message. The draft never contains any model path, mesh or raw bind transform.
function editorCreateInfo() {
  let model = null, modelError = "";
  try { const m=editorModel();model={...putBlob(m.file),name:m.name,key:m.key}; }
  catch(e) {modelError=e.message||String(e);}
  return {model,modelError,bones:POSE_BONES,faces:POSE_FACES,limits:POSE_LIMITS};
}
function editorCreate(p) {
  const validated=validatePoseCreate(p),buf=poseToVrma(p,{glbAdder,writeGlb});
  const db=loadDb();
  // Use an unpredictable safe basename, independent of the display title, and
  // check both the registry and possible orphan files before calling importFile.
  let id="",file="";
  for(let i=0;i<8;i++){
    id="pose_"+globalThis.crypto.randomUUID().replace(/-/g,"").slice(0,24);file=id+".vrma";
    const collision=db.anims.some(a=>a.id===id||a.file===file||a.clipFile===file)||[ORIG,CLIPS].some(dir=>import_node_fs.existsSync(import_node_path.join(dir,file)));
    if(!collision)break;
    id="";
  }
  if(!id)throw new Error("Could not allocate a new animation file");
  const dir=import_node_fs.mkdtempSync(import_node_path.join(import_node_os.tmpdir(),"anim-studio-pose-"));
  try {
    const source=import_node_path.join(dir,file);
    import_node_fs.writeFileSync(source,buf,{flag:"wx"});
    // A user-authored pelvic translation is intentional root motion. Keep it:
    // importing as in-place would silently clamp X/Z to the first sample.
    const result=importFile({path:source,title:validated.title,inplace:!validated.usesHipsTranslation});
    return {added:result.added};
  } finally {import_node_fs.rmSync(dir,{recursive:true,force:true});}
}

// Only read a registered library item, never a caller-provided path. Prefer
// the exact materialized clip used by Astra (which already contains applied
// mirror/trim/offset/fingers/in-place settings). FBX is available here only
// when the existing editor has already produced a real VRMA clip.
function registeredVrmaFile(dir,name){
    if(typeof name!=="string"||!name||name.includes("/")||name.includes("\\")||name.includes("..")||!name.toLowerCase().endsWith(".vrma"))return null;
    const file=import_node_path.join(dir,name);
    try {
      const st=import_node_fs.lstatSync(file);
      if(!st.isFile()||st.isSymbolicLink()||st.size<28||st.size>64*1024*1024)return null;
      const real=import_node_fs.realpathSync(file),base=import_node_fs.realpathSync(dir);
      return import_node_path.dirname(real)===base?file:null;
    } catch {return null;}
}
function poseImportFile(a) {
  if(!a || !["vrma","fbx"].includes(a.kind))return null;
  const effective=registeredVrmaFile(CLIPS,a.clipFile||clipFileOf(a));
  if(effective)return effective;
  if(a.kind==="vrma"&&!a.inplace&&!touchedUp(a))return registeredVrmaFile(ORIG,a.file);
  return null;
}
// Only registered, bounded GLB JSON headers; no need to read binary data for credits.
function registeredCreditJson(file){
 if(!file)return null;let fd;
 try{fd=import_node_fs.openSync(file,import_node_fs.constants.O_RDONLY|(import_node_fs.constants.O_NOFOLLOW||0));const st=import_node_fs.fstatSync(fd),head=Buffer.alloc(20);if(!st.isFile()||st.size>64*1024*1024||import_node_fs.readSync(fd,head,0,20,0)!==20||head.readUInt32LE(0)!==0x46546c67||head.readUInt32LE(4)!==2||head.readUInt32LE(16)!==0x4e4f534a)return null;const length=head.readUInt32LE(12);if(length<2||length>4*1024*1024||length>st.size-20)return null;const bytes=Buffer.alloc(length);let got=0;while(got<length){const n=import_node_fs.readSync(fd,bytes,got,length-got,20+got);if(!n)return null;got+=n;}return JSON.parse(bytes.toString("utf8"));}catch{return null;}finally{if(fd!==undefined)import_node_fs.closeSync(fd);}
}
function originalCredits(a){return cleanSourceCredits([...(a.community?[{author:a.community.author,credits:`Community catalogue licence: ${a.community.license}`}]:[]),...creditsFromFile(registeredCreditJson(registeredVrmaFile(ORIG,a.file)))]);}
// Transactional library registration: all requested bytes were independently verified
// before this function. Do not write pack or overwrite a pre-existing filename.
function commitCommunityClips(verified,revision){
  let originalDb=null;if(import_node_fs.existsSync(DB_PATH)){const st=import_node_fs.lstatSync(DB_PATH);if(!st.isFile()||st.isSymbolicLink()||st.size>32*1024*1024)throw Error("Unsafe animation registry");originalDb=import_node_fs.readFileSync(DB_PATH);try{const j=JSON.parse(originalDb.toString("utf8"));if(!j||typeof j!=="object"||!Array.isArray(j.anims))throw Error();}catch{throw Error("Invalid animation registry; no files added");}}
  const db=loadDb(),added=[],existing=[],newFiles=[],targets=[];let dbTemp=null,dbTempCreated=false,committed=false;
  for(const {entry,bytes} of verified){community.current(entry.id,revision);const old=db.anims.find(a=>a.community?.sha256===entry.sha256);
    if(old){const file=registeredVrmaFile(ORIG,old.file);if(!file||import_node_fs.statSync(file).size!==bytes.length||createHash("sha256").update(import_node_fs.readFileSync(file)).digest("hex")!==entry.sha256)throw Error("Existing community clip has missing or changed original; no collection items were added");existing.push(old);continue;}
    let id,file;for(let i=0;i<8;i++){id="community_"+globalThis.crypto.randomUUID().replace(/-/g,"").slice(0,24);file=id+".vrma";if(!db.anims.some(a=>a.id===id||a.file===file||a.clipFile===file)&&!targets.some(t=>t.file===file)&&![ORIG,CLIPS].some(dir=>import_node_fs.existsSync(import_node_path.join(dir,file))))break;file=null;}
    if(!file)throw Error("Could not allocate a unique animation filename");const item={id,title:entry.title,file,clipFile:file,kind:"vrma",duration:Math.round(entry.duration*1000)/1000,inplace:false,enabled:true,speed:1,exprWeight:1,fingers:0,idle:{on:false,weight:.15},music:{slow:false,mid:false,fast:false},addedAt:Date.now(),favorite:false,community:{id:entry.id,sha256:entry.sha256,author:entry.author,license:entry.license,description:entry.description,...(entry.sourceUrl?{sourceUrl:entry.sourceUrl}:{}),...(entry.collection?{collection:entry.collection}:{})}};item.category=guessCategory(item);targets.push({file,bytes,item});db.anims.push(item);added.push(item);
  }
  if(!targets.length)return {added,existing};
  try{for(const dir of [STUDIO,CLIPS,ORIG]){import_node_fs.mkdirSync(dir,{recursive:true});const st=import_node_fs.lstatSync(dir);if(!st.isDirectory()||st.isSymbolicLink())throw Error("Unsafe local animation directory");}
    if(import_node_fs.existsSync(DB_PATH)){const st=import_node_fs.lstatSync(DB_PATH);if(!st.isFile()||st.isSymbolicLink())throw Error("Unsafe animation registry");}
    for(const t of targets)for(const dir of [ORIG,CLIPS]){const dest=import_node_path.join(dir,t.file),fd=import_node_fs.openSync(dest,"wx");newFiles.push(dest);try{import_node_fs.writeFileSync(fd,t.bytes);import_node_fs.fsyncSync(fd);}finally{import_node_fs.closeSync(fd);}}
    dbTemp=DB_PATH+".community-"+globalThis.crypto.randomUUID()+".tmp";const fd=import_node_fs.openSync(dbTemp,"wx");dbTempCreated=true;try{import_node_fs.writeFileSync(fd,JSON.stringify(db,null,2));import_node_fs.fsyncSync(fd);}finally{import_node_fs.closeSync(fd);}if(originalDb?!import_node_fs.existsSync(DB_PATH)||!import_node_fs.readFileSync(DB_PATH).equals(originalDb):import_node_fs.existsSync(DB_PATH))throw Error("Animation registry changed during registration; no new clips added");import_node_fs.renameSync(dbTemp,DB_PATH);committed=true;return {added,existing};
  }finally{if(!committed){for(const f of newFiles)try{import_node_fs.unlinkSync(f);}catch{}if(dbTempCreated&&dbTemp)try{import_node_fs.unlinkSync(dbTemp);}catch{}}}
}
function readCommunityShareClip(id){
  const a=loadDb().anims.find(x=>x.id===id);if(!a)throw Error("Animation not found");if(a.community)throw Error("This clip is already from the community. Share its original catalogue link instead.");const file=poseImportFile(a);if(!file)throw Error("Only a registered standalone VRMA can be shared");const fd=import_node_fs.openSync(file,import_node_fs.constants.O_RDONLY|(import_node_fs.constants.O_NOFOLLOW||0));
  try{const st=import_node_fs.fstatSync(fd);if(!st.isFile()||st.size>10*1024*1024||st.size<28)throw Error("Community VRMA must be at most 10 MiB");const bytes=Buffer.alloc(st.size);let off=0;while(off<bytes.length){const got=import_node_fs.readSync(fd,bytes,off,bytes.length-off,off);if(!got)throw Error("Incomplete local VRMA");off+=got;}return bytes;}finally{import_node_fs.closeSync(fd);}
}
function writeCommunitySubmission(prepared){const dir=import_node_path.join(STUDIO,"community-submissions");import_node_fs.mkdirSync(STUDIO,{recursive:true});if(import_node_fs.existsSync(dir)){const s=import_node_fs.lstatSync(dir);if(!s.isDirectory()||s.isSymbolicLink())throw Error("Unsafe submission folder");}else import_node_fs.mkdirSync(dir);const name="submission-"+globalThis.crypto.randomUUID()+".zip",output=import_node_path.join(dir,name);try{import_node_fs.writeFileSync(output,prepared.zip,{flag:"wx"});}catch(e){if(e.code!=="EEXIST")try{import_node_fs.unlinkSync(output);}catch{}throw e;}return {file:output,name,form:COMMUNITY_FORM,manifest:prepared.manifest};}
// Scene compiler only reads selected registered VRMA bytes. No native model or pack writes.
function sceneAvailable(){return {items:loadDb().anims.filter(a=>a.kind==="vrma"&&poseImportFile(a)).map(a=>({id:a.id,title:plainCredit(a.title,80)||"Animation",duration:Number(a.duration)||0,speed:Math.max(.25,Math.min(3,Number(a.speed)||1)),community:a.community?{author:plainCredit(a.community.author,120),license:plainCredit(a.community.license,80)}:null})),limits:SCENE_LIMITS};}
function sceneCompile(p){const spec=cleanSceneSpec(p),db=loadDb(),sources=new Map();let total=0;
 for(const step of spec.steps){if(sources.has(step.id))continue;const a=db.anims.find(x=>x.id===step.id&&x.kind==="vrma"),file=poseImportFile(a);if(!a||!file)throw Error("Scene source is missing or not a registered VRMA");const fd=import_node_fs.openSync(file,import_node_fs.constants.O_RDONLY|(import_node_fs.constants.O_NOFOLLOW||0));let bytes;try{const st=import_node_fs.fstatSync(fd);if(!st.isFile()||st.size<28||st.size>SCENE_LIMITS.maxSourceBytes)throw Error("Scene source must be a VRMA up to 10 MiB");total+=st.size;if(total>SCENE_LIMITS.totalSourceBytes)throw Error("Scene source total exceeds 40 MiB");bytes=Buffer.alloc(st.size);let got=0;while(got<bytes.length){const n=import_node_fs.readSync(fd,bytes,got,bytes.length-got,got);if(!n)throw Error("Scene source changed during read");got+=n;}}finally{import_node_fs.closeSync(fd);}sources.set(step.id,{bytes,title:a.title,sourceCredits:cleanSourceCredits([...originalCredits(a),...creditsFromFile(readGlb(bytes).json)]),license:a.community?.license,priorSceneSources:motionMetadata(readGlb(bytes).json).sceneSources});}
 return {...compileScene(spec,sources,{glbAdder,writeGlb,readGlb}),title:spec.title};
}
function sceneClose(token){const s=sceneSessions.get(token);if(s?.blob)blobs.delete(s.blob);sceneSessions.delete(token);return {ok:true};}
function sceneSession(token){const s=sceneSessions.get(token);if(!s||s.expires<Date.now()){sceneClose(token);throw Error("Scene preview expired; build again");}return s;}
function scenePreview(p){const compiled=sceneCompile(p);for(const [id,s] of sceneSessions)if(s.expires<Date.now())sceneClose(id);while(sceneSessions.size>=2)sceneClose(sceneSessions.keys().next().value);const token="scene:"+globalThis.crypto.randomUUID();sceneSessions.set(token,{...compiled,expires:Date.now()+10*60*1000});const {duration,frames,warnings,segments,title,plan}=compiled;return {token,duration,frames,warnings,segments,title,plan};}
function sceneSave(p){let c;if(p?.token!==undefined){if(Object.keys(p).some(k=>k!=="token"))throw Error("Invalid scene export request");c=sceneSession(p.token);if(c.saved){const existing=loadDb().anims.find(a=>a.id===c.saved.id);if(existing)return {added:[existing],duration:c.duration,warnings:c.warnings};}}else c=sceneCompile(p);
 // New registry item with exact preview bytes, immutable sources, no apply.
 let originalDb=null;if(import_node_fs.existsSync(DB_PATH)){const st=import_node_fs.lstatSync(DB_PATH);if(!st.isFile()||st.isSymbolicLink()||st.size>32*1024*1024)throw Error("Unsafe animation registry");originalDb=import_node_fs.readFileSync(DB_PATH);try{const j=JSON.parse(originalDb.toString("utf8"));if(!j||typeof j!=="object"||!Array.isArray(j.anims))throw Error();}catch{throw Error("Invalid animation registry; no files added");}}
 const db=loadDb();let id,file;for(let i=0;i<8;i++){id="scene_"+globalThis.crypto.randomUUID().replace(/-/g,"").slice(0,24);file=id+".vrma";if(!db.anims.some(a=>a.id===id||a.file===file||a.clipFile===file)&&![ORIG,CLIPS].some(dir=>import_node_fs.existsSync(import_node_path.join(dir,file))))break;file=null;}if(!file)throw Error("Could not allocate scene filename");const item={id,title:c.title,file,clipFile:file,kind:"vrma",duration:Math.round(c.duration*1000)/1000,inplace:false,enabled:true,speed:1,exprWeight:1,fingers:0,idle:{on:false,weight:.15},music:{slow:false,mid:false,fast:false},addedAt:Date.now(),favorite:false,scene:{clips:c.plan.length}};item.category=guessCategory(item);db.anims.push(item);const newFiles=[];let dbTemp=null,created=false,committed=false;
 try{for(const dir of [STUDIO,CLIPS,ORIG]){import_node_fs.mkdirSync(dir,{recursive:true});const st=import_node_fs.lstatSync(dir);if(!st.isDirectory()||st.isSymbolicLink())throw Error("Unsafe animation directory");}for(const dir of [ORIG,CLIPS]){const dest=import_node_path.join(dir,file),fd=import_node_fs.openSync(dest,"wx");newFiles.push(dest);try{import_node_fs.writeFileSync(fd,c.bytes);import_node_fs.fsyncSync(fd);}finally{import_node_fs.closeSync(fd);}}dbTemp=DB_PATH+".scene-"+globalThis.crypto.randomUUID()+".tmp";const fd=import_node_fs.openSync(dbTemp,"wx");created=true;try{import_node_fs.writeFileSync(fd,JSON.stringify(db,null,2));import_node_fs.fsyncSync(fd);}finally{import_node_fs.closeSync(fd);}if(originalDb?!import_node_fs.existsSync(DB_PATH)||!import_node_fs.readFileSync(DB_PATH).equals(originalDb):import_node_fs.existsSync(DB_PATH))throw Error("Animation registry changed during scene export");import_node_fs.renameSync(dbTemp,DB_PATH);committed=true;if(p?.token)c.saved=item;return {added:[item],duration:c.duration,warnings:c.warnings};}finally{if(!committed){for(const f of newFiles)try{import_node_fs.unlinkSync(f);}catch{}if(created&&dbTemp)try{import_node_fs.unlinkSync(dbTemp);}catch{}}}
}
function poseImportList() {
  const items=loadDb().anims.filter(a=>!!poseImportFile(a)).map(a=>({
    id:a.id,title:a.title,duration:Number(a.duration)||0,kind:a.kind,
    speed:Number(a.speed)||1,inplace:!!a.inplace,edited:!!touchedUp(a)
  }));
  return {items};
}
function poseImport(p) {
  if(!p||typeof p.id!=="string"||!p.id||p.id.length>200||Object.keys(p).some(k=>!["id","maxKeys","start","end"].includes(k)))throw Error("Invalid pose import selection");
  const a=loadDb().anims.find(a=>a.id===p.id),file=poseImportFile(a);
  if(!file)throw Error("Registered VRMA clip is unavailable. Convert the animation to VRMA or restore the original library clip first.");
  // Recheck the opened file and cap the exact bytes read. No library mutation.
  const fd=import_node_fs.openSync(file,import_node_fs.constants.O_RDONLY|(import_node_fs.constants.O_NOFOLLOW||0));
  try {
    const st=import_node_fs.fstatSync(fd);
    if(!st.isFile()||st.size<28||st.size>64*1024*1024)throw Error("Invalid registered VRMA file");
    const buf=Buffer.alloc(st.size);let got=0;
    while(got<buf.length){const n=import_node_fs.readSync(fd,buf,got,buf.length-got,got);if(!n)throw Error("Registered VRMA changed during import; try again");got+=n;}
    return {...importPoseVrma(buf,{title:a.title,maxKeys:p.maxKeys,start:p.start,end:p.end,speed:a.speed,sourceKind:a.kind}),sourceCredits:cleanSourceCredits([...originalCredits(a),...creditsFromFile(readGlb(buf).json)])};
  }finally{import_node_fs.closeSync(fd);}
}

// what the editor may change, from what the page sent
function cleanEdit(e = {}) {
  const num = (x, lo, hi) => Math.max(lo, Math.min(hi, Number(x) || 0));
  const keys = (list, n) => (Array.isArray(list) ? list.filter((k) => Array.isArray(k) && k.length === n).map((k) => k.map(Number)).slice(0, 200) : []);
  const out = {};
  if (e.mirror) out.mirror = true;
  if (Array.isArray(e.trim) && e.trim.length === 2) out.trim = [num(e.trim[0], 0, 3600), num(e.trim[1], 0, 3600)];
  const bones = Object.fromEntries(Object.entries(e.bones || {}).map(([b, k]) => [b, keys(k, 4)]).filter(([b, k]) => /^[a-zA-Z]+$/.test(b) && k.length));
  if (Object.keys(bones).length) out.bones = bones;
  const face = Object.fromEntries(Object.entries(e.face || {}).map(([x, k]) => [x, keys(k, 2)]).filter(([x, k]) => /^[a-zA-Z0-9_]+$/.test(x) && k.length));
  if (Object.keys(face).length) out.face = face;
  return out;
}

// the anim as the editor would leave it: its own settings with the page's changes on top
function editedAnim(a, p = {}) {
  const b = { ...a };
  if ("fingers" in p) b.fingers = Math.max(0, Math.min(60, Number(p.fingers) || 0));
  if ("expr" in p) b.expr = EXPRESSIONS.includes(p.expr) ? p.expr : undefined;
  if ("inplace" in p) b.inplace = !!p.inplace;
  if ("edit" in p) b.edit = cleanEdit(p.edit);
  return b;
}

// ── state for the page ──────────────────────────────────────────────────────

// ── stickers: the avatar in a pose, shot with a transparent background, for Telegram ──
// For each pose: she plays it, holds a moment, and sticker.ps1 shoots her window over a black and a white
// sheet — the difference is the transparency. 512×512 PNG, an optional caption, emoji for the sticker bot.
var STICKERS = import_node_path.join(import_node_os.homedir(), "Documents", "Anim Studio", "stickers");
// suggested poses: Astra's usual state names and words for them; only the ones her pack has are offered
var STICKER_IDEAS = [
  { state: "hello", text: "Привет!", emoji: "👋" }, { state: "wave", text: "Привет!", emoji: "👋" }, { state: "shy", text: "Ой…", emoji: "😳" },
  { state: "think", text: "Хм…", emoji: "🤔" }, { state: "clap", text: "Ура!", emoji: "👏" }, { state: "yay", text: "Ура!", emoji: "🎉" },
  { state: "excited", text: "Вау!", emoji: "🤩" }, { state: "sad", text: "Грустно", emoji: "😢" }, { state: "yawn", text: "Спать…", emoji: "😴" },
  { state: "heart", text: "Люблю!", emoji: "❤️" }, { state: "peace", text: "", emoji: "✌️" }, { state: "spin", text: "", emoji: "💃" },
  { state: "stretch", text: "Устала", emoji: "🥱" }, { state: "relief", text: "Фух!", emoji: "😮‍💨" }, { state: "shrug", text: "Ну…", emoji: "🤷" },
  { state: "angry", text: "Хмф!", emoji: "😤" }, { state: "laugh", text: "Ха-ха!", emoji: "😂" }, { state: "idle", text: "", emoji: "🙂" }
];
// the states her pack has (own pack — read from it; built in — the usual ones) and Anim Studio's own
function stickerStates() {
  const have = new Set();
  const f = basePackFile();
  try {
    if (f) for (const m of import_node_fs.readFileSync(f, "utf8").matchAll(/^\[states\.([^\].]+)\]/gm)) have.add(m[1]);
  } catch {}
  const own = loadDb().anims.filter((a) => a.enabled !== false).map((a) => ({ state: "as_" + a.id, title: a.title }));
  const known = STICKER_IDEAS.filter((x) => (f ? have.has(x.state) : true));
  return { ideas: known, own, builtIn: !f, all: [...have].sort(), folder: STICKERS };
}
var stickerJob = { state: "idle", done: 0, total: 0, files: [], folder: "", error: "" };
// The shooter: one PowerShell for the whole set, compiled before the first pose, so each shot is taken
// the moment it is asked for (a pose lasts a second or two)
function startShooter() {
  const file = import_node_path.join(import_node_os.tmpdir(), "anim-studio-sticker.ps1");
  import_node_fs.writeFileSync(file, "\ufeff" + STICKER_PS, "utf8");
  const p = import_node_child_process.spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-STA", "-ExecutionPolicy", "Bypass", "-File", file],
    { windowsHide: true, stdio: ["pipe", "pipe", "pipe"], env: { ...process.env, ST_SIZE: "512" } });
  const waiting = [];
  let buf = "", err = "";
  p.stdout.setEncoding("utf8");
  p.stdout.on("data", (d) => {
    buf += d;
    let k;
    while ((k = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, k).trim();
      buf = buf.slice(k + 1);
      if (line) waiting.shift()?.(line);
    }
  });
  p.stderr.on("data", (d) => (err = (err + d).slice(-400)));
  p.on("exit", () => { for (const w of waiting.splice(0)) w(`err|${err.trim().split(/\r?\n/).pop() || "снимок не получился"}`); });
  p.stdin.on("error", () => {});
  const next = (ms) => new Promise((resolve) => {
    const t = setTimeout(() => resolve("err|нет ответа"), ms);
    waiting.push((l) => { clearTimeout(t); resolve(l); });
  });
  const ready = next(60000);
  return {
    ready,
    shoot(out, crop, text, mark) {
      const answer = next(20000);
      p.stdin.write([out, crop, text, mark].map((x) => String(x).replace(/[\t\r\n]/g, " ")).join("\t") + "\n");
      return answer.then((line) => {
        if (line.startsWith("ok")) return line;
        throw new Error(line === "none" ? "Аватар не запущен: включи его в Astra и попробуй снова." : line.startsWith("err|empty") ? "Аватара не видно на снимке: он за краем экрана или свёрнут." : line.replace(/^err\|/, "") || "снимок не получился");
      });
    },
    close() { try { p.stdin.end(); } catch {} setTimeout(() => { try { p.kill(); } catch {} }, 1500); }
  };
}
// While stickers are being made nothing else moves her: Anim Studio's own life, walks, mouse, sleep and
// work wait, and a flag file tells other plugins (Companion Life) she is posing
var POSE_FLAG = import_node_path.join(process.env.APPDATA || "", "astra", "avatar_pose.on");
var posing = () => stickerJob.state === "running";
async function makeStickers(ctx, items, crop, holdMs) {
  const list = (Array.isArray(items) ? items : []).slice(0, 30).map((x) => ({ state: String(x?.state || "").replace(/[^\w.-]/g, "").slice(0, 60), text: String(x?.text || "").replace(/[\r\n\t]/g, " ").trim().slice(0, 24), emoji: String(x?.emoji || "🙂").slice(0, 8) })).filter((x) => x.state);
  if (!list.length) throw new Error("Выбери хотя бы одну позу.");
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  const folder = import_node_path.join(STICKERS, stamp);
  import_node_fs.mkdirSync(folder, { recursive: true });
  Object.assign(stickerJob, { state: "running", done: 0, total: list.length, files: [], folder, error: "" });
  const cropOk = ["full", "waist", "face"].includes(crop) ? crop : "waist";
  const hold = Math.max(200, Math.min(5000, Number(holdMs) || 900));
  const shooter = startShooter();
  try { import_node_fs.writeFileSync(POSE_FLAG, String(Date.now())); } catch {}
  try {
    const r = await shooter.ready;
    if (r !== "ready") throw new Error(r.replace(/^err\|/, "") || "съёмка не запустилась");
    // she stands still first, so the first pose starts from rest
    await ctx.fireTrigger("anim_play", { state: "idle" }).catch(() => {});
    await new Promise((res) => setTimeout(res, 700));
    for (const [i, x] of list.entries()) {
      await ctx.fireTrigger("anim_play", { state: x.state }).catch(() => {});
      await new Promise((res) => setTimeout(res, hold));
      const name = `${String(i + 1).padStart(2, "0")}-${x.state}.png`;
      await shooter.shoot(import_node_path.join(folder, name), cropOk, x.text, "Taill");
      stickerJob.files.push({ name, emoji: x.emoji, text: x.text });
      stickerJob.done = i + 1;
      try { import_node_fs.writeFileSync(POSE_FLAG, String(Date.now())); } catch {}
    }
    // for the sticker bot: which emoji goes with which file
    import_node_fs.writeFileSync(import_node_path.join(folder, "emoji.txt"), stickerJob.files.map((f) => `${f.name}\t${f.emoji}\t${f.text}`).join("\r\n"), "utf8");
    stickerJob.state = "done";
  } catch (e) {
    Object.assign(stickerJob, { state: "error", error: String(e?.message || e) });
  } finally {
    shooter.close();
    try { import_node_fs.unlinkSync(POSE_FLAG); } catch {}
    await ctx.fireTrigger("anim_play", { state: "idle" }).catch(() => {});
  }
}

function getState(ctx) {
  const db = loadDb();
  if (measureTempos(db)) saveDb(db);
  return {
    anims: db.anims, reroll: db.reroll || [20, 35], life: db.life, characters: listCharacters(), folder: STUDIO,
    catalog: catalogState(db,listCharacters()), fxDiagnostic: fxDiagnostic(db),
    period: currentPeriod(), periodHours: PERIOD_HOURS, commands: commandsStatus(ctx), outfit: db.outfit,
    fxIcons: Object.keys(FX_ICONS), fxHub: currentFxAvailability(), sleepDiagnostic: sleepDiagnostic(db,ctx), basePack: !!basePackFile(), ownPackable: !basePackFile() && canMakeOwnPack(),
    smoothDance: db.smoothDance, beatSync: db.beatSync, walk: db.walk, work: db.work, workDiagnostic:workDiagnostic(db,ctx), mouse: db.mouse, sleep: db.sleep
  };
}

export const app = plugin({
  id: "anim-studio",
  tools: {
    anim_studio_list: tool({
      description: "Anim Studio: lists the custom avatar animations the user installed and when each one plays (when bored / to music / its own state as_<id>). Список своих анимаций аватара и когда они играют.",
      input: s.object({}),
      run: async () => JSON.stringify(loadDb().anims.map((a) => ({
        title: a.title, state: "as_" + a.id, enabled: a.enabled, when_bored: a.idle?.on ? a.idle.weight : false,
        music: BANDS.filter((b) => a.music?.[b]), time_of_day: cleanTimes(a.times) || "any", in_character_pack: !!a.base
      })))
    })
  },
  triggers: {
    anim_play: { label: "Anim Studio: avatar plays a state ({state})", fields: [] },
    anim_say: { label: "Anim Studio: phrase to say ({text})", fields: [] }
  },
  onStart: async (ctx) => {
    if (process.platform === "win32") startWatch(ctx);
    try {
      const fixed = repairRetired();
      if (fixed.length) void ctx.info(`Anim Studio: repaired a missing built-in picture in ${fixed.join(", ")}`).catch(() => {});
    } catch {}
    // Astra may have been closed since another part of the day began
    setTimeout(() => timeTick().catch(() => {}), 15000).unref();
    setInterval(() => timeTick().catch(() => {}), 30000).unref();
    setInterval(() => workTick(ctx).catch(() => {}), 700).unref();
  },
  ui: {
    contributions: [{
      id: "anim-studio", slot: "page.custom", label: "Anim Studio",
      iconSvg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="4.5" r="2"/><path d="M12 7v6l-3 6M12 13l3 6M7 10l5-2 5 2"/></svg>',
      url: "index.html", width: 0, height: 0, transparent: true
    }],
    onCall: {
      getState: async (_p, ctx) => getState(ctx),
      catalogMeta: async (p) => catalogMeta(p),
      catalogView: async (p) => catalogView(p),
      importStarter: async (p) => importStarter(p),
      pickFile: async () => ({
        // a top-most owner keeps the dialog in front of the Astra window
        path: await powershell("[Console]::OutputEncoding=[Text.Encoding]::UTF8; Add-Type -AssemblyName System.Windows.Forms; $o=New-Object System.Windows.Forms.Form -Property @{TopMost=$true;ShowInTaskbar=$false;WindowState='Minimized'}; $d=New-Object System.Windows.Forms.OpenFileDialog; $d.Filter='Animations (*.vrma;*.fbx;*.glb;*.anim;*.unitypackage)|*.vrma;*.fbx;*.glb;*.anim;*.unitypackage|All files (*.*)|*.*'; if($d.ShowDialog($o) -eq 'OK'){Write-Output $d.FileName}; $o.Dispose()", 600000)
      }),
      inspectFile: async (p) => inspectFile(String(p.path || "")),
      importFile: async (p) => importFile(p),
      updateAnim: async (p) => {
        const db = loadDb();
        const a = db.anims.find((x) => x.id === p.id);
        if (!a) throw new Error("not found");
        const before = JSON.stringify([a.inplace, a.expr, a.exprWeight, a.fingers]);
        const patch = p.patch || {};
        for (const k of ["title", "enabled", "speed", "inplace"]) if (k in patch) a[k] = patch[k];
        // the tempo set by hand; empty goes back to the measured one
        if ("bpm" in patch) a.bpm = Number(patch.bpm) >= 40 && Number(patch.bpm) <= 240 ? Math.round(Number(patch.bpm)) : undefined;
        if ("base" in patch) a.base = !!patch.base;
        if (Array.isArray(patch.skip)) a.skip = patch.skip.map(String).filter(Boolean);
        if ("times" in patch) a.times = cleanTimes(patch.times);
        if ("expr" in patch) a.expr = EXPRESSIONS.includes(patch.expr) ? patch.expr : undefined;
        if ("fx" in patch) a.fx = FX_ICONS[patch.fx] ? patch.fx : undefined;
        if ("exprWeight" in patch) a.exprWeight = Math.max(0.1, Math.min(1, Number(patch.exprWeight) || 1));
        if ("fingers" in patch) a.fingers = Math.max(0, Math.min(60, Number(patch.fingers) || 0));
        if (patch.idle) a.idle = { ...a.idle, ...patch.idle };
        if (patch.music) a.music = { ...a.music, ...patch.music };
        if (before !== JSON.stringify([a.inplace, a.expr, a.exprWeight, a.fingers])) {
          const old = a.clipFile || a.file;
          writeClipFile(a);
          if (old !== a.clipFile && old !== a.file) import_node_fs.rmSync(import_node_path.join(CLIPS, old), { force: true });
        }
        saveDb(db);
        return a;
      },
      deleteAnim: async (p) => {
        const db = loadDb();
        const a = db.anims.find((x) => x.id === p.id);
        db.anims = db.anims.filter((x) => x.id !== p.id);
        for (const k of ["morning", "back", "evening", "night"]) if (db.life[k] === "as_" + p.id) db.life[k] = LIFE_DEFAULTS[k];
        saveDb(db);
        writePack(db); // the pack must not keep naming a clip whose file is about to go
        const gone = a && a.clipFile && a.clipFile !== a.file ? [import_node_path.join(CLIPS, a.clipFile)] : [];
        if (a && !db.anims.some((x) => x.file === a.file)) gone.push(import_node_path.join(CLIPS, a.file), import_node_path.join(ORIG, a.file));
        for (const f of gone) {
          try {
            import_node_fs.rmSync(f, { force: true });
          } catch {} // still open somewhere: the entry is gone, the file is merely left behind
        }
        return true;
      },
      setBeat: async (p) => {
        const db = loadDb();
        db.beatSync = !!p.on;
        saveDb(db);
        return db.beatSync;
      },
      setSmooth: async (p) => {
        const db = loadDb();
        db.smoothDance = !!p.on;
        saveDb(db);
        return db.smoothDance;
      },
      setReroll: async (p) => {
        const db = loadDb();
        db.reroll = [Math.max(5, Number(p.lo) || 20), Math.max(6, Number(p.hi) || 35)];
        saveDb(db);
        return db.reroll;
      },
      copyAnims: async (p) => copyAnimsFrom(String(p.target), String(p.source)),
      setCharacter: async (p) => {
        setAttached(String(p.id), !!p.on);
        return listCharacters();
      },
      setOutfit: async (p) => {
        const db = loadDb();
        const patch = p.patch || {};
        const ids = new Set(listCharacters().list.map((c) => c.id));
        const pick = (v) => (ids.has(String(v)) ? String(v) : "");
        if ("on" in patch) db.outfit.on = !!patch.on;
        for (const k of Object.keys(OUTFIT_DEFAULTS.time)) if (patch.time && k in patch.time) db.outfit.time[k] = pick(patch.time[k]);
        for (const k of Object.keys(OUTFIT_DEFAULTS.weather)) if (patch.weather && k in patch.weather) db.outfit.weather[k] = pick(patch.weather[k]);
        if (patch.city !== undefined) {
          db.outfit.place = String(patch.city).trim() ? await findPlace(String(patch.city).trim().slice(0, 80)) : null;
          weather = { at: 0, kind: "", key: "" };
        }
        db.outfit.last = ""; // a new rule applies at the next check
        saveDb(db);
        return db.outfit;
      },
      outfitWeather: async () => {
        const db = loadDb();
        const place = weatherPlace(db);
        return { place, kind: place ? await weatherNow(db).catch(() => "") : "" };
      },
      setLife: async (p) => {
        const db = loadDb();
        const patch = p.patch || {};
        for (const k of ["on", "voice"]) if (k in patch) db.life[k] = !!patch[k];
        for (const k of ["morning", "back", "evening", "night"]) if (k in patch) db.life[k] = String(patch[k] || "").trim().slice(0, 64);
        saveDb(db);
        return db.life;
      },
      setWalk: async (p) => {
        const db = loadDb();
        const patch = p.patch || {};
        if ("on" in patch) db.walk.on = !!patch.on;
        if ("peek" in patch) db.walk.peek = db.anims.some((a) => a.id === patch.peek) ? String(patch.peek) : "";
        if (Array.isArray(patch.styles)) db.walk = cleanWalk({ ...db.walk, styles: patch.styles.filter((x) => x?.id === BUILTIN_WALK || db.anims.some((a) => a.id === x?.id)) });
        if ("pace" in patch) db.walk.pace = Math.max(0.3, Math.min(3, Number(patch.pace) || 1));
        if (Array.isArray(patch.every)) {
          const lo = Math.max(1, Math.min(120, Number(patch.every[0]) || 3));
          db.walk.every = [lo, Math.max(lo, Math.min(240, Number(patch.every[1]) || lo))];
          walk.next = 0;
        }
        saveDb(db);
        return db.walk;
      },
      setMouse: async (p) => {
        const db = loadDb();
        const patch = p.patch || {};
        if ("on" in patch) db.mouse.on = !!patch.on;
        for (const k of ["near", "shake"]) if (k in patch) db.mouse[k] = String(patch[k] || "").trim().slice(0, 64);
        saveDb(db);
        return db.mouse;
      },
      setSleep: async (p) => {
        const db = loadDb();
        const patch = p.patch || {};
        if ("on" in patch) db.sleep.on = !!patch.on;
        if ("ignoreGlobalInput" in patch) db.sleep.ignoreGlobalInput = patch.ignoreGlobalInput === true;
        for (const k of ["from", "to"]) if (k in patch) db.sleep[k] = Math.max(0, Math.min(23, Math.round(Number(patch[k]) || 0)));
        if ("after" in patch) db.sleep.after = Math.max(1, Math.min(120, Math.round(Number(patch.after) || 5)));
        saveDb(db);
        return db.sleep;
      },
      testSleep: async (_p, ctx) => cueSleep(ctx,true),
      setWork: async (p) => {
        const db = loadDb();
        const patch = p.patch || {};
        if ("on" in patch) db.work.on = !!patch.on;
        for (const k of WORK_KINDS) if (patch.kinds && k in patch.kinds) db.work.kinds[k] = !!patch.kinds[k];
        if(patch.animations&&typeof patch.animations==="object")for(const k of ["default",...WORK_KINDS])if(k in patch.animations){const v=patch.animations[k];if(v==="")delete db.work.animations[k];else if(typeof v==="string"&&/^[\w-]{1,80}$/.test(v)&&!ownedWorkState(v))db.work.animations[k]=v;else throw new Error("Invalid work state");}
        saveDb(db);
        return db.work;
      },
      // a panel in her hands for a few seconds, as if Astra were doing that
      testWork: async (p, ctx) => cueWorkTest(ctx,WORK_KINDS.includes(p.kind)?p.kind:""),
      testWalk: async (p, ctx) => walkAct(ctx, String(p.what || "walk"), p.id ? String(p.id) : ""),
      walkPlace: async () => (walk.busy ? "busy" : walkPlace()),
      createCommands: async (_p, ctx) => createCommands(ctx),
      makeOwnPack: async () => makeOwnPack(),
      // editor: the clip as it is now, and before any edit (to compare), plus her model
      posePropNativeStatus: async () => posePropNativeStatus(PACK_ROOT,{characterValue,isVrmPack,rootEffect,workHub,effectRegion,readWithArray}),
      editorCreateInfo: async () => editorCreateInfo(),
      editorCreate: async (p) => editorCreate(p),
      // Explicit setup downloads only two fixed official URLs. Media is
      // decoded and analysed inside the webview, never passed to this bridge.
      captureSetupV2Probe: async () => captureSetupV2("probe",()=>captureAssets.status()),
      captureSetupV2Status: async () => captureSetupV2("status",()=>captureAssets.status()),
      captureSetupV2Start: async () => captureSetupV2("start",()=>captureAssets.startWait()),
      captureSetupV2Pick: async () => captureSetupV2("pick",()=>captureSetupPickNative()),
      captureSetupV2Cancel: async () => captureSetupV2("cancel",()=>captureAssets.cancel()),
      captureSetupV2Begin: async (p) => captureSetupV2("begin",()=>captureAssets.offlineBegin(p)),
      captureSetupV2Chunk: async (p) => captureSetupV2("chunk",()=>captureAssets.offlineChunk(p)),
      captureSetupV2Finish: async (p) => captureSetupV2("finish",()=>captureAssets.offlineFinish(p)),
      captureSetupStatus: async () => captureSetupLegacy(()=>captureAssets.status()),
      captureSetupStart: async () => captureSetupLegacy(()=>captureAssets.startWait()),
      captureSetupOfflinePick: async () => captureSetupLegacy(()=>captureSetupPickNative()),
      captureSetupOpenSource: async (p) => {
        if(!p||Object.keys(p).some(k=>k!=="id")||!["sdk","model"].includes(p.id))throw Error("Unknown official setup source");
        const url=p.id==="sdk"?CAPTURE_SDK.url:CAPTURE_MODEL.url;
        if(process.platform!=="win32")return {ok:false,url};
        return new Promise(resolve=>{const child=import_node_child_process.spawn("explorer.exe",[url],{detached:true,stdio:"ignore",shell:false});child.once("error",()=>resolve({ok:false,url}));child.once("spawn",()=>{child.unref();resolve({ok:true,url});});});
      },
      captureSetupOfflineBegin: async (p) => captureSetupLegacy(()=>captureAssets.offlineBegin(p)),
      captureSetupOfflineChunk: async (p) => captureSetupLegacy(()=>captureAssets.offlineChunk(p)),
      captureSetupOfflineFinish: async (p) => captureSetupLegacy(()=>captureAssets.offlineFinish(p)),
      captureSetupCancel: async () => captureSetupLegacy(()=>captureAssets.cancel()),
      captureAssetInfo: async (p) => {const blob=putBlob(captureAssets.asset(p?.id));captureBlobTokens.add(blob.token);if(captureBlobTokens.size>12)captureBlobTokens.delete(captureBlobTokens.values().next().value);return blob;},
      captureAssetRelease: async (p) => {const token=String(p?.token||"");if(captureBlobTokens.delete(token))blobs.delete(token);return {ok:true};},
      // Same explicit Windows browser-launch mechanism as other source links;
      // the caller cannot supply a URL or command. No consent or attachment data.
      communityOpenIssue: async p => {
        if(!p||Object.keys(p).some(k=>!["title","description"].includes(k))||typeof p.title!=="string"||p.title.length>400||typeof p.description!=="string"||p.description.length>1000)throw Error("Invalid prepared issue fields");
        const u=new URL(COMMUNITY_FORM);u.searchParams.set("title",p.title.replace(/[\u0000-\u001f\u007f]/g," ").slice(0,200));if(p.description)u.searchParams.set("description",p.description.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g," ").slice(0,1000));if(u.href.length>1800)u.searchParams.delete("description");
        if(process.platform!=="win32")return {ok:false,url:u.href};return new Promise(resolve=>{const child=import_node_child_process.spawn("explorer.exe",[u.href],{detached:true,stdio:"ignore",shell:false});child.once("error",()=>resolve({ok:false,url:u.href}));child.once("spawn",()=>{child.unref();resolve({ok:true});});});
      },
      communityRefresh: async () => ({...await community.refresh(),repo:COMMUNITY_REPO,form:COMMUNITY_FORM}),
      communityPreview: async p => community.preview(p),
      communityClose: async p => {const tok=String(p?.token||""),saved=communityBlobTokens.get(tok);if(saved)for(const t of saved)blobs.delete(t);communityBlobTokens.delete(tok);return community.close(tok);},
      communityInstall: async p => {const verified=await community.forInstall(p);const r=commitCommunityClips([verified],p.revision);return {added:r.added[0]||r.existing[0],existing:!r.added.length};},
      communityInstallMany: async p => commitCommunityClips(await community.forInstallMany(p),p.revision),
      communitySharePrepare: async p => writeCommunitySubmission(makeCommunityShare(readCommunityShareClip(p?.id),p?.details)),
      communityShareCollection: async p => {
        if(!p||Object.keys(p).some(k=>!["title","items"].includes(k))||!Array.isArray(p.items)||p.items.length<1||p.items.length>10||new Set(p.items.map(x=>x?.id)).size!==p.items.length)throw Error("Choose 1–10 distinct local VRMA clips");
        let total=0;const items=[];for(const item of p.items){if(!item||Object.keys(item).some(k=>!["id","details"].includes(k)))throw Error("Invalid collection item");const bytes=readCommunityShareClip(item.id);total+=bytes.length;if(total>20*1024*1024)throw Error("Collection exceeds 20 MiB");items.push({bytes,details:item.details});}
        return writeCommunitySubmission(makeCommunityCollection(items,p.title));
      },
      animationMetadata: async (p) => {
        const a=loadDb().anims.find(x=>x.id===p?.id);if(!a)throw Error("Animation not found");
        const file=poseImportFile(a);if(!file)return {available:false};
        // Registered regular file only; no external paths or network. Return bounded whitelist.
        const json=registeredCreditJson(file);if(!json)return {available:false};const metadata=motionMetadata(json);return {available:true,...metadata,sourceCredits:cleanSourceCredits([...metadata.sourceCredits,...originalCredits(a)]).filter(x=>JSON.stringify(x)!==JSON.stringify(metadata.fields))};
      },
      sceneList: async () => sceneAvailable(),
      scenePreview: async p => scenePreview(p),
      sceneSave: async p => sceneSave(p),
      sceneClose: async p => sceneClose(String(p?.token||"")),
      sceneProjectList: async () => sceneProjects.list(),
      sceneProjectGet: async p => sceneProjects.get(p),
      sceneProjectSave: async p => sceneProjects.save(p),
      sceneProjectDelete: async p => sceneProjects.remove(p),
      poseImportList: async () => poseImportList(),
      poseImport: async (p) => poseImport(p),
      poseExpressionProfileGet: async (p) => poseExpressionProfiles.get(p),
      poseExpressionProfileSave: async (p) => poseExpressionProfiles.save(p),
      poseProjectList: async (p) => poseLibrary.project.list(p),
      poseProjectGet: async (p) => poseLibrary.project.get(p),
      poseProjectSave: async (p) => poseLibrary.project.save(p),
      poseProjectRename: async (p) => poseLibrary.project.rename(p),
      poseProjectDelete: async (p) => poseLibrary.project.delete(p),
      posePresetList: async (p) => poseLibrary.preset.list(p),
      posePresetGet: async (p) => poseLibrary.preset.get(p),
      posePresetSave: async (p) => poseLibrary.preset.save(p),
      posePresetRename: async (p) => poseLibrary.preset.rename(p),
      posePresetDelete: async (p) => poseLibrary.preset.delete(p),
      editorOpen: async (p) => {
        const sceneSample=typeof p.id==="string"&&p.id.startsWith("scene:")?sceneSession(p.id):null;
        const communitySample=typeof p.id==="string"&&p.id.startsWith("community:")?community.read(p.id):null;
        const sample = typeof p.id === "string" && p.id.startsWith("sample:") ? STARTER_CATALOG.find(e=>e.id===p.id.slice(7)) : null;
        const a=sceneSample?{id:p.id,title:sceneSample.title,kind:"vrma",duration:sceneSample.duration,speed:1,inplace:false}:communitySample?{id:p.id,title:communitySample.entry.title,kind:"vrma",duration:communitySample.entry.duration,speed:1,inplace:false}:sample?{id:p.id,title:sample.en,kind:"vrma",duration:sample.duration,speed:1,inplace:true}:loadDb().anims.find(x=>x.id===p.id);
        if (!a) throw new Error("not found");
        const raw=sceneSample?sceneSample.bytes:communitySample?communitySample.bytes:sample?Buffer.from(STARTER_ASSETS[sample.id]):rawVrma(a);
        let model = null, modelError = "";
        try {
          const m = editorModel();
          model = { ...putBlob(m.file), name: m.name, key: m.key };
        } catch (e) { modelError = e.message || String(e); }
        if(sceneSample){if(sceneSample.blob)blobs.delete(sceneSample.blob);const blob=putBlob(raw);sceneSample.blob=blob.token;return {anim:a,info:vrmaInfo(raw),raw:blob,clip:blob,model,modelError};}
        if(communitySample){const blob=putBlob(raw),old=communityBlobTokens.get(p.id)||[];for(const t of old)blobs.delete(t);communityBlobTokens.set(p.id,[blob.token]);while(communityBlobTokens.size>2){const id=communityBlobTokens.keys().next().value;for(const t of communityBlobTokens.get(id))blobs.delete(t);communityBlobTokens.delete(id);}return {anim:a,info:vrmaInfo(raw),raw:blob,clip:blob,model,modelError};}
        return { anim: a, info: vrmaInfo(raw), raw: putBlob(raw),
          clip: putBlob(touchedUp(a) ? vrmaEdit(raw, editOf(a)) : raw), model, modelError };

      },
      editorBuild: async (p) => {
        const a = loadDb().anims.find((x) => x.id === p.id);
        if (!a) throw new Error("not found");
        const b = editedAnim(a, p);
        const raw = rawVrma(b);
        return touchedUp(b) ? putBlob(vrmaEdit(raw, editOf(b))) : putBlob(raw);
      },
      readBlob: async (p) => readBlob(p),
      editorSave: async (p) => {
        const db = loadDb();
        const i = db.anims.findIndex((x) => x.id === p.id);
        if (i < 0) throw new Error("not found");
        const a = editedAnim(db.anims[i], p);
        if ("speed" in p) a.speed = Math.max(0.25, Math.min(3, Number(p.speed) || 1));
        if ("fade" in p) a.fade = Math.max(0, Math.min(2, Number(p.fade) || 0));
        const old = db.anims[i].clipFile || db.anims[i].file;
        writeClipFile(a);
        if (old !== a.clipFile && old !== a.file) import_node_fs.rmSync(import_node_path.join(CLIPS, old), { force: true });
        if (touchedUp(a)) a.duration = Math.round(vrmaInfo(import_node_fs.readFileSync(import_node_path.join(CLIPS, a.clipFile))).duration * 100) / 100;
        db.anims[i] = a;
        saveDb(db);
        return a;
      },
      testLife: async (p, ctx) => {
        await lifeReact(ctx, { voice: true }, ["morning", "back", "night"].includes(p.phrase) ? p.phrase : "", String(p.state || ""));
        return true;
      },
      // A restart can outlast the page's call (Astra may wait 30 s before bringing the engine back), so
      // these answer at once and the page asks `job` how it went.
      apply: async () => startJob(() => withAvatar(async () => {
        const db = loadDb();
        ensureAttached(db); // include first-time attached character's local FX pack
        writePack(db);
        const f=basePackFile();if(f&&fxWriteIssues.has(f))return {ok:false,note:fxWriteIssues.get(f)};
        return restartAvatar();
      })),
      // Astra's commands only cue the states of her own pack, never an add-on's (CUE_STATE_UNKNOWN), so
      // showing a studio animation takes a restart with it in place of her greeting.
      preview: async (p) => startJob(() => showInsteadOfGreeting(String(p.id))),
      job: async () => job,
      stickerStates: async () => stickerStates(),
      makeStickers: async (p, ctx) => {
        if (stickerJob.state === "running") return { busy: true };
        void makeStickers(ctx, p?.items, String(p?.crop || "waist"), Number(p?.hold) || 900).catch((e) => Object.assign(stickerJob, { state: "error", error: String(e?.message || e) }));
        return { started: true };
      },
      stickerJob: async () => stickerJob,
      stickerImage: async (p) => {
        const name = import_node_path.basename(String(p?.name || ""));
        if (!/^\d{2}-[\w.-]+\.png$/.test(name) || !stickerJob.folder) return "";
        return import_node_fs.readFileSync(import_node_path.join(stickerJob.folder, name)).toString("base64");
      },
      openStickers: async () => {
        const dir = stickerJob.folder || STICKERS;
        import_node_fs.mkdirSync(dir, { recursive: true });
        import_node_child_process.spawn("explorer.exe", [dir], { detached: true, stdio: "ignore" }).unref();
        return true;
      },
      openMotionSource: async (p) => {
        const url=motionSourceUrl(p?.id);
        if(process.platform!=="win32")return {ok:false,url};
        return new Promise(resolve=>{
          const child=import_node_child_process.spawn("explorer.exe",[url],{detached:true,stdio:"ignore",shell:false});
          child.once("error",()=>resolve({ok:false,url}));
          child.once("spawn",()=>{child.unref();resolve({ok:true,url});});
        });
      },
      openFolder: async () => {
        import_node_fs.mkdirSync(STUDIO, { recursive: true });
        import_node_child_process.spawn("explorer.exe", [STUDIO], { detached: true, stdio: "ignore" }).unref();
        return true;
      }
    }
  },
  healthCheck: () => ({ healthy: true, status: "ok" })
});
// for test/*.test.mjs
export const internals = { compileScene:(p,s)=>compileScene(p,s,{glbAdder,writeGlb,readGlb}),cleanSceneSpec,createCommunityLibrary,makeCommunityShare,makeCommunityCollection,parseCommunityCatalog,validateCommunityVrma,boundedCommunityFetch,editorCreate, editorCreateInfo, validatePoseCreate, poseToVrma:(p)=>poseToVrma(p,{glbAdder,writeGlb}), POSE_BONES, POSE_FACES, workDiagnostic,workBody,workSourceClip,freshWork,reduceWorkChunk,consumeWorkLog,ownedWorkState,allowedWorkStart,cueWorkTest,workTick,WORK_STATUS_FILE, motionSourceUrl, MOTION_SOURCES, prepareFxHub,fxCanUse,sleepDiagnostic,cueSleep,readWithArray, replacePackAtomic, fxDiagnostic, catalogMeta,catalogView,catalogMigrate,catalogState,importStarter,guessCategory,STARTER_CATALOG,STARTER_ASSETS,editorModel, characterValue, readBlob, putBlob, repairRetired, inspectFile, unityAnims, buildToml, fxToml, withBaseFx, smoothDanceText, periodOf, timeMatters, fbxToVrma, vrmaEdit, vrmaInfo, readGlb, readAccessor, LIFE_PHRASES, modelAliases, weatherKind, danceBpm, danceVariant, danceReroll, bandRate, writeGlb, glbAdder, walkToml, writeWalkClips, cleanWalk, walkHeading, avatarState, standing, BUILTIN_WALK, workToml, workKindOf, workHub, withNames, writeWorkProps, cleanWork, sleepToml, nightNow, sleepWakeReason,directEngineWake,peekStateOf,migratePeekClip,appliedPeekState,walkAct,zzzEffectOf, mouseChoice, addonFor, copyAnimsFrom, syncCharAddons, loadDb, saveDb, writePack, importFile };
if (require.main === module) app.run();
