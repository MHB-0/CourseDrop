import {folderParts,allDestinations} from './structure.js';
import {digest} from './folder.js';

// Read only on request. No names, paths or contents of personal files are
// sent to the worker, saved to storage or transmitted to the LMS.
export async function inspectFolder(root,progress=()=>{},current=()=>true) {
  const files=[],queue=[{dir:root,parts:[]}];
  let incomplete=false;
  for(const {dir,parts} of queue){
    if(!current())return;
    try {
      for await(const h of dir.values()) {
        if(h.kind==='directory')queue.push({dir:h,parts:[...parts,h.name]});
        else files.push({parts,name:h.name,handle:h});
      }
    } catch {incomplete=true;}
  }
  let count=0;
  for(const f of files) {
    if(!current())return;
    if(count%8===0)progress(count,files.length);
    try {
      const file=await f.handle.getFile();
      // The sync engine never accepts a file larger than this limit.
      if(file.size<=200*1024*1024)f.hash=await digest(await file.arrayBuffer());
    } catch {f.unreadable=true;incomplete=true;}
    delete f.handle;
    count++;
  }
  return {files,incomplete};
}

const normalize=s=>String(s || '').normalize('NFC').toLowerCase();
const collator=new Intl.Collator(undefined,{numeric:true,sensitivity:'base'});
const byName=(a,b)=>collator.compare(a.name,b.name) || collator.compare(a.path,b.path);
const missingTitle=key=>/^[a-z]+:\d+$/.test(key)?'LMS activity '+key.split(':')[1]:'LMS attachment';

export function inventory(config,indices,drive) {
  const root=config.root;
  const courses=config.courses;
  const byFolder=new Map(courses.map(c=>[normalize(c.folder),c.id]));
  const destinations=new Map();
  for(const course of courses){
    for(const parts of allDestinations(config.structure,course)){
      destinations.set(normalize(parts.join('/')),course.id);
    }
  }
  function ownerOf(parts){
    for(let n=Math.min(5,parts.length);n>0;n--){
      const owner=destinations.get(normalize(parts.slice(0,n).join('/')));
      if(owner)return owner;
    }
    // Older course-first and type-first folders may coexist after an edit.
    for(const part of parts.slice(0,5)){
      const id=byFolder.get(normalize(part));
      if(id)return id;
    }
  }
  const files=(drive?.files || []).map(f=>({...f,owner:ownerOf(f.parts),
    path:[root,...f.parts,f.name].join('/')}));
  const sources=[],byHash=new Map(),saved=new Map(),unindexed=[];
  for(const file of files){
    if(!file.hash)continue;
    if(!byHash.has(file.hash))byHash.set(file.hash,[]);
    byHash.get(file.hash).push(file);
  }
  for(const course of courses) {
    const index=indices['course.'+course.id];
    if(!index?.initialized)unindexed.push(course.id);
    const unique=new Map();
    for(const [key,meta] of Object.entries(index?.files || {})) {
      // Keep separate failures visible even if an old copy still exists.
      const id=meta.hash && !meta.problem ? meta.hash : key;
      if(unique.has(id)) {unique.get(id).links++;continue;}
      const src={course,key,meta,links:1};
      sources.push(src);
      unique.set(id,src);
    }
    for(const hash of Object.keys(index?.saved || {})) {
      if(!saved.has(hash))saved.set(hash,[]);
      saved.get(hash).push(course.id);
    }
  }
  // Match the exact location first, then a rename within the course. Only
  // after every course has had first choice, allow moves across folders.
  for(const sameCourse of [true,false]){
    for(const src of sources) {
      const {course,meta}=src;
      if(src.file || !meta.hash)continue;
      const expected=normalize(folderParts(config.structure,course,meta.place,meta).join('/'));
      const rank=f=>(normalize(f.name)===normalize(meta.name)?4:0)+(normalize(f.parts.join('/'))===expected?2:0);
      const options=(byHash.get(meta.hash) || []).filter(f=>!f.used && (!sameCourse || f.owner===course.id));
      const best=options.sort((a,b)=>rank(b)-rank(a)||byName(a,b))[0];
      if(best) {best.used=true;src.file=best;}
    }
  }
  const lms=[],extra=[],earlier=[];
  const current=new Set(sources.map(s=>s.meta.hash).filter(Boolean));
  for(const {course,key,meta,file,links} of sources) {
    const state=meta.problem?'failed':file?'synced':!drive || drive.incomplete?'unknown':'missing';
    const name=file?.name || meta.name || meta.title || missingTitle(key);
    const path=file?.path || [root,...folderParts(config.structure,course,meta.place,meta),meta.name].filter(Boolean).join('/');
    lms.push({course:course.id,key,name,path,state,local:!!file,links,hash:file?.hash,
      title:meta.title || '',legacy:!meta.title && !meta.name && !file});
  }
  for(const file of files){
    if(file.used)continue;
    const {hash,owner,name,path}=file;
    const prior=saved.get(hash);
    const previous=prior && !current.has(hash);
    const course=previous ? (prior.includes(owner)?owner:prior[0]) : owner || 'other';
    const state=file.unreadable?'unreadable':previous?'earlier':current.has(hash)?'copy':'extra';
    (previous?earlier:extra).push({course,name,path,state,local:true});
  }
  return {lms:lms.sort(byName),extra:extra.sort(byName),earlier:earlier.sort(byName),unindexed};
}
