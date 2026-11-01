// Unity humanoid animations → VRMA, on hand-made .anim files (no one's poses here), against a
// throwaway %APPDATA%. Run: npm test (or bun run test).
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { createRequire } from "node:module";
import { test } from "node:test";

const appdata = fs.mkdtempSync(path.join(os.tmpdir(), "anim-studio-unity-"));
process.env.APPDATA = appdata;
fs.mkdirSync(path.join(appdata, "astra", "astra", "config"), { recursive: true });
const require = createRequire(import.meta.url);
const { internals: I } = require("./.build/plugin.cjs");

// a Unity .anim with one key per muscle (a pose) or two (a clip)
function anim(name, muscles, length = 0) {
  const curve = (attr, v) => `  - serializedVersion: 2
    curve:
      serializedVersion: 2
      m_Curve:
      - serializedVersion: 3
        time: 0
        value: ${v}
        inSlope: 0
        outSlope: 0
        tangentMode: 0
${length ? `      - serializedVersion: 3
        time: ${length}
        value: ${v}
        inSlope: 0
        outSlope: 0
        tangentMode: 0
` : ""}      m_PreInfinity: 2
      m_PostInfinity: 2
      m_RotationOrder: 4
    attribute: ${attr}
    path:
    classID: 95
    script: {fileID: 0}
    flags: 0`;
  return `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!74 &7400000
AnimationClip:
  m_ObjectHideFlags: 0
  m_Name: ${name}
  serializedVersion: 7
  m_FloatCurves:
${Object.entries(muscles).map(([k, v]) => curve(k, v)).join("\n")}
  m_PPtrCurves: []
  m_SampleRate: 60
  m_AnimationClipSettings:
    m_StopTime: ${length}
    m_LoopTime: 0
`;
}
// a .unitypackage: a gzipped tar of <guid>/pathname + <guid>/asset
function unitypackage(files) {
  const blocks = [];
  const entry = (name, data) => {
    const h = Buffer.alloc(512);
    h.write(name, 0, "utf8");
    h.write("0000644\0", 100); h.write("0000000\0", 108); h.write("0000000\0", 116);
    h.write(data.length.toString(8).padStart(11, "0") + "\0", 124);
    h.write("00000000000\0", 136); h.write("        ", 148); h.write("0", 156); h.write("ustar\0", 257);
    let sum = 0;
    for (const b of h) sum += b;
    h.write(sum.toString(8).padStart(6, "0") + "\0 ", 148);
    blocks.push(h, data, Buffer.alloc((512 - (data.length % 512)) % 512));
  };
  files.forEach(([p, text], i) => {
    const g = String(i).padStart(32, "0");
    entry(`${g}/pathname`, Buffer.from(p));
    entry(`${g}/asset`, Buffer.from(text));
  });
  blocks.push(Buffer.alloc(1024));
  return zlib.gzipSync(Buffer.concat(blocks));
}
const angle = (q) => (2 * Math.acos(Math.min(1, Math.abs(q[3]))) * 180) / Math.PI;
function bones(buf) {
  const { json, bin } = I.readGlb(buf);
  const human = json.extensions.VRMC_vrm_animation.humanoid.humanBones;
  const byNode = Object.fromEntries(Object.entries(human).map(([b, v]) => [v.node, b]));
  const out = {};
  for (const ch of json.animations[0].channels) {
    if (ch.target.path !== "rotation") continue;
    const s = json.animations[0].samplers[ch.sampler];
    out[byNode[ch.target.node]] = { times: I.readAccessor(json, bin, s.input), q: I.readAccessor(json, bin, s.output)[0] };
  }
  return out;
}

const TPOSE = { "Left Arm Down-Up": 0.4, "Left Arm Front-Back": 0.3, "Right Arm Down-Up": 0.4, "Right Arm Front-Back": 0.3, "Left Forearm Stretch": 1,
  "Right Forearm Stretch": 1, "Left Upper Leg Front-Back": 0.6, "Right Upper Leg Front-Back": 0.6, "Left Lower Leg Stretch": 1, "Right Lower Leg Stretch": 1,
  "Spine Front-Back": 0, "Head Nod Down-Up": 0 };

test("Unity muscles → VRM bones: Mecanim's T-pose values are the T-pose; arms down, a bent knee, a nod go the right way", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "anims-"));
  const write = (name, m, len) => {
    const f = path.join(dir, `${name}.anim`);
    fs.writeFileSync(f, anim(name, m, len));
    return f;
  };
  const conv = (f) => {
    const [{ anim: a }] = I.unityAnims(f);
    return bones(require("./.build/unityanim.cjs").animToVrma(a, { glbAdder: I.glbAdder, writeGlb: I.writeGlb }));
  };
  // Mecanim's T-pose values: every bone (near) still — the arms within the ~14° the measured frame
  // (from a real avatar, whose own T-pose is not exactly 0.4 / 0.3) leaves
  const t = conv(write("tpose", TPOSE));
  for (const b of ["leftUpperArm", "rightUpperArm", "leftLowerArm", "leftUpperLeg", "leftLowerLeg", "spine", "head"]) assert.ok(angle(t[b].q) < 15, `${b} ${angle(t[b].q)}`);
  // arms down by her sides: the left arm turns about −Z, the right about +Z (rotation axis z sign)
  const down = conv(write("down", { ...TPOSE, "Left Arm Down-Up": -0.6, "Right Arm Down-Up": -0.6 }));
  assert.ok(angle(down.leftUpperArm.q) > 60 && down.leftUpperArm.q[2] < 0 && down.rightUpperArm.q[2] > 0);
  // a bent knee turns the lower leg about +X (the foot goes back)
  const knee = conv(write("knee", { ...TPOSE, "Left Lower Leg Stretch": -0.5 }));
  assert.ok(angle(knee.leftLowerLeg.q) > 100 && knee.leftLowerLeg.q[0] > 0);
  // a nod down turns the head about +X (Head Nod Down-Up < 0)
  const nod = conv(write("nod", { ...TPOSE, "Head Nod Down-Up": -0.5 }));
  assert.ok(Math.abs(angle(nod.head.q) - 20) < 1 && nod.head.q[0] > 0);
  // a pose lasts 3 s; a clip keeps its length
  assert.ok(Math.abs(t.spine.times.at(-1) - 3) < 1e-6);
  const clip = conv(write("clip", TPOSE, 1.5));
  assert.ok(Math.abs(clip.spine.times.at(-1) - 1.5) < 1e-6);
  // a hand gesture moves only fingers: no body bones in the clip
  const hand = conv(write("hand", { "LeftHand.Index.1 Stretched": -1, "LeftHand.Middle.1 Stretched": -1 }));
  assert.deepEqual(Object.keys(hand).sort(), ["leftIndexProximal", "leftMiddleProximal"]);
});

test("a .unitypackage: its humanoid .anim files are listed, picked, and added as VRMA", () => {
  const pkg = path.join(appdata, "poses.unitypackage");
  fs.writeFileSync(pkg, unitypackage([
    ["Assets/Poses/Wave.anim", anim("Wave", { ...TPOSE, "Right Arm Down-Up": 1 })],
    ["Assets/Poses/Sit.anim", anim("Sit", { ...TPOSE, "Left Upper Leg Front-Back": -0.5, "Right Upper Leg Front-Back": -0.5 })],
    ["Assets/Poses/Hand.anim", anim("Hand", { "RightHand.Index.1 Stretched": -1 })],
    ["Assets/Poses/readme.txt", "not an animation"]
  ]));
  const info = I.inspectFile(pkg);
  assert.equal(info.kind, "unity");
  assert.deepEqual(info.animations.map((a) => [a.name, a.pose, a.hands]), [["Hand", true, true], ["Sit", true, false], ["Wave", true, false]]);
  const r = I.importFile({ path: pkg, picks: ["Sit", "Wave"], inplace: true, times: [] });
  assert.deepEqual(r.added.map((a) => [a.title, a.kind]), [["Sit", "vrma"], ["Wave", "vrma"]]);
  const db = I.loadDb();
  assert.equal(db.anims.length, 2);
  // the clips are real VRMA files in the studio
  for (const a of db.anims) {
    const f = path.join(appdata, "astra", "astra", "config", "companion", "pack", "animpacks", "anim-studio", "clips", a.clipFile || a.file);
    assert.ok(I.vrmaInfo(fs.readFileSync(f)).bones.includes("hips"));
  }
});
