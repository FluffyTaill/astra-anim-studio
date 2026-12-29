// Experimental prop attachment in the editor is not a native VRMA feature.
// Read-only diagnostics: contacts in an Astra animpack describe independent
// effect props with placement and fingertip targets, not a bone-parented mesh.
// No mutation of character files, pack, native effects, or plugin settings.
import * as fs from 'node:fs';
import * as path from 'node:path';
const maxBytes=8*1024*1024;
type PackStatus='no-character'|'builtin-character'|'non-vrm'|'builtin-pack'|'missing-pack'|'unreadable-pack'|'local-vrm';
function segment(x:string){return !!x&&x!=='.'&&x!=='..'&&!/[\\/:\u0000-\u001f]/.test(x);}
function readLocal(root:string,parts:string[]){
  if(!parts.every(segment))throw Error('Invalid local pack reference');
  let file=root;
  for(let i=0;i<parts.length;i++){
    file=path.join(file,parts[i]);const st=fs.lstatSync(file);
    if(st.isSymbolicLink()||(i<parts.length-1?!st.isDirectory():!st.isFile()||st.size>maxBytes))throw Error('Unsupported local file');
  }
  const fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));
  try{
    const st=fs.fstatSync(fd);if(!st.isFile()||st.size>maxBytes)throw Error('Unsupported local file');
    const b=Buffer.alloc(st.size);let off=0;while(off<b.length){const n=fs.readSync(fd,b,off,b.length-off,off);if(!n)throw Error('Incomplete file');off+=n;}
    return b.toString('utf8');
  }finally{fs.closeSync(fd);}
}
export function posePropNativeStatus(root:string,helpers:{
  characterValue:(t:string,key:string)=>string,
  isVrmPack:(t:string)=>boolean,rootEffect:(t:string)=>string,
  workHub:(t:string)=>string,effectRegion:(t:string,name:string)=>{from:number,until:number}|null,
  readWithArray:(t:string)=>{names:string[]}|null
}){
  let packStatus:PackStatus='no-character',contactEffectDeclared=false,contactLinkedToRoot=false,nativeRootDeclared=false,workContactDeclared=false;
  const result=()=>({
    protocol:'anim-studio-prop-preview/1',mode:'preview-only',supported:false,
    reasonCode:'no-bone-attachment-api',packStatus,contactEffectDeclared,contactLinkedToRoot,nativeRootDeclared,workContactDeclared,
    modifiesPack:false,modifiesModel:false,canExportPropToVrma:false
  });
  const val=helpers.characterValue;
  try{
    let selected:string;try{selected=readLocal(root,['companion.toml']);}catch(e:any){if(e?.code!=='ENOENT')packStatus='unreadable-pack';return result();}
    const id=val(selected,'character');
    if(!id)return result();
    if(id.startsWith('builtin:')){packStatus='builtin-character';return result();}
    if(!segment(id)){packStatus='unreadable-pack';return result();}
    let char:string;try{char=readLocal(root,['characters',id,'character.toml']);}catch{packStatus='no-character';return result();}
    if(val(char,'kind')!=='vrm'){packStatus='non-vrm';return result();}
    const pack=val(char,'animpack');
    if(!pack||pack.startsWith('builtin:')){packStatus='builtin-pack';return result();}
    if(!segment(pack)){packStatus='unreadable-pack';return result();}
    let t:string;try{t=readLocal(root,['animpacks',pack,'animpack.toml']);}catch(e:any){packStatus=e?.code==='ENOENT'?'missing-pack':'unreadable-pack';return result();}
    if(!helpers.isVrmPack(t)){packStatus='non-vrm';return result();}
    packStatus='local-vrm';
    // Describe declarations only: the native Windows engine has not executed
    // them here. Never infer that contact effects implement hand attachment.
    const contacts=new Set<string>();
    for(const m of t.matchAll(/^[ \t]*\[effects\.([\w-]+)\][ \t]*(?:#[^\r\n]*)?$/gm)){
      const reg=helpers.effectRegion(t,m[1]);
      if(reg&&val(t.slice(reg.from,reg.until),'kind')==='contacts')contacts.add(m[1]);
    }
    contactEffectDeclared=contacts.size>0;
    const hub=helpers.rootEffect(t),r=hub&&helpers.effectRegion(t,hub);
    nativeRootDeclared=!!r;
    if(r){const withs=helpers.readWithArray(t.slice(r.from,r.until));contactLinkedToRoot=contacts.has(hub)||!!withs?.names.some(n=>contacts.has(n));}
    workContactDeclared=contacts.has(helpers.workHub(t));
  }catch{packStatus='unreadable-pack';}
  return result();
}
