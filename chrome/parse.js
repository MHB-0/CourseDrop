import { clean } from './common.js';

export function asDocument(html) {
  const d = new DOMParser().parseFromString(html, 'text/html');
  if (d.querySelector('input[type=password], form#login, .loginform, [data-errorcode="invalidsesskey"], [data-errorcode="requireloginerror"]') || d.body.classList.contains('notloggedin') ||
      /^page-login-/.test(d.body.id)) throw Error('LOGIN');
  const error=d.querySelector('.errorbox, #notice .notifyproblem, #page-error, .alert-danger');
  if(error && /session (?:has )?(?:expired|timed out)|not logged in|please log in again/i.test(error.textContent))throw Error('LOGIN');
  if (d.querySelector('#page-error, .errorbox, #notice .notifyproblem') || d.body.id === 'page-error')
    throw Error('The LMS returned an error page.');
  return d;
}
export function main(d) {
  return d.querySelector('#region-main') || d.querySelector('[role="main"], main') || d.body;
}
export function label(node) {
  if (!node) return '';
  const el = node.cloneNode(true);
  el.querySelectorAll('script,style,.accesshide,.sr-only,.visually-hidden,[hidden],.badge,.activityiconcontainer').forEach(n => n.remove());
  return clean(el.textContent);
}
export function plain(html) {
  const el = document.createElement('template');
  el.innerHTML = String(html);
  return clean(el.content.textContent);
}
function lines(node) {
  if (!node) return '';
  const el = node.cloneNode(true);
  el.querySelectorAll('script,style,form,.sr-only,.accesshide,.visually-hidden,.submissionstatustable,.timeleft,[hidden]').forEach(n => n.remove());
  el.querySelectorAll('p,h1,h2,h3,li,br,div,tr,td,section').forEach(n => n.append('\n'));
  return el.textContent.split('\n').map(clean).filter(Boolean).join('\n');
}
export function identity(d) {
  const cfg = Array.from(d.scripts, s => s.src ? '' : s.textContent).find(t => /\bM\.cfg\s*=/.test(t)) || '';
  const logout = d.querySelector('a[href*="/login/logout.php"]');
  const owner = cfg.match(/"userid"\s*:\s*"?(\d+)/i)?.[1] ||
    d.querySelector('.usermenu a[href*="user/profile.php?id="], #usernavigation a[href*="user/profile.php?id="]')?.getAttribute('href').match(/[?&]id=(\d+)/)?.[1] || '';
  const key = cfg.match(/"sesskey"\s*:\s*"(\w+)"/)?.[1] ||
    d.querySelector('input[name=sesskey]')?.value || logout?.getAttribute('href').match(/[?&]sesskey=(\w+)/)?.[1] || '';
  if ((!logout && !key) || owner === '0' || d.querySelector('body.guestuser')) throw Error('LOGIN');
  return {owner, key};
}
function local(raw, base, site) {
  try {
    const u = new URL(raw, base);
    if (u.href.startsWith(site) && u.origin === new URL(site).origin && !u.username && !u.password) return u;
  } catch {}
}
function route(u, site) {
  return u.pathname.slice(new URL(site).pathname.length);
}
const numeric = s => /^[1-9]\d*$/.test(s);
export function dashboardCourses(d, base, site) {
  const found = new Map();
  for (const node of d.querySelectorAll('a[href*="course/view.php"]')) {
    const u = local(node.getAttribute('href'), base, site);
    if (!u || route(u,site) !== 'course/view.php') continue;
    const id = u.searchParams.get('id');
    const name = label(node.querySelector('.coursename,.multiline,.text-truncate') || node) || clean(node.title);
    if (numeric(id) && id !== '1' && name && !found.has(id)) {
      found.set(id, {id,name,current:!!node.closest('.block_myoverview, .block_course_list, [data-region="courses-view"], [data-key="mycourses"], .coursebox')});
    }
  }
  return [...found.values()];
}
function sectionName(node) {
  const box = node.closest('li.section,section.section,[data-for="section"],.course-section,.section.main,[id^="section-"]');
  return label(box?.querySelector('.sectionname,.section-title,[data-for="section_title"],h2,h3')).slice(0,150);
}
export function outline(d, base, site, courseId, heading = '') {
  const body = main(d);
  const items = new Map(), sections = new Map();
  const cmid = d.body.className.match(/\bcourse-(\d+)\b/)?.[1];
  if (cmid && cmid !== courseId) throw Error('The LMS opened a different course. Check your enrollment.');
  for (const a of body.querySelectorAll('a[href]')) {
    if (a.closest('nav,.breadcrumb,.activity-navigation,.block,.availabilityinfo,.actions,.editing_move,.footer')) continue;
    const u = local(a.getAttribute('href'), base, site);
    if (!u) continue;
    const path = route(u,site);
    const id = u.searchParams.get('id');
    if (!numeric(id)) continue;
    const kind = path.match(/^mod\/(resource|assign|folder|book|page|url)\/view\.php$/)?.[1];
    if (kind) {
      const title = label(a.querySelector('.instancename,.activityname') || a) || clean(a.title) || kind + ' ' + id;
      const row = a.closest('li.activity,[data-for="cmitem"],.activity-item');
      const section = sectionName(a) || heading;
      const hint = label(row?.querySelector('.activity-dates, .resourcelinkdetails, .activity-altcontent, .contentafterlink'));
      const key = kind + ':' + id;
      if (!items.has(key)) items.set(key, {kind, id, key, title:title.slice(0,200), section,
        url:site + path + '?id=' + id, sig:clean(title + ' ' + section + ' ' + hint).slice(0,500)});
    } else if (path === 'course/view.php' || path === 'course/section.php') {
      if (!a.closest('.sectionname,.section-title,.section-summary,.section-summary-activities,.section-navigation,.single-section,.course-section-header,[data-for="section_title"],h2,h3')) continue;
      const group = a.closest('li.section,.section.main,[data-for="section"],.course-section');
      if (group?.querySelector('.activity a[href*="/mod/"], [data-for="cmitem"] a[href*="/mod/"]')) continue;
      const n = u.searchParams.get('section');
      if (path === 'course/view.php' && (id !== courseId || !/^\d+$/.test(n || ''))) continue;
      const url = site + path + '?id=' + id + (path === 'course/view.php' ? '&section=' + n : '');
      sections.set(url, {url,title:label(a)});
    }
  }
  const files = attachments(body, base, site, true);
  return {items:[...items.values()], sections:[...sections.values()], files};
}
function decoded(s) {
  try { return decodeURIComponent(s); } catch { return s; }
}
// File areas are a positive list. In particular, submissions, feedback, private files,
// grades, forum replies, user profiles and temporary drafts are outside the scope.
export function fileURL(u, site) {
  if (!u || !u.href.startsWith(site)) return '';
  const path = route(u,site);
  if (!/^pluginfile\.php(?:\/|$)/.test(path)) return '';
  const queryFile = path === 'pluginfile.php' && u.searchParams.get('file');
  const file = queryFile || path.slice(14);
  const normalized = decoded(file);
  if (/(^|\/)\.\.?($|\/)|[\\\x00-\x1f]/.test(normalized) ||
      !/^\/\d+\/(?:mod_resource\/(?:content|intro)|mod_folder\/(?:content|intro)|mod_assign\/(?:intro|introattachment|activity|activityattachment)|mod_(?:page|book|label|subsection)\/(?:chapter|intro|content)|course\/(?:section|summary|overviewfiles))\/.+/i.test(normalized)) return '';
  const result = new URL(site + 'pluginfile.php' + (queryFile ? '' : file));
  if (queryFile) result.searchParams.set('file', queryFile);
  result.searchParams.set('forcedownload','1');
  return result.href;
}
export function attachments(node, base, site, inCourse = false) {
  const result = new Map();
  for (const a of node.querySelectorAll('a[href], object[data], embed[src], iframe[src], video[src], audio[src], source[src]')) {
    if (a.closest('nav,.breadcrumb,.submissionstatustable,.feedback,.submission,.userpicture,.block,.activity-navigation')) continue;
    const u = local(a.getAttribute('href') || a.getAttribute('data') || a.getAttribute('src'), base, site);
    const url = fileURL(u,site);
    if (!url) continue;
    const title = label(a) || clean(a.title);
    const section = inCourse ? sectionName(a) : '';
    result.set(url, {url, title:title.slice(0,200), section});
  }
  return [...result.values()];
}
export function details(d, item, site) {
  const body = main(d);
  const files = attachments(body, item.url, site);
  const header = d.querySelector('.activity-header');
  if (header && !body.contains(header)) files.push(...attachments(header, item.url, site));
  let text = '';
  const chapters = new Set();
  if (item.kind === 'assign') {
    const intro = d.querySelector('#intro, .activity-description, [data-region="activity-description"], .activity-information .description, .activity-header .description-inner, .activity-header .description');
    const dates = d.querySelector('[data-region="activity-dates"], .activity-dates, .activity-date');
    const parts = [lines(intro),lines(dates)];
    for (const tr of body.querySelectorAll('tr')) {
      if (/^(due date|cut-off date|available from|submission opens|opens|deadline)\b/i.test(label(tr.firstElementChild))) parts.push(lines(tr));
    }
    text = [...new Set(parts.filter(Boolean))].join('\n\n');
  } else if (item.kind === 'page') {
    text = lines(body.querySelector('#page-content .generalbox, .generalbox, .page-content, .contentwithoutlink, #intro'));
  } else if (item.kind === 'book') {
    text = lines(body.querySelector('.book_content, .book-content, [data-region="book-content"]'));
    for (const a of d.querySelectorAll('.book_toc a[href],.block_book_toc a[href],a[href*="chapterid="]')) {
      const u = local(a.getAttribute('href'),item.url,site);
      if (!u || route(u,site) !== 'mod/book/view.php' || u.searchParams.get('id') !== item.id) continue;
      const chapter = u.searchParams.get('chapterid');
      if (numeric(chapter)) chapters.add(item.url + '&chapterid=' + chapter);
    }
  }
  if (item.kind === 'resource' && !files.length) throw Error('No supported download link on the resource page.');
  return {files, text, chapters:[...chapters]};
}
export function responseName(res, title) {
  const h = res.headers.get('content-disposition') || '';
  const raw = h.match(/filename\*\s*=\s*"?UTF-8'[^']*'([^";]+)/i)?.[1] ||
    h.match(/filename\s*=\s*"([^"]+)"/i)?.[1] || h.match(/filename\s*=\s*([^;]+)/i)?.[1];
  const u = new URL(res.url);
  const leaf = (u.searchParams.get('file') || u.pathname).split('/').pop();
  const name = decoded(raw || leaf || '').split(/[/\\]/).pop();
  if (/\.[a-z\d]{1,10}$/i.test(name) && !/\.php$/i.test(name)) return name;
  const ext = {'application/pdf':'pdf','application/zip':'zip','text/plain':'txt','text/csv':'csv',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation':'pptx',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document':'docx',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'xlsx',
    'application/msword':'doc','application/vnd.ms-powerpoint':'ppt'}[res.headers.get('content-type')?.split(';')[0]];
  return (name && !/\.php$/i.test(name) ? name : title) + (ext ? '.' + ext : '');
}
export function allowedFile(name) {
  return /\.(pdf|epub|mobi|azw3|docx?|dotx|rtf|odt|pages|pptx?|ppsx?|potx|odp|key|xlsx?|ods|numbers|csv|tsv|txt|log|md|tex|bib|ipynb|mat|mlx|slx|sav|sps|dta|rdata|json|xml|yaml|yml|sql|c|cpp|cs|h|hpp|java|py|m|r|v|vhd|sv|ino|asm|s|zip|7z|rar|tar|gz|bz2|xz|jpe?g|png|gif|bmp|webp|tiff?|heic|mp3|m4a|ogg|wav|mp4|m4v|mov|webm|mkv|avi|stl|dwg|dxf|step|sldprt|pkt|pka|circ|drawio|vsdx|psd|fig|dat|pcapng?)$/i.test(name);
}
