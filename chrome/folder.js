// Store directory handles in extension-local IndexedDB. Only the settings
// page asks for permissions, and only in response to a user's click.
export const writeAccess = {mode:'readwrite'};
function folderStore(mode, action) {
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('coursedrop-folders',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('destinations');
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result;
      const tx=db.transaction('destinations',mode);
      const store=tx.objectStore('destinations');
      let request;
      tx.oncomplete=()=>{db.close();resolve(request?.result);};
      tx.onabort=()=>{db.close();reject(tx.error || Error('Folder settings unavailable.'));};
      try { request=action(store); }
      catch(e){tx.abort();reject(e);}
    };
  });
}
export const getFolder=id=>id ? folderStore('readonly', s=>s.get(id)) : Promise.resolve(null);
export const putFolder=(id,dir)=>folderStore('readwrite',s=>s.put(dir,id));
export const discardFolder=id=>folderStore('readwrite',s=>s.delete(id));
export const clearFolders=()=>folderStore('readwrite',s=>s.clear());

export async function accessible(dir) {
  try { return dir?.kind==='directory' && await dir.queryPermission(writeAccess)==='granted'; }
  catch { return false; }
}
export async function checkedFolder(id) {
  const dir=await getFolder(id);
  if (!await accessible(dir)) throw Error('FOLDER');
  return dir;
}

export async function digest(bytes) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)), b => b.toString(16).padStart(2,'0')).join('');
}

function validPart(s) {
  return typeof s==='string' && !!s && !/[\\/:*?"<>|\x00-\x1f]|[. ]$/.test(s) && s!=='.' && s!=='..';
}

export async function createFolders(root,folders){
  if(!root || root.kind!=='directory')throw Error('FOLDER');
  for(const parts of folders){
    if(!Array.isArray(parts) || parts.length<2 || parts.length>5 || !parts.every(validPart))throw Error('Invalid custom folder.');
    let dir=root;
    try{
      for(const part of parts)dir=await dir.getDirectoryHandle(part,{create:true});
    }catch(e){
      if(e.name==='TypeMismatchError')throw Error('A file is blocking '+parts.join('/')+'. Choose another folder name.');
      if(e.name==='QuotaExceededError')throw Error('DISK');
      throw Error('FOLDER');
    }
  }
}

// The extension has one writer and never opens existing files for editing.
// A retry after a crash can recognize a file whose close() already succeeded.
export async function writeCourseFile(root, parts, name, blob, hash) {
  if (!root || !blob || parts.length<1 || parts.length>5 || ![...parts,name].every(validPart))
    throw Error('Invalid file or folder name.');
  try {
    let dir=root;
    for (const part of parts) dir=await dir.getDirectoryHandle(part,{create:true});
    const dot=name.lastIndexOf('.');
    const base=dot>0 ? name.slice(0,dot) : name;
    const ext=dot>0 ? name.slice(dot) : '';
    for(let n=0;n<10000;n++){
      const filename=n ? base+' ('+n+')'+ext : name;
      let found;
      try { found=await dir.getFileHandle(filename); }
      catch(e) {
        if(e.name==='TypeMismatchError')continue;
        if(e.name!=='NotFoundError')throw e;
      }
      if(found) {
        const prior=await found.getFile();
        if(prior.size===blob.size && await digest(await prior.arrayBuffer())===hash)
          return {filename:prior.name,matched:true};
        continue;
      }
      const file=await dir.getFileHandle(filename,{create:true});
      if ((await file.getFile()).size!==0) continue;
      const stream=await file.createWritable({mode:'exclusive'});
      try {
        await stream.write(blob);
        await stream.close();
      } catch(e) {
        await stream.abort().catch(()=>{});
        throw e;
      }
      return {filename,matched:false};
    }
    throw Error('Too many files with the same name.');
  } catch(e) {
    if (['NotAllowedError','SecurityError','NotFoundError'].includes(e.name)) throw Error('FOLDER');
    if (e.name==='QuotaExceededError') throw Error('DISK');
    if (e.name==='TypeMismatchError') throw Error('A file is blocking a course folder. Check its name.');
    throw e;
  }
}
