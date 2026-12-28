export const STANDARD_FACE_NAMES:string[];
export const MAX_EXPRESSIONS:number;
export const MAX_EXPRESSION_NAME:number;
export const MAX_CUSTOM_EXPRESSIONS:number;
export function expressionChannelCount(names:Iterable<string>):number;
export function isCustomFaceName(name:unknown):name is string;
export function validExpressionName(name:unknown):name is string;
export function isStandardFaceName(name:unknown):name is string;
