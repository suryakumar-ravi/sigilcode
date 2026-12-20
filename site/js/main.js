// The site's pages. Every code shown is drawn by the package (render + toSvg);
// photos, scans and checks run in a worker with the package's own camera,
// scanner and check.

import { FAULT_LEVELS, FAULTS, LEVEL_NAMES } from '../lib/index.js';
import { ANCHORS, build, byId, carries, contrast, DOTS, drawSvg, EXAMPLES, LAYOUTS, MIDDLES, OUTSIDES, PAYLOADS, settings } from './designs.js';
import { start } from './runtime.js';

const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#x27;' })[c]);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- workers: one for photos and scans, one for checks ---------- */
function worker() {
  let w = null;
  let n = 0;
  const wait = new Map();
  return (msg, transfer) =>
    new Promise((res, rej) => {
      if (!w) {
        w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
        w.onmessage = (e) => {
          const p = wait.get(e.data.id);
          wait.delete(e.data.id);
          if (p) e.data.ok ? p.res(e.data.result) : p.rej(new Error(e.data.error));
        };
        w.onerror = (e) => {
          for (const p of wait.values()) p.rej(new Error(e.message || 'The worker failed to start.'));
          wait.clear();
        };
      }
      const id = ++n;
      wait.set(id, { res, rej });
      w.postMessage({ ...msg, id }, transfer || []);
    });
}
const camera = worker();
const checker = worker();

/* ---------- drawing codes ---------- */

/** A code as HTML: the package's SVG, with its dots marked so they can pop in. */
function code(s, opt = {}) {
  const { svg, drawing } = drawSvg(s, { size: opt.size ?? 320, title: opt.title });
  let i = -1;
  const cut = Math.max(svg.indexOf('</defs>'), svg.indexOf('</title>'), svg.indexOf('>'));
  const body = svg.slice(cut).replace(/<(rect|circle|path) /g, (m, tag) => {
    i++;
    const sh = drawing.shapes[i];
    return sh && sh.role === 'dot' ? `<${tag} class="p" style="--i:${sh.slot}" ` : m;
  });
  return `<div class="sgw${opt.cls ? ' ' + opt.cls : ''}">${svg.slice(0, cut)}${body}</div>`;
}
function plainSvg(s, title) {
  return drawSvg(s, { size: 640, title }).svg;
}
function redraw(el, html) {
  if (!el) return;
  el.classList.remove('draw');
  el.innerHTML = html;
  void el.offsetWidth;
  if (!reduce) el.classList.add('draw');
}
const valueText = (s) => (s.payload === 'text' ? `“${String(s.value).toUpperCase()}”` : Number(s.value).toLocaleString('en-US'));
const label = (s) => `A sigilcode carrying ${s.payload === 'text' ? 'the word' : 'the number'} ${s.payload === 'text' ? String(s.value).toUpperCase() : s.value}`;

/* ---------- mockups: live codes over photos of blank items ---------- */
const PH = {
  bags: { w: 1800, h: 1200, c: '#dcdcdc', alt: 'Two plain white paper shopping bags on a light grey background', item: 'paper bag', cr: '12024975' },
  phone: { w: 1600, h: 1067, c: '#e7e7e5', alt: 'A hand holding a phone with a blank white screen against a white tiled wall', item: 'phone screen', cr: '6373123' },
  board: { w: 1800, h: 1199, c: '#d9d4c4', alt: 'A blank billboard in a yellow frame on a street wall', item: 'billboard', cr: '36519146' },
  badge: { w: 1600, h: 2400, c: '#151515', alt: 'A blank white ID badge on a white lanyard against a black background', item: 'badge', cr: '7319158' },
  tag: { w: 1600, h: 2133, c: '#5a1d18', alt: 'A blank paper hang tag on a string, lying on red fabric in sunlight', item: 'hang tag', cr: '18978674' },
};
function overlay(key, s) {
  const c = code(s, { title: label(s) });
  const v = esc(valueText(s));
  const box = (l, t, w, h, extra = '', cls = 'mul') => `<div class="ov ${cls}" style="left:${l}%;top:${t}%;width:${w}%;${h != null ? `height:${h}%;` : ''}${extra}">`;
  switch (key) {
    case 'bags':
      return `${box(57.6, 37, 14)}${c}</div>`;
    case 'phone':
      return `${box(39.6, 12.1, 20.2, 65.8, '', 'screen')}<b style="font-size:3cqw">No. ${v}</b><div style="width:76%">${c}</div><small style="font-size:1.9cqw">Hold steady to scan</small></div>`;
    case 'board':
      return `${box(17.9, 0, 62.4, 61.4, `background:${s.paper};color:${s.ink};flex-direction:row;align-items:center;gap:6%;padding:6%`)}<div style="flex:1"><b style="display:block;font-size:5.4cqw;letter-spacing:-.04em;line-height:1;font-weight:600">Scan in the app</b><span style="display:block;font-size:2.2cqw;margin-top:2cqw;opacity:.8">No. ${v}</span></div><div style="width:30%;flex:none">${c}</div></div>`;
    case 'badge':
      return `${box(28.5, 50.5, 34, 34.5, `color:${s.ink};align-items:center;justify-content:center;text-align:center;gap:1.4cqw;padding:2cqw`)}<span style="font-size:1.9cqw;letter-spacing:.16em;font-weight:600">VISITOR</span><div style="width:72%;margin:1cqw 0">${c}</div><span style="font-size:1.9cqw">No. ${v}</span></div>`;
    case 'tag':
      return `${box(43.55, 37.65, 24.7, 35.9, `transform:rotate(-13deg);color:${s.ink};align-items:center;text-align:center;padding:9cqw 2.4cqw 2cqw;gap:1.6cqw`)}<div style="width:84%">${c}</div><span style="font-size:1.5cqw;letter-spacing:.12em">NO. ${v}</span></div>`;
  }
  return '';
}
function mock(key, s, cls) {
  const m = PH[key];
  return `<figure class="${cls || ''}"><div class="mk" style="background:${m.c}"><img src="img/${key}.jpg" width="${m.w}" height="${m.h}" alt="${esc(m.alt)}, with a sigilcode laid over it" loading="lazy" decoding="async">${overlay(key, s)}</div><figcaption><span>On a ${m.item}</span><span>Mockup</span></figcaption></figure>`;
}

/* ---------- camera panel: shoot, scan, show ---------- */
const FAULT_NAMES = { none: 'Everyday photo', tilt: 'Tilt', blur: 'Blur', size: 'Far away', light: 'Uneven light', contrast: 'Washed out', noise: 'Grain', glare: 'Glare', dim: 'Dim light' };
const SETTING = {
  tilt: (v) => `${Math.round((v * 180) / Math.PI)}°`,
  blur: (v) => `${v} px`,
  size: (v) => `${Math.round(v * 100)}% across`,
  light: (v) => `±${Math.round(v * 100)}%`,
  contrast: (v) => `${Math.round(v * 100)}% left`,
  noise: (v) => `${v}`,
  glare: (v) => `${Math.round(v * 100)}%`,
  dim: (v) => `${Math.round(v * 100)}% lost`,
};
const same = (a, b) => (typeof a === 'string' ? a === b : a === b);

function cameraPanel(el, get) {
  el.insertAdjacentHTML(
    'beforeend',
    `<div class="cam"><div class="lvl"><div><label class="lb" style="font-size:14px;font-weight:500">Fault<select data-f>${['none', ...FAULTS].map((f) => `<option value="${f}">${FAULT_NAMES[f]}</option>`).join('')}</select></label></div>
     <div data-lw hidden><label class="lb" style="font-size:14px;font-weight:500">Level<select data-l></select></label></div>
     <button class="btn" type="button" data-shoot>Take a photo and scan</button><div class="res" aria-live="polite"></div></div>
     <canvas width="400" height="400" aria-label="The simulated camera's photo"></canvas></div>`,
  );
  const f = $('[data-f]', el), l = $('[data-l]', el), lw = $('[data-lw]', el), btn = $('[data-shoot]', el), res = $('.res', el), cv = $('canvas', el);
  const levels = () => {
    const fault = f.value;
    lw.hidden = fault === 'none';
    if (fault === 'none') return;
    const keep = l.value;
    l.innerHTML = FAULT_LEVELS[fault].map((v, i) => `<option value="${i}">${LEVEL_NAMES[i]}: ${SETTING[fault](v)}</option>`).join('');
    if (keep) l.value = keep;
  };
  f.addEventListener('change', levels);
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#222222';
  ctx.fillRect(0, 0, 400, 400);
  ctx.fillStyle = '#9a9ca1';
  ctx.font = '500 20px Geist, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('No photo yet', 200, 205);
  let seed = 1;
  async function go() {
    const s = get();
    btn.disabled = true;
    res.textContent = 'Taking a photo…';
    try {
      const r = await camera({ kind: 'photo', settings: s, fault: f.value, level: +(l.value || 0), seed: seed++ * 7919 });
      ctx.putImageData(new ImageData(r.data, r.width, r.height), 0, 0);
      if (r.ring) {
        ctx.strokeStyle = '#ff4a1c';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(r.ring.x, r.ring.y, r.ring.r, 0, 2 * Math.PI);
        ctx.stroke();
      }
      const how = r.fullMs == null ? `quick scan, ${r.quickMs.toFixed(0)} ms` : `the quick scan missed; the full search ${r.read ? 'read it' : 'took'} ${r.fullMs.toFixed(0)} ms`;
      if (r.read) {
        const ok = same(r.read.value, r.want);
        const fixed = `${r.read.err} digit${r.read.err === 1 ? '' : 's'} fixed${r.read.erased ? `, ${r.read.erased} unsure digit${r.read.erased === 1 ? '' : 's'} read as erasures` : ''}`;
        res.innerHTML = `<b class="${ok ? 'good' : 'bad'}">${ok ? 'Read' : 'Misread'}: ${esc(typeof r.read.value === 'string' ? `“${r.read.value}”` : r.read.value.toLocaleString('en-US'))}</b><br><span class="mute">${esc(fixed)}; ${esc(how)}.</span>`;
      } else res.innerHTML = `<b class="bad">${r.ring ? 'Found the band, but could not read the slots.' : 'Did not find the band.'}</b><br><span class="mute">${esc(how)}. Try another photo or a milder level.</span>`;
    } catch (err) {
      res.innerHTML = `<b class="bad">${esc(err.message)}</b>`;
    } finally {
      btn.disabled = false;
    }
  }
  btn.addEventListener('click', go);
  return { go };
}

/* ---------- check panel ---------- */
function checkPanel(el, get) {
  el.insertAdjacentHTML(
    'beforeend',
    `<div class="row"><button class="btn" type="button" data-q="1">Quick check · 33 shots</button><button class="btn ol" type="button" data-q="3">Full check · 99 shots</button></div><p class="status" aria-live="polite"></p><pre class="rep"></pre>`,
  );
  const st = $('.status', el), out = $('.rep', el), btns = $$('button[data-q]', el);
  let run = 0;
  async function go(shots) {
    const me = ++run;
    btns.forEach((b) => (b.disabled = true));
    out.textContent = '';
    const t0 = performance.now();
    const tick = setInterval(() => (st.textContent = `Checking ${shots * 33} shots… ${((performance.now() - t0) / 1000).toFixed(0)} s`), 250);
    st.textContent = `Checking ${shots * 33} shots…`;
    try {
      const r = await checker({ kind: 'check', settings: get(), shots });
      if (me !== run) return;
      st.textContent = `Done in ${r.seconds.toFixed(1)} s. Each cell is reads out of shots; a "!" would mark a wrong read.`;
      out.textContent = r.text;
    } catch (err) {
      st.textContent = err.message;
    } finally {
      clearInterval(tick);
      btns.forEach((b) => (b.disabled = false));
    }
  }
  btns.forEach((b) => b.addEventListener('click', () => go(+b.dataset.q)));
  return { reset: () => ((out.textContent = ''), (st.textContent = '')) };
}

/* ---------- logo: img/logo.svg, put inline so it takes the text colour ---------- */
function logo() {
  fetch(new URL('../img/logo.svg', import.meta.url))
    .then((r) => (r.ok ? r.text() : Promise.reject(new Error(r.statusText))))
    .then((t) => $$('.lgm').forEach((x) => (x.outerHTML = t.trim().replace('<svg ', '<svg aria-hidden="true" '))))
    .catch(() => $$('.lgm').forEach((x) => (x.outerHTML = '<img src="img/logo.svg" width="30" height="30" alt="">')));
}

/* ---------- copy and download ---------- */
async function copyText(t) {
  await navigator.clipboard.writeText(t);
}
function download(name, svg) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const fileName = (s) => `sigilcode-${String(s.value).replace(/[^A-Za-z0-9]/g, '') || 'code'}.svg`;

/* ---------- home ---------- */
const HERO = EXAMPLES.map((e) => e.id);
let hi = 0, ht = null, front = 1, heroRun = 0;
function heroShow(i) {
  const e = byId[HERO[i]];
  const a = $('#sg-h1'), b = $('#sg-h2');
  const tgt = front === 1 ? b : a, old = front === 1 ? a : b;
  redraw(tgt, code(e.s, { title: label(settings(e.s)), cls: 'round' }));
  tgt.style.opacity = 1;
  old.style.opacity = 0;
  front = front === 1 ? 2 : 1;
  heroRead(e);
}
async function heroRead(e) {
  const me = ++heroRun;
  const stage = $('#sg-hero');
  stage.style.setProperty('--sbg', e.bg);
  $('#sg-hn').textContent = e.name;
  $('#sg-hl').textContent = 'photographing and scanning…';
  stage.classList.remove('scanning');
  void stage.offsetWidth;
  stage.classList.add('scanning');
  try {
    const r = await camera({ kind: 'photo', settings: e.s, fault: 'none', level: 0, seed: (Math.random() * 1e9) | 0 });
    if (me !== heroRun) return;
    const ms = r.fullMs == null ? r.quickMs : r.quickMs + r.fullMs;
    $('#sg-hl').textContent = r.read ? `read ${typeof r.read.value === 'string' ? `“${r.read.value}”` : r.read.value.toLocaleString('en-US')} in ${ms.toFixed(0)} ms` : 'no read this time';
  } catch {
    if (me === heroRun) $('#sg-hl').textContent = 'drawn by the package';
  }
}
function heroGo(on) {
  clearInterval(ht);
  ht = null;
  if (on && !reduce)
    ht = setInterval(() => {
      if (document.hidden) return;
      hi = (hi + 1) % HERO.length;
      heroShow(hi);
    }, 4200);
}

/* ---------- studio ---------- */
const DEFAULT_VALUES = { standard: { number: '123456789', text: 'HELLO' }, small: { number: '2025', text: 'ABC' } };
let S = settings({ accent: '#ff4a1c', light: null });
let zeroLight = '#d8d8d8';
let pv = 'none';
let lastSvg = '';

function seg(k, opts) {
  const g = $(`.ctl [data-k="${k}"]`);
  if (opts) g.innerHTML = Object.entries(opts).map(([v, o]) => `<button type="button" data-v="${v}">${esc(o.label)}</button>`).join('');
}
function sync() {
  const zero = S.light ? 'light' : 'none';
  $$('.ctl [data-k]').forEach((g) => {
    const v = g.dataset.k === 'zero' ? zero : S[g.dataset.k];
    $$('button', g).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
  });
  $('#sg-zero').hidden = S.style !== 'tone';
  $('#sg-lightc').hidden = !(S.style === 'tone' && S.light);
  $$('.ctl [data-c]').forEach((i) => {
    const v = i.dataset.c === 'light' ? S.light || zeroLight : S[i.dataset.c];
    if (i.value !== v) i.value = v;
  });
  if ($('#sg-val').value !== S.value) $('#sg-val').value = S.value;
  $$('#sg-pv button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pv === pv)));
  $('#sg-lyh').textContent = `${LAYOUTS[S.layout].about}.`;
}
function studio() {
  const out = $('#sg-out');
  const cap = carries(S);
  const valh = $('#sg-valh');
  const c = contrast(S);
  const ch = $('#sg-contrast');
  ch.textContent = `Ink is ${Math.round(c.ink * 100)}% as bright as the paper; the package allows up to 55%.${c.light != null ? ` Light dots are ${Math.round(c.light * 100)}% as bright; they must be at least 75%.` : ''}`;
  ch.classList.toggle('bad', !c.inkOk || !c.lightOk);
  try {
    build(S);
    valh.textContent = `Carries ${cap.text}, plus ${cap.check === 8 ? "an" : "a"} ${cap.check}-bit check.`;
    valh.classList.remove('bad');
  } catch (err) {
    valh.textContent = err.message;
    valh.classList.add('bad');
  }
  try {
    lastSvg = plainSvg(S, label(S));
    redraw($('#sg-sv'), code(S, { title: label(S) }));
    out.textContent = `${valueText(S)} · ${LAYOUTS[S.layout].label.toLowerCase()} layout · ${S.style} style · ${DOTS[S.dots].label.toLowerCase()} dots`;
    out.classList.remove('bad');
    $('#sg-sv').style.opacity = 1;
  } catch (err) {
    out.textContent = `Can't draw this: ${err.message}`;
    out.classList.add('bad');
    $('#sg-sv').style.opacity = 0.25;
    lastSvg = '';
  }
  const pvm = $('#sg-pvm');
  if (pv === 'none' || !lastSvg) {
    pvm.hidden = true;
    pvm.innerHTML = '';
  } else {
    pvm.hidden = false;
    pvm.innerHTML = mock(pv, S, '');
  }
}
function setStudio(s) {
  S = settings({ ...s, anchor: 'round' });
  if (S.light) zeroLight = S.light;
  sync();
  studio();
}
function studioInit() {
  seg('anchor', ANCHORS);
  seg('layout', LAYOUTS);
  seg('payload', PAYLOADS);
  seg('dots', DOTS);
  seg('middle', MIDDLES);
  seg('outside', OUTSIDES);
  $$('.ctl [data-k]').forEach((g) =>
    g.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const k = g.dataset.k, v = b.dataset.v;
      if (k === 'zero') S.light = v === 'light' ? zeroLight : null;
      else S[k] = v;
      if (k === 'layout' || k === 'payload') {
        try {
          build(S);
        } catch {
          S.value = DEFAULT_VALUES[S.layout][S.payload];
        }
      }
      sync();
      studio();
    }),
  );
  $$('.ctl [data-c]').forEach((i) =>
    i.addEventListener('input', () => {
      if (i.dataset.c === 'light') S.light = zeroLight = i.value;
      else S[i.dataset.c] = i.value;
      studio();
    }),
  );
  $('#sg-val').addEventListener('input', (e) => {
    S.value = e.target.value;
    studio();
  });
  $('#sg-rnd').addEventListener('click', () => {
    const cap = carries(S);
    if (S.payload === 'text') {
      const n = 1 + Math.floor(Math.random() * cap.max);
      S.value = Array.from({ length: n }, () => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[Math.floor(Math.random() * 32)]).join('');
    } else S.value = String(Math.floor(Math.random() * (cap.max + 1)));
    sync();
    studio();
  });
  $('#sg-pre').innerHTML = EXAMPLES.map((e) => `<button type="button" data-e="${e.id}" style="--b:${settings(e.s).paper};--f:${settings(e.s).ink}" aria-label="Use the colours of ${esc(e.name)}"></button>`).join('');
  $('#sg-pre').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const x = settings(byId[b.dataset.e].s);
    Object.assign(S, { ink: x.ink, paper: x.paper, accent: x.accent });
    if (x.light) {
      zeroLight = x.light;
      if (S.light) S.light = x.light;
    }
    sync();
    studio();
  });
  $$('#sg-pv button').forEach((b) =>
    b.addEventListener('click', () => {
      pv = b.dataset.pv;
      sync();
      studio();
    }),
  );
  $('#sg-dl').addEventListener('click', () => {
    if (lastSvg) download(fileName(S), lastSvg);
  });
  $('#sg-copy').addEventListener('click', async () => {
    const out = $('#sg-out');
    if (!lastSvg) return;
    try {
      await copyText(lastSvg);
      out.textContent = `SVG copied, ${lastSvg.length.toLocaleString('en-US')} characters.`;
    } catch {
      out.textContent = 'Copying is blocked here. Use Download SVG instead.';
    }
  });
  cameraPanel($('[data-camera="studio"]'), () => S);
  checkPanel($('[data-check="studio"]'), () => S);
  sync();
  studio();
}

/* ---------- examples ---------- */
function exCard(e) {
  const s = settings(e.s);
  return `<a class="ex" href="#example-${e.id}"><div class="tile" style="--eb:${e.bg}">${code(e.s, { title: label(s), cls: 'round' })}</div><div class="cap"><b>${esc(e.name)}</b><span>${esc(valueText(s))}</span></div></a>`;
}
let detail = null;
function showExample(id) {
  const e = byId[id] || EXAMPLES[0];
  const s = settings(e.s);
  const cap = carries(s);
  detail = e;
  const t = $('#sg-dt');
  t.style.setProperty('--eb', e.bg);
  redraw(t, code(e.s, { title: label(s), cls: 'round' }));
  $('#sg-di').textContent = `Example ${EXAMPLES.indexOf(e) + 1} of ${EXAMPLES.length}`;
  $('#sg-dn').textContent = e.name;
  $('#sg-dd').textContent = e.blurb;
  const L = LAYOUTS[s.layout];
  $('#sg-dk').innerHTML = [
    ['Carries', `${s.payload === 'text' ? 'Text' : 'Number'}: ${valueText(s)}`],
    ['Room for', cap.text],
    ['Layout', `${L.label}: ${L.about}`],
    ['Bit style', s.style === 'tone' ? `Tone, 0 dots ${s.light ? 'drawn light' : 'left out'}` : 'Size: big dot 1, small dot 0'],
    ['Dots', DOTS[s.dots].label],
    ['Decoration', [s.middle !== 'none' && `${MIDDLES[s.middle].label} in the middle`, s.outside !== 'none' && `${OUTSIDES[s.outside].label} round the band`].filter(Boolean).map((t, i) => (i ? t.toLowerCase() : t)).join(', ') || 'None'],
  ]
    .map((r) => `<div><span>${r[0]}</span><b>${esc(r[1])}</b></div>`)
    .join('');
  $('#sg-dc').innerHTML = [['Ink', s.ink], ['Paper', s.paper], ...(s.light ? [['Light dots', s.light]] : []), ...(s.middle !== 'none' || s.outside !== 'none' ? [['Decoration', s.accent]] : [])]
    .map((c) => `<span><i style="--s:${c[1]}"></i>${c[0]} ${c[1].toUpperCase()}</span>`)
    .join('');
  $('#sg-dedit').setAttribute('href', `#studio-${e.id}`);
  $('#sg-dsvg').setAttribute('download', fileName(s));
  const url = URL.createObjectURL(new Blob([plainSvg(e.s, label(s))], { type: 'image/svg+xml' }));
  const old = $('#sg-dsvg').getAttribute('href');
  if (old && old.startsWith('blob:')) URL.revokeObjectURL(old);
  $('#sg-dsvg').setAttribute('href', url);
  const i = EXAMPLES.indexOf(e);
  const keys = [['bags', 'tag'], ['phone', 'badge'], ['board', 'tag'], ['badge', 'bags']][i % 4];
  $('#sg-dm').innerHTML = `<div class="mkg">${mock(keys[0], s, 'e')}${mock(keys[1], s, 'e')}</div>`;
  const pv = EXAMPLES[(i + EXAMPLES.length - 1) % EXAMPLES.length], nx = EXAMPLES[(i + 1) % EXAMPLES.length];
  $('#sg-dpn').innerHTML = `<a href="#example-${pv.id}">${code(pv.s, { cls: 'round' })}<span><small>Previous</small><b>${esc(pv.name)}</b></span></a><a href="#example-${nx.id}"><span><small>Next</small><b>${esc(nx.name)}</b></span>${code(nx.s, { cls: 'round' })}</a>`;
  detailCheck.reset();
  $('[data-camera="detail"] .res').textContent = '';
}
let detailCheck = null;

/* ---------- how ---------- */
function anatomy() {
  // Grey decoration, so the orange labels stand apart from the code.
  const { svg } = drawSvg({ value: '123456789', ink: '#0e0f12', paper: '#ffffff', accent: '#a9abb0', middle: 'disc', outside: 'ticks' }, { size: 1 });
  const inner = svg.replace(/^<svg [^>]*?viewBox="([^"]+)"[^>]*>/, '<svg x="-1.7" y="-1.7" width="3.4" height="3.4" viewBox="$1">');
  const knob = (x, y, t, lx, ly) => `<path class="ln" d="M${x} ${y}L${lx} ${ly}"/><circle class="kn" cx="${lx}" cy="${ly}" r=".1"/><text x="${lx}" y="${ly}" dy=".04" text-anchor="middle">${t}</text>`;
  $('#sg-anat').innerHTML = `<svg viewBox="-2 -1.95 4 3.9" style="display:block;width:100%;height:auto" role="img" aria-label="A sigilcode with its four parts marked A to D">${inner}<circle r="1.7" fill="none" stroke="#ff4a1c" stroke-width=".01" stroke-dasharray=".05 .04"/>${knob(0.56, -0.97, 'A', 1.15, -1.75)}${knob(0.71, 0.41, 'B', 1.85, 0.9)}${knob(-0.08, 0.1, 'C', -1.2, 1.7)}${knob(-1.03, -1.03, 'D', -1.82, -1.6)}</svg>`;
}
const RULES = [
  { h: 'Keep the ink dark', p: '<code>render</code> refuses ink brighter than 55% of the paper. Grey ink on cream passes that, but reads far less often.', a: { ...byId.cream.s, middle: 'none', outside: 'none' }, b: { ink: '#7a7068', paper: '#e8e0d0', value: '2718281828' }, eb: '#f1ead9' },
  { h: 'Keep the dots big', p: 'Smaller dots read up close, but they fail sooner when the photo is blurred or the code is far away.', a: { value: '123456789' }, b: { value: '123456789', dotSize: 'smaller' }, eb: '#e9e8e3' },
  { h: 'Check, then try a real phone', p: '<code>check</code> photographs a design under eight faults before you print it. The camera is a model, so try a printed code with a real phone too.', photos: true, a: { value: '123456789' }, eb: '#e9e8e3' },
];
let rulesDone = false;
function rules() {
  $('#sg-rules').innerHTML = RULES.map(
    (r, i) =>
      `<div class="rule" data-r><div class="pair">${
        r.photos
          ? `<div style="--eb:${r.eb}"><small style="--k:#1f7a45">Everyday</small><canvas width="400" height="400" data-rp="${i}a"></canvas></div><div style="--eb:${r.eb}"><small style="--k:#b4241a">Harsh blur</small><canvas width="400" height="400" data-rp="${i}b"></canvas></div>`
          : `<div style="--eb:${r.eb}"><small style="--k:#1f7a45">Do</small>${code(r.a, { cls: 'round', title: 'Do' })}</div><div style="--eb:${r.eb}"><small style="--k:#b4241a">Avoid</small>${code(r.b, { cls: 'round', title: 'Avoid' })}</div>`
      }</div><h3>${esc(r.h)}</h3><p>${r.p}</p><p class="status" data-rv="${i}"></p></div>`,
  ).join('');
}
async function rulesRun() {
  if (rulesDone) return;
  rulesDone = true;
  const r3 = RULES[2];
  for (const [key, fault, level] of [['a', 'none', 0], ['b', 'blur', 3]]) {
    try {
      const r = await camera({ kind: 'photo', settings: r3.a, fault, level, seed: 11 });
      const cv = $(`[data-rp="2${key}"]`);
      cv.getContext('2d').putImageData(new ImageData(r.data, r.width, r.height), 0, 0);
      cv.setAttribute('aria-label', `${fault === 'none' ? 'An everyday photo' : 'A photo with harsh blur'}: ${r.read ? 'read' : 'not read'}`);
      cv.title = r.read ? 'Read' : 'Not read';
      const v = $('[data-rv="2"]');
      v.textContent = `${v.textContent ? v.textContent + ' ' : ''}${fault === 'none' ? 'Everyday' : 'Harsh blur'}: ${r.read ? 'read' : 'not read'}.`;
    } catch (err) {
      console.error(err);
    }
  }
  for (const i of [0, 1]) {
    const el = $(`[data-rv="${i}"]`);
    el.textContent = 'Checking both codes…';
    try {
      const [a, b] = [await checker({ kind: 'check', settings: RULES[i].a, shots: 1 }), await checker({ kind: 'check', settings: RULES[i].b, shots: 1 })];
      const line = (r) => r.text.split('\n').at(-1);
      el.innerHTML = `<b>Do:</b> ${esc(line(a))}<br><b>Avoid:</b> ${esc(line(b))}`;
    } catch (err) {
      el.textContent = err.message;
    }
  }
}

/* ---------- boot ---------- */
start({
  init() {
    logo();
    // strip of live codes
    const strip = EXAMPLES.map((e) => {
      const s = settings(e.s);
      return `<div class="mi">${code(e.s, { cls: 'round' })}<span><b>${esc(e.name)}</b>${esc(valueText(s))}</span></div>`;
    }).join('');
    $('#sg-strip').innerHTML = strip + strip;
    $('#sg-strip').closest('.mq').setAttribute('aria-hidden', 'true');
    // bit style and dots on home
    const HS = { style: 'size', dots: 'round' };
    $('#sg-hd').innerHTML = Object.entries(DOTS).map(([k, d]) => `<button type="button" data-v="${k}" aria-pressed="${k === 'round'}">${d.label}</button>`).join('');
    const hs = () => {
      $$('#sg-hs button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.v === HS.style)));
      $$('#sg-hd button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.v === HS.dots)));
      const s = { ...HS, value: '123456789', ink: '#0e0f12', paper: '#ffd9c9', light: HS.style === 'tone' ? '#f7b9a0' : null, accent: '#0e0f12', middle: 'disc' };
      redraw($('#sg-hsv'), code(s, { title: `${HS.style} style, ${HS.dots} dots`, cls: 'round' }));
    };
    $('#sg-hs').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b) (HS.style = b.dataset.v), hs();
    });
    $('#sg-hd').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b) (HS.dots = b.dataset.v), hs();
    });
    hs();
    // mockups on home
    $('#sg-hmk').innerHTML = mock('board', settings(byId.cream.s), 'a') + mock('tag', settings(byId.plain.s), 'b') + mock('badge', settings(byId.sun.s), 'c') + mock('phone', settings(byId.signal.s), 'd');
    // examples
    $('#sg-exg').innerHTML = EXAMPLES.map(exCard).join('');
    cameraPanel($('[data-camera="detail"]'), () => (detail ? detail.s : EXAMPLES[0].s));
    detailCheck = checkPanel($('[data-check="detail"]'), () => (detail ? detail.s : EXAMPLES[0].s));
    // studio
    studioInit();
    // how
    anatomy();
    rules();
    $('#sg-hwx').innerHTML = EXAMPLES.map((e) => `<option value="${e.id}">${esc(e.name)}</option>`).join('');
    const hcam = $('[data-camera="how"]');
    cameraPanel(hcam, () => byId[$('#sg-hwx').value].s);
    // copy buttons
    document.addEventListener('click', async (e) => {
      const b = e.target instanceof Element && e.target.closest('[data-copy]');
      if (!b) return;
      try {
        await copyText(b.dataset.copy);
        b.textContent = 'Copied';
      } catch {
        b.textContent = 'Blocked';
      }
      setTimeout(() => (b.textContent = 'Copy'), 2000);
    });
    $('#sg-cpy').addEventListener('click', async function () {
      const p = $('.codeb [data-panel].on pre');
      try {
        await copyText(p.textContent);
        this.textContent = 'Copied';
      } catch {
        this.textContent = 'Copy blocked here';
      }
      setTimeout(() => (this.textContent = 'Copy code'), 2000);
    });
    // credits
    $('#sg-cred').innerHTML = Object.values(PH)
      .map((m) => `<li><a href="https://www.pexels.com/photo/${m.cr}/" rel="noopener">${esc(m.alt)}</a></li>`)
      .join('');
    $('#sg-credb').addEventListener('click', function () {
      const c = $('#sg-cred');
      c.hidden = !c.hidden;
      this.setAttribute('aria-expanded', String(!c.hidden));
    });
  },
  page(root, page, arg) {
    heroGo(page === 'home');
    if (page === 'home') {
      hi = 0;
      front = 1;
      $('#sg-h2').style.opacity = 0;
      $('#sg-h1').style.opacity = 1;
      const e = byId[HERO[0]];
      redraw($('#sg-h1'), code(e.s, { title: label(settings(e.s)), cls: 'round' }));
      heroRead(e);
    }
    if (page === 'example') showExample(arg);
    if (page === 'studio') {
      if (arg && byId[arg]) setStudio(byId[arg].s);
      else studio();
    }
    if (page === 'how') setTimeout(rulesRun, 400);
  },
});
