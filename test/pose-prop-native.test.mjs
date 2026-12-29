import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
const base=fs.mkdtempSync(path.join(os.tmpdir(),'anim-prop-native-'));
process.env.APPDATA=base;
const {app}=createRequire(import.meta.url)('./.build/plugin.cjs');
const root=path.join(base,'astra','astra','config','companion','pack');
after(()=>fs.rmSync(base,{recursive:true,force:true}));
function write(name,bytes){const file=path.join(root,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,bytes);return file;}
function snapshot(dir){const out={};if(!fs.existsSync(dir))return out;for(const f of fs.readdirSync(dir)){const p=path.join(dir,f),s=fs.lstatSync(p);if(s.isDirectory())out[f]=snapshot(p);else if(s.isSymbolicLink())out[f]='link';else out[f]=createHash('sha256').update(fs.readFileSync(p)).digest('hex');}return out;}
async function get(){const wire=await app.instance.handleCallFromUi({request:{method:'posePropNativeStatus',paramsJson:'{}'}});assert.equal(wire.error,'');const r=JSON.parse(wire.resultJson);assert.equal(r.supported,false);assert.equal(r.reasonCode,'no-bone-attachment-api');assert.equal(r.mode,'preview-only');assert.equal(r.modifiesPack,false);assert.equal(r.canExportPropToVrma,false);return r;}
test('read-only diagnostics use actual SDK wire, preserve native hearts/pack and existing contacts byte-for-byte',async()=>{
 assert.equal((await get()).packStatus,'no-character');assert.equal(fs.existsSync(root),false);
 write('companion.toml','character="builtin:nayu"\n');assert.equal((await get()).packStatus,'builtin-character');
 write('companion.toml','character="avatar"\n');
 const character='[character]\r\nkind = "vrm"\r\nmodel="avatar.vrm"\r\nanimpack="pack"\r\n';
 write('characters/avatar/character.toml',character);write('characters/avatar/avatar.vrm',Buffer.from([1,2,3]));
 assert.equal((await get()).packStatus,'missing-pack');
 const text='[animpack]\r\nkind="vrm"\r\n[interactions]\r\ndefault="none"\r\n[interactions.none]\r\nclip="hearts"\r\n[[interactions.none.transitions]]\r\non="action_start"\r\nto="work"\r\n[interactions.work]\r\nclip="keyboard"\r\n[effects.hearts]\r\nkind="emit"\r\nwith = [ # keep native hearts\r\n "sparkles", "panel"\r\n]\r\n[effects.sparkles]\r\nkind="emit"\r\n[effects.panel]\r\nkind="contacts"\r\n[effects.keyboard]\r\nkind="contacts"\r\n';
 write('animpacks/pack/animpack.toml',text);const before=snapshot(root);
 const r=await get();assert.equal(r.packStatus,'local-vrm');assert.equal(r.contactEffectDeclared,true);assert.equal(r.nativeRootDeclared,true);assert.equal(r.contactLinkedToRoot,true);assert.equal(r.workContactDeclared,true);
 assert.deepEqual(snapshot(root),before);assert.equal(fs.existsSync(path.join(root,'animpacks','anim-studio')),false);
 write('characters/avatar/character.toml',character.replace('animpack="pack"','animpack="builtin:nayu-anims"'));
 assert.equal((await get()).packStatus,'builtin-pack');
 write('characters/avatar/character.toml',character.replace('animpack="pack"','animpack="../private"'));
 assert.equal((await get()).packStatus,'unreadable-pack');
});
