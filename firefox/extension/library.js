import {isDemo,viewStore,viewArea} from './view.js';
import {demoFolder,getFolder, helperRequest} from './folder.js';
import {inspectFolder,inventory} from './inventory.js';

const $=s=>document.querySelector(s);
const tabs=[...document.querySelectorAll('[data-list]')];
const states={synced:'Synced',missing:'Not downloaded',failed:'Check failed',unknown:'Unverified',
  extra:'Local only',copy:'Extra copy',earlier:'Earlier save',unreadable:'Unreadable'};
const configStore=viewStore;
const course=$('#course'),filter=$('#status'),query=$('#query');
let active='lms',model,config,drive,serial=0,toastTimeout,timer;
let running=false,downloading='';
let selection=new URL(location.href).searchParams.get('course') || '';
function el(tag,text,cls){
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(text!=null)node.textContent=text;
  return node;
}
function tell(text,problem=false){
  const toast=$('#toast');
  clearTimeout(toastTimeout);
  toast.textContent=text;
  toast.classList.toggle('problem',problem);
  toast.hidden=false;
  toastTimeout=setTimeout(()=>toast.hidden=true,problem?9500:3000);
}
function symbol(d){
  const ns='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg'), path=document.createElementNS(ns,'path');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');
  path.setAttribute('d',d);
  svg.append(path);
  return svg;
}
function copyButton(file){
  const button=el('button',null,'icon');
  button.title='Copy relative path';
  button.setAttribute('aria-label','Copy path for '+file.name);
  button.append(symbol('M9 9h12v12H9zM15 6V3H3v12h3'));
  button.onclick=async()=>{
    try{await navigator.clipboard.writeText(file.path);tell('Path copied');}
    catch{tell(file.path);}
  };
  return button;
}
async function openLocal(file,action) {
  if(drive?.browserOnly){
    if(!Number.isInteger(file.downloadId))throw Error('Refresh the file list to check Firefox downloads.');
    try{
      if(action==='show')return await browser.downloads.show(file.downloadId);
      if(!canOpen(file))throw Error();
      return await browser.downloads.open(file.downloadId);
    }catch{throw Error('Firefox could not open this item. Refresh the file list or use Copy path.');}
  }
  if(isDemo)throw Error('Only Firefox downloads are available in the demo.');
  const {config:saved}=await configStore.get('config');
  const root=await getFolder(saved?.folderId);
  if(root?.mode!=='native' || saved.folderId!==config.folderId)throw Error('Refresh the folder to check the selected location.');
  await helperRequest({action,token:root.token,parts:file.path.split('/').slice(1),hash:file.hash});
}
function canOpen(file){
  return !drive?.browserOnly || /\.(?:pdf|docx?|pptx?|xlsx?|odt|ods|odp|epub|png|jpg|jpeg|txt|mp[34]|wav|webm|gif|zip)$/i.test(file.name);
}

function updateDownloads(){
  for(const button of document.querySelectorAll('[data-file-action="download"]')){
    button.disabled=running || !!downloading;
    button.title=running && !downloading?'Wait for the current sync to finish':button.getAttribute('aria-label');
  }
}
async function download(file){
  if(running || downloading)return;
  downloading=file.course+'/'+file.key;
  updateDownloads();
  try {
    const reply=await browser.runtime.sendMessage({type:'downloadOne',demo:isDemo,courseId:file.course,key:file.key,folderId:config.folderId});
    if(!reply?.ok)throw Error(reply?.error || 'Reload CourseDrop and reopen Course files.');
    tell('Saved to '+config.root+' · '+(reply.name || file.name));
  }finally{
    downloading='';
    clearTimeout(timer);
    await scan();
  }
}
const paths={
  download:'M12 3v12M7 10l5 5 5-5M4 16v4h16v-4',
  open:'M14 4h6v6M20 4 10 14M11 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-6',
  show:'M2 7V5a2 2 0 0 1 2-2h5l3 3h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2zM2 10h20'
};
function actionButton(file,action,label){
  const button=el('button',null,'file-action');
  button.dataset.fileAction=action;
  button.append(symbol(paths[action]));
  const text=el('span',label);
  button.append(text);
  button.title=(action==='show'?'Show in folder':label)+' · '+file.name;
  button.setAttribute('aria-label',button.title);
  if(action==='download' && downloading===file.course+'/'+file.key)text.textContent='Saving…';
  button.onclick=async event=>{
    if(!event.isTrusted || button.disabled)return;
    button.disabled=true;
    try{
      if(action==='download'){
        text.textContent='Saving…';
        await download(file);
      }else await openLocal(file,action);
    }catch(e){tell(e.message,true);}
    finally{button.disabled=false;text.textContent=label;updateDownloads();}
  };
  return button;
}
function row(file){
  const node=el('li',null,'entry');
  const icon=el('span',file.name.match(/\.([a-z0-9]{1,6})$/i)?.[1]?.toUpperCase() || 'FILE','type');
  icon.dataset.type=icon.textContent.slice(0,3);
  icon.setAttribute('aria-hidden','true');
  const main=el('div',null,'description');
  const name=el('strong',file.name);
  if(file.title && file.title!==file.name)name.title=file.title;
  if(file.links>1)name.append(el('small',file.links+' LMS entries','links'));
  const path=file.local ? file.path : 'Expected folder · '+(file.path.endsWith('/'+file.name)?file.path.slice(0,-file.name.length-1):file.path);
  const place=el('span',null,'location');
  place.title=path;
  // Show the containing folder once. Keep the full path for search, copy and screen readers.
  if(file.local && path.endsWith('/'+file.name)){
    place.append(document.createTextNode(path.slice(0,-file.name.length-1)),el('span','/'+file.name,'sr-only'));
  }else place.textContent=path;
  main.append(name,place);
  const badge=el('span',states[file.state],'flag '+file.state);
  if(file.state==='failed')badge.title='The last LMS check failed. A previous copy may still exist.';
  const actions=el('div',null,'file-actions');
  if(file.state==='synced'){
    if(canOpen(file))actions.append(actionButton(file,'open','Open'));
    actions.append(actionButton(file,'show','Folder'));
  }else if(file.state==='missing' || file.state==='failed'){
    actions.append(actionButton(file,'download',file.state==='failed'?'Retry':'Download'));
  }
  if(file.local)actions.append(copyButton(file));
  node.append(icon,main,badge,actions);
  return node;
}
function render(){
  if(!model)return;
  const groups={};
  for(const tab of tabs){
    const key=tab.dataset.list;
    const rows=model[key].filter(f=>!selection || f.course===selection);
    groups[key]=rows;
    tab.querySelector('b').textContent=rows.length;
    tab.hidden=key==='earlier' && !rows.length || key==='extra' && !!drive?.browserOnly;
    if(tab.hidden && active===key)active='lms';
  }
  for(const tab of tabs)tab.setAttribute('aria-pressed',String(active===tab.dataset.list));
  const files=groups[active];
  const term=query.value.trim().toLowerCase();
  const matches=files.filter(f=>(!term || [f.name,f.path,f.title].some(v=>v?.toLowerCase().includes(term))) &&
    (active!=='lms' || !filter.value || f.state===filter.value));
  filter.hidden=active!=='lms';
  const counts={};
  for(const file of files)counts[file.state]=(counts[file.state]||0)+1;
  let summary;
  if(active==='lms'){
    summary=['synced','missing','failed','unknown'].filter(k=>counts[k] || k==='synced' || k==='missing')
      .map(k=>(counts[k]||0)+' '+states[k].toLowerCase()).join('  ·  ');
  }else if(active==='earlier'){
    summary='Previous downloads no longer matched to a current LMS entry. CourseDrop keeps these files.';
  }else{
    summary='Local files with no matching LMS entry, plus extra copies. CourseDrop leaves these files alone.';
  }
  if(matches.length!==files.length)summary=matches.length+' shown  ·  '+summary;
  $('#summary').textContent=summary;
  const warning=[];
  if(isDemo)warning.push('Sample files use Firefox download records for this session. The Windows helper is disabled here.');
  else if(drive?.browserOnly)warning.push('Firefox downloads mode uses saved download records. Connect the Windows helper in Sync settings to check actual file contents and list extra files.');
  if(!drive)warning.push('Folder access is unavailable. Open Sync settings to restore access and check local files.');
  else if(drive.incomplete)warning.push('Some locations could not be read. Unmatched LMS files are unverified.');
  if(active==='lms' && model.unindexed.some(id=>config.courses.some(c=>c.id===id && (selection?c.id===selection:c.selected)))) {
    warning.push('Some courses have no completed check. Select them in Sync settings and run Sync now to build their lists.');
  }
  if(active==='lms' && files.some(f=>f.legacy && f.state==='missing'))warning.push('Run Sync now to fetch names for older missing downloads.');
  if(active==='lms' && counts.failed)warning.push('Review Needs attention in Sync settings, then run Sync now to retry failed checks.');
  $('#warning').hidden=!warning.length;
  $('#warning').textContent=warning.join(' ');
  $('#items').replaceChildren(...matches.map(row));
  updateDownloads();
  const empty=$('#empty');
  empty.hidden=!!matches.length;
  empty.textContent=files.length?'No files match these filters.':active==='extra'?
    (drive?'No extra files in this selection.':'Restore access to check for extra files.'):'No LMS files in this selection.';
}
async function scan(){
  const token=++serial;
  const previousY=scrollY;
  const current=()=>token===serial;
  $('#rescan').disabled=true;
  $('#info').textContent='Checking your sync folder…';
  $('#items').replaceChildren();
  $('#empty').hidden=false;
  $('#empty').textContent='Checking files…';
  $('#warning').hidden=true;
  $('#summary').textContent='';
  model=null;
  try{
    const {config:c,lastCheck,status}=await configStore.get(['config','lastCheck','status']);
    if(!current())return;
    if(!c?.configured || !c.folderId)throw Error('Choose a sync folder in Sync settings first.');
    running=!!status?.running;
    config=c;
    const keys=c.courses.map(v=>'course.'+v.id);
    const indices=await configStore.get(keys);
    let result=null;
    try{
      const root=isDemo?demoFolder():await getFolder(c.folderId);
      if(root && await root.queryPermission({mode:'read'})==='granted'){
        result=await inspectFolder(root,(count,total)=>{
          if(current())$('#info').textContent='Checking local files · '+count+' of '+total;
        },current);
      }
    }catch{/* A revoked handle must never make every LMS file look missing. */}
    if(!current())return;
    drive=result;
    $('#privacy').textContent=drive?.browserOnly?'File status is based on CourseDrop downloads recorded by Firefox.':'Paths start at your sync folder. File comparisons stay on your computer.';
    model=inventory(c,indices,drive);
    const hasOther=model.extra.some(f=>f.course==='other');
    course.replaceChildren(new Option('All courses',''),...c.courses.map(v=>new Option(v.name+(v.selected?'':' · Sync off'),v.id)));
    if(hasOther)course.add(new Option('Other locations','other'));
    course.value=selection;
    if(course.selectedIndex<0)course.value=selection='';
    const indexed=c.courses.filter(x=>indices['course.'+x.id]?.initialized).length;
    $('#info').textContent=c.root+'  /  '+(status?.running?'Sync in progress · List will refresh when it finishes':
      lastCheck?model.lms.length+' LMS '+(model.lms.length===1?'file':'files')+' across '+indexed+(indexed===1?' course':' courses'):'Waiting for the first LMS check');
    render();
    if(previousY)window.scrollTo(0,previousY);
  }catch(e){
    if(!current())return;
    $('#info').textContent='Could not check course files.';
    $('#empty').textContent=e.message;
    course.replaceChildren();
    for(const t of tabs)t.querySelector('b').textContent='0';
  }finally{
    if(current())$('#rescan').disabled=false;
  }
}
$('#settings').onclick=()=>isDemo?location.assign('options.html?demo=1'):browser.runtime.openOptionsPage();
$('#rescan').onclick=scan;
for(const tab of tabs)tab.onclick=()=>{active=tab.dataset.list;filter.value='';render();};
course.onchange=()=>{
  selection=course.value;
  if(selection==='other')active='extra';
  const url=new URL(location.href);
  if(selection)url.searchParams.set('course',selection);
  else url.searchParams.delete('course');
  history.replaceState(null,'',url);
  render();
};
query.oninput=filter.onchange=render;
document.addEventListener('keydown',event=>{
  if (event.key!=='/' || event.altKey || event.ctrlKey || event.metaKey || event.isComposing ||
      event.target.closest('input,select,textarea,[contenteditable]'))return;
  event.preventDefault();
  query.focus();
});
browser.storage.onChanged.addListener((changes,area)=>{
  if(area!==viewArea)return;
  if(changes.status){
    running=!!changes.status.newValue?.running;
    updateDownloads();
  }
  if(downloading)return;
  if(changes.status?.newValue?.running){
    if(model)$('#info').textContent='Sync in progress · List will refresh when it finishes';
    return;
  }
  if(changes.config || changes.status){
    clearTimeout(timer);
    timer=setTimeout(scan,350);
  }
});
scan();
