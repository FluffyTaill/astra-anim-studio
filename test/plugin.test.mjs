// In-process tests: `pretest` bundles src/index.ts with the SDK external, so the plugin and the
// harness share one SDK. Run: npm test (or bun run test).
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const { app } = require("./.build/plugin.cjs");
const { Harness } = require("astra-plugin-sdk/testing");

test("anim_studio_list answers with a JSON list", async () => {
  const h = await Harness.create(app).start();
  assert.deepEqual(await h.toolNames(), ["anim_studio_list"]);
  const r = await h.callTool("anim_studio_list", {});
  assert.equal(r.success, true);
  assert.ok(Array.isArray(JSON.parse(r.result)));
});

test("no config the daemon can deliver crashes this plugin", async () => {
  const h = await Harness.create(app).start();
  assert.deepEqual(await h.fuzzConfig(), []);
});

test("packs the studio wrote stop naming the picture Astra 0.2.8 dropped; others' packs are left alone", async () => {
  const fs = await import("node:fs"), os = await import("node:os"), path = await import("node:path");
  const { internals } = require("./.build/plugin.cjs");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "as-packs-"));
  const pack = (id, text, backup) => {
    fs.mkdirSync(path.join(root, "animpacks", id), { recursive: true });
    fs.writeFileSync(path.join(root, "animpacks", id, "animpack.toml"), text);
    if (backup) fs.writeFileSync(path.join(root, "animpacks", id, "animpack.toml.before-anim-studio"), text);
  };
  const old = '[[props]]\nname = "sparkle"\nfile = "builtin:nayu-anims/sparkle.png"\n\n[[props]]\nname = "heart"\nfile = "builtin:nayu-anims/heart.png"\n';
  pack("mine", old, true);
  pack("made", "# x: its own copy, made by Anim Studio.\n" + old, false);
  pack("theirs", old, false);
  try {
    assert.deepEqual(internals.repairRetired(root).sort(), ["made", "mine"]);
    const t = fs.readFileSync(path.join(root, "animpacks", "mine", "animpack.toml"), "utf8");
    assert.match(t, /file = "clips\/anim-studio-fx\/sparkle\.png"/);
    assert.match(t, /builtin:nayu-anims\/heart\.png/, "pictures Astra still has keep their reference");
    const png = fs.readFileSync(path.join(root, "animpacks", "mine", "clips", "anim-studio-fx", "sparkle.png"));
    assert.equal(png.subarray(1, 4).toString(), "PNG");
    assert.equal(fs.readFileSync(path.join(root, "animpacks", "mine", "animpack.toml.before-anim-studio"), "utf8"), old, "the first copy is kept");
    assert.ok(fs.existsSync(path.join(root, "animpacks", "made", "animpack.toml.before-anim-studio")));
    assert.equal(fs.readFileSync(path.join(root, "animpacks", "theirs", "animpack.toml"), "utf8"), old);
    assert.deepEqual(internals.repairRetired(root), [], "a second start changes nothing");
    assert.deepEqual(internals.repairRetired(path.join(root, "nowhere")), []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
