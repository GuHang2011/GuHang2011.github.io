/* Preserve old entry points while the homepage becomes a shorter selection. */
(() => {
  'use strict';
  const data = document.getElementById('legacy-home-routes');
  if (!data) return;
  let routes = {};
  try { routes = JSON.parse(data.textContent); } catch { return; }
  function migrate() {
    const current = new URL(location.href);
    let id = '';
    try { id = decodeURIComponent(current.hash.slice(1)); } catch { return; }
    const demo = ['featured','creative','engineering','data'].includes(current.searchParams.get('demo'));
    const filters = ['project','project-q','projects'];
    if (demo || filters.some(key => current.searchParams.has(key))) {
      const target = new URL('projects.html', current);
      for (const key of filters) {
        if (current.searchParams.has(key)) target.searchParams.set(key,current.searchParams.get(key));
      }
      if (demo) target.searchParams.set('demo', current.searchParams.get('demo'));
      // Some legacy headings were renamed, and some panels exist on both pages.
      const shared = document.getElementById(id)?.matches('[data-project-key], #demo-agent-workbench, #demo-meteoformer');
      const route = Object.hasOwn(routes, id) ? routes[id] : '';
      if (route.startsWith('projects.html#')) target.hash = new URL(route, current).hash;
      else target.hash = shared ? id : demo ? 'demos' : 'work';
      location.replace(target); return;
    }
    if (current.searchParams.has('notes') || current.searchParams.has('notes-q')) {
      const target = new URL('notebook/',current), topic = current.searchParams.get('notes');
      if (topic && !['recent','all'].includes(topic)) target.searchParams.set('topic',topic);
      if (current.searchParams.has('notes-q')) target.searchParams.set('q',current.searchParams.get('notes-q'));
      location.replace(target); return;
    }
    if (!id || document.getElementById(id) || !Object.hasOwn(routes, id)) return;
    const target = new URL(routes[id],current);
    if (target.origin === current.origin) location.replace(target);
  }
  migrate();
  addEventListener('hashchange',migrate);
  // Make the timeline discoverable from an older deep link, even inside a disclosure.
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  if ('IntersectionObserver' in window && !reduce.matches && document.documentElement.dataset.readerMotion !== 'reduce') {
    document.body.classList.add('folio-ready');
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-entering');
        observer.unobserve(entry.target);
      });
    },{threshold:.08});
    document.querySelectorAll('.work-feature').forEach(el => observer.observe(el));
  }
})();

/* Manual previews: keep focus on the selected tab and leave every demo one link away. */
(() => {
  const list = document.querySelector('[data-project-tabs]');
  if (!list) return;
  const tabs = [...list.querySelectorAll('[data-hero-tab]')];
  const panels = [...document.querySelectorAll('[data-hero-panel]')];
  function select(tab, focus = false, historyMode) {
    tabs.forEach(item => {
      const selected = item === tab;
      item.setAttribute('aria-selected', String(selected));
      item.tabIndex = selected ? 0 : -1;
    });
    panels.forEach(panel => { panel.hidden = panel.dataset.heroPanel !== tab.dataset.heroTab; });
    if (focus) tab.focus();
    if (historyMode) {
      const url = new URL(location.href);
      url.hash = tab.getAttribute('aria-controls');
      if (url.href !== location.href) {
        try { history[historyMode](history.state, '', url); } catch { /* Selection still works without URL access. */ }
      }
    }
  }
  function restorePreview(initial = false) {
    let id = '';
    try { id = decodeURIComponent(location.hash.slice(1)); } catch { /* Use the default preview. */ }
    const panel = document.getElementById(id)?.closest('[data-hero-panel]');
    const linked = tabs.find(tab => tab.id === id || tab.getAttribute('aria-controls') === panel?.id);
    if (!linked && !initial && id !== 'work' && id !== '') return;
    select(linked || tabs[0]);
    // academic.js handles the anchor and focus once the panel has been selected.
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => select(tab, false, 'pushState'));
    tab.addEventListener('keydown', event => {
      let next;
      if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
      if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = tabs.length - 1;
      if (next === undefined) return;
      event.preventDefault();
      select(tabs[next], true, 'replaceState');
    });
  });
  list.hidden = false;
  restorePreview(true);
  addEventListener('popstate', () => restorePreview());
  addEventListener('hashchange', () => restorePreview());
})();
