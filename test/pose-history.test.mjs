import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPoseHistory,poseShortcut,isTextEditor} from '../src/editor/pose-history.mjs';
const s=(q=0,dirty=false,keys=[0])=>({title:"test",duration:3,at:0,keys,draft:{q},draftDirty:dirty,bakeEnabled:false,pins:[]});
test('transaction history skips unmodified checkpoints and preserves redo',()=>{
 const h=createPoseHistory();h.begin(s(),"focus");assert.equal(h.commit(s()),false);assert.equal(h.canUndo,false);
 h.begin(s(),"drag");assert.equal(h.commit(s(1,true)),true);assert.equal(h.canUndo,true);
 assert.deepEqual(h.undo(s(1,true)).state,s());h.begin(s(),"focus");assert.equal(h.commit(s()),false);assert.equal(h.canRedo,true);assert.deepEqual(h.redo(s()).state,s(1,true));
});
test('recorded pose collapses draft transactions, undo actually changes visible pose',()=>{
 const h=createPoseHistory();h.begin(s(),"first");h.commit(s(1,true));h.begin(s(1,true),"second");h.commit(s(2,true));
 h.record(s(2,true),s(2,false,[2]),"record");assert.deepEqual(h.undo(s(2,false,[2])).state,s());assert.equal(h.canUndo,false);assert.deepEqual(h.redo(s()).state,s(2,false,[2]));
});
test('bake/discard, clear only world pins after model replacement',()=>{
 const h=createPoseHistory();h.begin({...s(),pins:[["leftFoot",[1,2,3]]]},"bake");h.commit({...s(),bakeEnabled:true});h.clearPins();assert.deepEqual(h.undo({...s(),bakeEnabled:true}).state.pins,[]);assert.equal(h.canRedo,true);
});
test('physical shortcuts support Cyrillic and respect modifiers',()=>{
 assert.equal(poseShortcut({key:"я",code:"KeyZ",ctrlKey:true}),"undo");assert.equal(poseShortcut({key:"я",code:"KeyZ",ctrlKey:true,shiftKey:true}),"redo");
 assert.equal(poseShortcut({key:"а",code:"KeyF"}),"focus");assert.equal(poseShortcut({key:"f"}),"focus");assert.equal(poseShortcut({key:"f",ctrlKey:true}),null);assert.equal(poseShortcut({key:"g",altKey:true}),null);
 assert(isTextEditor({nodeType:1,tagName:"INPUT",type:"number"}));assert(!isTextEditor({nodeType:1,tagName:"INPUT",type:"checkbox"}));
});
