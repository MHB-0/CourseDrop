import {isDemo,viewStore,viewArea} from './view.js';
import {niceTime} from './common.js';

const $=s=>document.querySelector(s);
const shell=$('#notch'),button=$('#notchButton'),panel=$('#notchPanel');
const auto=$('#notchAuto'),run=$('#notchSync'),info=$('#notchInfo');
const keys=['config','library','lastCheck','connection','status'];
let serial=0,pending=false,notice='';
function expand(show){
  panel.hidden=!show;
  shell.classList.toggle('expanded',show);
  button.setAttribute('aria-expanded',String(show));
  if(show){notice='';refresh();}
}
button.addEventListener('click',()=>expand(panel.hidden));
document.addEventListener('pointerdown',event=>{if(!panel.hidden && !shell.contains(event.target))expand(false);});
shell.addEventListener('focusout',event=>{
  if(event.relatedTarget && !shell.contains(event.relatedTarget))expand(false);
});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape' && !panel.hidden){
    event.preventDefault();
    expand(false);
    button.focus({preventScroll:true});
  }
});
async function refresh(){
  const token=++serial;
  const {config:c,library,lastCheck,connection,status:s={}}=await viewStore.get(keys);
  if(token!==serial)return;
  shell.hidden=!c?.configured;
  if(!c?.configured){expand(false);return;}
  const folder=!c.folderId || s.folderError || document.body.classList.contains('folder-needed');
  const login=s.login || connection?.kind==='login';
  const time=lastCheck ? new Date(lastCheck).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'}) : '--:--';
  const files=s.running && s.phase==='files' && s.total>0;
  const done=(s.added||0)+(s.skipped||0);
  const pct=files ? Math.min(done>=s.total?100:99,Math.round(100*done/s.total)) : 0;
  const label=s.running ? (files?'Syncing':'Checking') : login?'Sign in':folder?'Folder':(s.error&&!s.canceled)||s.errors?'Check sync':!c.enabled?'Paused':'Last check';
  const value=files?pct+'%':s.running?String(s.total||0):time;
  $('#notchLabel').textContent=label;
  $('#notchValue').textContent=value;
  button.setAttribute('aria-label',label+' '+value+'. Sync details');
  shell.classList.toggle('checking',!!s.running);
  shell.style.setProperty('--completion',files?pct+'%':'0%');
  $('#notchFiles').textContent=library?.count||0;
  $('#notchCourses').textContent=c.courses.filter(x=>x.selected).length;
  $('#notchInterval').textContent=isDemo?'Demo':c.minutes<60?c.minutes+'m':(c.minutes/60)+'h';
  const previous=lastCheck?'Last checked '+niceTime(lastCheck).replace('Today, ','today at '):'Waiting for the first check';
  let message=previous;
  if(s.running)message=files?(s.added||0)+' synced · '+Math.max(0,s.total-done)+' remaining'+(s.skipped?' · '+s.skipped+' skipped':''):s.detail||'Looking for new files…';
  else if(login)message=isDemo?'Restore the sample session in Sync settings.':'Sign in to NUST LMS to continue.';
  else if(folder)message='Reconnect your folder in Sync settings.';
  else if(s.error&&!s.canceled)message=s.error;
  else if(s.errors)message='Review unfinished files in Sync settings.';
  else if(s.canceled || !c.enabled)message='Automatic checks paused. '+previous;
  else if(s.phase==='files' && s.total)message=previous+' · '+(s.added||0)+' new, '+(s.skipped||0)+' skipped';
  info.textContent=notice||message;
  auto.setAttribute('aria-checked',String(c.enabled));
  auto.disabled=pending || (!!(s.running||folder) && !c.enabled);
  run.disabled=pending || !!(s.running||folder) || !!$('[data-command=manual]')?.disabled;
  run.textContent=s.running?'Checking…':'Sync now';
}
async function command(type){
  if(pending)return;
  pending=true;
  run.disabled=auto.disabled=true;
  notice='';
  try{
    const response=await browser.runtime.sendMessage({type,demo:isDemo});
    if(!response?.ok)throw new Error(response?.error || 'Reopen CourseDrop to reconnect.');
  }catch(e){notice=e.message;}
  finally{pending=false;await refresh();}
}
auto.onclick=()=>command(auto.getAttribute('aria-checked')==='true'?'pause':'resume');
run.onclick=()=>command('manual');
browser.storage.onChanged.addListener((changes,area)=>{
  if(area===viewArea && keys.some(k=>k in changes))refresh();
});
document.addEventListener('sync-controls-updated',refresh);
refresh();
