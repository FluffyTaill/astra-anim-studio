// Five short, lively animations for her, drawn as keys on top of a still standing pose.
//
//   npm run pretest && node tools/gen_lively.cjs <standing.fbx|.vrma> <out dir> [name …]
//
// The pose is the first frame of a calm standing clip (arms down), held and given a slow breath; each
// animation adds bone rotations (degrees, in the bone's own T-pose axes — `vrmaEdit`'s `bones`) and,
// for a bounce, the hips' height (`rise`). In those axes, with her facing the camera: a left arm
// rises sideways with +z and a right one with −z; an elbow bends forward with −y (left) / +y (right);
// fingers curl with −z (left) / +z (right).
const fs = require("fs"), path = require("path"), Module = require("module");
const load = Module._load;
Module._load = function (r, ...a) {
  if (r === "astra-plugin-sdk") return { plugin: (x) => ({ ...x, run() {} }), tool: (x) => x, s: new Proxy({}, { get: () => () => ({}) }) };
  return load.call(this, r, ...a);
};
const { internals: I } = require(path.join(__dirname, "..", "test", ".build", "plugin.cjs"));
const FPS = 30;

// the first frame of a clip, held for `dur` seconds (keys at every frame, so keys added on top land)
function holdPose(buf, dur) {
  const { json, bin } = I.readGlb(buf);
  const anim = json.animations[0];
  const frames = [];
  for (let i = 0; i <= Math.round(dur * FPS); i++) frames.push(i / FPS);
  const out = { ...json, accessors: [], bufferViews: [] };
  const glb = I.glbAdder(out, Buffer.alloc(0));
  const input = glb.add(frames, "SCALAR", true);
  const samplers = [], channels = [];
  for (const ch of anim.channels) {
    const s = anim.samplers[ch.sampler];
    let vals = I.readAccessor(json, bin, s.output);
    if (s.interpolation === "CUBICSPLINE") vals = vals.filter((_, k) => k % 3 === 1);
    const v0 = vals[0];
    samplers.push({ input, output: glb.add(frames.map(() => v0), v0.length === 4 ? "VEC4" : "VEC3"), interpolation: "LINEAR" });
    channels.push({ sampler: samplers.length - 1, target: ch.target });
  }
  out.animations = [{ name: "pose", samplers, channels }];
  delete out.buffers;
  return I.writeGlb(out, glb.bin());
}

// keys helpers: a bone's [t, x, y, z] list from (t, [x, y, z]) pairs, and a sine wobble
const K = (...pairs) => pairs.map(([t, v]) => [t, ...v]);
function wobble(t0, t1, period, amp, axis, base = [0, 0, 0], phase = 0) {
  const out = [];
  for (let t = t0; t <= t1 + 1e-6; t += 1 / FPS) {
    const v = [...base];
    v[axis] += amp * Math.sin(((t - t0) / period) * 2 * Math.PI + phase);
    out.push([Math.round(t * 1000) / 1000, ...v]);
  }
  return out;
}
const fist = (side, at, deg = 80) => {
  const s = side === "left" ? -1 : 1, keys = {};
  for (const f of ["Index", "Middle", "Ring", "Little"]) for (const j of ["Proximal", "Intermediate", "Distal"]) keys[`${side}${f}${j}`] = at.map(([t, k]) => [t, 0, 0, s * deg * k]);
  return keys;
};
// fingers bent into an arc, each joint by its own angle (a half of a heart, a cupped hand)
const curl = (side, at, [p, i, d]) => {
  const s = side === "left" ? -1 : 1, keys = {};
  for (const f of ["Index", "Middle", "Ring", "Little"]) {
    keys[`${side}${f}Proximal`] = at.map(([t, k]) => [t, 0, 0, s * p * k]);
    keys[`${side}${f}Intermediate`] = at.map(([t, k]) => [t, 0, 0, s * i * k]);
    keys[`${side}${f}Distal`] = at.map(([t, k]) => [t, 0, 0, s * d * k]);
  }
  // the thumb comes down under the fingers: the bottom point of the heart
  keys[`${side}ThumbProximal`] = at.map(([t, k]) => [t, 0, s * 25 * k, s * 20 * k]);
  keys[`${side}ThumbDistal`] = at.map(([t, k]) => [t, 0, 0, s * 25 * k]);
  return keys;
};
// a breath under everything: the chest rises a little every 3.5 s
const breath = (dur) => ({ chest: wobble(0, dur, 3.5, 1.5, 0) });

const ANIMS = {
  // hands up over her head, meeting in a heart; her head sways under it
  heart: { dur: 3.4, bones: (d) => ({
    leftUpperArm: K([0, [0, 0, 0]], [0.6, [0, -10, 160]], [2.7, [0, -10, 160]], [3.3, [0, 0, 0]]),
    rightUpperArm: K([0, [0, 0, 0]], [0.6, [0, 10, -160]], [2.7, [0, 10, -160]], [3.3, [0, 0, 0]]),
    leftLowerArm: K([0, [0, 0, 0]], [0.6, [0, -10, 22]], [2.7, [0, -10, 22]], [3.3, [0, 0, 0]]),
    rightLowerArm: K([0, [0, 0, 0]], [0.6, [0, 10, -22]], [2.7, [0, 10, -22]], [3.3, [0, 0, 0]]),
    // the hands bend in and the fingers arc over, fingertips meeting above her head: the heart's top
    leftHand: K([0, [0, 0, 0]], [0.6, [0, 0, 60]], [2.7, [0, 0, 60]], [3.3, [0, 0, 0]]),
    rightHand: K([0, [0, 0, 0]], [0.6, [0, 0, -60]], [2.7, [0, 0, -60]], [3.3, [0, 0, 0]]),
    ...curl("left", [[0, 0], [0.7, 1], [2.6, 1], [3.3, 0]], [45, 65, 50]),
    ...curl("right", [[0, 0], [0.7, 1], [2.6, 1], [3.3, 0]], [45, 65, 50]),
    head: wobble(0.6, 2.7, 1.4, 8, 2),
    spine: K([0, [0, 0, 0]], [0.6, [-4, 0, 0]], [2.7, [-4, 0, 0]], [3.3, [0, 0, 0]])
  }) },
  // a peace sign at her right eye, a tilt of the head, the left hand on her hip
  peace: { dur: 3.0, bones: () => ({
    rightUpperArm: K([0, [0, 0, 0]], [0.5, [0, 0, -72]], [2.4, [0, 0, -72]], [2.9, [0, 0, 0]]),
    rightLowerArm: K([0, [0, 0, 0]], [0.5, [0, 0, -105]], [2.4, [0, 0, -105]], [2.9, [0, 0, 0]]),
    rightHand: K([0, [0, 0, 0]], [0.5, [0, 0, 20]], [2.4, [0, 0, 20]], [2.9, [0, 0, 0]]),
    ...fist("right", [[0, 0], [0.5, 1], [2.4, 1], [2.9, 0]], 85),
    rightIndexProximal: K([0, [0, 0, 0]], [0.5, [0, -12, 0]], [2.4, [0, -12, 0]], [2.9, [0, 0, 0]]),
    rightMiddleProximal: K([0, [0, 0, 0]], [0.5, [0, 12, 0]], [2.4, [0, 12, 0]], [2.9, [0, 0, 0]]),
    rightIndexIntermediate: [[0, 0, 0, 0]], rightIndexDistal: [[0, 0, 0, 0]], rightMiddleIntermediate: [[0, 0, 0, 0]], rightMiddleDistal: [[0, 0, 0, 0]],
    leftUpperArm: K([0, [0, 0, 0]], [0.5, [0, 15, 25]], [2.4, [0, 15, 25]], [2.9, [0, 0, 0]]),
    leftLowerArm: K([0, [0, 0, 0]], [0.5, [0, -70, 0]], [2.4, [0, -70, 0]], [2.9, [0, 0, 0]]),
    head: K([0, [0, 0, 0]], [0.5, [0, 0, -12]], [1.2, [0, 0, -9]], [1.9, [0, 0, -13]], [2.4, [0, 0, -12]], [2.9, [0, 0, 0]]),
    spine: K([0, [0, 0, 0]], [0.5, [0, 0, -4]], [2.4, [0, 0, -4]], [2.9, [0, 0, 0]])
  }) },
  // humming to herself: hips, chest and head sway out of step, the arms swing a little
  hum: { dur: 4.8, bones: () => ({
    spine: wobble(0, 4.8, 2.4, 5, 2),
    chest: wobble(0, 4.8, 2.4, 3, 2, [0, 0, 0], Math.PI),
    head: wobble(0, 4.8, 2.4, 7, 2, [0, 0, 0], Math.PI / 2),
    neck: wobble(0, 4.8, 1.2, 3, 0),
    leftUpperArm: wobble(0, 4.8, 2.4, 6, 2, [0, 0, 6]),
    rightUpperArm: wobble(0, 4.8, 2.4, 6, 2, [0, 0, -6]),
    hips: wobble(0, 4.8, 2.4, 4, 1)
  }) },
  // "yay!": fists up by her shoulders, a hop on her toes, the head rocking
  yay: { dur: 2.8, rise: [[0, 0], [0.35, 0], [0.55, 0.03], [0.75, 0], [0.95, 0.03], [1.15, 0], [1.35, 0.03], [1.55, 0], [2.8, 0]], bones: () => ({
    ...fist("left", [[0, 0], [0.35, 1], [2.2, 1], [2.7, 0]]),
    ...fist("right", [[0, 0], [0.35, 1], [2.2, 1], [2.7, 0]]),
    leftUpperArm: K([0, [0, 0, 0]], [0.35, [0, -40, 50]], [2.2, [0, -40, 50]], [2.7, [0, 0, 0]]),
    rightUpperArm: K([0, [0, 0, 0]], [0.35, [0, 40, -50]], [2.2, [0, 40, -50]], [2.7, [0, 0, 0]]),
    leftLowerArm: K([0, [0, 0, 0]], [0.35, [0, -150, 0]], [2.2, [0, -150, 0]], [2.7, [0, 0, 0]]),
    rightLowerArm: K([0, [0, 0, 0]], [0.35, [0, 150, 0]], [2.2, [0, 150, 0]], [2.7, [0, 0, 0]]),
    head: [[0, 0, 0, 0], [0.35, -6, 0, 0], ...wobble(0.5, 2.0, 0.8, 9, 2, [-6, 0, 0]).filter(([t]) => t > 0.5), [2.2, -6, 0, 0], [2.7, 0, 0, 0]],
    spine: K([0, [0, 0, 0]], [0.35, [-4, 0, 0]], [2.2, [-4, 0, 0]], [2.7, [0, 0, 0]])
  }) },
  // "come on!": a fist up and pumping, the other fist at her chest, a bounce in her knees
  cheer: { dur: 3.0, rise: [[0, 0], [0.3, -0.03], [0.55, 0], [0.8, -0.03], [1.05, 0], [1.3, -0.03], [1.55, 0], [1.8, -0.03], [2.05, 0], [3.0, 0]], bones: () => ({
    rightUpperArm: [[0, 0, 0, 0], [0.3, 0, 0, -140], [0.55, 0, 0, -120], [0.8, 0, 0, -145], [1.05, 0, 0, -120], [1.3, 0, 0, -145], [1.55, 0, 0, -120], [1.8, 0, 0, -145], [2.4, 0, 0, -140], [2.95, 0, 0, 0]],
    rightLowerArm: K([0, [0, 0, 0]], [0.3, [0, 0, -25]], [2.4, [0, 0, -25]], [2.95, [0, 0, 0]]),
    ...fist("right", [[0, 0], [0.3, 1], [2.4, 1], [2.95, 0]]),
    ...fist("left", [[0, 0], [0.3, 1], [2.4, 1], [2.95, 0]]),
    leftUpperArm: K([0, [0, 0, 0]], [0.3, [0, -30, 10]], [2.4, [0, -30, 10]], [2.95, [0, 0, 0]]),
    leftLowerArm: K([0, [0, 0, 0]], [0.3, [0, -120, 0]], [2.4, [0, -120, 0]], [2.95, [0, 0, 0]]),
    head: K([0, [0, 0, 0]], [0.3, [-8, 0, 5]], [2.4, [-8, 0, 5]], [2.95, [0, 0, 0]])
  }) }
};

const [src, out, ...only] = process.argv.slice(2);
const raw = /\.fbx$/i.test(src) ? I.fbxToVrma(fs.readFileSync(src), { inplace: true }) : fs.readFileSync(src);
fs.mkdirSync(out, { recursive: true });
for (const [name, a] of Object.entries(ANIMS)) {
  if (only.length && !only.includes(name)) continue;
  const base = holdPose(raw, a.dur);
  const bones = { ...breath(a.dur), ...a.bones(a.dur) };
  const buf = I.vrmaEdit(base, { bones, rise: a.rise });
  fs.writeFileSync(path.join(out, `lively_${name}.vrma`), buf);
  console.log(`lively_${name}.vrma`, a.dur + "s", buf.length, "bytes");
}
