// Only pass the LMS base path and visible course names/IDs to the worker.
(() => {
  if (document.querySelector('input[type="password"]') || document.body.classList.contains('notloggedin')) return;
  const menu = document.querySelector('.usermenu, [data-region="usermenu"], #usernavigation');
  const logout = document.querySelector('a[href*="/login/logout.php"]');
  const cfg = Array.from(document.scripts, s => s.src ? '' : s.textContent).find(t => /\bM\.cfg\s*=/.test(t)) || '';
  if (!logout && !(menu && cfg)) return;
  let base = cfg.match(/"wwwroot"\s*:\s*"([^"]+)"/)?.[1]?.replaceAll('\\/', '/');
  if (!base) base = logout?.href.split('/login/logout.php')[0] ||
    location.href.split(/\/(?:my|course|mod)\//)[0];
  if (!base || new URL(base).origin !== location.origin) return;
  const site = base.replace(/\/+$/,'') + '/';
  const owner = cfg.match(/"userid"\s*:\s*"?(\d+)/i)?.[1] ||
    menu?.querySelector('a[href*="user/profile.php?id="]')?.href.match(/[?&]id=(\d+)/)?.[1] || '';
  let previous;
  function report() {
    const courses = new Map();
    const add = (url, label) => {
      if (!url.startsWith(site + 'course/view.php?')) return;
      const id = new URL(url).searchParams.get('id');
      const name = (label || '').replace(/\s+/g,' ').trim().slice(0,200);
      if (id && name) courses.set(id, {id, name});
    };
    if (location.href.startsWith(site + 'my/')) {
      for (const a of document.querySelectorAll('a[href*="course/view.php"]')) {
        const label = a.querySelector('.multiline, .coursename, .text-truncate') || a;
        add(a.href, label.textContent || a.title);
      }
    }
    add(location.href, document.querySelector('#page-header h1, header h1, h1')?.textContent || document.title);
    const seen = Array.from(courses.values());
    const key = JSON.stringify(seen);
    if (key === previous) return;
    previous = key;
    browser.runtime.sendMessage({type:'visit', site, owner, seen}).catch(() => {});
  }
  report();
  if (location.href.startsWith(site + 'my/')) {
    let timer;
    const observer = new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(report, 500);
    });
    observer.observe(document.body, {childList:true, subtree:true});
    setTimeout(() => observer.disconnect(), 90000);
  }
})();
