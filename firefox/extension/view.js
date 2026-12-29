// Mode belongs to the extension page, never to an LMS tab. Demo pages share
// only the current Firefox session and keep the real sync workspace untouched.
export const isDemo=new URL(location.href).searchParams.get('demo')==='1' && location.pathname!=='/popup.html';
export const viewArea=isDemo?'session':'local';
export const viewStore=browser.storage[viewArea];

const $=selector=>document.querySelector(selector);
if(isDemo){
  document.documentElement.classList.add('demo');
  document.title='CourseDrop · Demo';
  const outside=$('.outside');
  if(outside){
    outside.removeAttribute('target');
    outside.href='options.html';
    outside.textContent='Exit demo';
  }
  if($('#filesNav')){
    $('#filesNav').href='library.html?demo=1';
    $('#filesNav').removeAttribute('target');
    $('#demoPanel').hidden=false;
    $('#hint').textContent='Try a custom folder named Quizzes with the keyword quiz, then add a sample file after the first sync.';
    $('#advice').textContent='Auto-sync responds to simulated uploads. No timed checks run in the demo.';
    $('#confirm h2').textContent='Reset the demo?';
    $('#confirm p').textContent='This clears sample courses and settings for this session. Downloaded files stay on disk. Your live setup stays unchanged.';
    $('#clear').textContent='Reset demo';
    $('#welcome a').remove();
  }else{
    $('.page-heading h1').textContent='Demo course files';
  }
}

export function renderDemo(config,status,sample={}){
  if(!isDemo)return;
  const ready=config.configured;
  const expired=sample.expired || status.login;
  const add=$('[data-command=addSample]'),expire=$('[data-command=expireSample]');
  $('#demoActions').hidden=!ready || !!expired;
  add.disabled=!!status.running || !!sample.addedTo;
  add.textContent=sample.addedTo?'File added':'Add sample file';
  expire.disabled=!!status.running;
  const reset=$('[data-command=disconnect]');
  reset.hidden=false;
  reset.textContent='Reset demo';
  $('#demoInfo').textContent=!ready?
    'Pick your courses and click Start syncing. Firefox will download sample files to Downloads / CourseDrop Demo. No LMS account or helper needed.':
    expired?'The sample session has expired. Restore it below without entering a password.':
    status.running?'Checking the sample courses…':
    sample.addedTo && !config.enabled?'Auto-sync is paused. Click Sync now to check for changes.':
    'Open Course files to inspect downloads. Try another sync to check for duplicates.';
  const summary=$('#demoCounts');
  summary.hidden=!ready || !!status.running || status.phase!=='files' || !!status.error;
  summary.textContent=(status.added||0)+' saved  ·  '+(status.skipped||0)+' skipped  ·  '+(status.failed||0)+' failed';
}
