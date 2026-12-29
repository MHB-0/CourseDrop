import {safeName} from './common.js';
const store=browser.storage.local;
const host='org.coursedrop.firefox';
const field=id=>'folder.'+id;
const validPart=s=>typeof s==='string' && !!s && !/[\\/:*?"<>|\x00-\x1f]|[. ]$/.test(s) && s!=='.' && s!=='..';
export async function digest(bytes) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}
function directory(info){
  if(!info || !validPart(info.name) || !['browser','native'].includes(info.mode))return null;
  return {kind:'directory',...info,async queryPermission(){return await accessible(this)?'granted':'denied';}};
}
export const getFolder=async id=>id?directory((await store.get(field(id)))[field(id)]):null;
export const putFolder=(id,{mode,name,token})=>store.set({[field(id)]:{mode,name,token:token||''}});
export const discardFolder=id=>store.remove(field(id));
export async function clearFolders(){
  const keys=Object.keys(await store.get(null)).filter(k=>k.startsWith('folder.') || k.startsWith('download.'));
  if(keys.length)await store.remove(keys);
}
export function downloadsFolder(name){
  if(!name || name!==safeName(name,50))throw Error('Invalid folder name.');
  return directory({mode:'browser',name});
}
export const demoFolder=()=>({...downloadsFolder('CourseDrop Demo'),demo:true});
export async function linkedFolder(){
  const {token,name,layouts}=await helperRequest({action:'info'});
  const dir=token && directory({mode:'native',name,token,layouts});
  if(!dir)throw Error('FOLDER');
  return dir;
}
export async function accessible(dir){
  if(!dir || dir.kind!=='directory')return false;
  if(dir.mode==='browser')return !!browser.downloads && safeName(dir.name,50)===dir.name;
  try{const active=await linkedFolder();return active.token===dir.token && active.name===dir.name;}catch{return false;}
}
export async function checkedFolder(id){
  const dir=await getFolder(id);
  if(!await accessible(dir))throw Error('FOLDER');
  return dir;
}
// Keep a single native connection open for the duration of a scan or write.
// Wait for each acknowledgement before reading more bytes from the Blob.
async function withHelper(fn){
  let port;
  try{port=browser.runtime.connectNative(host);}catch{throw Error('FOLDER');}
  let pending,closed=false;
  function settle(data){
    if(!pending)return;
    const {resolve,reject,timer}=pending;pending=null;clearTimeout(timer);
    if(!data?.ok)reject(Error(data?.error || 'FOLDER'));else resolve(data);
  }
  port.onMessage.addListener(settle);
  port.onDisconnect.addListener(()=>{closed=true;settle(null);});
  const send=msg=>new Promise((resolve,reject)=>{
    if(closed || pending)return reject(Error('FOLDER'));
    pending={resolve,reject,timer:setTimeout(()=>settle(null),120000)};
    try{port.postMessage(msg);}catch{settle(null);}
  });
  try{return await fn(send);}finally{if(!closed)port.disconnect();}
}
export const helperRequest=msg=>withHelper(send=>send(msg));
export async function createFolders(root,folders){
  if(!root)throw Error('FOLDER');
  // Firefox's download API only creates directories with their first file.
  if(root.mode==='browser')return;
  if(root.mode!=='native')throw Error('FOLDER');
  await withHelper(async send=>{
    const info=await send({action:'info'});
    if(info.token!==root.token)throw Error('FOLDER');
    if(!info.createFolders)throw Error('Run Install.cmd from the latest CourseDrop Windows package to create extra folders.');
    for(const parts of folders){
      if(!Array.isArray(parts) || parts.length<2 || parts.length>5 || !parts.every(validPart))throw Error('Invalid custom folder.');
      await send({action:'mkdir',token:root.token,parts});
    }
  });
}
function base64(bytes){
  let s='';
  for(let p=0;p<bytes.length;p+=8192)s+=String.fromCharCode(...bytes.subarray(p,p+8192));
  return btoa(s);
}
async function nativeSave(root,parts,name,blob,hash){
  return withHelper(async send=>{
    const start=await send({action:'start',parts:[...parts,name],token:root.token,hash,size:blob.size});
    if(start.matched)return start;
    const size=192*1024;
    for(let p=0;p<blob.size;p+=size){
      const bytes=new Uint8Array(await blob.slice(p,p+size).arrayBuffer());
      await send({action:'chunk',data:base64(bytes)});
    }
    return send({action:'finish'});
  });
}
const prefix=root=>'download.'+root.name+'/';
// Firefox IDs can change after restart. Only accept an exact completed record,
// including its original blob URL, before offering to open that download.
async function lookup(row){
  const items=await browser.downloads.search({filename:row.filename,state:'complete'});
  return items.find(v=>v.exists!==false && v.filename===row.filename && v.url===row.url &&
    (v.fileSize==null || v.fileSize<0 || v.fileSize===row.size));
}
async function firefoxSave(root,parts,name,blob,hash){
  const store=root.demo?browser.storage.session:browser.storage.local;
  const key=prefix(root)+parts.join('/')+'/'+hash;
  const old=(await store.get(key))[key];
  if(old && await lookup(old))return {filename:old.name,matched:true};
  const url=URL.createObjectURL(blob);
  let id;
  try{
    id=await browser.downloads.download({url,filename:[root.name,...parts,name].join('/'),saveAs:false,conflictAction:'uniquify'});
    const end=Date.now()+120000;
    while(Date.now()<end){
      const [item]=await browser.downloads.search({id});
      if(!item || item.state==='interrupted')throw Error('Firefox interrupted the download. Check Downloads.');
      if(item.state==='complete'){
        const filename=item.filename.split(/[\\/]/).pop();
        await store.set({[key]:{hash,name:filename,parts,size:blob.size,filename:item.filename,url:item.url}});
        return {filename,matched:false};
      }
      await new Promise(done=>setTimeout(done,120));
    }
    await browser.downloads.cancel(id).catch(()=>{});
    throw Error('Download timed out. Check Firefox downloads and try again.');
  }finally{URL.revokeObjectURL(url);}
}
export async function writeCourseFile(root,parts,name,blob,hash){
  if(!root || !blob?.size || parts.length<1 || parts.length>5 || ![...parts,name].every(validPart))throw Error('Invalid file or folder name.');
  if(root.mode==='native')return nativeSave(root,parts,name,blob,hash);
  if(root.mode==='browser')return firefoxSave(root,parts,name,blob,hash);
  throw Error('FOLDER');
}
export async function inspectFolder(root,progress=()=>{},current=()=>true){
  const files=[];
  if(root.mode==='browser'){
    const store=root.demo?browser.storage.session:browser.storage.local;
    const records=Object.entries(await store.get(null)).filter(([k])=>k.startsWith(prefix(root)));
    let i=0;
    for(const [,row] of records){
      if(!current())break;
      const item=await lookup(row);
      if(item)files.push({name:row.name,parts:row.parts,hash:row.hash,downloadId:item.id});
      progress(++i,records.length);
    }
    return {files,browserOnly:true,incomplete:false};
  }
  return withHelper(async send=>{
    let page=await send({action:'scan',token:root.token});
    while(current()){
      files.push(...page.rows);progress(files.length,page.total);
      if(page.done)break;
      page=await send({action:'more'});
    }
    return {files,incomplete:page.incomplete};
  });
}
