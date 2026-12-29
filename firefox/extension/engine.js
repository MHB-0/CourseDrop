import {siteRoot, clean, fileName} from './common.js';
import {demoFolder,checkedFolder, digest, writeCourseFile} from './folder.js';
import {asDocument, plain, identity, dashboardCourses, outline, details, fileURL, responseName, allowedFile} from './parse.js';

import {sampleSite,sampleResponse} from './samples.js';

// Keep all state, abort signals and file blobs private to one reader.
export function createReader(demo=false){
  let sample={};
  let site, key, owner, nextRequest = 0, stopped = false;
  let currentController;
  const blobs = new Map();
  let destination;
  const limit = 200 * 1024 * 1024;
  const pause = ms => new Promise(r => setTimeout(r, ms));
  const aborted = () => { if (stopped) throw Error('STOP'); };
  // A redirect to the university's separate SSO host can otherwise look like
  // an offline browser. Only probe the LMS dashboard, never the sign-in host.
  async function checkSessionAfterError() {
    if(!navigator.onLine) return;
    let probe;
    try {
      probe=await fetch(site+'my/',{credentials:'include',redirect:'manual',cache:'no-store',
        referrerPolicy:'no-referrer',signal:AbortSignal.any([currentController.signal,AbortSignal.timeout(8000)])});
    } catch { aborted(); return; }
    if(probe.type==='opaqueredirect' || probe.status===401) throw Error('LOGIN');
    if(probe.ok && /html/i.test(probe.headers.get('content-type')||'')) {
      try { identity(asDocument(await probe.text())); }
      catch(e){ if(e.message==='LOGIN') throw e; }
    } else await probe.body?.cancel();
  }
  async function request(url, options = {}) {
    if (!site || !url.startsWith(site)) throw Error('Outside this LMS.');
    aborted();
    await pause(Math.max(0, nextRequest - Date.now()));
    aborted();
    nextRequest = Date.now() + (demo?130:500);
    if(demo)return sampleResponse(url,sample);
    currentController = new AbortController();
    const signal = AbortSignal.any([currentController.signal, AbortSignal.timeout(150000)]);
    let r;
    try {
      r = await fetch(url, {credentials:'include', cache:'no-store', referrerPolicy:'no-referrer', signal, ...options});
    } catch (e) {
      aborted();
      if(e.name!=='TimeoutError') await checkSessionAfterError();
      throw Error('NETWORK');
    }
    if (r.status === 401 || /\/login(?:[./?]|$)/.test(new URL(r.url).pathname) || !r.url.startsWith(site)) throw Error('LOGIN');
    if (r.status === 429 || r.status === 503) throw Error('BUSY');
    if (r.status===403 && url===site+'my/') throw Error('LOGIN');
    if (r.status===403) await checkSessionAfterError();
    if (!r.ok) throw Error('LMS request failed (HTTP ' + r.status + ').');
    return r;
  }
  async function page(res) {
    const content = await res.text();
    const d = asDocument(content);
    const who = content.match(/"userid"\s*:\s*"?(\d+)/i)?.[1];
    if (owner && who && who !== owner) throw Error('ACCOUNT');
    return d;
  }
  async function api(methodname, args) {
    if (!key) return null;
    try {
      const r = await request(site + 'lib/ajax/service.php?sesskey=' + encodeURIComponent(key) + '&info=' + methodname, {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify([{index:0,methodname,args}])
      });
      if(/html/i.test(r.headers.get('content-type') || '')) {
        await page(r);
        return null;
      }
      const payload=await r.json();
      const reply=Array.isArray(payload)?payload[0]:payload;
      if (['requireloginerror','notloggedin','invalidsesskey','sessionerror','sessionexpired','sessiontimeout'].includes(
        reply?.exception?.errorcode || reply?.errorcode)) throw Error('LOGIN');
      return reply?.error ? null : reply?.data;
    } catch (e) {
      if (fatal(e)) throw e;
      return null;
    }
  }
  function fatal(e) { return ['LOGIN','BUSY','STOP','ACCOUNT','NETWORK'].includes(e.message); }

  async function discover(input) {
    site = demo ? sampleSite : siteRoot(input.site);
    if(demo)sample=input.sample||{};
    if (!site) throw Error('Open your NUST LMS dashboard in this browser, then refresh it.');
    const res = await request(site + 'my/');
    const d = await page(res);
    ({key,owner} = identity(d));
    if (input.owner && owner !== input.owner) throw Error('ACCOUNT');
    const data = await api('core_course_get_enrolled_courses_by_timeline_classification', {classification:'inprogress',limit:0,offset:0});
    const found = new Map();
    if (Array.isArray(data?.courses)) {
      for (const c of data.courses) {
        const name = plain(c.fullname || c.displayname || c.shortname || '');
        if (name && c.id > 1) found.set(String(c.id),{id:String(c.id),name,current:true});
      }
    }
    const fallback = dashboardCourses(d, res.url, site);
    for (const c of fallback) {
      if (!found.has(c.id)) found.set(c.id,{...c, current:!Array.isArray(data?.courses) && c.current});
    }
    return {owner, courses:[...found.values()], fallback:!Array.isArray(data?.courses)};
  }
  async function list({id, last}) {
    if (!/^[1-9]\d*$/.test(id)) throw Error('Invalid course.');
    const url = site + 'course/view.php?id=' + id;
    const res = await request(url);
    if (!res.url.startsWith(site + 'course/view.php')) throw Error('This course is unavailable. Check enrollment.');
    const when = Date.parse(res.headers.get('date')) || Date.now();
    const base = outline(await page(res), url, site, id);
    const items = new Map(), files = new Map(), visited = new Set();
    const combine = g => {
      for (const item of g.items) items.set(item.key,item);
      for (const f of g.files) files.set(f.url,f);
    };
    combine(base);
    const failures = [];
    for (const section of base.sections) {
      if (visited.has(section.url)) continue;
      visited.add(section.url);
      try {
        const d = await page(await request(section.url));
        const sub = outline(d, section.url, site, id, section.title);
        combine(sub);
        for (const next of sub.sections) if (!visited.has(next.url)) base.sections.push(next);
      } catch (e) {
        if (fatal(e)) throw e;
        failures.push(section.title || 'Section');
      }
      if (visited.size >= 150) { failures.push('Section limit reached'); break; }
    }
    const changes = last ? await api('core_course_get_updates_since', {
      courseid:Number(id), since:Math.max(1,Math.floor(last/1000)-90), filter:['configuration','fileareas']
    }) : null;
    const updated = Array.isArray(changes?.instances) && !changes.warnings?.length
      ? changes.instances.filter(c => c.contextlevel === 'module').map(c => String(c.id)) : null;
    return {items:[...items.values()], files:[...files.values()], when, updated, failures};
  }
  function expose(blob) {
    const id = crypto.randomUUID();
    blobs.set(id,blob);
    return id;
  }
  async function binary(r, item, previous, baseline) {
    const type = r.headers.get('content-type')?.split(';')[0].trim().toLowerCase() || 'application/octet-stream';
    const name = fileName(responseName(r, item.title));
    const size = Number(r.headers.get('content-length')) || 0;
    const stamp = r.headers.get('etag') || r.headers.get('last-modified');
    const url = fileURL(new URL(r.url),site);
    if ((!url && !r.url.startsWith(site + 'mod/resource/view.php?')) || !allowedFile(name) ||
        /html|javascript|x-msdownload|x-executable/.test(type) || size > limit) {
      await r.body?.cancel();
      throw Error(size > limit ? 'Over 200 MB. Download this file manually.' : 'Unsupported file type or location. Open it in the LMS.');
    }
    const tag = stamp ? await digest(new TextEncoder().encode([url,name,stamp,size].join('|'))) : '';
    if (tag && (baseline || previous?.tag === tag)) {
      await r.body?.cancel();
      return {unchanged:true,tag,name};
    }
    const reader = r.body?.getReader();
    if (!reader) throw Error('Empty response.');
    const parts = [];
    let length = 0;
    while (true) {
      const {done,value} = await reader.read();
      if (done) break;
      length += value.length;
      if (length > limit) {
        await reader.cancel();
        throw Error('Over 200 MB. Download manually.');
      }
      parts.push(value);
    }
    if (!length) throw Error('Empty file.');
    const blob = new Blob(parts, {type});
    const start = await blob.slice(0,512).text();
    if (/^\s*(?:<!doctype\s+html|<html\b|<head\b|<form\b)/i.test(start)) throw Error('The LMS returned a web page instead of a file.');
    const hash = await digest(await blob.arrayBuffer());
    if (previous?.hash === hash) return {unchanged:true,tag,hash,name};
    return {name,tag,hash,blob:expose(blob)};
  }
  async function inspect({item, previous, baseline}) {
    if (item.kind === 'url') return {text:'Open this link from your LMS course.',files:[]};
    const url = item.url + (item.kind === 'resource' ? '&redirect=1' : '');
    const res = await request(url);
    const html = /html/i.test(res.headers.get('content-type') || '');
    if (!html && ['resource','file'].includes(item.kind)) return binary(res,item,previous,baseline);
    const doc = await page(res);
    if (item.kind === 'file') throw Error('The LMS returned a web page instead of a file.');
    const detail = details(doc,item,site);
    if (item.kind === 'book' && detail.chapters.length) {
      if (detail.chapters.length > 100) throw Error('Book exceeds 100 chapters. Open it in the LMS.');
      const texts = new Set([detail.text]);
      for (const chapter of detail.chapters) {
        if (chapter === res.url) continue;
        const c = details(await page(await request(chapter)),item,site);
        texts.add(c.text);
        detail.files.push(...c.files);
      }
      detail.text = [...texts].filter(Boolean).join('\n\n');
    }
    return detail;
  }
  async function note({item, text}) {
    const suffix = {assign:' - Instructions',url:' - Link',book:'',page:''}[item.kind] || '';
    const name = fileName(clean(item.title) + suffix + '.txt');
    const body = [item.title,text,demo?'CourseDrop demo assignment':item.url].filter(Boolean).join('\n\n').replace(/\r?\n/g,'\r\n') + '\r\n';
    const bytes = new TextEncoder().encode(body);
    return {name,tag:'',hash:await digest(bytes),blob:expose(new Blob([bytes],{type:'text/plain;charset=utf-8'}))};
  }
  const tasks = {discover,list,inspect,note,
    prepare:async ({id})=>{destination=demo?demoFolder():await checkedFolder(id);},
    write:({blob,parts,name,hash})=>{
      aborted();
      if (!allowedFile(name)) throw Error('File type not supported.');
      return writeCourseFile(destination,parts,name,blobs.get(blob),hash);
    },
    release:({id}) => { blobs.delete(id); },
    stop:() => { stopped = true; currentController?.abort(); }
  };
  function closeReader(){
    currentController?.abort();
    currentController=site=key=owner=destination=undefined;
    stopped=false; nextRequest=0; blobs.clear();
  }
  async function readerTask(op,args){
    if(!Object.hasOwn(tasks,op))throw Error('Invalid reader operation.');
    try{return await tasks[op](args);}catch(e){throw stopped?Error('STOP'):e;}
  }
  return {readerTask,closeReader};
}
