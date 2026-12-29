export const HOME = 'https://lms.nust.edu.pk/';
export const INTERVALS = [15, 30, 60, 180, 360];
export const DEFAULTS = {
  root: 'NUST LMS', folderId:'', minutes: 30, autoAdd: true, includeExisting: true, notifyLogin:true,
  courses: [], enabled: false, configured: false, owner: '', site: ''
};
export const CATEGORIES = ["Lectures' Slides", 'Assignments', 'Lab Reports', 'End Sem Project', 'Books', 'Other'];

export function siteRoot(input) {
  try {
    const u = new URL(input);
    if (!['https://lms.nust.edu.pk','https://www.lms.nust.edu.pk'].includes(u.origin) ||
        u.username || u.password || u.search || u.hash || !/^\/(?:[\w-]+\/)*$/.test(u.pathname)) return '';
    return u.href;
  } catch { return ''; }
}

export function clean(value) {
  return String(value ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
}
function cut(value, count) {
  return Array.from(value).slice(0, count).join('').replace(/[ .]+$/g, '');
}
export function safeName(input, max = 60, fallback = 'Untitled') {
  let s = clean(input).replace(/[<>:"/\\|?*\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]+/g, ' ')
    .replace(/\.{2,}/g,' ').replace(/\s+/g, ' ').replace(/^[ .]+|[ .]+$/g,'');
  s = cut(s, max);
  if (/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(\.|$)/i.test(s)) s = '_' + s;
  return s || fallback;
}
export function rootFolder(value) {
  if(typeof value!=='string') throw Error('Choose a course folder and save settings.');
  const parts = String(value).trim().split(/[\\/]/);
  if (!parts.length || parts.some(s => !s.trim() || s.trim() === '.' || s.trim() === '..' ||
     /[<>:"|?*\x00-\x1f]/.test(s)) || value.length > 50) {
    throw Error('Use a relative folder name up to 50 characters, e.g. NUST LMS/Fall.');
  }
  return parts.map(s => safeName(s, 50)).join('/');
}
export function fileName(input) {
  const ext = (input.match(/\.[a-z\d]{1,10}$/i) || [''])[0];
  return safeName(ext ? input.slice(0, -ext.length) : input, 82 - ext.length, 'File') + ext;
}
export function courseFolders(courses) {
  const used = new Set();
  return courses.map(c => {
    let folder = safeName(c.folder || c.name, 52);
    if (used.has(folder.toLowerCase())) folder = safeName(folder, 40) + ' (' + c.id + ')';
    while (used.has(folder.toLowerCase())) folder = '_' + folder;
    used.add(folder.toLowerCase());
    return {...c, folder};
  });
}

function classifyWords(input) {
  const words = input.toLowerCase().replace(/[_\W]+/g, ' ').replace(/([a-z])(\d)/g,'$1 $2').trim();
  if (/\b(projects?|proj|fyp|capstone|semesterproject|termproject|finalproject)\b/.test(words)) return 3;
  if (/\b(labs?|laborator(?:y|ies)|practicals?|labreports?|labmanuals?|labtasks?|experiments?)\b/.test(words)) return 2;
  if (/\b(assignments?|assign|asgn|assgn|assg|asg|a(?= \d)|homework|hw|problem sets?|worksheets?|take home)\b/.test(words)) return 1;
  if (/\b(text ?books?|books?|ebooks?|e books?|reference books?|recommended reading)\b/.test(words)) return 4;
  if (/\b(lectures?|lecs?|slides?|ppt|pptx|presentations?|class notes?|lecture(?:notes|slides)|week|wk)\b/.test(words)) return 0;
  return -1;
}
export function category(item, name) {
  const direct = classifyWords((item.title || '') + ' ' + name);
  const group = classifyWords(item.section || '');
  if ([2,3].includes(direct)) return CATEGORIES[direct];
  if (item.kind === 'assign' || direct === 1) return CATEGORIES[[2,3].includes(group) ? group : 1];
  if (item.kind === 'book' || /\.(epub|mobi|azw3)$/i.test(name)) return CATEGORIES[4];
  if (direct >= 0) return CATEGORIES[direct];
  if (group >= 0) return CATEGORIES[group];
  return CATEGORIES[/\.(pptx?|ppsx?|odp|key)$/i.test(name) ? 0 : 5];
}

export function mergeCourses(previous, found, autoAdd, initial) {
  const merged = new Map(previous.map(c => [c.id, c]));
  for (const c of found) {
    if (!/^[1-9]\d*$/.test(c.id) || !c.name) continue;
    if (!merged.has(c.id)) {
      merged.set(c.id, {id:c.id, name:clean(c.name).slice(0,200), selected: !!c.current && (initial || autoAdd)});
    }
  }
  return courseFolders([...merged.values()]);
}
export function freshIndex() {
  return {modules:{}, files:{}, saved:{}, last:0, initialized:false};
}
export function shouldInspect(item, last, updated, now, manual) {
  if (!last || manual || last.sig !== item.sig || updated?.includes(item.id)) return true;
  const hours = updated ? 24 : (item.kind === 'resource' ? 12 : 2);
  return now - last.at >= hours * 3600000;
}
export function niceTime(t) {
  if (!t) return 'Never';
  const d = new Date(t);
  const day = d.toDateString() === new Date().toDateString() ? 'Today' :
    d.toLocaleDateString(undefined, {month:'short',day:'numeric'});
  return day + ', ' + d.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'});
}
