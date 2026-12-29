// Unity humanoid animations (.anim, alone or inside a .unitypackage) → VRM animations (.vrma).
//
// A humanoid .anim keeps no bone rotations: it keeps Mecanim "muscles" — "Left Arm Down-Up",
// "RightHand.Index.1 Stretched"… — each a value in −1..1 of that muscle's range, plus the body's
// root (RootT/RootQ). Here each muscle becomes a rotation of the VRM bone it moves, in the VRMA's
// normalized space (T-pose identity, +Y up, facing +Z, her left = +X).
//
// The model was calibrated against a clip that ships as both .anim and .vrma: the default Mecanim
// ranges (arm −60..100° etc.) hold; arms rest in Mecanim's zero pose 40° down and 30° forward and
// an elbow or knee 80° bent (the "Stretch" muscles straighten them); a twist is shared half and half.
// The upper arm and upper leg keep a small measured frame (A, B) around their muscles. Right-side
// bones are the left ones mirrored. Error against the reference: < 1.5° for the torso, shoulders,
// arms and legs; a few degrees for hands and feet.
import {motionAsset} from "./vrma-metadata";
import * as zlib from "node:zlib";

type Q = [number, number, number, number];
const qmul = (a: Q, b: Q): Q => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
];
const qax = (ax: number[], deg: number): Q => {
  const h = (deg * Math.PI) / 360, s = Math.sin(h);
  return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(h)];
};
// a rotation vector in degrees → quaternion
const qrv = (v: number[]): Q => {
  const a = Math.hypot(v[0], v[1], v[2]);
  return a < 1e-9 ? [0, 0, 0, 1] : qax([v[0] / a, v[1] / a, v[2] / a], a);
};
// left → right: mirrored across the body's middle plane
const mirror = (q: Q): Q => [q[0], -q[1], -q[2], q[3]];
// a muscle value → degrees (its range is [lo, hi], lo negative)
const deg = (m: number, lo: number, hi: number) => (m >= 0 ? m * hi : -m * lo);

// ── reading ─────────────────────────────────────────────────────────────────
// a .unitypackage is a gzipped tar of <guid>/asset + <guid>/pathname; the .anim files in it
export function unitypackageAnims(buf: Buffer): { path: string; text: string }[] {
  const tar = zlib.gunzipSync(buf);
  const byDir = new Map<string, { path?: string; asset?: Buffer }>();
  for (let off = 0; off + 512 <= tar.length;) {
    const name = tar.subarray(off, off + 100).toString("utf8").replace(/\0.*$/s, "");
    if (!name) break;
    const size = parseInt(tar.subarray(off + 124, off + 136).toString("ascii").replace(/\0.*$/s, "").trim() || "0", 8);
    const prefix = tar.subarray(off + 345, off + 500).toString("utf8").replace(/\0.*$/s, "");
    const full = (prefix ? `${prefix}/` : "") + name;
    const data = tar.subarray(off + 512, off + 512 + size);
    const [dir, file] = full.replace(/^\.\//, "").split("/");
    if (dir && file) {
      const e = byDir.get(dir) || {};
      if (file === "pathname") e.path = data.toString("utf8").split(/\r?\n/)[0];
      if (file === "asset") e.asset = Buffer.from(data);
      byDir.set(dir, e);
    }
    off += 512 + Math.ceil(size / 512) * 512;
  }
  return [...byDir.values()].filter((e) => e.path?.toLowerCase().endsWith(".anim") && e.asset)
    .map((e) => ({ path: e.path!, text: e.asset!.toString("utf8") }));
}

type Key = [number, number, number, number]; // time, value, inSlope, outSlope
export type Anim = { name: string; curves: Map<string, Key[]>; length: number; loop: boolean };

// the muscle curves of a Unity .anim (text YAML)
export function parseAnim(text: string): Anim {
  if (!/^%YAML/.test(text) || !/AnimationClip:/.test(text)) throw new Error("not a Unity animation (.anim text)");
  const nm = /\n  m_Name: (.*)/.exec(text)?.[1]?.trim() || "anim";
  const name = nm.startsWith('"') ? JSON.parse(nm) : nm;
  const float = (text.split("\n  m_FloatCurves:")[1] || "").split(/\n  m_[A-Z]\w*:/)[0];
  const curves = new Map<string, Key[]>();
  const num = (x: string) => (/inf|nan/i.test(x) ? 0 : Number(x));
  for (const block of float.split(/\n  - serializedVersion: 2\n/)) {
    const m = /\n    attribute: ([^\n]+)\n    path:([^\n]*)\n    classID: (\d+)/.exec(block);
    if (!m || m[3] !== "95" || m[2].trim()) continue;
    const keys: Key[] = [];
    const re = /time: ([^\n]+)\n\s+value: ([^\n]+)\n\s+inSlope: ([^\n]+)\n\s+outSlope: ([^\n]+)/g;
    for (let k; (k = re.exec(block));) keys.push([num(k[1]), num(k[2]), num(k[3]), num(k[4])]);
    if (keys.length) curves.set(m[1].trim(), keys);
  }
  if (!curves.size) throw new Error("no humanoid muscle curves — not a Humanoid animation");
  let length = Number(/m_StopTime: ([^\n]+)/.exec(text)?.[1]) || 0;
  for (const k of curves.values()) length = Math.max(length, k[k.length - 1][0]);
  const loop = /m_LoopTime: 1/.test(text);
  return { name, curves, length, loop };
}

// a Unity curve at time t (Hermite between keys, held past the ends)
function sample(keys: Key[] | undefined, t: number, fallback = 0) {
  if (!keys?.length) return fallback;
  if (t <= keys[0][0]) return keys[0][1];
  const last = keys[keys.length - 1];
  if (t >= last[0]) return last[1];
  let i = 0;
  while (keys[i + 1][0] < t) i++;
  const a = keys[i], b = keys[i + 1], dt = b[0] - a[0];
  if (dt <= 0) return b[1];
  const s = (t - a[0]) / dt, s2 = s * s, s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * a[1] + (s3 - 2 * s2 + s) * dt * a[3] + (-2 * s3 + 3 * s2) * b[1] + (s3 - s2) * dt * b[2];
}

// ── muscles → bones ─────────────────────────────────────────────────────────
// [VRM bone (left side, or the middle), (muscle) => rotation]. `m(name)` reads a muscle, the side
// already in its name for the left; the right side is the same bone mirrored.
type M = (name: string) => number;
const TORSO: [string, string, number][] = [["spine", "Spine", 40], ["chest", "Chest", 40], ["upperChest", "UpperChest", 20], ["neck", "Neck", 40], ["head", "Head", 40]];
const torso = (U: string, r: number) => (m: M) => {
  const [fb, lr, tw] = U === "Neck" || U === "Head" ? [`${U} Nod Down-Up`, `${U} Tilt Left-Right`, `${U} Turn Left-Right`] : [`${U} Front-Back`, `${U} Left-Right`, `${U} Twist Left-Right`];
  return qmul(qmul(qax([-1, 0, 0], deg(m(fb), -r, r)), qax([0, 0, 1], deg(m(lr), -r, r))), qax([0, -1, 0], deg(m(tw), -r, r)));
};
const UPPER_ARM_A = qrv([-1.904, -36.229, -43.686]), UPPER_ARM_B = qrv([-0.09, 7.728, 4.111]);
const UPPER_LEG_A = qrv([-30.154, -0.89, -2.916]), UPPER_LEG_B = qrv([0.189, 0.231, 2.989]);
const LIMB: [string, (m: M) => Q][] = [
  ["Shoulder", (m) => qmul(qax([0, 0, 1], deg(m("Shoulder Down-Up"), -15, 30)), qax([0, 1, 0], deg(m("Shoulder Front-Back"), -15, 15)))],
  ["UpperArm", (m) => qmul(qmul(qmul(qmul(UPPER_ARM_A, qax([0, 0, 1], deg(m("Arm Down-Up"), -60, 100))), qax([0, 1, 0], deg(m("Arm Front-Back"), -100, 100))),
    qax([-1, 0, 0], 0.5 * deg(m("Arm Twist In-Out"), -90, 90))), UPPER_ARM_B)],
  ["LowerArm", (m) => qmul(qax([0, 1, 0], deg(m("Forearm Stretch"), -80, 80) - 80), qax([-1, 0, 0], 0.5 * deg(m("Forearm Twist In-Out"), -90, 90)))],
  ["Hand", (m) => qmul(qax([0, 0, 1], deg(m("Hand Down-Up"), -80, 80)), qax([0, 1, 0], deg(m("Hand In-Out"), -40, 40)))],
  ["UpperLeg", (m) => qmul(qmul(qmul(qmul(UPPER_LEG_A, qax([1, 0, 0], deg(m("Upper Leg Front-Back"), -90, 50))), qax([0, 0, 1], deg(m("Upper Leg In-Out"), -60, 60))),
    qax([0, 1, 0], 0.5 * deg(m("Upper Leg Twist In-Out"), -60, 60))), UPPER_LEG_B)],
  ["LowerLeg", (m) => qmul(qax([1, 0, 0], 80 - deg(m("Lower Leg Stretch"), -80, 80)), qax([0, 1, 0], 0.5 * deg(m("Lower Leg Twist In-Out"), -90, 90)))],
  ["Foot", (m) => qmul(qax([1, 0, 0], deg(m("Foot Up-Down"), -50, 50)), qax([0, 0, 1], deg(m("Foot Twist In-Out"), -30, 30)))],
  ["Toes", (m) => qax([1, 0, 0], deg(m("Toes Up-Down"), -50, 50))]
];
// fingers: the "Stretched" muscles curl a joint towards the palm (−Z on the left hand); a straight
// finger is at ~0.7 (proximal, range ±50) / ~0.8 (the others, ±45); "Spread" fans it (±20, ±7.5).
// [VRM finger, Unity finger, spread range, which way spreading turns it: index and middle towards the thumb, ring and little away]
const FINGERS: [string, string, number, number][] = [["Index", "Index", 20, -1], ["Middle", "Middle", 7.5, -1], ["Ring", "Ring", 7.5, 1], ["Little", "Little", 20, 1]];
function fingerBones(): [string, (m: M) => Q][] {
  const out: [string, (m: M) => Q][] = [];
  for (const [vrm, u, spread, way] of FINGERS) {
    out.push([`${vrm}Proximal`, (m) => qmul(qax([0, 0, 1], deg(m(`Hand.${u}.1 Stretched`), -50, 50) - 35), qax([0, 1, 0], way * deg(m(`Hand.${u}.Spread`), -spread, spread)))]);
    out.push([`${vrm}Intermediate`, (m) => qax([0, 0, 1], deg(m(`Hand.${u}.2 Stretched`), -45, 45) - 36)]);
    out.push([`${vrm}Distal`, (m) => qax([0, 0, 1], deg(m(`Hand.${u}.3 Stretched`), -45, 45) - 36)]);
  }
  // the thumb curls across the palm (+Y on the left), less at its root
  // measured: at Thumb.1 = −2 (from ~0.5 straight) the root turns by (25.4°, 23°, −25.4°) — so per unit towards the palm:
  out.push(["ThumbMetacarpal", (m) => {
    const k = 0.5 - m("Hand.Thumb.1 Stretched");
    return qmul(qrv([10.16 * k, 9.2 * k, -10.16 * k]), qax([0, 0, 1], -0.3 * deg(m("Hand.Thumb.Spread"), -25, 25)));
  }]);
  out.push(["ThumbProximal", (m) => qax([0, 1, 0], 22 - deg(m("Hand.Thumb.2 Stretched"), -40, 35))]);
  out.push(["ThumbDistal", (m) => qax([0, 1, 0], 22 - deg(m("Hand.Thumb.3 Stretched"), -40, 35))]);
  return out;
}
const SIDED = [...LIMB, ...fingerBones()];

// the bones a clip moves: those any of whose muscles has a curve (a hand gesture moves only fingers)
export function movedBones(anim: Anim): Set<string> {
  const out = new Set<string>();
  const has = (name: string) => anim.curves.has(name);
  for (const [b, U, r] of TORSO) {
    const names: string[] = [];
    torso(U, r)((n) => (names.push(n), 0));
    if (names.some(has)) out.add(b);
  }
  for (const [side, S] of [["left", "Left"], ["right", "Right"]] as const) {
    for (const [b, f] of SIDED) {
      const names: string[] = [];
      f((n) => (names.push(n.startsWith("Hand.") ? `${S}${n}` : `${S} ${n}`), 0));
      if (names.some(has)) out.add(side + b);
    }
  }
  if (has("RootQ.x") || has("RootT.y")) out.add("hips");
  return out;
}

// the bones, each a function of time
export function bonesAt(anim: Anim, t: number): Record<string, Q> {
  const c = anim.curves;
  // a muscle no curve moves stays where Mecanim's T-pose has it (so a pose that leaves the fingers alone keeps them straight)
  const REST: Record<string, number> = { "Arm Down-Up": 0.4, "Arm Front-Back": 0.3, "Forearm Stretch": 1, "Upper Leg Front-Back": 0.6, "Lower Leg Stretch": 1 };
  const rest = (name: string) => {
    const k = name.replace(/^(Left|Right) /, "").replace(/^(Left|Right)Hand\./, "Hand.");
    if (REST[k] !== undefined) return REST[k];
    if (/\.1 Stretched$/.test(k)) return /Thumb/.test(k) ? 0.5 : 0.7;
    if (/Stretched$/.test(k)) return /Thumb/.test(k) ? 0.55 : 0.8;
    return 0;
  };
  const read = (name: string) => sample(c.get(name), t, rest(name));
  const out: Record<string, Q> = {};
  for (const [b, U, r] of TORSO) out[b] = torso(U, r)(read);
  for (const [side, S, flip] of [["left", "Left", false], ["right", "Right", true]] as const) {
    const m: M = (name) => read(name.startsWith("Hand.") ? `${S}${name}` : `${S} ${name}`);
    for (const [b, f] of SIDED) {
      const q = f(m);
      out[side + b] = flip ? mirror(q) : q;
    }
  }
  // the body: Unity's left-handed space → glTF's
  const rq: Q = [read("RootQ.x"), read("RootQ.y"), read("RootQ.z"), c.has("RootQ.w") ? read("RootQ.w") : 1];
  out.hips = mirror(rq);
  return out;
}
export function hipsAt(anim: Anim, t: number, height: number): [number, number, number] {
  const c = anim.curves;
  if (!c.has("RootT.y")) return [0, height, 0];
  const r = (a: string, d: number) => sample(c.get(`RootT.${a}`), t, d);
  return [-r("x", 0) * height, r("y", 1) * height, r("z", 0) * height];
}

// ── writing ─────────────────────────────────────────────────────────────────
// a plain humanoid skeleton (her proportions do not matter: Astra moves her own bones by these rotations)
export const SKELETON: [string, string | null, number[]][] = [
  ["hips", null, [0, 0.9, 0]], ["spine", "hips", [0, 0.07, 0]], ["chest", "spine", [0, 0.1, 0]], ["upperChest", "chest", [0, 0.1, 0]],
  ["neck", "upperChest", [0, 0.12, 0]], ["head", "neck", [0, 0.08, 0]],
  ...(["left", "right"] as const).flatMap((s) => {
    const x = s === "left" ? 1 : -1;
    const B: [string, string | null, number[]][] = [
      [`${s}Shoulder`, "upperChest", [0.03 * x, 0.09, 0]], [`${s}UpperArm`, `${s}Shoulder`, [0.08 * x, 0, 0]], [`${s}LowerArm`, `${s}UpperArm`, [0.22 * x, 0, 0]],
      [`${s}Hand`, `${s}LowerArm`, [0.21 * x, 0, 0]], [`${s}UpperLeg`, "hips", [0.08 * x, -0.05, 0]], [`${s}LowerLeg`, `${s}UpperLeg`, [0, -0.38, 0]],
      [`${s}Foot`, `${s}LowerLeg`, [0, -0.38, 0]], [`${s}Toes`, `${s}Foot`, [0, -0.05, 0.1]],
      [`${s}ThumbMetacarpal`, `${s}Hand`, [0.02 * x, -0.01, 0.02]], [`${s}ThumbProximal`, `${s}ThumbMetacarpal`, [0.03 * x, 0, 0.01]], [`${s}ThumbDistal`, `${s}ThumbProximal`, [0.025 * x, 0, 0]]
    ];
    for (const [f, z] of [["Index", 0.02], ["Middle", 0.005], ["Ring", -0.01], ["Little", -0.025]] as const) {
      B.push([`${s}${f}Proximal`, `${s}Hand`, [0.08 * x, 0, z]], [`${s}${f}Intermediate`, `${s}${f}Proximal`, [0.035 * x, 0, 0]], [`${s}${f}Distal`, `${s}${f}Intermediate`, [0.025 * x, 0, 0]]);
    }
    return B;
  })
];

// glbAdder / writeGlb are Anim Studio's own; passed in so this file keeps no copy of them
// still: how long a pose (a one-frame clip) lasts, in seconds
export function animToVrma(anim: Anim, { glbAdder, writeGlb, fps = 30, still = 3 }: { glbAdder: any; writeGlb: any; fps?: number; still?: number }) {
  const moved = movedBones(anim);
  const nodes: any[] = SKELETON.map(([name, , t]) => ({ name, translation: t }));
  const idx = new Map(SKELETON.map(([n], i) => [n, i]));
  SKELETON.forEach(([n, p]) => {
    if (p) (nodes[idx.get(p)!].children ||= []).push(idx.get(n));
  });
  // a pose (one frame) becomes a short clip; `still` seconds long when asked
  const length = anim.length > 0.05 ? anim.length : Math.max(still, 1 / fps);
  const frames = Array.from({ length: Math.max(2, Math.round(length * fps) + 1) }, (_, i) => Math.min(length, i / fps));
  const json: any = { asset: motionAsset("converted"), scene: 0, scenes: [{ nodes: [0] }], nodes };
  const glb = glbAdder(json, Buffer.alloc(0));
  const time = glb.add(frames, "SCALAR", true);
  const samplers: any[] = [], channels: any[] = [];
  const tracks = new Map<string, Q[]>();
  for (const f of frames) {
    const b = bonesAt(anim, f);
    for (const [name, q] of Object.entries(b)) {
      const list = tracks.get(name) || [];
      const prev = list[list.length - 1];
      list.push(prev && prev[0] * q[0] + prev[1] * q[1] + prev[2] * q[2] + prev[3] * q[3] < 0 ? (q.map((x) => -x) as Q) : q);
      tracks.set(name, list);
    }
  }
  for (const [name, qs] of tracks) {
    if (!idx.has(name) || !moved.has(name)) continue;
    samplers.push({ input: time, output: glb.add(qs, "VEC4"), interpolation: "LINEAR" });
    channels.push({ sampler: samplers.length - 1, target: { node: idx.get(name), path: "rotation" } });
  }
  if (anim.curves.has("RootT.y")) {
    samplers.push({ input: time, output: glb.add(frames.map((f) => hipsAt(anim, f, 0.9)), "VEC3"), interpolation: "LINEAR" });
    channels.push({ sampler: samplers.length - 1, target: { node: idx.get("hips"), path: "translation" } });
  }
  json.extensionsUsed = ["VRMC_vrm_animation"];
  json.extensions = { VRMC_vrm_animation: { specVersion: "1.0", humanoid: { humanBones: Object.fromEntries(SKELETON.map(([n], i) => [n, { node: i }])) } } };
  json.animations = [{ name: anim.name, samplers, channels }];
  return writeGlb(json, glb.bin());
}
