import {structureEditor} from './structure-ui.js';
import {DEFAULTS,niceTime} from './common.js';
import {accessible, getFolder, putFolder, discardFolder, writeAccess} from './folder.js';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const popup = document.body.classList.contains('popup');
const paths = {
  connected:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M7.5 12l3 3 6-6',
  adjust:'M3 7h5m5 0h8M3 17h9m5 0h4 M13 7a2.5 2.5 0 1 0-5 0 2.5 2.5 0 1 0 5 0M17 17a2.5 2.5 0 1 0-5 0 2.5 2.5 0 1 0 5 0',
  external:'M14 4h6v6M20 4 10 14M11 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-6',
  settings:'M9 4 10 2h4l1 2 2 1 2.5-.1 2 3.5-1.4 2.3v2.6l1.4 2.3-2 3.5L17 19l-2 1-1 2h-4l-1-2-2-1-2.5.1-2-3.5 1.4-2.3v-2.6L2.5 8.4l2-3.5L7 5z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  arrow:'M4 12h16m-7-7 7 7-7 7',
  copy:'M9 9h12v12H9zM15 6V3H3v12h3',
  pause:'M8 5v14M16 5v14',
  play:'M6 4v16l13-8z',
  folder:'M2 7V5a2 2 0 0 1 2-2h5l3 3h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2zM2 10h20',
  refresh:'M20 5v6h-6M4 19v-6h6M4.8 9a8 8 0 0 1 14.8-.8L20 11M4 13l.6 2.5a8 8 0 0 0 14.7-.5',
  history:'M3 4v5h5M3.5 9a9 9 0 1 1 1 8M12 7v5l3 2',
  courses:'M2 9l10-5 10 5-10 5zM6 11v6q6 5 12 0v-6M22 9v7',
  lock:'M6 10h12a2 2 0 0 1 2 2v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-8a2 2 0 0 1 2-2M7 10V7a5 5 0 0 1 10 0v3M12 14v3',
  alert:'M12 8v5m0 3v.1M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
  smallfolder:'M2 6a2 2 0 0 1 2-2h5l2.5 2.6H20a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z'
};
function draw(i) {
  const key=i.dataset.i;
  i.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" fill="'+(key==='smallfolder'?'currentColor':'none')+'" stroke="currentColor" stroke-width="'+(key==='pause'?'3':'1.8')+'" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[key]+'"/></svg>';
  return i;
}
function el(tag,text,cls) {
  const n=document.createElement(tag);
  if(text!==undefined)n.textContent=text;
  if(cls)n.className=cls;
  return n;
}
function icon(key) {
  const i=el('i'); i.dataset.i=key; return draw(i);
}
$$('i[data-i]').forEach(draw);
const structure=popup?null:structureEditor(icon,()=>{preview();showFolder();document.dispatchEvent(new Event('sync-controls-updated'));},()=>chosen?.mode==='browser');
const note=$('[data-message]');
let current, draft, initial=true, attempted='', libraryKey='', flash;
const reloadNotice='CourseDrop needs a reload. Open chrome://extensions, click Reload for CourseDrop, then reopen settings.';
const unreachable='CourseDrop couldn’t connect to its background process. Try again in a moment.';
const messageSlot=note.previousElementSibling;
let noticeVersion=0;
// Only repeat the read-only check. A command may already have taken effect.
async function workerIssue(){
  for(const delay of [0,180,500]){
    if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
    try{
      const reply=await chrome.runtime.sendMessage({type:'protocol'});
      if(reply?.protocol==='course-files-v4')return '';
      if(reply?.protocol || reply?.ok)return reloadNotice;
    }catch(e){
      if(/context invalidated/i.test(e.message))return reloadNotice;
    }
  }
  return unreachable;
}
function message(text,ok=false,atSave=false){
  noticeVersion++;
  clearTimeout(flash);
  note.hidden=!text;
  if(!text){note.replaceChildren();return;}
  const target=atSave?$('#save'):messageSlot;
  if(note.previousElementSibling!==target)target.after(note);
  note.replaceChildren(icon(ok?'connected':text===reloadNotice?'refresh':'alert'),el('span',text));
  if(ok)flash=setTimeout(()=>note.hidden=true,3200);
}
async function send(type, fields={}) {
  message('');
  try {
    const reply=await chrome.runtime.sendMessage({type,...fields});
    if(!reply?.ok)throw Error(reply?.error || unreachable);
    return true;
  } catch(e) {
    const text=/context invalidated/i.test(e.message)?reloadNotice:
      /receiving end|could not establish connection/i.test(e.message)?unreachable:e.message;
    message(text,false,type==='save');
    return false;
  }
}
async function copyPath(entry,row) {
  const path=(entry.direct ? '' : 'Downloads/')+entry.path;
  try {
    await navigator.clipboard.writeText(path);
    const sub=row.querySelector('small');
    const before=sub.textContent;
    sub.textContent='Relative path copied';
    setTimeout(()=>{sub.textContent=before;},1600);
  }catch{message(path);}
}
function recent(library) {
  const all=library?.recent || [];
  const k=JSON.stringify(all.map(x=>x.id));
  if(k===libraryKey)return;
  libraryKey=k;
  const list=$('[data-recent]');
  list.replaceChildren();
  if(!all.length)list.append(el('p','Saved files will appear here.','empty'));
  for(const entry of all.slice(0,popup ? 2 : 8)) {
    const row=el('button',undefined,'file');
    row.title='Copy relative path · '+entry.path;
    const ext=entry.filename.split('.').pop().slice(0,4).toUpperCase();
    const details=el('span',undefined,'info');
    details.append(el('b',entry.filename),el('small',entry.path.split('/').slice(1,-1).join(' / ')));
    const type=el('span',ext,'type');
    type.dataset.type=ext.slice(0,3);
    type.setAttribute('aria-hidden','true');
    row.append(type,details);
    if(!popup)row.append(el('time',niceTime(entry.at)));
    row.append(icon('copy'));
    row.onclick=()=>copyPath(entry,row);
    list.append(row);
  }
}
let chosen=null, readyToWrite=false, dirty=false, loadedId, refreshing=0;
function showFolder() {
  const {config:c,status:s}=current;
  const pick=$('[data-command=choose]'), restore=$('[data-command=restore]');
  $('#dirName').textContent=chosen?.name || 'No folder selected';
  pick.textContent=chosen?'Change':'Choose folder';
  pick.disabled=restore.disabled=!!s?.running;
  $('[data-command=manual]').disabled=!!s?.running || !readyToWrite || dirty || structure.dirty() || !!s?.folderError;
  restore.hidden=!chosen || readyToWrite;
  $('#folderHelp').textContent=chosen
    ? !readyToWrite ? 'Access expired. Restore it or choose your folder again.'
    : dirty && c.configured ? 'Save settings to use this folder. Earlier files will stay in place.'
    : 'New files save here silently. Existing files stay in place.'
    : c.configured ? 'Choose your existing '+c.root+' folder to continue syncing without download pop-ups.'
    : 'Create or select a folder such as NUST LMS. Course folders go directly inside.';
}
async function selectFolder(restore) {
  try {
    if(restore) {
      readyToWrite=(await chosen.requestPermission(writeAccess))==='granted';
    } else {
      if(!window.showDirectoryPicker)throw Error('Open settings in a current desktop Chrome or Edge browser.');
      const pick=await window.showDirectoryPicker({id:'coursedrop',mode:'readwrite',startIn:'downloads'});
      chosen=pick;
      dirty=true;
      readyToWrite=await accessible(chosen);
    }
    message(readyToWrite?'':'Allow editing for your course folder to enable silent saves.');
    showFolder();
    preview();
    if(restore && readyToWrite)await refresh();
  } catch(e) {
    if(e.name!=='AbortError')message('Could not access that folder. '+e.message);
  }
}
function progress(s) {
  const panel=$('[data-progress]');
  const scanning=s.phase==='scan' && s.running;
  const pending=s.phase==='files' && s.total>s.added+s.skipped && (s.error || s.errors || s.canceled);
  panel.hidden=s.mode==='discover' || (!s.running && !pending) || (!scanning && s.phase!=='files');
  if(panel.hidden)return;
  if(!panel.childElementCount) {
    const head=el('div',undefined,'between'), bar=el('progress');
    head.append(el('strong'),el('b'));
    bar.max=100;
    bar.setAttribute('aria-label','Files processed');
    panel.append(head,bar,el('div',undefined,'numbers'));
  }
  const total=s.total, done=s.added+s.skipped;
  const left=Math.max(0,total-done);
  const pct=left?Math.min(99,Math.round(done*100/total)):100;
  const bar=panel.querySelector('progress'), labels=panel.querySelector('.numbers');
  labels.replaceChildren();
  panel.querySelector('strong').textContent=scanning?'Finding files':s.running?'Syncing '+total+(total===1?' file':' files'):s.canceled?'Sync paused':
    s.error?'Sync interrupted':s.errors?'Check finished with issues':!s.added?'No new files':'Sync complete';
  panel.querySelector('b').textContent=scanning?total+' found':!total && s.errors?'':pct+'%';
  if(scanning) {
    bar.removeAttribute('value');
    bar.hidden=false;
    return;
  }
  bar.hidden=!total && !!s.errors;
  bar.value=pct;
  labels.append(el('span',s.added+' synced'),el('span',left+' remaining'));
  if(s.skipped)labels.append(el('span',s.skipped+' skipped'));
  if(s.failed)labels.append(el('span',s.failed+' failed','failed'));
  labels.title='Progress includes previously saved or excluded files. Failed files stay in the remaining count.';
}
function renderSession(c,s,data,subtitle,description) {
  const panel=$('[data-session]');
  const kind=data.connection?.kind || (s.login?'login':'');
  const verified=data.connection?.at || data.discovery?.at;
  const expired=kind==='login' || s.login;
  const connected=!popup && !expired && !s.running && !s.error &&
    kind==='connected' && verified && s.mode==='discover';
  const detail=$('[data-detail]');
  detail.classList.toggle('connected',!!connected);
  if(connected) {
    const total=c.courses.length;
    const summary=c.configured ? subtitle : total+(total===1?' course found':' courses found');
    detail.replaceChildren(icon('connected'),el('span','LMS connected'),el('span',summary,'connection-summary'));
    detail.title='Verified '+niceTime(verified)+'. You can close the LMS tab while signed in.';
  } else {
    detail.textContent=subtitle;
    detail.title=description;
  }
  panel.hidden=!!s.running || !expired;
  panel.replaceChildren();
  if(!panel.hidden) {
    const details=el('div');
    details.append(el('strong','Sign in to NUST LMS'));
    const resume=c.enabled && c.folderId;
    details.append(el('span',resume?'Open your LMS dashboard after signing in. CourseDrop will retry automatically.':
      'Open your LMS dashboard after signing in. CourseDrop will check the connection again.'));
    if(data.loginAlert?.blocked)details.append(el('span','Chrome could not show a desktop alert. Check your notification settings.'));
    const link=el('a','Open LMS','primary');
    link.href='https://lms.nust.edu.pk/';link.target='_blank';link.rel='noreferrer';
    link.append(icon('external'));
    panel.append(details,link);
  }
}
function preview() {
  const active=draft.filter(c=>c.selected);
  const check=$('#all');
  check.checked=!!active.length && active.length===draft.length;
  check.indeterminate=!!active.length && active.length<draft.length;
  $('#selectedLabel').textContent=active.length+' of '+draft.length+' selected';
  structure.preview(draft,current.status?.running);
  $('#save').disabled=!active.length || !!current.status?.running || !readyToWrite;
}
function choices(config) {
  const list=$('#courses');
  const saved=draft || [];
  draft=config.courses.map(c=>({...c,...saved.find(x=>x.id===c.id)}));
  list.replaceChildren();
  for(const c of draft) {
    const row=el('div',undefined,'course');
    const label=el('label');
    const check=el('input');
    check.type='checkbox';
    check.checked=c.selected;
    label.append(check,el('span',c.name));
    const input=el('input');
    input.type='text'; input.maxLength=52; input.spellcheck=false;
    input.setAttribute('aria-label','Folder for '+c.name);
    input.value=c.folder; input.disabled=!check.checked;
    check.onchange=()=>{c.selected=check.checked;input.disabled=!c.selected;preview();};
    input.oninput=()=>{c.folder=input.value;preview();};
    const left=el('div',undefined,'course-meta');
    left.append(label);
    if(config.configured){
      const link=el('a','View files','link');
      link.href='library.html?course='+encodeURIComponent(c.id);
      link.target='_blank';
      link.setAttribute('aria-label','View files for '+c.name);
      link.append(icon('arrow'));
      left.append(link);
    }
    const field=el('div',undefined,'folderField');
    field.append(icon('smallfolder'),input);
    row.append(left,field);
    list.append(row);
  }
  $('#choices').hidden=!draft.length;
  $('#welcome').hidden=!!draft.length;
  preview();
}
function renderSetup(config, status, data, reset) {
  const ready=config.configured;
  $('#heading').textContent=ready?'Sync settings':'Set up course sync';
  $('#filesNav').hidden=!ready;
  $('#actions').hidden=$('#history').hidden=!ready;
  $('[data-command=disconnect]').hidden=!config.site && !data.visit;
  $('#first').hidden=ready;
  $('#save').textContent=ready?'Save settings':'Start syncing';
  if(reset || (!structure.dirty() && !$('#structureEditor').open))structure.reset(config.structure);
  if(reset) {
    $('#minutes').value=config.minutes;
    for(const k of ['autoAdd','includeExisting','notifyLogin'])$('#'+k).checked=config[k];
  }
  showFolder();
  if(reset || config.courses.length!==draft?.length || config.courses.some((v,i)=>v.id!==draft?.[i].id))choices(config);
  preview();
  $('[data-command=discover]').disabled=!!status.running;
  $('[data-command=disconnect]').disabled=!!status.running;
  $('#waiting').textContent=status.running?'Looking for your courses…':data.visit?'Dashboard detected. Click Find courses to retry.':'Waiting for your LMS dashboard…';
  $('#issues').hidden=!status.issues?.length;
  const problems=$('#problems');
  problems.replaceChildren();
  for(const issue of status.issues || []) {
    const item=el('div'), a=el('a',issue.title);
    a.href=issue.url; a.target='_blank';a.rel='noreferrer';
    item.append(a,el('p',issue.course+' · '+issue.reason));
    problems.append(item);
  }
  const key=JSON.stringify(data.visit || '');
  if(!ready && data.visit && !status.running && attempted!==key && (!config.courses.length || !initial)) {
    attempted=key;
    send('discover');
  }
}
async function refresh(reset=false) {
  const token=++refreshing;
  const data=await chrome.storage.local.get(['config','visit','status','lastCheck','library','connection','discovery','loginAlert']);
  const c={...DEFAULTS,...data.config}, s=data.status || {}, n=c.courses.filter(x=>x.selected).length;
  if(token!==refreshing)return;
  if(!popup && (reset || (!dirty && (loadedId!==c.folderId || s.folderError)))) {
    const folder=await getFolder(c.folderId).catch(()=>null);
    const permission=await accessible(folder);
    if(token!==refreshing)return;
    chosen=folder; readyToWrite=permission; loadedId=c.folderId; dirty=false;
  }
  current={...data,config:c};
  const needsFolder=c.configured && (!c.folderId || s.folderError || (!popup && !dirty && !readyToWrite));
  const folderProblem=needsFolder ? (popup?'Choose or reconnect your course folder for silent saves.':
    readyToWrite?'Click Save settings to finish reconnecting this folder.':
    chosen?'Restore access to your course folder, then save settings.':'Choose your course folder and save settings to enable silent syncing.') : '';
  const syncProblem=(s.error && !s.login && !s.folderError && !s.canceled ? s.error : '') || (s.errors ? s.errors+(s.errors===1?' item needs':' items need')+' attention. '+(popup?'See Sync settings.':'See details below.') : '');
  const error=[syncProblem,folderProblem].filter(Boolean).join(' ');
  document.body.classList.toggle('working',!!s.running);
  const flag=$('[data-status]');
  flag.textContent=s.running && s.mode==='discover'?'Looking for courses…':'';
  flag.hidden=!flag.textContent;
  document.body.classList.toggle('folder-needed',Boolean(needsFolder));
  const problem=$('[data-error]');
  problem.hidden=!error;
  if(problem.textContent!==error){
    if(error)problem.replaceChildren(icon('alert'),el('span',error));
    else problem.replaceChildren();
  }
  const toggle=$('[data-toggle]');
  toggle.setAttribute('aria-checked',String(c.enabled));
  toggle.title=c.enabled?'Pause automatic sync':'Resume automatic sync';
  toggle.disabled=!!(s.running || needsFolder) && !c.enabled;
  toggle.dataset.command=c.enabled?'pause':'resume';
  $('[data-command=manual]').disabled=!!(s.running || needsFolder || dirty);
  progress(s);
  const when=data.lastCheck ? niceTime(data.lastCheck).replace('Today, ','today at ') : '';
  const detail=s.running ? s.detail : c.configured ? (when ? 'Last checked '+when :
    'No completed checks yet') : 'Choose which course materials to save on this computer.';
  const count=data.library?.count || 0;
  const saved=count+(count===1?' file saved':' files saved');
  const scheduled=n+(n===1?' course selected':' courses selected');
  const subtitle=(!popup && c.configured && !s.running) ? saved+'  ·  '+scheduled : detail;
  renderSession(c,s,data,subtitle,detail);
  if(popup) {
    $('#fixFolder').hidden=!needsFolder;
    $('[data-command=manual]').hidden=!!needsFolder;
    $('#intro').hidden=c.configured;
    $('#ready').hidden=$('#manage').hidden=!c.configured;
    $('[data-count]').textContent=data.library?.count || 0;
    $('[data-selected]').textContent=n;
    $('[data-interval]').textContent=c.minutes<60?c.minutes+'m':c.minutes/60+'h';
  } else renderSetup(c,s,data,reset || initial);
  recent(data.library);
  document.dispatchEvent(new Event('sync-controls-updated'));
  initial=false;
}
if(!popup) {
  $('#all').onchange=()=>{
    for(const c of draft)c.selected=$('#all').checked;
    choices(current.config);
  };
  $('#cancel').onclick=()=>$('#confirm').close();
  $('#clear').onclick=async()=>{
    $('#confirm').close();
    if(await send('disconnect'))location.reload();
  };
}
document.addEventListener('click',async e=>{
  const cmd=e.target.closest('[data-command]')?.dataset.command;
  if(!cmd)return;
  if(cmd==='settings')return chrome.runtime.openOptionsPage();
  if(cmd==='choose' || cmd==='restore')return selectFolder(cmd==='restore');
  if(cmd==='disconnect')return $('#confirm').showModal();
  if(cmd==='testNotification'){
    const result=$('#testResult');
    const ok=await send('testNotification');
    result.hidden=false;
    result.textContent=ok?'Sent to Chrome. If it didn’t appear, check your system notification settings.':note.textContent;
    result.classList.toggle('blocked',!ok);
    return;
  }
  if(cmd==='save') {
    message('');
    const issue=await workerIssue();
    if(issue) {
      message(issue,false,true);
      note.scrollIntoView({block:'nearest'});
      return;
    }
    const updated=dirty;
    const folderId=updated?crypto.randomUUID():current.config.folderId;
    try {
      if(!await accessible(chosen)) {
        readyToWrite=false; showFolder(); preview();
        throw Error('Restore access to your folder first.');
      }
      if(updated)await putFolder(folderId,chosen);
    } catch(e){message(e.message,false,true);return;}
    const layout=structure.value();
    const ok=await send('save',{folderId,structure:layout,minutes:Number($('#minutes').value),notifyLogin:$('#notifyLogin').checked,
      autoAdd:$('#autoAdd').checked,includeExisting:$('#includeExisting').checked,courses:draft});
    if(ok) {
      structure.reset(layout);
      dirty=false;
      draft=null;
      await refresh(true);
      message('Sync settings saved.',true,true);
    } else {
      if(updated)await discardFolder(folderId).catch(()=>{});
      note.scrollIntoView({block:'nearest'});
    }
    return;
  }
  if(cmd==='pause'||cmd==='resume'){
    const toggle=$('[data-toggle]');
    if(toggle.dataset.pending)return;
    toggle.dataset.pending='true';
    try{await send(cmd);}finally{delete toggle.dataset.pending;}
    return;
  }
  await send(cmd);
});
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area==='local' && ['config','status','visit','library','lastCheck','connection'].some(k=>k in changes)) refresh();
});
refresh();
if (!popup) {
  // Do not replace a more recent user action with a late startup check.
  const initialVersion=noticeVersion;
  workerIssue().then(issue=>{if(issue && initialVersion===noticeVersion)message(issue);});
}
