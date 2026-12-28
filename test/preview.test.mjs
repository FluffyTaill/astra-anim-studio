import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { test } from "node:test";
const appdata = fs.mkdtempSync(path.join(os.tmpdir(), "anim-preview-"));
process.env.APPDATA = appdata;
const root = path.join(appdata, "astra", "astra", "config", "companion", "pack");
const require = createRequire(import.meta.url);
const { internals: I } = require("./.build/plugin.cjs");
const { writeGlb } = I;
function model(id, ref, content = Buffer.from("not actual VRM; path test only")) {
  const dir = path.join(root, "characters", id); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "character.toml"), `[character]\nkind = "vrm"\nname = "${id}"\nmodel = ${ref}\naddons = ["anim-studio"]\n`);
  return dir;
}
function active(id) { fs.writeFileSync(path.join(root, "companion.toml"), `character = "${id}"\n`); }
test("active model supports pack and character relative references, TOML escapes and unique identity", () => {
  const a = model("a", '"characters/a/avatar.vrm"');
  const b = model("b", "'avatar.vrm'");
  fs.writeFileSync(path.join(a, "avatar.vrm"), "A");
  fs.writeFileSync(path.join(b, "avatar.vrm"), "B");
  active("a"); const aModel = I.editorModel();
  assert.equal(aModel.file, path.join(a, "avatar.vrm"));
  active("b"); const bModel = I.editorModel();
  assert.equal(bModel.file, path.join(b, "avatar.vrm"));
  assert.notEqual(aModel.key, bModel.key);
  assert.equal(I.characterValue('model = "C:\\\\Models\\\\Avatar.vrm"\n', "model"), "C:\\Models\\Avatar.vrm");
  assert.equal(I.characterValue("model = 'C:\\Models\\Avatar.vrm'\n", "model"), "C:\\Models\\Avatar.vrm");
  active("builtin:nayu"); assert.throws(() => I.editorModel(), /Active character/);
  active("b"); fs.unlinkSync(path.join(b, "avatar.vrm"));
  assert.throws(() => I.editorModel(), /missing/);
});
test("blob chunks are complete, reject invalid offsets", () => {
  const file = Buffer.alloc((1 << 20) + 77, 23);
  const { token, size } = I.putBlob(file);
  const a = Buffer.from(I.readBlob({ token }).data, "base64");
  const b = Buffer.from(I.readBlob({ token, offset: a.length }).data, "base64");
  assert.equal(a.length + b.length, size);
  assert.deepEqual(Buffer.concat([a,b]), file);
  assert.throws(() => I.readBlob({ token, offset: -1 }), /offset/);
});
