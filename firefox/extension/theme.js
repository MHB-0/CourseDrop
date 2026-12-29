// All extension views share this local preference, independent of sync settings.
(() => {
  const key = 'courseDrop.appearance';
  const set = value => {
    const dark = value === 'night';
    document.documentElement.dataset.theme = dark ? 'night' : 'paper';
    for (const button of document.querySelectorAll('[data-theme-toggle]')) {
      button.title = dark ? 'Switch to light mode' : 'Switch to dark mode';
      button.setAttribute('aria-label',button.title);
    }
  };
  set(localStorage.getItem(key));
  window.addEventListener('storage',event => {
    if (event.key === key || event.key === null) set(event.newValue);
  });
  document.addEventListener('DOMContentLoaded',() => {
    set(localStorage.getItem(key));
    const toggle = document.querySelector('[data-theme-toggle]');
    toggle.addEventListener('click',() => {
      const value = document.documentElement.dataset.theme === 'night' ? 'paper' : 'night';
      localStorage.setItem(key,value);
      set(value);
    });
    const version = document.querySelector('[data-version]');
    if(version) version.textContent = 'CourseDrop v' + browser.runtime.getManifest().version;
  });
})();
