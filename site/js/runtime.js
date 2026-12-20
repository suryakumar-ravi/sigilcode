// A small runtime for a one-document site: pages are <div class="pg"
// data-pg="name"> sections shown by the URL's hash (#name, or #name-arg for a
// detail page), with reveal-on-scroll, tabs, an accordion and a mobile menu.
// `start(hooks)` boots it; hooks.init(root) runs once, hooks.page(root, page,
// arg) on every page change.

export function start(hooks = {}) {
  const root = document.querySelector('.site') || document.body;
  const html = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  html.classList.add('js');
  if (!document.startViewTransition) html.classList.add('novt');
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const BASE = document.title;

  const io =
    'IntersectionObserver' in window
      ? new IntersectionObserver(
          (es) =>
            es.forEach((e) => {
              if (e.isIntersecting) {
                e.target.classList.add('in');
                io.unobserve(e.target);
              }
            }),
          { rootMargin: '0px 0px -6% 0px', threshold: 0 },
        )
      : null;
  function prep(scope, reset) {
    $$('[data-r]', scope).forEach((el) => {
      if (reset) el.classList.remove('in');
      if (io) {
        io.unobserve(el);
        io.observe(el);
      } else el.classList.add('in');
    });
  }

  document.addEventListener('click', (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    let b;
    if ((b = t.closest('.navt'))) {
      const h = b.closest('header');
      const o = b.getAttribute('aria-expanded') !== 'true';
      b.setAttribute('aria-expanded', String(o));
      if (h) h.classList.toggle('open', o);
      return;
    }
    if ((b = t.closest('[data-tabs] [data-t]'))) {
      const set = b.closest('[data-tabset]');
      if (!set) return;
      $$('[data-t]', b.closest('[data-tabs]')).forEach((x) => x.setAttribute('aria-selected', String(x === b)));
      $$('[data-panel]', set).forEach((p) => p.classList.toggle('on', p.dataset.panel === b.dataset.t));
      return;
    }
    if ((b = t.closest('.acc-h'))) b.setAttribute('aria-expanded', String(b.getAttribute('aria-expanded') !== 'true'));
  });

  let cur = { p: null, a: '' };
  let booted = false;
  function parse(h) {
    h = decodeURIComponent(h.replace(/^#/, ''));
    const parts = h.split('-');
    const p = /^[a-z0-9]+$/.test(parts[0] || '') ? parts[0] : 'home';
    if (!$(`.pg[data-pg="${p}"]`, root)) return { p: 'home', a: '', inPage: h };
    return { p, a: parts.slice(1).join('-').replace(/[^a-z0-9-]/g, '') };
  }
  function apply(r) {
    $$('header', root).forEach((h) => {
      h.classList.remove('open');
      const b = $('.navt', h);
      if (b) b.setAttribute('aria-expanded', 'false');
    });
    const pg = $(`.pg[data-pg="${r.p}"]`, root);
    $$('.pg', root).forEach((x) => {
      x.classList.toggle('on', x === pg);
      x.hidden = x !== pg;
    });
    $$('header a[href^="#"]', root).forEach((a) => {
      const h = a.getAttribute('href').slice(1);
      const on = h === r.p || a.dataset.for === r.p;
      if (on) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    if (hooks.page) {
      try {
        hooks.page(root, r.p, r.a);
      } catch (err) {
        console.error(err);
      }
    }
    prep(pg, true);
    const t = pg.getAttribute('data-title');
    document.title = t ? `${t} · ${BASE}` : BASE;
    const target = r.inPage && document.getElementById(r.inPage);
    if (target) target.scrollIntoView();
    else window.scrollTo(0, 0);
    cur = { p: r.p, a: r.a };
    if (booted) {
      const hd = $('h1', pg);
      if (hd) {
        hd.setAttribute('tabindex', '-1');
        hd.focus({ preventScroll: true });
      }
    }
  }
  function route() {
    const r = parse(location.hash);
    if (booted && r.p === cur.p && r.a === cur.a && !r.inPage) return;
    if (!booted || reduce || !document.startViewTransition || r.inPage) return apply(r);
    html.dataset.vt = root.dataset.vt || 'rise';
    try {
      document.startViewTransition(() => apply(r)).finished.finally(() => delete html.dataset.vt);
    } catch {
      delete html.dataset.vt;
      apply(r);
    }
  }

  if (hooks.init) {
    try {
      hooks.init(root);
    } catch (err) {
      console.error(err);
    }
  }
  $$('[data-tabset]').forEach((set) => {
    const grp = $('[data-tabs]', set);
    const b = grp && ($('[data-t][aria-selected=true]', grp) || $('[data-t]', grp));
    if (!b) return;
    $$('[data-panel]', set).forEach((p) => p.classList.toggle('on', p.dataset.panel === b.dataset.t));
  });
  prep(document, false);
  addEventListener('hashchange', route);
  route();
  booted = true;
}
