// Learn window: library reference and mechatronics concepts, each with a live demo.
// learn_lib.js and learn_concepts.js add entries to SandboxLearn.lib and SandboxLearn.con.
const LEARN = window.SandboxLearn = { lib: [], con: [] };

const C = {
  navy: '#003057', gold: '#B3A369', buzz: '#EAAA00', st: '#6d2e9e', stbg: '#efe6f8',
  good: '#1e8a46', goodbg: '#e2f3e7', bad: '#b3261e', badbg: '#fbe9e7', warn: '#8a5a00',
  text: '#1b1e23', text2: '#5a616c', text3: '#626873', line: '#e4e6ea', line2: '#d3d7dd', grid: '#eef0f3', bg: '#f7f8f9', white: '#fff',
  blue: '#2f6db5', teal: '#0c8a8e',
};

function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k]; if (v == null || v === false) continue;
    if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v; else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c instanceof Node ? c : String(c));
  return e;
}
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Inline markup: `code`, **bold**, {{STATE_NAME}}, [[entryId|link text]]
function md(s) {
  return esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/\{\{([A-Z0-9_]+)\}\}/g, '<span class="tok-st">$1</span>')
    .replace(/\[\[([\w.]+)\|([^\]]+)\]\]/g, '<a href="#" class="llink" data-go="$1">$2</a>');
}

// ------------------------------------------------------------------ demo kit
let uid = 0;
const kit = {
  C, h, md,
  canvas(w, hh) {
    const c = h('canvas', { class: 'lcv', role: 'img', 'aria-label': 'Demo graphic' }), dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = w * dpr; c.height = hh * dpr; c.style.aspectRatio = `${w} / ${hh}`;
    const ctx = c.getContext('2d'); ctx.scale(dpr, dpr);
    return { el: c, ctx, w, h: hh, clear(bg) { ctx.clearRect(0, 0, w, hh); if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, w, hh); } } };
  },
  row(...kids) { return h('div', { class: 'lrow' }, ...kids); },
  slider({ label, min, max, step = 1, value, fmt = v => v, on, wide }) {
    const id = 'lsl' + (++uid), v = h('span', { class: 'lsv' });
    const inp = h('input', { id, type: 'range', min, max, step, value });
    const set = x => { inp.value = x; v.textContent = fmt(+inp.value); };
    inp.addEventListener('input', () => { v.textContent = fmt(+inp.value); on && on(+inp.value); });
    set(value);
    return { el: h('label', { class: 'lsl' + (wide ? ' wide' : ''), for: id }, h('span', { class: 'lsl-l' }, label), inp, v), get: () => +inp.value, set };
  },
  toggle({ label, value = false, on }) {
    const inp = h('input', { type: 'checkbox' }); inp.checked = value;
    inp.addEventListener('change', () => on && on(inp.checked));
    return { el: h('label', { class: 'ltog' }, inp, h('span', null, label)), get: () => inp.checked, set: x => { inp.checked = x; } };
  },
  seg({ label, options, value, on }) {
    const wrap = h('div', { class: 'lseg', role: 'group', 'aria-label': label || '' });
    let cur = value;
    const btns = options.map(([v, l]) => h('button', { type: 'button', class: v === value ? 'on' : '', 'aria-pressed': v === value ? 'true' : 'false', onclick: () => { set(v); on && on(v); } }, l));
    function set(v) { cur = v; btns.forEach((b, i) => { const o = options[i][0] === v; b.classList.toggle('on', o); b.setAttribute('aria-pressed', o ? 'true' : 'false'); }); }
    wrap.append(...btns);
    return { el: label ? h('div', { class: 'lsegw' }, h('span', { class: 'lsl-l' }, label), wrap) : wrap, get: () => cur, set };
  },
  btn(label, on, cls) { return h('button', { type: 'button', class: 'btn small' + (cls ? ' ' + cls : ''), onclick: on }, label); },
  // momentary button: pressed while the pointer (or Space/Enter) is held down
  hold(label, down, up) {
    const b = h('button', { type: 'button', class: 'btn small lhold' }, label);
    let on = false;
    const d = e => { if (on) return; on = true; b.classList.add('down'); down && down(); if (e && e.pointerId != null) try { b.setPointerCapture(e.pointerId); } catch (_) { } };
    const u = () => { if (!on) return; on = false; b.classList.remove('down'); up && up(); };
    b.addEventListener('pointerdown', e => { e.preventDefault(); d(e); });
    b.addEventListener('pointerup', u); b.addEventListener('pointercancel', u); b.addEventListener('lostpointercapture', u);
    b.addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); d(); } });
    b.addEventListener('keyup', e => { if (e.key === ' ' || e.key === 'Enter') u(); });
    return b;
  },
  stat(label, value = '') {
    const v = h('b', null, value);
    const el = h('div', { class: 'lstat' }, h('span', null, label), v);
    return { el, set(x, cls) { v.textContent = x; el.className = 'lstat' + (cls ? ' ' + cls : ''); } };
  },
  stats(...s) { return h('div', { class: 'lstats' }, ...s.map(x => x.el)); },
  call(text = '') { const el = h('div', { class: 'lcall' }, text); return { el, set(t) { el.textContent = t; } }; },
  msg() { const el = h('div', { class: 'lmsg' }); return { el, set(t, cls) { el.innerHTML = t ? md(t) : ''; el.className = 'lmsg' + (cls ? ' ' + cls : ''); } }; },
  // drawing helpers
  rr(ctx, x, y, w, hh, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + hh, r); ctx.arcTo(x + w, y + hh, x, y + hh, r); ctx.arcTo(x, y + hh, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); },
  text(ctx, s, x, y, o = {}) {
    ctx.font = `${o.weight || 500} ${o.size || 12}px ${o.mono ? '"Roboto Mono", monospace' : '"Roboto Flex", Roboto, sans-serif'}`;
    ctx.fillStyle = o.color || C.text2; ctx.textAlign = o.align || 'left'; ctx.textBaseline = o.base || 'middle';
    ctx.fillText(s, x, y);
  },
  // values spread evenly across w; null values are gaps. o: x,y,w,h,min,max,color,lw,step
  trace(ctx, arr, o) {
    const n = arr.length; if (n < 2) return;
    const X = i => o.x + i / (o.n || n - 1) * o.w, Y = v => o.y + o.h - (Math.max(o.min, Math.min(o.max, v)) - o.min) / (o.max - o.min) * o.h;
    ctx.strokeStyle = o.color || C.navy; ctx.lineWidth = o.lw || 2; ctx.lineJoin = 'round'; ctx.beginPath();
    let pen = false, py = 0;
    for (let i = 0; i < n; i++) {
      const v = arr[i]; if (v == null) { pen = false; continue; }
      const x = X(i), y = Y(v);
      if (!pen) { ctx.moveTo(x, y); pen = true; } else { if (o.step) ctx.lineTo(x, py); ctx.lineTo(x, y); }
      py = y;
    }
    ctx.stroke();
  },
  band(ctx, x, y, w, hh, label) {
    ctx.fillStyle = C.bg; ctx.fillRect(x, y, w, hh);
    ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.strokeRect(x + .5, y + .5, w - 1, hh - 1);
    if (label) kit.text(ctx, label, x + 6, y + 9, { size: 10.5, color: C.text3, weight: 600 });
  },
  led(ctx, x, y, r, on, color = C.buzz) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = on ? color : '#e7e9ec'; ctx.fill();
    ctx.lineWidth = 1.5; ctx.strokeStyle = on ? 'rgba(0,0,0,.25)' : C.line2; ctx.stroke();
    if (on) { ctx.beginPath(); ctx.arc(x, y, r + 4, 0, Math.PI * 2); ctx.strokeStyle = color + '55'; ctx.lineWidth = 3; ctx.stroke(); }
  },
  wheel(ctx, x, y, r, ang, color = C.navy) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = color; ctx.stroke();
    for (let k = 0; k < 4; k++) { const a = ang + k * Math.PI / 2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * (r - 3), y + Math.sin(a) * (r - 3)); ctx.lineWidth = 2; ctx.stroke(); }
    ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
  },
  // fixed-length history buffer
  hist(n, fill = null) { const a = new Array(n).fill(fill); return { a, push(v) { a.push(v); a.shift(); }, fill(v) { a.fill(v); } }; },
  // simulated bouncy contact: call step(1 ms) with the physical state; returns the contact reading 0/1
  contact(bounceMin = 3, bounceMax = 8) {
    let phys = 0, out = 0, until = 0, t = 0, next = 0;
    return {
      step(p) {
        t++;
        if (p !== phys) { phys = p; until = t + bounceMin + Math.random() * (bounceMax - bounceMin); next = t; }
        if (t < until) { if (t >= next) { out = Math.random() < .5 ? 1 - out : out; next = t + .3 + Math.random() * 1.2; } }
        else out = phys;
        return out;
      },
    };
  },
  // the me2110 v1.1.0 debounce, line for line: resync after a gap, then a new state only after it holds longer than the window
  debouncer(win) {
    let last = 0, change = 0, stable = 0, lastCall = 0, ever = false;
    return {
      win, read(reading, now) {
        if (this.win === 0) return reading;
        if (!ever || now - lastCall > this.win) { stable = reading; last = reading; change = now; ever = true; }
        lastCall = now;
        if (reading !== last) { change = now; last = reading; }
        if (now - change > this.win) stable = reading;
        return stable;
      },
    };
  },
};
LEARN.kit = kit;

// ------------------------------------------------------------------ touch-safe drag
// One pointer at a time. Ends on pointerup, pointercancel (a touch the browser took over) or lost capture,
// so a cancelled touch can never leave a drag half-running. threshold: pixels to move before a drag starts,
// so a tap on the element stays a tap.
LEARN.drag = function (el, { skip, threshold = 0, start, move, end }) {
  el.addEventListener('pointerdown', e => {
    if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0) || (skip && skip(e))) return;
    const id = e.pointerId, sx = e.clientX, sy = e.clientY; let live = false, ctx = null;
    const begin = () => { live = true; ctx = start ? start(e) : null; try { el.setPointerCapture(id); } catch (_) { } };
    const mv = ev => {
      if (ev.pointerId !== id) return;
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (!live) { if (Math.hypot(dx, dy) < threshold) return; begin(); }
      ev.preventDefault(); move(dx, dy, ctx, ev);
    };
    const fin = ev => {
      // touch pointers start captured by the touched child; handing capture to el fires lostpointercapture on that child, which bubbles here
      if (ev.pointerId !== id || (ev.type === 'lostpointercapture' && ev.target !== el)) return;
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', fin); window.removeEventListener('pointercancel', fin);
      el.removeEventListener('lostpointercapture', fin);
      if (live) { live = false; end && end(ctx, ev); }
    };
    window.addEventListener('pointermove', mv, { passive: false }); window.addEventListener('pointerup', fin); window.addEventListener('pointercancel', fin);
    el.addEventListener('lostpointercapture', fin);
    if (threshold === 0) { e.preventDefault(); begin(); }
  });
};

// ------------------------------------------------------------------ window
const icon = d => `<svg class="ic" viewBox="0 0 24 24"><path d="${d}"/></svg>`;
LEARN.mount = function (hooks) {
  const S = Object.assign({ x: null, y: 72, w: 980, h: 660, open: false, min: false, tab: 'lib', id: null }, hooks.store.get('lwin', {}));
  const search = h('input', { type: 'search', class: 'lsearch', placeholder: 'Search', 'aria-label': 'Search the library and concepts' });
  const tabs = kit.seg({ options: [['lib', 'Library'], ['con', 'Concepts']], value: S.tab, on: t => { S.tab = t; search.value = ''; renderNav(); const list = LEARN[t]; show(list.find(e => e.id === S['last_' + t]) || list[0]); save(); } });
  tabs.el.classList.add('ltabs');
  const minB = h('button', { class: 'tbtn icon', title: 'Minimize to the title bar', 'aria-label': 'Minimize', html: icon('M5 11h14v2H5z') });
  const closeB = h('button', { class: 'tbtn icon', title: 'Close', 'aria-label': 'Close', html: icon('M18.3 5.7 12 12l6.3 6.3-1.4 1.4L10.6 13.4 4.3 19.7 2.9 18.3 9.2 12 2.9 5.7 4.3 4.3l6.3 6.3 6.3-6.3z') });
  const head = h('div', { class: 'bwhead lwhead' }, h('span', { class: 'bwtitle' }, 'Learn'), tabs.el, search, h('span', { class: 'grow' }), minB, closeB);
  const nav = h('nav', { class: 'lnav', 'aria-label': 'Topics' });
  const doc = h('div', { class: 'ldocwrap' });
  const grip = h('div', { class: 'bwgrip', 'aria-hidden': 'true', title: 'Drag to resize' });
  const win = h('div', { id: 'learnwin', class: 'bwin lwin hidden', role: 'dialog', 'aria-label': 'Learn: library reference and concepts' }, head, h('div', { class: 'lwbody' }, nav, doc), grip);
  document.body.appendChild(win);

  const byId = id => LEARN.lib.find(e => e.id === id) || LEARN.con.find(e => e.id === id);
  let cur = null, curEntry = null, raf = 0, last = 0, paused = false;

  function save() { hooks.store.set('lwin', { x: S.x, y: S.y, w: S.w, h: S.h, open: S.open, min: S.min, tab: S.tab, id: S.id, last_lib: S.last_lib, last_con: S.last_con }); }
  function place() {
    const vw = window.innerWidth, vh = window.innerHeight;
    const small = vw < 760;
    S.w = Math.min(Math.max(Math.min(560, vw - 16), S.w), vw - 16); S.h = Math.min(Math.max(Math.min(360, vh - 16), S.h), vh - 16);
    if (S.x === null) S.x = Math.max(8, Math.round((vw - S.w) / 2));
    if (small) { S.x = 8; S.w = vw - 16; S.y = Math.min(S.y, 8); S.h = vh - 16; }
    S.x = Math.min(Math.max(120 - S.w, S.x), vw - 120); S.y = Math.min(Math.max(0, S.y), vh - 40);
    Object.assign(win.style, { left: S.x + 'px', top: S.y + 'px', width: S.w + 'px', height: S.min ? '' : S.h + 'px' });
    win.classList.toggle('hidden', !S.open); win.classList.toggle('min', !!S.min);
    const lb = document.getElementById('learnbtn'); if (lb) lb.setAttribute('aria-pressed', S.open ? 'true' : 'false');
    win.classList.toggle('narrow', S.w < 760);
    if (S.open && !S.min && !raf) { last = 0; raf = requestAnimationFrame(frame); }
  }
  function frame(t) {
    if (!S.open || S.min) { raf = 0; return; }
    raf = requestAnimationFrame(frame);
    const dt = last ? Math.min(50, t - last) : 16; last = t;
    if (cur && cur.tick && !paused) try { cur.tick(dt); } catch (e) { console.error(e); cur = null; }
  }
  function setOpen(on) { S.open = on; if (on) { S.min = false; if (!curEntry) { const list = LEARN[S.tab]; show(byId(S.id) || list[0]); } } place(); save(); }
  minB.addEventListener('click', () => { S.min = !S.min; place(); save(); });
  closeB.addEventListener('click', () => { setOpen(false); const lb = document.getElementById('learnbtn'); if (lb) lb.focus(); });
  head.addEventListener('dblclick', e => { if (e.target.closest('button,input,.lseg')) return; S.min = !S.min; place(); save(); });
  LEARN.drag(head, {
    threshold: 4, skip: e => !!e.target.closest('button,input,.lseg,a'),
    start: () => { win.classList.add('drag'); return { ox: S.x, oy: S.y }; },
    move: (dx, dy, c) => { S.x = c.ox + dx; S.y = c.oy + dy; place(); },
    end: () => { win.classList.remove('drag'); save(); },
  });
  LEARN.drag(grip, {
    start: () => { win.classList.add('resize'); return { ow: S.w, oh: S.h }; },
    move: (dx, dy, c) => { S.w = c.ow + dx; S.h = c.oh + dy; place(); },
    end: () => { win.classList.remove('resize'); save(); },
  });
  window.addEventListener('resize', place);
  // keyboard: the title moves the window (arrow keys) and resizes it (Shift + arrow keys)
  const ttl = head.querySelector('.bwtitle'); ttl.tabIndex = 0; ttl.setAttribute('role', 'button');
  ttl.setAttribute('aria-label', 'Learn window. Arrow keys move it, Shift plus arrow keys resize it.');
  ttl.addEventListener('keydown', e => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return;
    e.preventDefault();
    if (e.shiftKey) { S.w += d[0] * 40; S.h += d[1] * 40; } else { S.x += d[0] * 40; S.y += d[1] * 40; }
    place(); save();
  });
  // the window clicked last sits on top of the other floating window
  document.addEventListener('pointerdown', e => { const bw = document.getElementById('boardwin'); if (!bw) return; if (win.contains(e.target)) { win.style.zIndex = 26; bw.style.zIndex = 25; } else if (bw.contains(e.target)) { win.style.zIndex = 25; bw.style.zIndex = 26; } }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && S.open && !S.min && win.contains(document.activeElement)) { setOpen(false); const lb = document.getElementById('learnbtn'); if (lb) lb.focus(); } });

  // ---------------- navigation
  function navItem(e, showTab) {
    const b = h('button', { class: 'lni' + (e.kind === 'lib' ? ' fn' : '') + (curEntry === e ? ' on' : ''), 'data-id': e.id, onclick: () => show(e) }, e.nav || e.title);
    if (showTab) b.append(h('span', { class: 'lnt' }, e.kind === 'lib' ? 'Library' : 'Concept'));
    return b;
  }
  function renderNav() {
    tabs.set(S.tab);
    nav.innerHTML = '';
    const q = search.value.trim().toLowerCase();
    if (q) {
      const hay = e => e._hay || (e._hay = [e.title, e.nav, e.sum, e.keys, e.group, ...(e.how || []), ...(e.watch || []), ...(e.trade || [])].filter(Boolean).join(' ').toLowerCase());
      const score = e => (e.title + ' ' + (e.nav || '') + ' ' + (e.keys || '')).toLowerCase().includes(q) ? 0 : 1;
      const hits = [...LEARN.lib, ...LEARN.con].filter(e => hay(e).includes(q)).sort((a, b) => score(a) - score(b));
      if (!hits.length) nav.append(h('div', { class: 'lnempty' }, 'No matches.'));
      for (const e of hits) nav.append(navItem(e, true));
      return;
    }
    let g = null;
    for (const e of LEARN[S.tab]) {
      if (e.group !== g) { g = e.group; nav.append(h('div', { class: 'lng' }, g)); }
      nav.append(navItem(e));
    }
  }
  search.addEventListener('input', renderNav);
  // arrow keys move through the topic list
  nav.addEventListener('keydown', e => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const items = [...nav.querySelectorAll('.lni')], i = items.indexOf(document.activeElement); if (i < 0) return;
    e.preventDefault();
    const j = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : Math.max(0, Math.min(items.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
    items[j].focus();
  });
  search.addEventListener('keydown', e => { if (e.key === 'Enter') { const b = nav.querySelector('.lni'); if (b) b.click(); } });

  // ---------------- entry page
  function codeBlock(src, opts = {}) {
    const pre = h('pre', { class: 'lcode', tabindex: '0', 'aria-label': 'Example sketch', html: hooks.highlight(src) });
    const copy = kit.btn('Copy', async () => { try { await navigator.clipboard.writeText(src); copy.textContent = 'Copied'; setTimeout(() => copy.textContent = 'Copy', 1400); } catch (_) { copy.textContent = 'Copy blocked'; } });
    const open = opts.open ? kit.btn(hooks.codeLabel || 'Open on the Code page', () => { hooks.openSketch(src, opts.script || [], opts.title); S.min = true; place(); save(); }, 'primary') : null;
    return h('div', { class: 'lcodewrap' }, pre, h('div', { class: 'lcodebar' }, open, copy, opts.note ? h('span', { class: 'lcodenote', html: md(opts.note) }) : null));
  }
  function show(e) {
    if (!e) return;
    if (cur && cur.stop) try { cur.stop(); } catch (_) { }
    cur = null; curEntry = e; S.id = e.id; S.tab = e.kind; S['last_' + e.kind] = e.id; save();
    if (!search.value.trim()) renderNav(); else nav.querySelectorAll('.lni').forEach(b => b.classList.toggle('on', b.dataset.id === e.id));
    const on = nav.querySelector(`.lni[data-id="${CSS.escape(e.id)}"]`); if (on) { on.classList.add('on'); on.scrollIntoView({ block: 'nearest' }); }
    const art = h('article', { class: 'ldoc' + (e.kind === 'lib' ? ' lib' : ' con') });
    art.append(h('div', { class: 'lkick' }, (e.kind === 'lib' ? 'Library' : 'Concept') + ' · ' + e.group));
    art.append(h('h2', { class: 'lt' }, e.title));
    if (e.sig) art.append(h('div', { class: 'lsig' }, e.sig));
    art.append(h('p', { class: 'lsum', html: md(e.sum) }));
    if (e.demo) {
      const box = h('div', { class: 'ldemo' });
      const pb = h('button', { type: 'button', class: 'btn small lpause', 'aria-pressed': 'false', onclick: () => { paused = !paused; pb.setAttribute('aria-pressed', paused ? 'true' : 'false'); pb.textContent = paused ? 'Play' : 'Pause'; } }, 'Pause');
      paused = false;
      art.append(h('div', { class: 'ldemowrap', role: 'group', 'aria-label': (e.demoTitle || 'Try it') + ': ' + e.title }, h('div', { class: 'ldemohead' }, h('span', null, e.demoTitle || 'Try it'), e.demoHint ? h('span', { class: 'ldemohint' }, e.demoHint) : null, h('span', { class: 'grow' }), pb), box));
      try { cur = e.demo(box, kit) || null; } catch (err) { console.error(err); box.append(h('div', { class: 'lmsg bad' }, 'This demo failed to start.')); }
      const alt = e.demoAlt || `Animated ${e.demoTitle && e.demoTitle !== 'Try it' ? e.demoTitle.toLowerCase() : 'demo'} for ${e.nav || e.title}. The controls and readouts below the graphic give the same information as text.`;
      box.querySelectorAll('canvas.lcv').forEach(c => c.setAttribute('aria-label', alt));
      if (!cur || !cur.tick) pb.remove();
    }
    if (e.params) {
      art.append(h('h3', null, 'Parameters'));
      art.append(h('table', { class: 'lparams' }, e.params.map(([n, t, d]) => h('tr', null, h('td', null, h('code', null, n)), h('td', { class: 'lpt' }, t), h('td', { html: md(d) })))));
    }
    if (e.returns) { art.append(h('h3', null, 'Returns')); art.append(h('p', { html: md(e.returns) })); }
    if (e.how) { art.append(h('h3', null, e.howTitle || 'How it works')); for (const p of e.how) art.append(h('p', { html: md(p) })); }
    if (e.table) art.append(h('table', { class: 'lparams ltable' }, h('tr', null, e.table.head.map(x => h('th', null, x))), e.table.rows.map(r => h('tr', null, r.map((c, i) => h('td', i === 0 ? { class: 'lpt' } : null, c))))));
    if (e.steps) { art.append(h('ol', { class: 'lsteps' }, e.steps.map(s => h('li', { html: md(s) })))); }
    if (e.watch) art.append(h('div', { class: 'lbox watch' }, h('h4', null, 'Watch for'), h('ul', null, e.watch.map(w => h('li', { html: md(w) })))));
    if (e.trade) art.append(h('div', { class: 'lbox trade' }, h('h4', null, 'Tradeoffs'), h('ul', null, e.trade.map(w => h('li', { html: md(w) })))));
    if (e.code) { art.append(h('h3', null, e.codeTitle || 'Example sketch')); if (e.codeNote) art.append(h('p', { html: md(e.codeNote) })); art.append(codeBlock(e.code, { open: true, script: e.script, title: e.title, note: e.scriptNote })); }
    if (e.builder) {
      art.append(h('h3', null, 'In the State Builder'));
      for (const p of [].concat(e.builder.text)) art.append(h('p', { html: md(p) }));
      // with the State Builder in this page the pattern opens here, otherwise it is sent to the State Builder app
      if (e.builder.make && (hooks.G || hooks.openPattern)) art.append(h('div', { class: 'lcodebar' }, kit.btn('Open this pattern in the State Builder', () => { if (hooks.G) hooks.openDiagram(e.builder.make(hooks.G)); else hooks.openPattern(e.id, e.title); S.min = true; place(); save(); }, 'primary')));
    }
    if (e.see) art.append(h('div', { class: 'lsee' }, h('span', null, 'See also'), e.see.map(id => { const t = byId(id); return t ? h('a', { href: '#', class: 'lchip' + (t.kind === 'lib' ? ' fn' : ''), 'data-go': id }, t.nav || t.title) : null; })));
    doc.innerHTML = ''; doc.append(art); doc.scrollTop = 0;
  }
  doc.addEventListener('click', ev => { const a = ev.target.closest('[data-go]'); if (!a) return; ev.preventDefault(); const t = byId(a.dataset.go); if (t) { search.value = ''; S.tab = t.kind; renderNav(); show(t); } });

  LEARN.open = id => { setOpen(true); if (id) { const t = byId(id); if (t) { search.value = ''; S.tab = t.kind; renderNav(); show(t); } } };
  LEARN.toggle = () => {
    const on = !S.open || S.min; setOpen(on);
    if (on) { const a = nav.querySelector('.lni.on') || nav.querySelector('.lni'); if (a) a.focus(); }
  };
  for (const e of LEARN.lib) e.kind = 'lib';
  for (const e of LEARN.con) e.kind = 'con';
  renderNav();
  if (S.open) show(byId(S.id) || LEARN[S.tab][0]);
  place();
};
