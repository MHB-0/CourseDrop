import {normalizeStructure,folderParts,isCustom,directoriesToCreate} from './structure.js';
import { DEFAULTS, INTERVALS, siteRoot, clean, category, courseFolders, mergeCourses, freshIndex, shouldInspect } from './common.js';
import {demoFolder,getFolder, linkedFolder, createFolders, discardFolder, clearFolders, digest} from './folder.js';
import {loginRequired,resetLoginAlert,testNotification} from './alerts.js';

import {createReader} from './engine.js';
import {sampleSite} from './samples.js';
const alarm='check-lms';

// Identical sync pipeline with independent jobs, storage and readers.
// Only the live pipeline is registered for dashboard visits and alarms.
function createSync(demo=false){
  const storage=demo?browser.storage.session:browser.storage.local;
  const {readerTask,closeReader}=createReader(demo);
  let job = null;
  const get = async key => (await storage.get(key))[key];
  const settings = async () => ({...DEFAULTS,...await get('config')});
  const indexKey = id => 'course.' + id;
  const signal = () => { if (job?.cancel) throw Error('STOP'); };
  function humanError(e) {
    return ({
      LOGIN:demo?'Demo session expired.':'Sign in through NUST and open the LMS dashboard in this Firefox profile.',
      NETWORK:'Could not reach the LMS. Check your connection and try again.',
      ACCOUNT:'The LMS account changed. Sign back in to the original account or disconnect in settings.',
      FOLDER:'Choose or reconnect your course folder in Sync settings. Check the selected save method.',
      DISK:'The selected drive is out of space. Free up space and run Sync now.',
      BUSY:'NUST LMS is busy. Try again later.',
      STOP:'Sync paused.'
    })[e.message] || e.message || 'Unable to check the LMS.';
  }
  function rethrow(e) {
    signal();
    if (['LOGIN','ACCOUNT','BUSY','STOP','FOLDER','DISK','NETWORK'].includes(e.message) || /receiving end|message channel/i.test(e.message)) throw e;
  }
  const background=(op,msg={})=>readerTask(op,msg);
  async function arm() {
    if(demo)return;
    const c = await settings();
    const prior = await browser.alarms.get(alarm);
    if (!c.enabled || !c.folderId) return browser.alarms.clear(alarm);
    if (!prior || prior.periodInMinutes !== c.minutes) await browser.alarms.create(alarm,{periodInMinutes:c.minutes});
  }
  async function badge(value) {
    if(demo)return;
    await browser.browserAction.setBadgeBackgroundColor({color:'#37373a'});
    await browser.browserAction.setBadgeText({text:value});
  }
  async function status(part) {
    Object.assign(job.state, part, {updated:Date.now()});
    await storage.set({status:job.state});
  }
  async function issue(course, title, reason, url) {
    const issues = job.state.issues;
    if (issues.length < 30) issues.push({course:course.name, title, reason, url});
    await status({issues, errors:job.state.errors+1});
  }

  // Build a list of file operations without holding the course's file contents
  // in memory. Only the current transfer has a Blob in the background page.
  async function record(ctx, key, signature, parts, result) {
    const {course,index,config}=ctx;
    const restored=index.saved[signature.hash]===true;
    index.files[key]={...signature,name:result.filename};
    index.saved[signature.hash]=true;
    if(result.matched){
      if(!restored){
        const stats=(await get('library')) || {count:0,recent:[]};
        stats.count++;
        await storage.set({library:stats,[indexKey(course.id)]:index});
      }
      return false;
    }
    const {filename}=result;
    const path=[config.root,...parts,filename].join('/');
    const library=(await get('library')) || {count:0,recent:[]};
    library.recent.unshift({id:crypto.randomUUID(),path,filename,at:Date.now(),direct:true});
    library.recent.length=Math.min(library.recent.length,40);
    if(!restored)library.count++;
    await storage.set({library,[indexKey(course.id)]:index});
    return true;
  }
  async function saveResult(ctx, item, key, f) {
    const {index,baseline}=ctx;
    const old=index.files[key] || {};
    const signature={
      hash:f.hash || (f.unchanged ? old.hash : '') || '',tag:f.tag || '',
      name:f.unchanged && old.name ? old.name : f.name,
      place:category(item,f.name),scope:old.scope,title:old.title,
      routeTitle:clean(item.title).slice(0,400),section:clean(item.section).slice(0,200)
    };
    if(f.unchanged) {
      index.files[key]=signature;
      return false;
    }
    try {
      signal();
      if(!ctx.single && (index.saved[f.hash] || baseline)) {
        index.files[key]=signature;
        if(!index.saved[f.hash])index.saved[f.hash]='excluded';
        return false;
      }
      const parts=folderParts(ctx.config.structure,ctx.course,signature.place,signature);
      const result=await background('write',{blob:f.blob,parts,name:f.name,hash:f.hash});
      return await record(ctx,key,signature,parts,result);
    } finally {
      if(f.blob) await background('release',{id:f.blob});
    }
  }
  function track(ctx,task) {
    const {item,parent,key}=task;
    ctx.seen.add(key);
    let title=item.title;
    if(item.kind==='file') {
      const u=new URL(item.url);
      const leaf=(u.searchParams.get('file') || u.pathname).split('/').pop();
      try{title=decodeURIComponent(leaf) || title;}catch{}
    }
    const old=ctx.index.files[key];
    ctx.index.files[key]={...old,title:title.slice(0,200),scope:parent?.key || item.key || 'direct'};
  }
  function enqueue(ctx,task) {
    track(ctx,task);
    ctx.queue.push(task);
    job.state.total++;
  }
  async function fileKey(url){
    return 'f:' + await digest(new TextEncoder().encode(url));
  }
  async function enqueueFile(ctx,file,parent) {
    if(ctx.links.has(file.url)) return false;
    ctx.links.add(file.url);
    const key=await fileKey(file.url);
    const old=ctx.index.files[key];
    const item={kind:'file',url:file.url,title:file.title || parent?.title || 'Course file',section:file.section};
    if(!parent && !job.manual && old && !old.problem && Date.now()-(old.checked || 0)<12*3600000) {
      track(ctx,{key,item});
      return false;
    }
    enqueue(ctx,{key,item,parent});
    return true;
  }
  async function planCourse(config,course,number,total,site) {
    const storageKey=indexKey(course.id);
    const index=await get(storageKey) || freshIndex();
    const url=site+'course/view.php?id='+course.id;
    const label=number+' of '+total+' · '+course.folder;
    const ctx={config,course,index,url,storageKey,label,baseline:!index.initialized && !config.includeExisting,
      queue:[],links:new Set(),modules:[],retry:new Set(),seen:new Set(),present:new Set()};
    await status({detail:label});
    const result=await background('list',{id:course.id,last:index.last});
    signal();
    for(const section of result.failures) await issue(course,section,'Could not read this course section.',url);
    for(const item of result.items) {
      signal();
      ctx.present.add(item.key);
      if(!shouldInspect(item,index.modules[item.key],result.updated,Date.now(),job.manual)) continue;
      if(item.kind==='resource') {
        enqueue(ctx,{item,key:item.key});
      } else {
        await status({detail:label+' · '+item.title});
        try {
          const data=await background('inspect',{item});
          if(['assign','page','book','url'].includes(item.kind)) enqueue(ctx,{key:item.key,item,text:data.text});
          for(const file of data.files) await enqueueFile(ctx,file,item);
        } catch(e) {
          rethrow(e);
          delete index.modules[item.key];
          if(['assign','page','book','url'].includes(item.kind)) {
            track(ctx,{key:item.key,item});
            index.files[item.key].problem=true;
          }
          await issue(course,item.title,humanError(e),item.url);
          continue;
        }
      }
      ctx.modules.push(item);
    }
    for(const file of result.files) await enqueueFile(ctx,file);
    if(!result.failures.length) ctx.when=result.when;
    // Persist the outline before transfers so an interrupted first sync can
    // show pending files. Only a completed course check retires old entries.
    await storage.set({[storageKey]:index});
    await status({detail:label});
    return ctx;
  }
  async function transfer(ctx,task) {
    const {key,item,parent}=task;
    const data=Object.hasOwn(task,'text')
      ? await background('note',{item,text:task.text})
      : await background('inspect',{item,previous:ctx.single?undefined:ctx.index.files[key],baseline:ctx.baseline});
    if(data.files) {
      if(ctx.single)throw Error('This resource changed. Run Sync now to refresh the file list.');
      // A Moodle resource can be an HTML wrapper around one or more actual
      // attachments. Replace this placeholder with those files, counting each once.
      job.state.total--;
      delete ctx.index.files[key];
      for(const f of data.files) await enqueueFile(ctx,f,item);
      return;
    }
    const target=parent ? {...parent,title:parent.title+' '+item.title} : item;
    const added=await saveResult(ctx,target,key,data);
    if(item.kind==='file') ctx.index.files[key].checked=Date.now();
    if(added) job.state.added++;
    else job.state.skipped++;
  }

  // Resolve an opaque library key against a fresh, authenticated course outline.
  // The library never supplies a remote URL or a destination path. A single
  // download must not mark sibling files or the whole course as checked.
  async function downloadOne(config,request){
    const {courseId,key,folderId}=request;
    const course=config.courses.find(c=>c.id===courseId);
    const storageKey=course && indexKey(course.id);
    const index=course && await get(storageKey);
    if(!course || !index?.files || !Object.hasOwn(index.files,key) || folderId!==config.folderId)
      throw Error('This list is out of date. Refresh the folder and try again.');
    const meta=index.files[key];
    await status({detail:'Finding '+(meta.name || meta.title || 'file')+'…'});
    const outline=await background('list',{id:course.id});
    signal();
    const attachment=key.startsWith('f:');
    const scope=attachment?meta.scope:key;
    const parent=outline.items.find(item=>item.key===scope);
    const changed='The LMS link changed or is no longer available. Run Sync now and check the list again.';
    let task;
    if(attachment){
      let candidates=outline.files;
      if(parent){
        const detail=await background('inspect',{item:parent});
        if(detail.blob)await background('release',{id:detail.blob});
        candidates=detail.files || [];
      }
      for(const file of candidates){
        if(await fileKey(file.url)!==key)continue;
        task={key,parent,item:{kind:'file',url:file.url,title:file.title || meta.title || 'Course file',section:file.section}};
        break;
      }
    }else if(parent && parent.kind==='resource'){
      task={key,item:parent};
    }else if(parent && ['assign','book','page','url'].includes(parent.kind)){
      const data=await background('inspect',{item:parent});
      task={key,item:parent,text:data.text};
    }
    if(!task)throw Error(changed);
    signal();
    const ctx={course,config,index,single:true,baseline:false,seen:new Set()};
    track(ctx,task);
    await status({phase:'files',total:1,detail:course.folder+' · '+task.item.title});
    await transfer(ctx,task);
    await storage.set({[storageKey]:index});
    return index.files[key].name;
  }
  async function syncCourse(ctx) {
    const {course,index,storageKey}=ctx;
    for(const task of ctx.queue) {
      signal();
      const group=task.parent || task.item;
      await status({detail:course.folder+' · '+task.item.title});
      try { await transfer(ctx,task); }
      catch(e) {
        rethrow(e);
        if(index.files[task.key]) index.files[task.key].problem=true;
        job.state.failed++;
        if(group.key)ctx.retry.add(group.key);
        await issue(course,task.item.title,humanError(e),task.parent?.url || task.item.url || ctx.url);
      }
      await status({});
    }
    signal();
    for(const item of ctx.modules) {
      if(ctx.retry.has(item.key))delete index.modules[item.key];
      else index.modules[item.key]={at:Date.now(),sig:item.sig};
    }
    if(ctx.when) {
      index.last=ctx.when;
      const inspected=new Set(ctx.modules.map(item=>item.key));
      for(const [key,file] of Object.entries(index.files)){
        if(ctx.seen.has(key))continue;
        // A routine check can skip whole modules. Keep their previous entries.
        const scope=file.scope || (!key.startsWith('f:')?key:null);
        if(scope ? scope==='direct' || !ctx.present.has(scope) || (inspected.has(scope) && !ctx.retry.has(scope))
          : job.manual && !job.state.errors) delete index.files[key];
      }
      for(const key of Object.keys(index.modules))if(!ctx.present.has(key))delete index.modules[key];
    }
    index.initialized=true;
    await storage.set({[storageKey]:index});
    job.state.checked++;
  }
  async function run(discovery) {
    let finish = {};
    try {
      await status({});
      await badge('…');
      const config = await settings();
      const visit = demo?null:await get('visit');
      const site = demo?sampleSite:config.site || visit?.site;
      if (!site) throw Error('LOGIN');
      closeReader();
      const data = await background('discover',{site,owner:config.owner,sample:demo?await get('sample'):undefined});
      signal();
      await resetLoginAlert(demo);
      if (visit?.site===site && (!data.owner || data.owner===visit.owner)) {
        for (const c of visit.seen) if (!data.courses.some(x=>x.id===c.id)) data.courses.push({...c,current:false});
      }
      config.site = site;
      config.owner = data.owner;
      const known=new Set(config.courses.map(c=>c.id));
      config.courses = mergeCourses(config.courses,data.courses,config.autoAdd,!config.configured);
      if(!demo && config.configured && config.folderId && config.structure && config.courses.length>known.size){
        const structure=normalizeStructure(config.structure,config.courses);
        const folders=directoriesToCreate(structure,config.courses.filter(c=>!known.has(c.id)));
        if(folders.length)await createFolders(await getFolder(config.folderId),folders);
      }
      signal();
      await storage.set({config,discovery:{at:Date.now(),fallback:data.fallback},connection:{kind:'connected',at:Date.now()}});
      if (!config.courses.length) throw Error('No courses found. Open a course on the LMS, then use Find courses again.');
      if (!discovery) {
        await background('prepare',{id:config.folderId});
        if(job.single){
          return await downloadOne(config,job.single);
        }
        const selected = config.courses.filter(c=>c.selected);
        if (!selected.length) throw Error('Choose at least one course in settings.');
        const courses=[];
        for (const [i,c] of selected.entries()) {
          signal();
          try { courses.push(await planCourse(config,c,i+1,selected.length,site)); }
          catch(e) { rethrow(e); await issue(c,'Course page',humanError(e),site + 'course/view.php?id=' + c.id); }
        }
        await status({phase:'files',detail:'Checking files…'});
        for(const ctx of courses) await syncCourse(ctx);
        await storage.set({lastCheck:Date.now()});
      }
    } catch(e) {
      finish = {error:humanError(e),login:e.message==='LOGIN',folderError:e.message==='FOLDER',canceled:e.message==='STOP'};
      if (['LOGIN','NETWORK','ACCOUNT','BUSY'].includes(e.message)) {
        const retry=job.manual || (await get('connection'))?.retry==='manual'?'manual':'scheduled';
        await storage.set({connection:{kind:e.message.toLowerCase(),at:Date.now(),retry}});
        if(e.message==='LOGIN')await loginRequired(await settings(),demo);
      }
    } finally {
      closeReader();
      const saved=await settings();
      const warning = (finish.error && !finish.canceled) || job.state.errors || (saved.configured && !saved.folderId);
      await badge(warning ? '!' : '');
      await status({running:false,detail:'',...finish});
    }
    if(job.single && finish.error)throw Error(finish.error);
  }
  function begin(mode,single=null) {
    if (job) {
      if(single)throw Error('A check is running. Try the download again when it finishes.');
      return;
    }
    job = {manual:mode==='manual',single,cancel:false,state:{
      mode, running:true,detail:'Finding courses…',phase:'scan',total:0,skipped:0,failed:0,
      added:0, checked:0, errors:0, issues:[], error:''
    }};
    const pending=run(mode==='discover').finally(()=>{job=null;});
    if(single)return pending;
    pending.catch(err=>console.error('CourseDrop',err.message));
  }
  async function libraryCommand(m){
    if(typeof m.courseId!=='string' || typeof m.key!=='string' || !/^[1-9]\d*$/.test(m.courseId) ||
      !/^(?:f:[0-9a-f]{64}|(?:resource|assign|page|book|url):[1-9]\d*)$/.test(m.key))throw Error('Invalid file reference.');
    const config=await settings();
    if(!config.configured || !config.folderId || config.folderId!==m.folderId)throw Error('FOLDER');
    return begin('single',{courseId:m.courseId,key:m.key,folderId:m.folderId});
  }
  async function remember(m,sender) {
    const site = siteRoot(m.site);
    if (!site || !sender.url?.startsWith(site) || !sender.tab || sender.frameId !== 0) return;
    const owner = /^\d+$/.test(m.owner) ? m.owner : '';
    const prior = await get('visit');
    const seen = prior?.site===site && prior.owner===owner ? prior.seen : [];
    for (const c of m.seen || []) {
      if (!/^[1-9]\d*$/.test(c.id) || c.id==='1' || !clean(c.name)) continue;
      if (!seen.some(s=>s.id===c.id)) seen.push({id:c.id,name:clean(c.name).slice(0,200)});
    }
    await storage.set({visit:{site,owner,seen:seen.slice(-500)}});
    const config = await settings();
    const connection=await get('connection');
    const previous=await get('status');
    const retry=['login','account','network'].includes(connection?.kind) || previous?.login;
    if (retry && !job && site===config.site && (!config.owner || !owner || config.owner===owner)) {
      const ready=config.enabled && config.folderId;
      begin(ready ? (connection?.retry==='manual'?'manual':'scheduled') : 'discover');
    }
  }

  async function command(m) {
    if(m.type==='testNotification')return testNotification();
    const config = await settings();
    if (m.type==='pause') {
      if (job) {
        job.cancel=true;
        background('stop').catch(()=>{});
      }
      await storage.set({config:{...config,enabled:false}});
      await resetLoginAlert(demo);
      await arm();
      return;
    }
    if (job) throw Error('A check is already running.');
    if(demo && m.type==='resetDemo'){
      await resetLoginAlert(true);
      // Keep exact download records during this browser session for duplicate detection.
      const keys=Object.keys(await storage.get(null)).filter(k=>!k.startsWith('download.'));
      if(keys.length)await storage.remove(keys);
      begin('discover');return;
    }
    if(demo && ['addSample','expireSample','restoreSample'].includes(m.type)){
      if(!config.configured)throw Error('Start syncing the sample courses first.');
      const sample=(await get('sample'))||{};
      if(m.type==='addSample'){
        if(sample.expired || sample.addedTo)throw Error('Reset the demo to add another file.');
        sample.addedTo=config.courses.find(c=>c.selected).id;
      }else sample.expired=m.type==='expireSample';
      await storage.set({sample});
      if(config.enabled)begin('scheduled');
      else if(m.type!=='addSample')begin('discover');
      return;
    }
    if (m.type==='disconnect') {
      if(demo)throw Error('Use Reset demo to clear sample data.');
      await browser.alarms.clear(alarm);
      await resetLoginAlert(demo);
      await clearFolders();
      await storage.clear();
      await badge('');
      return;
    }
    if (m.type==='discover') { begin('discover'); return; }
    if (m.type==='save') {
      const courses = courseFolders(config.courses.map(c=>{
        const choice = m.courses.find(x=>x.id===c.id);
        return choice ? {...c,selected:!!choice.selected,folder:choice.folder || c.name} : c;
      }));
      if (!courses.some(c=>c.selected)) throw Error('Select at least one course.');
      if (!INTERVALS.includes(m.minutes)) throw Error('Pick a check interval.');
      if(demo && m.folderId!=='demo-files')throw Error('FOLDER');
      const dir=demo?demoFolder():await getFolder(m.folderId);
      if(!dir || dir.kind!=='directory')throw Error('FOLDER');
      const structure=normalizeStructure(m.structure ?? config.structure,courses);
      if(dir.mode==='native' && isCustom(structure) && !(await linkedFolder()).layouts)
        throw Error('Run Install.cmd from the updated Firefox Windows package to use custom folders.');
      const next = {...config,structure,folderId:m.folderId,root:dir.name,minutes:m.minutes,courses,autoAdd:!!m.autoAdd,
        notifyLogin:m.notifyLogin!==false,
        includeExisting:config.configured ? config.includeExisting : !!m.includeExisting,
        configured:true,enabled:config.configured ? config.enabled : true};
      const folders=directoriesToCreate(structure,courses);
      if(folders.length)await createFolders(dir,folders);
      await storage.set({config:next});
      if(!next.notifyLogin)await resetLoginAlert(demo);
      if(!demo && config.folderId && config.folderId!==next.folderId) await discardFolder(config.folderId).catch(()=>{});
      await storage.remove('pending');
      if((await get('status'))?.folderError) {
        await storage.remove('status');
        await badge('');
      }
      await arm();
      if (!config.configured || next.enabled) begin('scheduled');
      return;
    }
    if (!config.configured) throw Error('Set up your courses first.');
    if (!config.folderId) throw Error('FOLDER');
    if (m.type==='resume') {
      await storage.set({config:{...config,enabled:true}});
      await arm();
      begin('scheduled');
    } else if (m.type==='manual') begin('manual');
  }
  return {humanError,arm,settings,begin,remember,command,libraryCommand,badge,get,busy:()=>!!job};
}

const live=createSync(),practice=createSync(true);
browser.runtime.onMessage.addListener((m,sender,respond)=>{
  if (!m || sender.id!==browser.runtime.id) return;
  if (m.type==='protocol') { respond({protocol:'course-files-v4'}); return; }
  let task;
  if(m.type==='visit')task=live.remember(m,sender);
  else{
    const page=sender.url?.split(/[?#]/)[0];
    const library=page===browser.runtime.getURL('library.html');
    const options=page===browser.runtime.getURL('options.html');
    if(!library && !options && page!==browser.runtime.getURL('popup.html'))return;
    const demo=(library || options) && new URL(sender.url).searchParams.get('demo')==='1';
    if(demo!==!!m.demo)return;
    const sync=demo?practice:live;
    if(library && m.type==='downloadOne')task=sync.libraryCommand(m);
    else if(!library || ['manual','pause','resume'].includes(m.type))task=sync.command(m);
    else return;
  }
  return task.then(name=>m.type==='downloadOne'?{ok:true,name}:{ok:true},e=>({error:(m.demo?practice:live).humanError(e)}));
});
const {arm,settings,begin,get,badge}=live;
browser.alarms.onAlarm.addListener(async a => {
  const c=await settings();
  if (a.name===alarm && c.enabled && c.folderId) begin('scheduled');
});
browser.runtime.onInstalled.addListener(async details=>{
  await arm();
  if(details?.reason==='install' && !(await settings()).configured) {
    await browser.runtime.openOptionsPage();
  }
});
browser.runtime.onStartup.addListener(async ()=>{
  await arm();
  const c=await settings();
  if (c.enabled && c.folderId && Date.now() - ((await get('lastCheck')) || 0) > c.minutes*60000) begin('scheduled');
});
// Clear an interrupted UI state when a new browser worker starts.
(async ()=>{
  const old=await get('status');
  if (old?.running && !live.busy()) {
    await browser.storage.local.set({status:{...old,running:false,detail:'',error:'The previous check stopped early. Run another sync.'}});
    await badge('!');
  }
})();
