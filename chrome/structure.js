import {CATEGORIES,safeName} from './common.js';

export const defaultLayout=()=>({order:'course',paths:[...CATEGORIES],extra:[]});
export const defaultStructure=()=>({base:defaultLayout(),overrides:{}});
export const layoutFor=(structure,id)=>structure?.overrides?.[id] || structure?.base || defaultLayout();
export function cleanPath(value){
  if(typeof value!=='string')throw Error('Enter a folder name.');
  const path=value.trim().normalize('NFC').replaceAll('\\','/');
  if(!path)return '';
  if(path.length>72)throw Error('Keep the path within 72 characters.');
  const parts=path.split('/').map(s=>s.trim());
  if(parts.length>4)throw Error('Use up to four folder levels.');
  if(parts.some(p=>!p || p==='.' || p==='..'))throw Error('Use a relative path like Class/Notes, without empty levels or dots.');
  if(parts.some(p=>p.length>52))throw Error('Keep each folder name within 52 characters.');
  if(parts.some(p=>safeName(p,52)!==p))throw Error('Choose a valid folder name. Avoid reserved names, repeated spaces and special characters.');
  return parts.join('/');
}
function words(text){
  return String(text||'').normalize('NFKC').toLowerCase()
    .replace(/(\p{L})(\p{N})/gu,'$1 $2').replace(/(\p{N})(\p{L})/gu,'$1 $2')
    .replace(/[^\p{L}\p{N}\p{M}]+/gu,' ').trim();
}
export function customFolder(value){
  const path=cleanPath(value?.path);
  if(!path)throw Error('Enter a name for the new folder.');
  if(typeof value.keywords!=='string')throw Error('Enter keywords as text.');
  const entries=value.keywords.split(',').map(k=>k.trim()).filter(Boolean);
  if(entries.some(term=>!words(term)))throw Error('Use letters or numbers in each keyword.');
  return {path,keywords:entries.join(', ')};
}
function layout(input){
  if(!input || !['course','type','flat'].includes(input.order) ||
      !Array.isArray(input.paths) || input.paths.length!==CATEGORIES.length)throw Error('Check your folder structure.');
  if(input.extra!=null && !Array.isArray(input.extra))throw Error('Check your custom folders.');
  const extra=Array.from(input.extra||[],customFolder);
  if(new Set(extra.map(v=>v.path.toLowerCase())).size!==extra.length)throw Error('Use a different name for each custom folder.');
  return {order:input.order,paths:Array.from(input.paths,cleanPath),extra};
}
function partsFor(rule,course,path){
  const levels=path?path.split('/'):[];
  return rule.order==='type'?[...levels,course.folder]:[course.folder,...levels];
}
export function customDestinations(structure,course){
  const rule=layoutFor(structure,course.id);
  return (rule.extra||[]).map(({path})=>partsFor(rule,course,path));
}
export function allDestinations(structure,course){
  return [...CATEGORIES.map(name=>folderParts(structure,course,name)),...customDestinations(structure,course)];
}
export function directoriesToCreate(structure,courses){
  const result=new Map();
  for(const c of courses){
    if(!c.selected)continue;
    for(const parts of customDestinations(structure,c))result.set(parts.join('/'),parts);
  }
  return [...result.values()];
}
// Keep the classifier's original label in the LMS index. Resolve the current
// destination only at write time, including individual restores and new versions.
export function folderParts(structure,course,category,meta){
  const rule=layoutFor(structure,course.id);
  if(meta && rule.extra?.length){
    const fields=[meta.name,meta.title,meta.routeTitle,meta.section].filter(Boolean).map(v=>' '+words(v)+' ');
    // First matching row wins. Keywords are literal words or phrases, never regex.
    for(const {path,keywords} of rule.extra){
      if(keywords && keywords.split(',').some(k=>fields.some(text=>text.includes(' '+words(k)+' '))))
        return partsFor(rule,course,path);
    }
  }
  return partsFor(rule,course,rule.order==='flat'?'':rule.paths[CATEGORIES.indexOf(category)]);
}
export function normalizeStructure(input,courses) {
  if(input==null)return defaultStructure();
  const result={base:layout(input.base),overrides:{}};
  const used=new Map();
  for(const course of courses){
    if(Object.hasOwn(input.overrides||{},course.id))result.overrides[course.id]=layout(input.overrides[course.id]);
    for(const parts of allDestinations(result,course)){
      const key=parts.join('/').normalize('NFC').toLowerCase();
      if(used.has(key) && used.get(key)!==course.id)throw Error('Two courses would share '+parts.join('/')+'. Choose distinct folder names.');
      used.set(key,course.id);
    }
  }
  return result;
}
export function isCustom(structure){
  return !!structure && (Object.keys(structure.overrides).length>0 ||
    structure.base.extra?.length || structure.base.order!=='course' || structure.base.paths.some((path,i)=>path!==CATEGORIES[i]));
}

