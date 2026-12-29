// Provenance labels describe this software's operation, not legal authorship. Imported
// file metadata is an unverified claim. Never copy arbitrary extras, paths, account
// IDs, model fingerprints, dates, nested objects or identifiers into derived VRMA.
export const MOTION_TOOL='Anim Studio by Taill';
export const MOTION_VERSION='1.6.5-test.6';
export const MOTION_REPO='https://github.com/FluffyTaill/astra-anim-studio';
const own=(x:any,k:string)=>x && typeof x==='object' && Object.hasOwn(x,k)?x[k]:undefined;
export function plainCredit(x:any,max=256):string {
 if(typeof x!=='string')return '';
 return [...x.slice(0,max*4).replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/gu,' ').trim()].slice(0,max).join('');
}
const text=(x:any,max=256)=>Array.isArray(x)?plainCredit(x.slice(0,8).map(v=>plainCredit(v,max)).filter(Boolean).join('; '),max):plainCredit(x,max);
const CREDIT_KEYS=['generator','copyright','author','creator','credits','contributor'] as const;
export function cleanCredits(raw:any):Record<string,string>{
 const result:Record<string,string>={};
 for(const field of CREDIT_KEYS){const value=text(own(raw,field),field==='copyright'||field==='credits'?1024:256);if(value)result[field]=value;}
 return result;
}
export function cleanSourceCredits(raw:any):Record<string,string>[] {
 if(!Array.isArray(raw))return [];
 const list:Record<string,string>[]=[];const seen=new Set<string>();
 for(const item of raw.slice(0,8)){const r=cleanCredits(item),key=JSON.stringify(r);if(Object.keys(r).length&&!seen.has(key)){seen.add(key);list.push(r);}}
 return list;
}
export function cleanSceneSources(raw:any){if(!Array.isArray(raw))return [];return raw.slice(0,32).map(x=>({title:plainCredit(own(x,'title'),80),credits:cleanSourceCredits(own(x,'credits')),...(plainCredit(own(x,'license'),80)?{license:plainCredit(own(x,'license'),80)}:{})})).filter(x=>x.title);}
export function motionMetadata(json:any){
 const asset=own(json,'asset'),extra=own(asset,'extras'),top=own(json,'extras'),tag=own(extra,'animStudio');
 const tool=plainCredit(own(tag,'tool')),version=plainCredit(own(tag,'version'),80),operation=plainCredit(own(tag,'operation'),40);
 const sourceUrl=own(tag,'sourceUrl')===MOTION_REPO?MOTION_REPO:'';
 const fields=cleanCredits({generator:own(asset,'generator'),copyright:own(asset,'copyright')||own(extra,'copyright')||own(top,'copyright'),author:own(tag,'author')||own(extra,'author')||own(extra,'authors')||own(asset,'author')||own(top,'author')||own(top,'authors'),creator:own(extra,'creator')||own(asset,'creator')||own(top,'creator'),credits:own(extra,'credits')||own(asset,'credits')||own(top,'credits'),contributor:own(tag,'contributor')});
 const sceneSources=cleanSceneSources(own(tag,'sceneSources'));
 return {fields,sourceCredits:cleanSourceCredits(own(tag,'sourceCredits')),...(sceneSources.length?{sceneSources}:{}),...(tool?{tool,version,operation,sourceUrl}: {})};
}
export function creditsFromFile(json:any){const m=motionMetadata(json);return cleanSourceCredits([m.fields,...m.sourceCredits]);}
export function motionAsset(operation:'created'|'edited'|'converted',raw?:any,author?:any){
 const sources=cleanSourceCredits(raw),name=plainCredit(author,120);
 const generator=`${operation==='edited'?'Edited with ':operation==='converted'?'Converted with ':''}${MOTION_TOOL} (${MOTION_VERSION})`;
 const copyright=sources.find(x=>x.copyright)?.copyright;
 const tag={tool:MOTION_TOOL,version:MOTION_VERSION,sourceUrl:MOTION_REPO,operation,...(name?(operation==='created'?{author:name}:{contributor:name}):{}),...(sources.length?{sourceCredits:sources}:{})};
 return {version:'2.0',generator,...(copyright?{copyright}:{}),extras:{animStudio:tag}};
}
