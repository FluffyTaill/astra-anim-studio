// Stickers: which poses are offered, and what a request without poses or without an avatar answers.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { test } from "node:test";

const appdata = fs.mkdtempSync(path.join(os.tmpdir(), "anim-studio-stk-"));
process.env.APPDATA = appdata;
const require = createRequire(import.meta.url);
const { app } = require("./.build/plugin.cjs");
const call = app.definition.ui.onCall;
const fired = [], ctx = { fireTrigger: async (t, p) => fired.push([t, p]) };

test("стикеры: предлагаются обычные позы с подписями и эмодзи", async () => {
  const s = await call.stickerStates({}, ctx);
  assert.ok(s.ideas.some((x) => x.state === "hello" && x.text === "Привет!" && x.emoji === "👋"));
  assert.ok(Array.isArray(s.own));
});

test("стикеры: без поз — понятная ошибка; задание видно странице", async () => {
  assert.deepEqual(await call.makeStickers({ items: [] }, ctx), { started: true });
  await new Promise((r) => setTimeout(r, 50));
  const j = await call.stickerJob({}, ctx);
  assert.equal(j.state, "error");
  assert.match(j.error, /хотя бы одну позу/);
  assert.equal(await call.stickerImage({ name: "../../secret.png" }, ctx), "", "чужие файлы не читаются");
});

test("стикеры: имя позы чистится, аватар встаёт в позу и возвращается", { skip: process.platform !== "win32" }, async () => {
  fired.length = 0;
  await call.makeStickers({ items: [{ state: "hello; rm -rf", text: "Привет!", emoji: "👋" }], crop: "face", hold: 400 }, ctx);
  for (let i = 0; i < 100 && (await call.stickerJob({}, ctx)).state === "running"; i++) await new Promise((r) => setTimeout(r, 200));
  assert.ok(fired.some((f) => f[1].state === "hellorm-rf"), JSON.stringify(fired));
  assert.ok(!fs.existsSync(path.join(appdata, "astra", "avatar_pose.on")), "флаг «позирует» снят");
  assert.deepEqual(fired.at(-1), ["anim_play", { state: "idle" }]);
});
