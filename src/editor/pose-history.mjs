// Transactional, bounded history. A snapshot of actual authored state is kept
// only if a gesture changed it. Selections/tools restore with an actual edit.
const signature=s=>JSON.stringify([s.title,s.author||"",s.sourceCredits||null,s.duration,s.tracks||s.keys,s.draft,s.draftDirty,s.bakeEnabled,s.pins,s.propTrack||[],s.propDraft||null,!!s.propDirty]);
const bytes=s=>JSON.stringify(s).length*2;
export function createPoseHistory({maxEntries=80,maxBytes=32*1024*1024}={}){
 let undo=[],redo=[],pending=null;
 const trim=()=>{let n=undo.reduce((a,e)=>a+e.bytes,0);while(undo.length>maxEntries||n>maxBytes&&undo.length>1){n-=undo.shift().bytes;}};
 const put=(stack,entry)=>stack.push({...entry,bytes:bytes(entry.state)});
 return {
  get pending(){return pending;},get canUndo(){return undo.length>0;},get canRedo(){return redo.length>0;},
  get undoLabel(){return undo.at(-1)?.label||"";},get redoLabel(){return redo.at(-1)?.label||"";},
  begin(state,label){if(!pending)pending={state,label};return pending;},
  commit(state){if(!pending)return false;const before=pending;pending=null;if(signature(before.state)===signature(state))return false;
   put(undo,before);redo=[];trim();return true;},
  // The recorded key and preceding draft-only manipulations form one user
  // transaction. Revert to the last actual timeline state, never a visually
  // identical discarded draft. Earlier authored operations remain intact.
  record(stateBefore,stateAfter,label,baseline=stateBefore){pending=null;if(signature(stateBefore)===signature(stateAfter))return false;
   let first=stateBefore;
   // draft edits since the latest clean timeline state, not older authored keys.
   if(stateBefore.draftDirty){const trackSig=JSON.stringify([stateBefore.tracks||stateBefore.keys,stateBefore.propTrack||[],stateBefore.propDraft||null,!!stateBefore.propDirty]);
    while(undo.length){const old=undo.at(-1).state;if(JSON.stringify([old.tracks||old.keys,old.propTrack||[],old.propDraft||null,!!old.propDirty])!==trackSig||old.duration!==stateBefore.duration||old.at!==stateBefore.at||old.title!==stateBefore.title||old.author!==stateBefore.author||JSON.stringify(old.sourceCredits)!==JSON.stringify(stateBefore.sourceCredits))break;
     first=undo.pop().state;if(!first.draftDirty)break;}
   }
   if(first.draftDirty)first=baseline;put(undo,{state:first,label});redo=[];trim();return true;
  },
  cancel(){const p=pending;pending=null;return p?.state||null;},
  undo(current){if(!undo.length)return null;const e=undo.pop();put(redo,{state:current,label:e.label});return e;},
  redo(current){if(!redo.length)return null;const e=redo.pop();put(undo,{state:current,label:e.label});trim();return e;},
  clear(){undo=[];redo=[];pending=null;},
  // On successful model replacement, preserve poses/timings while dropping
  // world-space pin targets from every saved state (different proportions).
  clearPins(){const clean=e=>({...e,state:{...e.state,pins:[]}});undo=undo.map(clean);redo=redo.map(clean);if(pending)pending=clean(pending);}
 };
}
export function poseShortcut(ev){
 const raw=typeof ev.key==="string"?ev.key.toLowerCase():"",code=typeof ev.code==="string"?ev.code:"";
 const k=/^Key[A-Z]$/.test(code)?code.slice(3).toLowerCase():/^(Equal|NumpadAdd)$/.test(code)?"+":/^(Minus|NumpadSubtract)$/.test(code)?"-":code==="Space"?" ":raw;
 const mod=ev.ctrlKey||ev.metaKey;
 if(ev.altKey||ev.isComposing)return null;
 if(mod){if(k==="z")return ev.shiftKey?"redo":"undo";if(k==="y")return "redo";if(k==="s")return "projects";return null;}
 if(k==="escape")return "escape";
 return ({r:"rotate",g:"move",q:"select",f:"focus","+":"zoomIn","=":"zoomIn","-":"zoomOut","_":"zoomOut"," ":"play",k:"record"})[k]||null;
}
export function isTextEditor(target){
 if(!target||target.nodeType!==1)return false;
 if(target.isContentEditable)return true;
 return target.tagName==="TEXTAREA"||target.tagName==="INPUT"&&!["range","checkbox","radio","button","submit","reset","color","file"].includes(target.type);
}
