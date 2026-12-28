// VRMC_vrm_animation 1.0: preset expression nodes and custom expression
// nodes carry the weight in translation.X. Custom names may not shadow any
// VRMC_vrm preset. Names are exact and case-sensitive, never normalized.
// https://github.com/vrm-c/vrm-specification/blob/master/specification/VRMC_vrm_animation-1.0/README.md
export const STANDARD_FACE_NAMES=['happy','angry','sad','relaxed','surprised','aa','ih','ou','ee','oh','blink','blinkLeft','blinkRight'];
export const MAX_EXPRESSIONS=64;
export const MAX_EXPRESSION_NAME=80;
export const MAX_CUSTOM_EXPRESSIONS=MAX_EXPRESSIONS-STANDARD_FACE_NAMES.length;
// The editor always keeps its 13 default preset lanes; reserve them even in
// sparse projects so every exported project can reopen with the same budget.
export const expressionChannelCount=names=>new Set([...STANDARD_FACE_NAMES,...names]).size;
const standard=new Set(STANDARD_FACE_NAMES);
const reserved=new Set([...STANDARD_FACE_NAMES,'neutral','lookUp','lookDown','lookLeft','lookRight']);
// Three PropertyBinding uses [] . : / as track-path syntax. Never offer an
// expression whose exact name would be interpreted as a different path;
// don't sanitize or alias a target name silently. Also refuse invisible
// controls, dangerous object keys, path and HTML delimiters.
const invalid=/[.\/:\\\[\]<>"'\u0060\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u;
export function isCustomFaceName(name){
 return typeof name==='string'&&name===name.trim()&&[...name].length>=1&&[...name].length<=MAX_EXPRESSION_NAME&&
  !reserved.has(name)&&!Object.hasOwn(Object.prototype,name)&&name!=='prototype'&&!invalid.test(name);
}
export function validExpressionName(name){return standard.has(name)||isCustomFaceName(name);}
export function isStandardFaceName(name){return standard.has(name);}
