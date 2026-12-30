// ME2110 State Builder: State Builder page (diagram editor, inspector, live code panel).
'use strict';
(function () {
  const G = window.SandboxBuilderGen;
  const NS = 'http://www.w3.org/2000/svg';
  const LANE_HEAD = 38, LANE_GAP = 14, W = 160, HEAD = 28, LINE = 17, GRID = 10;

  // ------------------------------------------------------------------ small DOM helpers
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'style') e.style.cssText = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'value') e.value = v;
      else if (k === 'checked') e.checked = !!v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(3)) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
    return e;
  }
  function sv(tag, attrs, ...kids) {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v != null && v !== false) e.setAttribute(k, v);
    for (const c of kids.flat(3)) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
    return e;
  }
  function select(options, value, onchange, attrs) {
    const s = el('select', attrs);
    for (const o of options) { const op = el('option', { value: o[0], disabled: o[2] || null }, o[1]); s.append(op); }
    s.value = String(value);
    s.addEventListener('change', () => onchange(s.value));
    return s;
  }
  function numIn(value, onchange, attrs = {}) {
    const i = el('input', { type: 'number', value, step: attrs.step || 1, min: attrs.min, max: attrs.max, class: 'bnum', style: attrs.w ? `width:${attrs.w}px` : null, 'aria-label': attrs.label });
    i.addEventListener('input', () => { if (i.value !== '' && !isNaN(+i.value)) onchange(+i.value, false); });
    i.addEventListener('change', () => { if (i.value === '' || isNaN(+i.value)) i.value = value; onchange(+i.value, true); });
    return i;
  }
  function textIn(value, onchange, attrs = {}) {
    const i = el('input', { type: 'text', value, class: 'btext ' + (attrs.cls || ''), placeholder: attrs.ph, maxlength: attrs.max || 60, 'aria-label': attrs.label, style: attrs.style, spellcheck: attrs.clean ? 'false' : null });
    i.addEventListener('input', () => {
      if (attrs.clean) {
        // names become UPPER_SNAKE as they are typed, keeping the caret in place
        const fn = attrs.clean === 'var' ? cleanVar : G.cleanName;
        const c = i.selectionStart, before = fn(i.value.slice(0, c)), all = fn(i.value);
        if (all !== i.value) { i.value = all; const pos = Math.min(before.length, all.length); i.setSelectionRange(pos, pos); }
        if (!all) return;
      }
      onchange(i.value, false);
    });
    i.addEventListener('change', () => {
      if (attrs.clean) { const f = (attrs.clean === 'var' ? cleanVar(i.value) : G.cleanName(i.value, true)) || value; if (f !== i.value) i.value = f; }
      const v = i.value;
      // Leaving the field by clicking a button in the same editor: the commit redraws the editor, so it
      // waits until that click has landed. Otherwise the first click after typing a name is lost.
      if (ptrDown) { let ran = false; const run = () => { if (!ran) { ran = true; onchange(v, true); } }; document.addEventListener('click', () => setTimeout(run, 0), { once: true }); setTimeout(run, 600); }
      else onchange(v, true);
    });
    return i;
  }
  let ptrDown = false;
  document.addEventListener('pointerdown', () => { ptrDown = true; }, true);
  document.addEventListener('pointerup', () => setTimeout(() => { ptrDown = false; }, 0), true);
  document.addEventListener('pointercancel', () => { ptrDown = false; }, true);
  // C++ variable names: letters, digits and _, not starting with a digit
  const cleanVar = v => String(v || '').replace(/[^A-Za-z0-9_]+/g, '_').replace(/^[0-9]+/, '').slice(0, 30);
  // State and machine names get one look everywhere: states purple bold caps, machines navy bold caps.
  function rich(text) { return G.tokens(text).map(([t, k]) => k ? el('span', { class: 'tok ' + (k === 's' ? 'st' : 'mc') }, t) : t); }
  const tokS = name => el('span', { class: 'tok st' }, name), tokM = name => el('span', { class: 'tok mc' }, name);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  // ------------------------------------------------------------------ geometry
  function stateLines(p, m, s) {
    const owned = G.ownedOutputs(m), lines = [];
    for (const o of owned) {
      const a = s.actions.find(x => (x.k === 'motor' || x.k === 'dout') && x.o === o);
      if (a) lines.push([G.descAct(p, a), 'on']);
      else lines.push([o[0] === 'M' ? `${G.OUT_LABEL[o]} stopped` : `${G.OUT_LABEL[o]} off`, 'off']);
    }
    for (const a of s.actions) if (a.k !== 'motor' && a.k !== 'dout') lines.push([G.descAct(p, a), 'do']);
    if (!lines.length) lines.push(['no actions', 'none']);
    return lines.slice(0, 6);
  }
  const stateH = (p, m, s) => s.id === '*' ? HEAD + LINE + 10 : HEAD + stateLines(p, m, s).length * LINE + 10;
  function layout(p, minW, compact) {
    let y = 8, w = minW || 600;
    const lanes = p.machines.map(m => {
      let body = compact ? 60 : 110;
      for (const s of m.any ? [...m.states, m.any] : m.states) { body = Math.max(body, s.y + stateH(p, m, s) + (compact ? 30 : 64)); w = Math.max(w, s.x + W + 40); }
      const L = { m, top: y, h: LANE_HEAD + body };
      y += L.h + LANE_GAP;
      return L;
    });
    return { lanes, w, h: Math.max(y - LANE_GAP + 8, 60) };
  }
  function boxOf(p, L, s) { return { x: s.x, y: L.top + LANE_HEAD + s.y, w: W, h: stateH(p, L.m, s) }; }
  function edgePt(b, tx, ty) {
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2, dx = tx - cx, dy = ty - cy;
    if (!dx && !dy) return [cx, cy];
    const sx = dx ? (b.w / 2) / Math.abs(dx) : Infinity, sy = dy ? (b.h / 2) / Math.abs(dy) : Infinity, k = Math.min(sx, sy);
    return [cx + dx * k, cy + dy * k];
  }
  const ORD = n => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');
  const trunc = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s;

  // ------------------------------------------------------------------ diagram renderer (editor and read-only mini view)
  function renderDiagram(svg, p, o) {
    const minW = o.minW || 600;
    const L = layout(p, minW, o.mini);
    svg.textContent = '';
    svg.setAttribute('viewBox', `0 0 ${L.w} ${L.h}`);
    if (o.mini) { svg.removeAttribute('width'); svg.removeAttribute('height'); svg.style.width = '100%'; svg.style.height = 'auto'; svg.style.maxWidth = L.w + 'px'; }
    else { svg.setAttribute('width', L.w); svg.setAttribute('height', L.h); }
    svg.append(sv('defs', {},
      sv('marker', { id: o.idp + 'arr', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 8, markerHeight: 8, orient: 'auto-start-reverse' }, sv('path', { d: 'M0,0 L10,5 L0,10 z', class: 'bmk' })),
      sv('marker', { id: o.idp + 'arrs', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 8, markerHeight: 8, orient: 'auto-start-reverse' }, sv('path', { d: 'M0,0 L10,5 L0,10 z', class: 'bmk sel' }))));
    const sel = o.sel || '';
    const labels = [], stubs = [];
    L.lanes.forEach((ln, i) => {
      const m = ln.m, g = sv('g', { class: 'lane' + (sel === 'm:' + m.id ? ' sel' : ''), 'data-m': m.id });
      g.append(sv('rect', { x: 2, y: ln.top, width: L.w - 4, height: ln.h, rx: 14, class: 'lanebg' }));
      g.append(sv('rect', { x: 2, y: ln.top, width: L.w - 4, height: LANE_HEAD, rx: 14, class: 'lanehead', 'data-hit': 'mhead' }));
      g.append(sv('rect', { x: 2, y: ln.top + LANE_HEAD - 14, width: L.w - 4, height: 14, class: 'lanehead', 'data-hit': 'mhead' }));
      g.append(sv('text', { x: 18, y: ln.top + 24, class: 'lanename', 'data-hit': 'mhead' }, m.name || 'Machine'));
      g.append(sv('text', { x: 18 + Math.max(60, (m.name || 'MACHINE').length * 10.4 + 16), y: ln.top + 24, class: 'lanesub', 'data-hit': 'mhead' }, `machine ${i + 1} of ${p.machines.length}${G.ownedOutputs(m).length ? ' · controls ' + G.ownedOutputs(m).map(x => G.OUT_LABEL[x]).join(', ') : ''}`));
      svg.append(g);
      // arrows first, so states sit on top
      const pairCount = {};
      const outs = {};
      for (const t of m.trans) (outs[t.from] = outs[t.from] || []).push(t);
      for (const t of m.trans) {
        const a = G.stateById(m, t.from), b = G.stateById(m, t.to); if (!a || !b) continue;
        const A = boxOf(p, ln, a), Bx = boxOf(p, ln, b);
        const key = t.from + '>' + t.to, k = pairCount[key] = (pairCount[key] || 0) + 1;
        const isSel = sel === 't:' + t.id, cls = 'tr' + (isSel ? ' sel' : '') + (o.hot && o.hot.has(t.id) ? ' hot' : '');
        const tg = sv('g', { class: cls, 'data-t': t.id, 'data-hit': 'trans' });
        let d, lx, ly, at;
        if (t.from === t.to) {
          const x0 = A.x + A.w * 0.62, x1 = A.x + A.w * 0.88, y0 = A.y, up = 40 + (k - 1) * 16;
          d = `M${x0},${y0} C${x0 - 10},${y0 - up} ${x1 + 10},${y0 - up} ${x1},${y0}`;
          const c = [[x0, y0], [x0 - 10, y0 - up], [x1 + 10, y0 - up], [x1, y0]];
          at = u => { const v = 1 - u; return [0, 1].map(i => v * v * v * c[0][i] + 3 * v * v * u * c[1][i] + 3 * v * u * u * c[2][i] + u * u * u * c[3][i]); };
          lx = (x0 + x1) / 2; ly = y0 - up * 0.75 - 4;
        } else {
          const rev = m.trans.some(r => r.from === t.to && r.to === t.from);
          const ca = [A.x + A.w / 2, A.y + A.h / 2], cb = [Bx.x + Bx.w / 2, Bx.y + Bx.h / 2];
          const dx = cb[0] - ca[0], dy = cb[1] - ca[1], len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
          let off = (rev ? 22 : 0) + (k - 1) * 26;
          // bow around any state that sits on the straight path
          if (!rev && k === 1) {
            const others = m.states.filter(x => x !== a && x !== b).map(x => boxOf(p, ln, x));
            const blocked = d0 => others.some(r => { for (let f = 0.1; f < 0.95; f += 0.05) { const qx = (1 - f) * (1 - f) * ca[0] + 2 * f * (1 - f) * ((ca[0] + cb[0]) / 2 + nx * d0 * 2) + f * f * cb[0], qy = (1 - f) * (1 - f) * ca[1] + 2 * f * (1 - f) * ((ca[1] + cb[1]) / 2 + ny * d0 * 2) + f * f * cb[1]; if (qx > r.x - 6 && qx < r.x + r.w + 6 && qy > r.y - 6 && qy < r.y + r.h + 6) return true; } return false; });
            if (blocked(0)) off = [-50, 50, -80, 80, -110, 110].find(d0 => !blocked(d0)) || -50;
          }
          const mx = (ca[0] + cb[0]) / 2 + nx * off * 2, my = (ca[1] + cb[1]) / 2 + ny * off * 2;
          const s0 = edgePt(A, mx, my), s1 = edgePt(Bx, mx, my);
          d = `M${s0[0].toFixed(1)},${s0[1].toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${s1[0].toFixed(1)},${s1[1].toFixed(1)}`;
          at = u => { const v = 1 - u; return [v * v * s0[0] + 2 * u * v * mx + u * u * s1[0], v * v * s0[1] + 2 * u * v * my + u * u * s1[1]]; };
          lx = 0.25 * s0[0] + 0.5 * mx + 0.25 * s1[0]; ly = 0.25 * s0[1] + 0.5 * my + 0.25 * s1[1];
        }
        tg.prepend(sv('path', { d, class: 'trhit' }));
        tg.prepend(sv('path', { d, class: 'trline', 'marker-end': `url(#${o.idp}${isSel ? 'arrs' : 'arr'})` }));
        const list = outs[t.from], ord = list.length > 1 ? ORD(list.indexOf(t) + 1) : '';
        const fullT = G.descTrans(p, t), full = G.plain(fullT), maxC = o.mini ? 30 : 34;
        const toks = []; let used = 0;
        for (const [x, k] of G.tokens(fullT)) { if (used >= maxC) break; const room = maxC - used; const piece = x.length > room ? x.slice(0, room - 1) + '…' : x; toks.push([piece, k]); used += piece.length; }
        const txt = toks.map(x => x[0]).join(''), tw = (txt.length + (ord ? ord.length + 1 : 0)) * 6.2 + 16;
        // a label wider than the gap between two side-by-side states sits above them
        if (t.from !== t.to && !m.trans.some(r => r.from === t.to && r.to === t.from) && Math.abs(A.y - Bx.y) < 12) {
          const gap = Math.max(Bx.x - (A.x + A.w), A.x - (Bx.x + Bx.w));
          if (gap > 0 && tw > gap - 6 && Math.abs(ly - (A.y + A.h / 2)) < 30) ly = Math.min(A.y, Bx.y) - 14;
        }
        // step a label outward (away from the straight line between the states) until it clears every box in the lane
        if (t.from !== t.to) {
          const boxes = [...m.states, ...(m.any ? [m.any] : [])].map(x => boxOf(p, ln, x));
          const hits = () => boxes.some(r => lx + tw / 2 > r.x - 2 && lx - tw / 2 < r.x + r.w + 2 && ly + 10 > r.y - 2 && ly - 10 < r.y + r.h + 2);
          const ca = [A.x + A.w / 2, A.y + A.h / 2], cb = [Bx.x + Bx.w / 2, Bx.y + Bx.h / 2];
          let ux = lx - (ca[0] + cb[0]) / 2, uy = ly - (ca[1] + cb[1]) / 2, ul = Math.hypot(ux, uy);
          if (ul < 1) { const dx = cb[0] - ca[0], dy = cb[1] - ca[1], dl = Math.hypot(dx, dy) || 1; ux = -dy / dl; uy = dx / dl; } else { ux /= ul; uy /= ul; }
          for (let i = 0; i < 12 && hits(); i++) { lx += ux * 5; ly += uy * 5; }
        }
        const lg = sv('g', { class: cls + ' trl', 'data-t': t.id, 'data-hit': 'trans' });
        lg.append(sv('rect', { x: lx - tw / 2, y: ly - 10, width: tw, height: 20, rx: 10, class: 'trlbl' + (t.conds.length ? '' : ' always') }));
        lg.append(sv('text', { x: lx, y: ly + 4, class: 'trtxt' }, ord ? sv('tspan', { class: 'trord' }, ord + ' ') : null, toks.map(([x, k]) => k ? sv('tspan', { class: k === 's' ? 'tk-s' : 'tk-m' }, x) : x)));
        lg.append(sv('title', {}, `${a.name} → ${b.name}: ${full}${ord ? `\n${ord} of ${list.length} arrows checked when leaving ${a.name}. The first one that is true wins.` : ''}`));
        tg.append(sv('title', {}, `${a.name} → ${b.name}: ${full}`));
        labels.push(lg);
        // short stubs at both ends float above the labels, so a label never hides where an arrow starts or which way it points
        if (at) {
          const pts = []; for (let i = 0; i <= 40; i++) pts.push(at(i / 40));
          const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
          const L = cum[cum.length - 1], seg = (from, to) => pts.filter((_, i) => cum[i] >= from && cum[i] <= to).map((q, i) => (i ? 'L' : 'M') + q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' ');
          const endLen = Math.min(20, L * 0.45), startLen = Math.min(9, L * 0.2);
          stubs.push(sv('path', { d: seg(L - endLen, L + 1), class: 'trline stub' + (isSel ? ' sel' : ''), 'marker-end': `url(#${o.idp}${isSel ? 'arrs' : 'arr'})` }));
          stubs.push(sv('path', { d: seg(-1, startLen), class: 'trline stub' + (isSel ? ' sel' : '') }));
        }
        svg.append(tg);
      }
      for (const s of m.states) {
        const B = boxOf(p, ln, s), lines = stateLines(p, m, s);
        const isSel = sel === 's:' + s.id;
        const sg = sv('g', { class: 'st' + (isSel ? ' sel' : ''), 'data-s': s.id, 'data-m': m.id, 'data-hit': 'state' });
        if (m.init === s.id) sg.append(sv('circle', { cx: B.x - 28, cy: B.y + HEAD / 2, r: 6, class: 'initdot' }), sv('path', { d: `M${B.x - 22},${B.y + HEAD / 2} L${B.x - 2},${B.y + HEAD / 2}`, class: 'initline', 'marker-end': `url(#${o.idp}arr)` }));
        sg.append(sv('rect', { x: B.x - 4, y: B.y - 4, width: B.w + 8, height: B.h + 8, rx: 14, class: 'stsel' }));
        sg.append(sv('rect', { x: B.x, y: B.y, width: B.w, height: B.h, rx: 10, class: 'stbox' }));
        sg.append(sv('path', { d: `M${B.x},${B.y + HEAD} V${B.y + 10} a10,10 0 0 1 10,-10 H${B.x + B.w - 10} a10,10 0 0 1 10,10 V${B.y + HEAD} z`, class: 'sthead' }));
        sg.append(sv('text', { x: B.x + 12, y: B.y + 19, class: 'stname' }, trunc(s.name || 'STATE', 18)));
        sg.append(sv('text', { x: B.x + B.w - 10, y: B.y + 19, class: 'sttime' }, ''));
        lines.forEach(([t, k], j) => sg.append(sv('text', { x: B.x + 12, y: B.y + HEAD + 15 + j * LINE, class: 'stl ' + k }, trunc(t, 25))));
        if (!o.mini) sg.append(sv('g', { class: 'handle', 'data-hit': 'handle', 'data-s': s.id, 'data-m': m.id, 'aria-hidden': 'true' }, sv('circle', { cx: B.x + B.w, cy: B.y + HEAD / 2, r: 9 }), sv('path', { d: `M${B.x + B.w - 4},${B.y + HEAD / 2} h8 M${B.x + B.w},${B.y + HEAD / 2 - 4} v8` }), sv('title', {}, 'Drag to another state to draw an arrow')));
        svg.append(sg);
      }
      if (m.any) {
        const B = boxOf(p, ln, m.any), isSel = sel === 'a:' + m.id;
        const sg = sv('g', { class: 'st any' + (isSel ? ' sel' : ''), 'data-s': '*', 'data-any': m.id, 'data-m': m.id, 'data-hit': 'state' });
        sg.append(sv('rect', { x: B.x - 4, y: B.y - 4, width: B.w + 8, height: B.h + 8, rx: 14, class: 'stsel' }));
        sg.append(sv('rect', { x: B.x, y: B.y, width: B.w, height: B.h, rx: 10, class: 'stbox anybox' }));
        sg.append(sv('text', { x: B.x + 12, y: B.y + 19, class: 'stname' }, 'ANY_STATE'));
        sg.append(sv('text', { x: B.x + 12, y: B.y + HEAD + 13, class: 'stl none' }, 'checked first'));
        sg.append(sv('title', {}, 'Arrows from ANY_STATE are checked before the current state\'s own arrows, whatever state the machine is in.'));
        if (!o.mini) sg.append(sv('g', { class: 'handle', 'data-hit': 'handle', 'data-s': '*', 'data-m': m.id, 'aria-hidden': 'true' }, sv('circle', { cx: B.x + B.w, cy: B.y + HEAD / 2, r: 9 }), sv('path', { d: `M${B.x + B.w - 4},${B.y + HEAD / 2} h8 M${B.x + B.w},${B.y + HEAD / 2 - 4} v8` }), sv('title', {}, 'Drag to a state to draw an arrow from ANY_STATE')));
        svg.append(sg);
      }
    });
    for (const lg of labels) svg.append(lg);
    for (const st of stubs) svg.append(st);
    if (!p.machines.length) svg.append(sv('text', { x: 24, y: 40, class: 'lanesub' }, 'No machines yet. Press + Machine.'));
    return L;
  }
  // Mark the current state of each machine during a simulation (mini view).
  function markActive(svg, active, timeIn) {
    svg.querySelectorAll('g.st').forEach(g => {
      const on = active[g.dataset.m] === g.dataset.s;
      g.classList.toggle('active', on);
      const t = g.querySelector('.sttime');
      if (!t) return;
      const txt = on && timeIn[g.dataset.m] != null ? (timeIn[g.dataset.m] / 1e6).toFixed(1) + ' s' : '';
      if (t.textContent !== txt) t.textContent = txt;
    });
  }

  // ------------------------------------------------------------------ the editor
  const B = { renderDiagram, markActive, layout };
  let hooks, P, selKey = 'p', hist = [], hpos = -1, gen = null, problems = [];
  const $ = s => document.querySelector(s);
  let svg, canvas;

  function machineOf(key) {
    const [k, id] = key.split(':');
    if (k === 'm' || k === 'a') return G.machineById(P, id);
    if (k === 's') return P.machines.find(m => m.states.some(s => s.id === id));
    if (k === 't') return P.machines.find(m => m.trans.some(t => t.id === id));
    return null;
  }
  function itemOf(key) {
    const [k, id] = key.split(':'), m = machineOf(key);
    if (k === 'v') return G.varById(P, id) || null;
    if (k === 'a') { const mm = G.machineById(P, id); return mm && mm.any || null; }
    if (!m) return null;
    if (k === 's') return m.states.find(s => s.id === id);
    if (k === 't') return m.trans.find(t => t.id === id);
    return m;
  }

  function save() { hooks.store.set('builder', P); }
  function pushHist() { const j = JSON.stringify(P); if (hist[hpos] === j) return; hist = hist.slice(0, hpos + 1); hist.push(j); if (hist.length > 120) hist.shift(); hpos = hist.length - 1; updUndo(); }
  function updUndo() { $('#bundo').disabled = hpos <= 0; $('#bredo').disabled = hpos >= hist.length - 1; }
  function undo(d) { const n = hpos + d; if (n < 0 || n >= hist.length) return; hpos = n; P = JSON.parse(hist[hpos]); G.bumpSeq(P); if (!itemOf(selKey) && selKey !== 'p') selKey = 'p'; refresh(true); renderSide(); save(); updUndo(); hooks.onReplace && hooks.onReplace(); }

  // mutate the project; hist=false while typing (the change event records history)
  function mut(fn, opt = {}) {
    fn();
    if (opt.hist !== false) pushHist();
    save();
    refresh(opt.insp);
  }
  let codeTimer = 0;
  function refresh(insp) {
    drawCanvas();
    if (insp) { renderInspector(); renderSide(); }
    clearTimeout(codeTimer);
    codeTimer = setTimeout(renderCode, 60);
    hooks.onChange && hooks.onChange();
  }
  function pick(key) {
    if (!key || (key !== 'p' && !itemOf(key))) key = 'p';
    if (pop.contains(document.activeElement) && key !== 'p') { kbPick = true; }
    selKey = key; if (/^[msta]:/.test(key)) navKey = key; drawCanvas(); renderInspector(); markCode(true);
    if (kbPick) { kbPick = false; const f = pop.querySelector('#binsp input, #binsp select, #binsp textarea, #binsp button'); if (f) f.focus(); }
    if (key[0] === 'v') { const a = anchorEl(); if (a) { const r = a.getBoundingClientRect(); if (r.top < 120 || r.bottom > window.innerHeight) { a.scrollIntoView({ block: 'center' }); placePop(); } } renderSide(); return; }
    const g = key !== 'p' && svg.querySelector(key[0] === 'a' ? `g.st[data-any="${key.slice(2)}"]` : key[0] === 's' ? `g.st[data-s="${key.slice(2)}"]` : key[0] === 't' ? `g.trl[data-t="${key.slice(2)}"]` : `g.lane[data-m="${key.slice(2)}"] .lanename`);
    if (g) { const r = g.getBoundingClientRect(), c = canvas.getBoundingClientRect(); if (r.top < c.top || r.bottom > c.bottom || r.left < c.left || r.right > c.right) { g.scrollIntoView({ block: 'nearest', inline: 'nearest' }); placePop(); } }
  }

  // ------------------------------------------------------------------ keyboard and screen reader access to the diagram
  // One diagram item is in the Tab order at a time (roving tabindex). Arrow keys move between items,
  // Enter opens the editor, Shift+arrow moves a state, Delete removes the item.
  let navKey = null, kbPick = false;
  function elOf(key) {
    if (!key) return null; const [k, id] = key.split(':');
    if (k === 's') return svg.querySelector(`g.st[data-s="${id}"]:not([data-any])`);
    if (k === 'a') return svg.querySelector(`g.st[data-any="${id}"]`);
    if (k === 't') return svg.querySelector(`g.trl[data-t="${id}"]`);
    if (k === 'm') return svg.querySelector(`g.lane[data-m="${id}"] .lanename`);
    return null;
  }
  function navKeys() {
    const out = [];
    for (const m of P.machines) { out.push('m:' + m.id); for (const st of m.states) out.push('s:' + st.id); if (m.any) out.push('a:' + m.id); for (const t of m.trans) out.push('t:' + t.id); }
    return out.filter(k => elOf(k));
  }
  function describe(key) {
    const [k, id] = key.split(':'), m = machineOf(key), r = runMarks, pl = x => G.plain(x);
    if (!m) return '';
    if (k === 'm') return `Machine ${pl(m.name)}, ${m.states.length} state${m.states.length === 1 ? '' : 's'}. Enter to edit.`;
    if (k === 'a') { const n = m.trans.filter(t => t.from === '*').length; return `ANY_STATE box in ${pl(m.name)}: ${n} arrow${n === 1 ? '' : 's'} checked in every state. Enter to edit.`; }
    if (k === 's') {
      const st = m.states.find(x => x.id === id); if (!st) return '';
      const outs = m.trans.filter(t => t.from === id).length, lines = stateLines(P, m, st).map(x => pl(x[0])).join(', ');
      let run = '';
      if (r) { if (r.active[m.id] === id) run = `. Active${r.timeIn[m.id] != null ? ' for ' + (r.timeIn[m.id] / 1e6).toFixed(1) + ' s' : ''}`; else if (!r.visited.has(m.id + ':' + id)) run = '. Never entered in this run'; }
      return `State ${pl(st.name)} in ${pl(m.name)}${m.init === id ? ', start state' : ''}. ${lines}. ${outs} arrow${outs === 1 ? '' : 's'} out${run}. Enter to edit.`;
    }
    if (k === 't') {
      const t = m.trans.find(x => x.id === id); if (!t) return '';
      const a = t.from === '*' ? 'ANY_STATE' : pl(G.stateById(m, t.from).name), b = pl(G.stateById(m, t.to).name);
      const sib = m.trans.filter(x => x.from === t.from), ord = sib.length > 1 ? ` Checked ${sib.indexOf(t) + 1} of ${sib.length}.` : '';
      return `Arrow from ${a} to ${b}: ${pl(G.descTrans(P, t))}.${ord} Enter to edit.`;
    }
    return '';
  }
  function labelItems() {
    const keys = navKeys(); if (!keys.length) return;
    if (!navKey || !keys.includes(navKey)) navKey = keys.find(x => x[0] === 's') || keys[0];
    let n = 0;
    for (const key of keys) {
      const g = elOf(key), uid = 'nv' + (n++);
      g.setAttribute('role', 'button'); g.setAttribute('tabindex', key === navKey ? '0' : '-1');
      g.setAttribute('aria-pressed', selKey === key ? 'true' : 'false');
      g.dataset.nav = key;
      // name = the visible text (so speech commands match what is on screen), description = the full reading
      if (g.tagName.toLowerCase() !== 'text') g.querySelectorAll('text[id]').forEach(t => t.removeAttribute('id'));   // a timer that went blank keeps no stale id
      const texts = g.tagName.toLowerCase() === 'text' ? [g] : [...g.querySelectorAll('text')].filter(t => t.textContent.trim());
      texts.forEach((t, i) => { t.id = `${uid}t${i}`; if (!/\s$/.test(t.textContent)) t.appendChild(document.createTextNode(' ')); });
      if (g.tagName.toLowerCase() === 'text') g.removeAttribute('aria-labelledby'); else g.setAttribute('aria-labelledby', texts.map(t => t.id).join(' '));
      let d = svg.querySelector('#' + uid + 'd');
      if (!d) { d = document.createElementNS('http://www.w3.org/2000/svg', 'desc'); d.id = uid + 'd'; svg.appendChild(d); }
      d.textContent = describe(key);
      g.setAttribute('aria-describedby', d.id);
      g.removeAttribute('aria-label');
    }
  }
  function focusItem(key) { const g = elOf(key); if (g) { navKey = key; labelItems(); g.focus({ preventScroll: false }); } }
  function onDiagramKey(e) {
    const g = e.target.closest && e.target.closest('[data-nav]'); if (!g || e.ctrlKey || e.metaKey || e.altKey) return;
    const key = g.dataset.nav, [k, id] = key.split(':'), keys = navKeys();
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); kbPick = true; pick(key); return; }
    if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); focusItem(e.key === 'Home' ? keys[0] : keys[keys.length - 1]); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && /^[sta]$/.test(k)) {
      e.preventDefault(); e.stopPropagation();
      const i = keys.indexOf(key); selKey = key; delSel();
      const rest = navKeys(); if (rest.length) focusItem(rest[Math.min(i, rest.length - 1)]);
      return;
    }
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!dir) return;
    e.preventDefault();
    if (e.shiftKey && (k === 's' || k === 'a')) {
      const it = itemOf(key); if (!it) return;
      mut(() => { it.x = Math.max(0, it.x + dir[0] * 20); it.y = Math.max(0, it.y + dir[1] * 20); });
      hooks.status(`Moved ${G.plain(it.name || 'ANY_STATE')}.`);
      focusItem(key); return;
    }
    // move to the nearest item in the arrow's direction
    const c = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
    const [x0, y0] = c(g); let best = null, bd = Infinity;
    for (const kk of keys) {
      if (kk === key) continue; const [x, y] = c(elOf(kk)), dx = x - x0, dy = y - y0, along = dx * dir[0] + dy * dir[1];
      if (along <= 4) continue; const d = along + 2.5 * Math.abs(dx * dir[1] + dy * dir[0]);
      if (d < bd) { bd = d; best = kk; }
    }
    if (best) focusItem(best);
  }

  // ------------------------------------------------------------------ canvas
  let scale = 1;
  function drawCanvas() {
    const avail = Math.max(300, canvas.clientWidth - 2), need = layout(P, 0).w;
    scale = Math.min(1, Math.max(0.8, avail / need));
    const had = svg.contains(document.activeElement);
    const L = renderDiagram(svg, P, { sel: selKey, idp: 'be', minW: avail / scale });
    svg.setAttribute('width', Math.round(L.w * scale)); svg.setAttribute('height', Math.round(L.h * scale));
    applyRun();
    if (had) { const g = elOf(navKey); if (g) g.focus({ preventScroll: true }); }
    placePop();
  }
  function svgPt(e) { const r = svg.getBoundingClientRect(); return [(e.clientX - r.left) / scale, (e.clientY - r.top) / scale]; }
  function laneAt(y) { return layout(P, 600).lanes.find(l => y >= l.top && y <= l.top + l.h); }
  function stateAt(x, y, m) {
    const L = layout(P, 600), ln = L.lanes.find(l => l.m === m); if (!ln) return null;
    for (let i = m.states.length - 1; i >= 0; i--) { const s = m.states[i], b = boxOf(P, ln, s); if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return s; }
    return null;
  }
  let drag = null, lastDown = null;
  function onDown(e) {
    if (e.button !== 0) return;
    const [x, y] = svgPt(e);
    const hit = e.target.closest('[data-hit]');
    canvas.focus({ preventScroll: true });
    // double-click on empty space adds a state (detected here because a click redraws the diagram)
    const now = performance.now(), onEmpty = !e.target.closest('g.st, g.tr, [data-hit="mhead"]');
    if (onEmpty && lastDown && now - lastDown.t < 400 && Math.hypot(x - lastDown.x, y - lastDown.y) < 8) { lastDown = null; e.preventDefault(); onDbl(x, y); return; }
    lastDown = onEmpty ? { t: now, x, y } : null;
    if (hit && hit.dataset.hit === 'handle') {
      const m = G.machineById(P, hit.dataset.m);
      drag = { type: 'connect', from: hit.dataset.s, m, x0: x, y0: y };
      svg.setPointerCapture(e.pointerId); e.preventDefault(); return;
    }
    const sg = e.target.closest('g.st');
    if (sg) {
      const isAny = !!sg.dataset.any, s = isAny ? itemOf('a:' + sg.dataset.any) : itemOf('s:' + sg.dataset.s), ln = layout(P, 600).lanes.find(l => l.m.id === sg.dataset.m), b = boxOf(P, ln, s);
      pick(isAny ? 'a:' + sg.dataset.any : 's:' + s.id);
      drag = { type: 'move', s, dx: x - b.x, dy: y - b.y, laneTop: ln.top + LANE_HEAD, moved: false, x0: x, y0: y };
      svg.setPointerCapture(e.pointerId); e.preventDefault(); return;
    }
    const tg = e.target.closest('g.tr');
    if (tg) { pick('t:' + tg.dataset.t); return; }
    const lg = e.target.closest('g.lane');
    if (lg && hit && hit.dataset.hit === 'mhead') { pick('m:' + lg.dataset.m); return; }
    pick('p');
  }
  function onMove(e) {
    if (!drag) return;
    const [x, y] = svgPt(e);
    if (drag.type === 'move') {
      if (!drag.moved && Math.hypot(x - drag.x0, y - drag.y0) < 4) return;
      if (!drag.moved) pop.classList.remove('show');
      drag.moved = true;
      drag.s.x = Math.max(36, Math.round((x - drag.dx) / GRID) * GRID);
      drag.s.y = Math.max(16, Math.round((y - drag.dy - drag.laneTop) / GRID) * GRID);
      drawCanvas();
    } else if (drag.type === 'connect') {
      let line = svg.querySelector('#bconn');
      if (!line) { line = sv('path', { id: 'bconn', class: 'trline drawing', 'marker-end': 'url(#bearrs)' }); svg.append(line); }
      line.setAttribute('d', `M${drag.x0},${drag.y0} L${x},${y}`);
      const tgt = stateAt(x, y, drag.m);
      svg.querySelectorAll('g.st.drop').forEach(g => g.classList.remove('drop'));
      if (tgt) { const g = svg.querySelector(`g.st[data-s="${tgt.id}"]`); if (g) g.classList.add('drop'); }
    }
  }
  function onUp(e) {
    if (!drag) return;
    const d = drag; drag = null;
    if (d.type === 'move') { if (d.moved) { pushHist(); save(); drawCanvas(); renderInspector(); } return; }
    const [x, y] = svgPt(e);
    const tgt = stateAt(x, y, d.m);
    const ln = svg.querySelector('#bconn'); if (ln) ln.remove();
    if (!tgt) { if (Math.hypot(x - d.x0, y - d.y0) > 6) hooks.status('Drop the arrow on a state in the same machine. Arrows cannot cross between machines; use the "Another machine" condition instead.', 'warn'); drawCanvas(); return; }
    let t;
    mut(() => { t = G.newTrans(d.from, tgt.id, []); d.m.trans.push(t); });
    pick('t:' + t.id);
    hooks.status(`Arrow added. Add a condition in the panel on the right, or leave it empty to change state on the next pass.`);
  }
  function onDbl(x, y) {
    const ln = laneAt(y); if (!ln) return;
    if (y < ln.top + LANE_HEAD) return;
    addState(ln.m, Math.max(36, Math.round((x - W / 2) / GRID) * GRID), Math.max(16, Math.round((y - ln.top - LANE_HEAD - 20) / GRID) * GRID));
  }
  function freeSpot(m) {
    for (let row = 0; row < 8; row++) for (let col = 0; col < 6; col++) {
      const x = 40 + col * 240, y = 40 + row * 170;
      if (!m.states.some(s => Math.abs(s.x - x) < W + 20 && Math.abs(s.y - y) < 110)) return [x, y];
    }
    return [40, 40];
  }
  function uniqueName(list, base) { let n = 1; const has = x => list.some(s => s.name === x); if (!has(base)) return base; while (has(`${base}_${++n}`)); return `${base}_${n}`; }
  function addState(m, x, y) {
    if (!m) { hooks.status('Add a machine first.', 'warn'); return; }
    if (x == null) [x, y] = freeSpot(m);
    let s;
    mut(() => { s = G.newState(uniqueName(m.states, 'STATE'), x, y); m.states.push(s); if (!m.init) m.init = s.id; });
    pick('s:' + s.id);
    const nm = document.querySelector('#binsp input.btext'); if (nm) { nm.focus(); nm.select(); }
  }
  function addMachine() {
    let m;
    mut(() => { m = G.newMachine(uniqueName(P.machines, 'MACHINE')); P.machines.push(m); });
    pick('m:' + m.id);
    const nm = document.querySelector('#binsp input.btext'); if (nm) { nm.focus(); nm.select(); }
    canvas.scrollTop = canvas.scrollHeight;
  }
  function delSel() {
    const [k, id] = selKey.split(':'), m = machineOf(selKey);
    if (k === 's') {
      const s = itemOf(selKey);
      mut(() => { m.states = m.states.filter(x => x.id !== id); m.trans = m.trans.filter(t => t.from !== id && t.to !== id); if (m.init === id) m.init = m.states[0] ? m.states[0].id : null; });
      pick('m:' + m.id); hooks.status(`Deleted state "${s.name}". Undo brings it back.`);
    } else if (k === 't') { mut(() => { m.trans = m.trans.filter(t => t.id !== id); }); pick('m:' + m.id); hooks.status('Deleted the arrow. Undo brings it back.'); }
    else if (k === 'a') { mut(() => { m.any = null; m.trans = m.trans.filter(t => t.from !== '*'); }); pick('m:' + m.id); hooks.status('Removed ANY_STATE and its arrows. Undo brings them back.'); }
  }
  function nextName(name) { const r = /^(.*?)(\d+)$/.exec(name); return r ? r[1] + (+r[2] + 1) : name + '_2'; }
  function duplicateMachine(m) {
    const c = G.clone(m), map = {};
    c.id = G.nid('m'); c.name = nextName(m.name);
    while (P.machines.some(x => x.name === c.name)) c.name = nextName(c.name);
    for (const s of c.states) { const n = G.nid('s'); map[s.id] = n; s.id = n; }
    for (const t of c.trans) { t.id = G.nid('t'); t.from = map[t.from] || t.from; t.to = map[t.to]; }
    c.init = map[c.init];
    mut(() => P.machines.splice(P.machines.indexOf(m) + 1, 0, c));
    pick('m:' + c.id);
    hooks.status(`Copied ${m.name} as ${c.name}. Change its outputs and numbers so the two machines do not control the same thing.`, 'good');
  }

  // ------------------------------------------------------------------ inspector
  const CKINDS = [
    ['time', 'Time', 'Time in this state'], ['match', 'Match time', 'Time since the track closed'], ['track', 'Track', 'Track circuit'], ['button', 'Switch', 'Switch'],
    ['pot', 'Pot', 'Potentiometer'], ['us', 'Ultrasonic', 'Ultrasonic distance'], ['lidar', 'LIDAR', 'LIDAR distance'], ['enc', 'Encoder', 'Encoder count'],
    ['var', 'Variable', 'Variable'], ['machine', 'Other machine', 'Another machine'],
  ];
  const CLABEL = Object.fromEntries(CKINDS.map(k => [k[0], k[2]]));
  const condKind = c => c.k === 'sensor' ? c.s : c.k;
  function ensureVar(type) {
    if (P.vars.some(v => !type || v.type === type)) return;
    const name = type === 'bool' ? uniqueVarName('done') : uniqueVarName('count');
    P.vars.push({ id: G.nid('v'), name, type: type || 'int', init: 0 });
    hooks.status(`Created the variable "${name}". Rename it or add more under Variables on the left.`, 'good');
  }
  function defaultCond(kind, m) {
    if (kind === 'time') return { k: 'time', sec: 1 };
    if (kind === 'match') return { k: 'match', sec: 5 };
    if (kind === 'track') return { k: 'track', is: 'closed' };
    if (kind === 'button') return { k: 'button', n: 2, is: 'closed' };
    if (G.SENS[kind]) return { k: 'sensor', s: kind, op: kind === 'us' || kind === 'lidar' ? '<' : '>', val: G.SENS[kind].def };
    if (kind === 'var') { ensureVar(); const v = P.vars[0]; return { k: 'var', v: v.id, op: v.type === 'bool' ? '==' : '>=', val: 1 }; }
    if (kind === 'machine') { const o = P.machines.find(x => x !== m) || m; return { k: 'machine', m: o.id, is: 'in', st: o.init }; }
  }
  const AKINDS = [['motor', 'Motor', 'Run a motor'], ['dout', 'DO output', 'Turn on DO1 to DO4'], ['print', 'Message', 'Print to Serial Monitor'], ['set', 'Set variable', 'Set a variable'], ['change', 'Add to variable', 'Add to a variable']];
  const ALABEL = Object.fromEntries(AKINDS.map(k => [k[0], k[2]]));
  function defaultAct(kind, m, st) {
    const used = new Set([...P.machines.filter(x => x !== m).flatMap(x => G.ownedOutputs(x)), ...(st ? st.actions.filter(a => a.o).map(a => a.o) : [])]);
    if (kind === 'motor') return { k: 'motor', o: ['M1', 'M2'].find(o => !used.has(o)) || 'M1', dir: 'fwd', spd: 200 };
    if (kind === 'dout') return { k: 'dout', o: ['D1', 'D2', 'D3', 'D4'].find(o => !used.has(o)) || 'D1' };
    if (kind === 'print') return { k: 'print', text: 'Message', val: '' };
    if (kind === 'set') { ensureVar(); return { k: 'set', v: P.vars[0].id, from: 'num', val: 0 }; }
    if (kind === 'change') { ensureVar('int'); return { k: 'change', v: P.vars.find(v => v.type !== 'bool').id, val: 1 }; }
  }
  function chips(label, kinds, onAdd, disabled) {
    return el('div', { class: 'bchips' }, el('span', { class: 'bchipl' }, label),
      kinds.map(k => el('button', { class: 'bchip', title: k[2], disabled: disabled && disabled(k[0]) ? true : null, onclick: () => onAdd(k[0]) }, '+ ' + k[1])));
  }
  const opSel = (c, upd) => select(G.OPS.map(o => [o, o]), c.op, v => upd(() => c.op = v), { class: 'bsel narrow', 'aria-label': 'Comparison' });
  // append children, flattening arrays and skipping null (native append would print them as text)
  const put = (parent, ...kids) => { for (const k of kids.flat(3)) if (k != null && k !== false) parent.append(k); };
  function rowShell(label, fields, onDel, delTitle) {
    return el('div', { class: 'brow' }, el('span', { class: 'bkind' }, label), el('button', { class: 'bdel', title: delTitle, 'aria-label': delTitle, onclick: onDel }, '×'), fields);
  }
  function condRow(m, t, c, i) {
    const upd = (fn, opt = {}) => mut(fn, opt);
    const f = el('div', { class: 'bfields' });
    const k = condKind(c);
    if (k === 'time') put(f, 'after', numIn(c.sec, (v, h) => upd(() => c.sec = Math.max(0, v), { hist: h }), { step: 0.1, min: 0, w: 74, label: 'Seconds' }), 's in this state');
    else if (k === 'match') put(f, 'match time is at least', numIn(c.sec, (v, h) => upd(() => c.sec = Math.max(0, Math.min(40, v)), { hist: h }), { step: 0.1, min: 0, max: 40, w: 74, label: 'Match seconds' }), 's',
      el('div', { class: 'bhint' }, 'Match time counts from the moment the track closes and reads 0 while it is open. 0 s means: as soon as the track closes.'));
    else if (k === 'track' || k === 'button') {
      if (k === 'track') put(f, 'track is'); else put(f, select([2, 3, 4, 5, 6, 7, 8, 9].map(n => [n, 'switch ' + n]), c.n, v => upd(() => c.n = +v), { class: 'bsel narrow' , 'aria-label': 'Switch' }), 'is');
      const edge = c.is === 'rise' || c.is === 'fall';
      put(f, select([['closed', 'closed'], ['open', 'open'], ['rise', 'just closed (rising edge)'], ['fall', 'just opened (falling edge)']], c.is, v => upd(() => { c.is = v; if (v === 'rise' || v === 'fall') delete c.ms; }, { insp: true }), { class: 'bsel' , 'aria-label': 'Closed, open, or the moment it changes' }));
      if (edge) put(f, el('div', { class: 'bhint' }, c.is === 'rise'
        ? 'True for one pass of loop(), the moment it changes from open to closed. Holding it closed does not trigger it again: it must open and close again.'
        : 'True for one pass of loop(), the moment it changes from closed to open. Holding it open does not trigger it again: it must close and open again.'));
      else put(f, 'for at least', numIn(c.ms || 0, (v, h) => upd(() => c.ms = Math.max(0, Math.round(v)), { hist: h }), { min: 0, step: 10, w: 72, label: 'Held for ms' }), el('span', { class: 'bunit' }, 'ms'),
        el('div', { class: 'bhint' }, +c.ms > 0 ? `True once it has stayed ${c.is} for ${c.ms} ms without changing. Shorter closures are ignored.` : '0 ms: true the moment it reads ' + c.is + '. Set a time to ignore short closures.'));
    }
    else if (G.SENS[k]) {
      const ints = P.vars.filter(v => v.type !== 'bool');
      put(f, G.SENS[k].v, opSel(c, upd),
        ints.length ? select([['', 'a number'], ...ints.map(v => [v.id, v.name])], c.vv || '', v => upd(() => c.vv = v || undefined, { insp: true }), { class: 'bsel narrow', 'aria-label': 'Compare with' }) : null,
        c.vv ? null : numIn(c.val, (v, h) => upd(() => c.val = Math.round(v), { hist: h }), { w: 80, label: 'Value' }), c.vv ? null : G.SENS[k].unit);
      if (k === 'pot' || k === 'us' || k === 'lidar') {
        const sm = (P.smooth || {})[k] || 0;
        put(f, el('div', { class: 'bsmooth' }, 'Smoothing', select([[0, 'off: use each reading'], [3, 'average of 3 readings'], [5, 'average of 5 readings'], [10, 'average of 10 readings']], sm, v => upd(() => { P.smooth = { ...(P.smooth || {}), [k]: +v }; }, { insp: true }), { class: 'bsel', 'aria-label': 'Smoothing' }),
          el('span', { class: 'bunit' }, `applies to every ${G.SENS[k].v} reading`)));
      }
    }
    else if (k === 'var') {
      const v = G.varById(P, c.v);
      put(f, select(P.vars.map(x => [x.id, x.name]), c.v, val => upd(() => { c.v = val; const nv = G.varById(P, val); if (nv.type === 'bool') { c.op = '=='; c.val = 1; } }, { insp: true }), { class: 'bsel narrow' , 'aria-label': 'Variable' }));
      if (v && v.type === 'bool') put(f, 'is', select([[1, 'true'], [0, 'false']], c.val ? 1 : 0, val => upd(() => c.val = +val), { class: 'bsel narrow' , 'aria-label': 'Value' }));
      else put(f, opSel(c, upd), numIn(c.val, (val, h) => upd(() => c.val = Math.round(val), { hist: h }), { w: 80, label: 'Value' }));
    } else if (k === 'machine') {
      const om = G.machineById(P, c.m);
      put(f, 'machine', select(P.machines.filter(x => x !== m).map(x => [x.id, x.name]), c.m, val => upd(() => { c.m = val; c.st = G.machineById(P, val).init; }, { insp: true }), { class: 'bsel narrow selmc' , 'aria-label': 'Machine' }),
        select([['in', 'is in'], ['notin', 'is not in']], c.is, v => upd(() => c.is = v), { class: 'bsel narrow' , 'aria-label': 'Is in or not in' }),
        om ? select(om.states.map(s => [s.id, s.name]), c.st, v => upd(() => c.st = v), { class: 'bsel narrow selst' , 'aria-label': 'State' }) : '');
    }
    if (G.SENS[k] && G.SENS[k].guard) put(f, el('div', { class: 'bhint' }, 'Failed readings (−1) never pass this check.'));
    return rowShell(CLABEL[k], f, () => upd(() => t.conds.splice(i, 1), { insp: true }), 'Remove this condition');
  }
  function actRow(m, s, a, i) {
    const upd = (fn, opt = {}) => mut(fn, opt);
    const f = el('div', { class: 'bfields' });
    const others = new Set(P.machines.filter(x => x !== m).flatMap(x => G.ownedOutputs(x)));
    if (a.k === 'motor') {
      put(f, select([['M1', 'Motor 1'], ['M2', 'Motor 2']], a.o, v => upd(() => a.o = v, { insp: true }), { class: 'bsel narrow' , 'aria-label': 'Motor' }),
        select([['fwd', 'forward'], ['rev', 'reverse']], a.dir, v => upd(() => a.dir = v), { class: 'bsel narrow' , 'aria-label': 'Direction' }),
        'speed', select([['num', 'a number'], ['pot', 'pot ÷ 4'], ...P.vars.filter(v => v.type !== 'bool').map(v => [v.id, v.name])], a.spdFrom || 'num', v => upd(() => a.spdFrom = v, { insp: true }), { class: 'bsel narrow', 'aria-label': 'Speed from' }),
        (a.spdFrom || 'num') === 'num' ? [numIn(a.spd, (v, h) => upd(() => a.spd = Math.max(0, Math.min(255, Math.round(v))), { hist: h }), { min: 0, max: 255, w: 70, label: 'Speed 0 to 255' }), el('span', { class: 'bunit' }, '0 to 255')]
          : el('div', { class: 'bhint' }, `While in this state, the speed follows ${a.spdFrom === 'pot' ? 'the pot (0 to 1023 becomes 0 to 255)' : 'this variable (limited to 0 to 255)'} on every loop().`));
    } else if (a.k === 'dout') {
      put(f, select([['D1', 'DO1'], ['D2', 'DO2'], ['D3', 'DO3'], ['D4', 'DO4']], a.o, v => upd(() => a.o = v, { insp: true }), { class: 'bsel narrow' , 'aria-label': 'Output' }), 'on');
    } else if (a.k === 'print') {
      const vals = [['', 'text only'], ...Object.entries(G.SENS).map(([k2, S]) => [k2, '+ ' + S.v]), ...P.vars.map(v => [v.id, '+ ' + v.name])];
      put(f, textIn(a.text, (v, h) => upd(() => a.text = v, { hist: h }), { label: 'Message', max: 60, style: 'flex:1 1 140px' }), select(vals, a.val || '', v => upd(() => a.val = v), { class: 'bsel narrow' , 'aria-label': 'Value to print' }));
    } else if (a.k === 'set') {
      const v = G.varById(P, a.v);
      put(f, select(P.vars.map(x => [x.id, x.name]), a.v, val => upd(() => { a.v = val; a.from = 'num'; a.val = 0; }, { insp: true }), { class: 'bsel narrow' , 'aria-label': 'Variable' }), '=');
      if (v && v.type === 'bool') put(f, select([[1, 'true'], [0, 'false']], a.val ? 1 : 0, val => upd(() => a.val = +val), { class: 'bsel narrow' , 'aria-label': 'Value' }));
      else {
        // value = A, or A (+ − × ÷) B, where A and B are numbers, sensors or variables
        const srcOpts = [['num', 'a number'], ...Object.entries(G.SENS).map(([k2, S]) => [k2, S.v]), ...[2, 3, 4, 5, 6, 7, 8, 9].map(n => ['b' + n, 'switch ' + n]), ...P.vars.filter(x => x.type !== 'bool').map(x => ['v:' + x.id, x.name])];
        const operand = (fromK, valK, fvK, label) => [
          select(srcOpts, a[fromK] === 'var' ? 'v:' + a[fvK] : (a[fromK] || 'num'), val => upd(() => { if (val.startsWith('v:')) { a[fromK] = 'var'; a[fvK] = val.slice(2); } else a[fromK] = val; }, { insp: true }), { class: 'bsel narrow', 'aria-label': label }),
          (a[fromK] || 'num') === 'num' ? numIn(a[valK] || 0, (val, h) => upd(() => a[valK] = Math.round(val), { hist: h }), { w: 72, label }) : null];
        put(f, ...operand('from', 'val', 'fv', 'First value'),
          select([['', '(done)'], ['+', '+'], ['-', '−'], ['*', '×'], ['/', '÷']], a.op || '', val => upd(() => { a.op = val; if (val && !a.from2) { a.from2 = 'num'; a.val2 = val === '*' || val === '/' ? 2 : 1; } }, { insp: true }), { class: 'bsel narrow', 'aria-label': 'Math' }),
          ...(a.op ? operand('from2', 'val2', 'fv2', 'Second value') : []));
        if (a.op === '/') put(f, el('div', { class: 'bhint' }, 'Whole-number division: 7 ÷ 2 gives 3.'));
      }
    } else if (a.k === 'change') {
      put(f, select(P.vars.filter(x => x.type !== 'bool').map(x => [x.id, x.name]), a.v, val => upd(() => a.v = val), { class: 'bsel narrow' , 'aria-label': 'Variable' }), '+', numIn(a.val, (val, h) => upd(() => a.val = Math.round(val), { hist: h }), { w: 70, label: 'Amount (negative subtracts)' }));
    }
    if ((a.k === 'motor' || a.k === 'dout') && others.has(a.o)) put(f, el('div', { class: 'bhint bad' }, `${G.OUT_LABEL[a.o]} already belongs to another machine.`));
    return rowShell(ALABEL[a.k], f, () => upd(() => s.actions.splice(i, 1), { insp: true }), 'Remove this action');
  }
  const H = (t, sub) => el('div', { class: 'bihead' }, el('b', {}, t), sub ? el('span', {}, sub) : null);
  const field = (label, ...kids) => el('label', { class: 'bfield' }, el('span', {}, label), ...kids);
  const btn = (txt, fn, cls, title) => el('button', { class: 'btn small ' + (cls || ''), onclick: fn, title }, txt);
  function twoClick(txt, confirmTxt, fn) {
    const b = btn(txt, () => { if (b.dataset.arm) { fn(); return; } b.dataset.arm = 1; b.textContent = confirmTxt; b.classList.add('danger'); setTimeout(() => { if (b.isConnected) { delete b.dataset.arm; b.textContent = txt; b.classList.remove('danger'); } }, 3000); });
    return b;
  }

  // ------------------------------------------------------------------ pop-up editor
  let pop;
  function setPopHead(kind, ...sub) { $('#bpoptitle').textContent = kind; $('#bpopsub').replaceChildren(...sub.flat()); }
  // Rebuilding the editor must not drop keyboard focus: return it to the matching control.
  const FOC = 'input, select, textarea, button, [tabindex="0"]';
  function renderInspector() {
    const box = $('#binsp');
    // a field that commits on blur (Tab out of a text box) has already lost focus here, so fall back to the last focused control
    const act = box.contains(document.activeElement) ? document.activeElement : (document.activeElement === document.body && pendingTab && lastPopFocus && box.contains(lastPopFocus) ? lastPopFocus : null), keep = !!act;
    let idx = -1, lbl = null;
    if (keep) { const f = [...box.querySelectorAll(FOC)]; idx = f.indexOf(act); lbl = act.getAttribute('aria-label') || act.textContent; }
    keepFocus = false;
    renderInspectorInner(box);
    if (keep && pop.classList.contains('show')) {
      const f = [...box.querySelectorAll(FOC)].filter(x => !x.disabled); if (!f.length) return;
      const same = f.map((x, i) => [x, i]).filter(([x]) => (x.getAttribute('aria-label') || x.textContent) === lbl);
      let t = same.length ? same.sort((a, b) => Math.abs(a[1] - idx) - Math.abs(b[1] - idx))[0][0] : f[Math.max(0, Math.min(idx, f.length - 1))];
      const tabbed = !!pendingTab;
      if (pendingTab) { const j = f.indexOf(t) + pendingTab; pendingTab = 0; if (j >= 0 && j < f.length) t = f[j]; }
      t.focus();
      if (tabbed) setTimeout(() => { if (document.activeElement === document.body || !pop.contains(document.activeElement)) t.focus(); }, 0);
    }
  }
  let keepFocus = false, pendingTab = 0, lastPopFocus = null;
  function renderInspectorInner(box) {
    box.textContent = '';
    const [k] = selKey.split(':');
    const m = machineOf(selKey), it = itemOf(selKey);
    if (k === 'p' || !it) { pop.classList.remove('show'); return; }
    if (k === 'v') inspVar(box, it);
    else if (k === 'a') inspAny(box, m);
    else if (k === 's') inspState(box, m, it);
    else if (k === 't') inspTrans(box, m, it);
    else inspMachine(box, it);
    pop.classList.add('show');
    placePop();
  }
  function anchorEl() {
    const [k, id] = selKey.split(':');
    if (k === 's') return svg.querySelector(`g.st[data-s="${id}"] .stbox`);
    if (k === 'a') return svg.querySelector(`g.st[data-any="${id}"] .stbox`);
    if (k === 't') return svg.querySelector(`g.trl[data-t="${id}"] rect`);
    if (k === 'm') return svg.querySelector(`g.lane[data-m="${id}"] .lanename`);
    if (k === 'v') return document.querySelector(`#bvars [data-v="${id}"]`);
    return null;
  }
  function placePop() {
    if (!pop || !pop.classList.contains('show')) return;
    const a = anchorEl(); if (!a) { pop.classList.remove('show'); return; }
    const r = a.getBoundingClientRect(), c = canvas.getBoundingClientRect();
    const W0 = pop.offsetWidth || 420, vw = window.innerWidth, vh = window.innerHeight;
    pop.style.maxHeight = Math.max(240, vh - 24) + 'px';
    const H0 = pop.offsetHeight;
    let left = r.right + 14, top = r.top - 10;
    if (left + W0 > vw - 8) left = r.left - 14 - W0;
    if (left < 8) { left = Math.min(Math.max(8, r.left), vw - W0 - 8); top = r.bottom + 10; }
    top = Math.max(8, Math.min(top, vh - H0 - 12));
    pop.style.left = Math.round(left) + 'px'; pop.style.top = Math.round(top) + 'px';
    // hide while the anchor is scrolled out of the diagram area
    pop.style.visibility = selKey[0] !== 'v' && (r.bottom < c.top - 4 || r.top > c.bottom + 4) ? 'hidden' : '';
  }

  // ------------------------------------------------------------------ settings row, variables, key
  function uniqueVarName(base) { let n = 1, nm = base; while (P.vars.some(v => v.name === nm)) nm = base + (++n); return nm; }
  function addVariable() {
    const v = { id: G.nid('v'), name: uniqueVarName('count'), type: 'int', init: 0 };
    mut(() => P.vars.push(v), { insp: true });
    pick('v:' + v.id);
    const nm = document.querySelector('#binsp input.btext'); if (nm) { nm.focus(); nm.select(); }
    hooks.status('Variable added. Name it here, then use it in a state (Set variable, Add to variable) or in an arrow (Variable).', 'good');
  }
  function varUses(v) {
    const out = [];
    for (const m of P.machines) {
      for (const s of m.states) if (s.actions.some(a => a.v === v.id || a.val === v.id)) out.push(['s:' + s.id, m, s]);
      for (const t of m.trans) if (t.conds.some(c => c.k === 'var' && c.v === v.id)) out.push(['t:' + t.id, m, t]);
    }
    return out;
  }
  function renderSide() {
    const st = P.settings;
    if (st.debounceOn === undefined) st.debounceOn = +st.debounce > 0;
    const pn = $('#bpname'); if (document.activeElement !== pn) pn.value = P.name; fitName();
    const box = $('#bsettings'); box.textContent = '';
    const chk = (on, fn, label, title) => el('label', { title }, el('input', { type: 'checkbox', checked: on, onchange: e => mut(() => fn(e.target.checked), { insp: true }) }), label);
    box.append(
      chk(st.compMode, v => st.compMode = v, 'Competition mode', 'Outputs run only while the track circuit is closed (robot.competitionMode)'),
      chk(st.printStates, v => st.printStates = v, 'Print states to Serial', 'Print a line to the Serial Monitor on every state change'),
      chk(st.telemetry !== false, v => st.telemetry = v, 'Telemetry', 'Stream the machines and variables over USB to the Hardware view in the Logic Sandbox (robot.telemetry and robot.watch, me2110 library v1.2.0 or later)'),
      el('span', { class: 'bdeb' }, chk(st.debounceOn, v => { st.debounceOn = v; if (v && !(+st.debounce > 0)) st.debounce = 15; }, 'Debounce switches', 'A switch must hold steady this long before a change counts (robot.debounceInputs)'),
        st.debounceOn ? [numIn(st.debounce, (v, h) => mut(() => st.debounce = Math.max(1, Math.round(v)), { hist: h }), { min: 1, max: 200, w: 56, label: 'Debounce window in ms' }), el('span', { class: 'bunit' }, 'ms')] : null),
      // Track dropout tolerance: needs competition mode, which keeps the outputs off once the track opens
      (() => {
        const hold = +st.trackHold > 0, can = !!st.compMode;
        const tip = can ? 'A track dropout shorter than this does not end the match: the outputs pause (competition mode) and the machines continue, with their timers still running, so a timed move loses the time the dropout lasted. The track must stay open this long before the machines see it open. A closure shorter than 0.2 s, such as contact between the plugs during setup, is not held.'
          : 'Needs competition mode. Without it, the robot would keep running after the match ends until the dropout tolerance expires.';
        const box2 = el('span', { class: 'bdeb' + (can ? '' : ' off'), title: tip },
          el('label', { title: tip }, el('input', { type: 'checkbox', checked: hold && can, disabled: !can, onchange: e => mut(() => { if (e.target.checked) st.trackHold = +st.trackHoldLast || 1000; else { if (+st.trackHold > 0) st.trackHoldLast = st.trackHold; st.trackHold = 0; } }, { insp: true }) }), 'Track dropout tolerance'),
          hold && can ? [numIn(st.trackHold, (v, h) => mut(() => { st.trackHold = Math.max(50, Math.min(2000, Math.round(v))); st.trackHoldLast = st.trackHold; }, { hist: h }), { min: 50, max: 2000, step: 50, w: 64, label: 'Track dropout tolerance in ms' }), el('span', { class: 'bunit' }, 'ms')] : null);
        return box2;
      })());
    const vb = $('#bvars'); vb.textContent = '';
    vb.append(el('span', { class: 'bvlabel', title: 'Variables remember a value between loops. States change them (Set variable, Add to variable); arrows check them (Variable).' }, 'Variables'));
    for (const v of P.vars) {
      const uses = varUses(v).length;
      vb.append(el('button', { class: 'vchip' + (selKey === 'v:' + v.id ? ' sel' : ''), 'data-v': v.id, title: `${v.type === 'bool' ? 'true/false' : 'number'}, starts at ${v.type === 'bool' ? (v.init ? 'true' : 'false') : v.init}, ${uses ? `used in ${uses} place${uses > 1 ? 's' : ''}` : 'not used yet'}. Click to edit.`, onclick: () => pick('v:' + v.id) },
        v.name, el('span', {}, v.type === 'bool' ? (v.init ? 'true' : 'false') : String(v.init))));
    }
    vb.append(el('button', { class: 'vchip add', onclick: addVariable, title: 'Add a number or a true/false flag' }, '+ Variable'));
  }
  function fitName() { const pn = $('#bpname'); pn.style.width = Math.min(360, Math.max(140, pn.value.length * 9 + 24)) + 'px'; }
  function inspVar(box, v) {
    setPopHead('Variable', v.name);
    box.append(field('Name', textIn(v.name, (val, h) => mut(() => v.name = val, { hist: h, insp: h }), { label: 'Variable name', clean: 'var', max: 30 })));
    box.append(field('Type', select([['int', 'number (int)'], ['bool', 'true/false (bool)']], v.type, val => mut(() => { v.type = val; v.init = 0; }, { insp: true }), { class: 'bsel' , 'aria-label': 'Type' })));
    box.append(field('Starts at', v.type === 'bool' ? select([[0, 'false'], [1, 'true']], v.init ? 1 : 0, val => mut(() => v.init = +val), { class: 'bsel narrow' , 'aria-label': 'Starts at' }) : numIn(v.init, (val, h) => mut(() => v.init = Math.round(val), { hist: h }), { w: 90, label: 'Starting value' })));
    const uses = varUses(v);
    box.append(H('Used in'));
    const ul = el('div', { class: 'blist' });
    for (const [key, m, it] of uses) {
      ul.append(el('div', { class: 'brow link', onclick: () => pick(key) }, el('span', { class: 'bpr' }, key[0] === 's' ? 'S' : '→'),
        el('span', { class: 'bfields' }, key[0] === 's' ? el('span', {}, 'state ', tokS(it.name), ' in ', tokM(m.name)) : el('span', {}, 'arrow ', tokS(G.stateById(m, it.from).name), ' → ', tokS(G.stateById(m, it.to).name), ' in ', tokM(m.name))), el('span')));
    }
    if (!uses.length) ul.append(el('div', { class: 'bmuted' }, 'Not used yet. Add it to a state with + Set variable or + Add to variable, or to an arrow with + Variable.'));
    box.append(ul);
    box.append(el('p', { class: 'bexplain' }, `In the code this is a global ${v.type === 'bool' ? 'bool' : 'int'} named ${v.name}. It is set to ${v.type === 'bool' ? (v.init ? 'true' : 'false') : v.init} once at power on and keeps its value until a state changes it.`));
    box.append(el('div', { class: 'bbar' }, twoClick('Delete variable', 'Click again to delete', () => { mut(() => P.vars = P.vars.filter(x => x !== v), { insp: true }); pick('p'); hooks.status(`Deleted variable ${v.name}. Anything that used it is listed as a problem above the diagram. Undo brings it back.`); })));
  }
  function renderKey() {
    const k = $('#bkey');
    const ic = (svgInner, w = 46) => { const s0 = sv('svg', { width: w, height: 22, viewBox: `0 0 ${w} 22`, class: 'bkeyic' }); s0.innerHTML = svgInner; return s0; };
    const row = (icon, text) => el('div', { class: 'bkeyrow' }, icon, el('span', {}, ...text));
    k.append(
      row(el('span', { class: 'tok st bkeytok' }, 'STATE'), [el('b', {}, 'Purple: '), 'a state name, everywhere it appears.']),
      row(el('span', { class: 'tok mc bkeytok' }, 'MACHINE'), [el('b', {}, 'Navy: '), 'a machine name. Names are typed in capitals so they match the code.']),
      row(ic('<circle cx="7" cy="11" r="5" class="initdot"/><path d="M13 11h28" class="initline"/><path d="M36 7l6 4-6 4z" class="bmk"/>'), [el('b', {}, 'Start: '), 'the state each machine is in when the Teensy powers on.']),
      row(ic('<rect x="2" y="2" width="42" height="18" rx="5" class="stbox"/><path d="M2 9V7a5 5 0 0 1 5-5h32a5 5 0 0 1 5 5v2z" class="sthead"/>'), [el('b', {}, 'State: '), 'one step of the task. Click it to edit. ', el('b', { class: 'kon' }, 'Bold'), ' outputs are on. ', el('i', { class: 'koff' }, 'Gray'), ' outputs are off.']),
      row(ic('<path d="M3 11h36" class="trline"/><path d="M36 7l7 4-7 4z" class="bmk"/>'), [el('b', {}, 'Arrow: '), 'moves to the next state the moment its condition is true. Drag from a state\'s ', el('b', {}, '+'), ' to draw one.']),
      row(ic('<rect x="2" y="3" width="42" height="16" rx="8" class="trlbl always"/>'), [el('b', {}, 'Dashed label: '), 'no condition. The arrow is taken on the next loop().']),
      row(ic('<rect x="2" y="3" width="42" height="16" rx="8" class="trlbl"/><text x="23" y="15" class="trtxt"><tspan class="trord">1st</tspan></text>'), [el('b', {}, '1st, 2nd: '), 'the order in which the arrows from one state are checked. The first true condition takes priority.']),
      row(ic('<rect x="2" y="2" width="42" height="18" rx="5" class="stbox anybox"/>'), [el('b', {}, 'ANY_STATE: '), 'a dashed box. Its arrows are checked first, from every state. Add one from a machine\'s editor.']),
      row(ic('<rect x="2" y="2" width="42" height="18" rx="5" class="stbox" style="fill:#fff8e0;stroke:#b88600;stroke-width:2"/><path d="M2 9V7a5 5 0 0 1 5-5h32a5 5 0 0 1 5 5v2z" style="fill:#EAAA00"/>'), [el('b', {}, 'Gold: '), 'the current state during a simulation.']),
    );
    k.append(el('p', { class: 'bsidetxt' }, el('b', {}, 'How it runs: '), 'every pass through loop() reads the inputs once, then each machine checks only the arrows leaving its current state. Entering a state restarts its timer and runs its one-time actions. Every pass then sets each machine\'s outputs for its current state.'));
  }

  function inspMachine(box, m) {
    const i = P.machines.indexOf(m);
    setPopHead('Machine', tokM(m.name), ` · ${i + 1} of ${P.machines.length}`);
    box.append(field('Name', textIn(m.name, (v, h) => mut(() => m.name = v, { hist: h, insp: h }), { label: 'Machine name', clean: true, cls: 'mcin', max: 32 })));
    box.append(field('Start state', select(m.states.map(s => [s.id, s.name]), m.init || '', v => mut(() => m.init = v), { class: 'bsel selst' , 'aria-label': 'Start state' })));
    const outs = G.ownedOutputs(m);
    box.append(el('p', { class: 'bexplain' }, 'A machine controls one task. ', tokM(m.name), ` has ${m.states.length} state${m.states.length === 1 ? '' : 's'} and ${m.trans.length} arrow${m.trans.length === 1 ? '' : 's'}. ${outs.length ? `It controls ${outs.map(o => G.OUT_LABEL[o]).join(', ')}, and no other machine may use ${outs.length > 1 ? 'them' : 'it'}.` : 'It does not control any outputs yet.'} All machines run in parallel. Each pass of loop() updates them in this order.`));
    box.append(el('div', { class: 'bbar' },
      btn('+ State', () => addState(m)),
      btn(m.any ? 'Edit ANY_STATE' : '+ ANY_STATE', () => addAny(m), '', 'Arrows from ANY_STATE are checked first, whatever state the machine is in'),
      btn('Duplicate', () => duplicateMachine(m), '', 'Copy this machine, for example to make DO2 from DO1'),
      btn('Move up', () => { if (i > 0) mut(() => { P.machines.splice(i, 1); P.machines.splice(i - 1, 0, m); }, { insp: true }); }),
      btn('Move down', () => { if (i < P.machines.length - 1) mut(() => { P.machines.splice(i, 1); P.machines.splice(i + 1, 0, m); }, { insp: true }); }),
      twoClick('Delete machine', 'Click again to delete', () => { mut(() => P.machines.splice(i, 1)); pick('p'); hooks.status(`Deleted machine "${m.name}". Undo brings it back.`); })));
  }
  function inspState(box, m, s) {
    setPopHead('State', tokS(s.name), ' in machine ', tokM(m.name));
    box.append(field('Name', textIn(s.name, (v, h) => mut(() => s.name = v, { hist: h, insp: h }), { label: 'State name', clean: true, cls: 'stin', max: 32 })));
    const isStart = m.init === s.id;
    box.append(el('label', { class: 'bcheck' }, el('input', { type: 'checkbox', checked: isStart, disabled: isStart, onchange: e => { if (e.target.checked) mut(() => m.init = s.id, { insp: true }); } }),
      el('span', {}, ...(isStart ? ['Start state. When the Teensy powers on, machine ', tokM(m.name), ' begins in ', tokS(s.name), '.'] : ['Make ', tokS(s.name), ' the start state of machine ', tokM(m.name), '.']))));
    box.append(H('In this state', 'outputs stay on while here; print, set and change run once on entry'));
    const al = el('div', { class: 'blist' });
    s.actions.forEach((a, i) => al.append(actRow(m, s, a, i)));
    if (!s.actions.length) al.append(el('div', { class: 'bmuted' }, G.ownedOutputs(m).length ? `Nothing added, so everything ${m.name} controls is off here.` : 'Nothing added yet.'));
    box.append(al, chips('Add', AKINDS, k => mut(() => s.actions.push(defaultAct(k, m, s)), { insp: true })));
    const outs = m.trans.filter(t => t.from === s.id);
    box.append(H('Arrows out', outs.length > 1 ? 'checked in this order, the first true condition takes priority' : ''));
    const tl = el('div', { class: 'blist' });
    outs.forEach((t, k) => {
      const to = G.stateById(m, t.to);
      tl.append(el('div', { class: 'brow link', title: 'Edit this arrow', onclick: e => { if (!e.target.closest('button')) pick('t:' + t.id); } },
        el('span', { class: 'bpr' }, outs.length > 1 ? ORD(k + 1) : '→'), el('span', { class: 'bfields' }, el('span', {}, 'to ', tokS(to ? to.name : '?'), ' when ', ...rich(G.descTrans(P, t)))),
        outs.length > 1 ? el('span', { class: 'bord' },
          el('button', { class: 'bdel', title: 'Check earlier', disabled: k === 0, onclick: () => mut(() => moveTrans(m, t, -1), { insp: true }) }, '↑'),
          el('button', { class: 'bdel', title: 'Check later', disabled: k === outs.length - 1, onclick: () => mut(() => moveTrans(m, t, 1), { insp: true }) }, '↓')) : el('span')));
    });
    if (!outs.length) tl.append(el('div', { class: 'bmuted' }, 'None yet, so the machine stays here. Drag from the + on the right edge of the state, or pick a target below.'));
    box.append(tl, el('div', { class: 'bbar' }, select([['', '+ Arrow to…'], ...m.states.map(x => [x.id, x === s ? x.name + ' (itself: restarts the timer)' : x.name])], '', v => { if (!v) return; let t; mut(() => { t = G.newTrans(s.id, v, []); m.trans.push(t); }); pick('t:' + t.id); }, { class: 'bsel', 'aria-label': 'Add an arrow to' })));
    const ta = el('textarea', { class: 'bnote', rows: 2, placeholder: 'Note: why this state exists. Becomes a comment in the code.', maxlength: 300 });
    ta.value = s.note || '';
    ta.addEventListener('input', () => mut(() => s.note = ta.value, { hist: false })); ta.addEventListener('change', () => pushHist());
    box.append(ta);
    box.append(el('p', { class: 'bexplain' }, ...explainState(m, s)));
    box.append(el('div', { class: 'bbar' }, twoClick('Delete state', 'Click again to delete', delSel)));
  }
  function addAny(m) {
    if (!m.any) {
      const maxY = Math.max(0, ...m.states.map(s => s.y + 60));
      mut(() => { m.any = { id: '*', name: 'ANY_STATE', x: 40, y: maxY + 70, actions: [] }; });
      hooks.status('Added ANY_STATE. Drag from its + to the state the machine should jump to, then give the arrow a condition.', 'good');
    }
    pick('a:' + m.id);
  }
  function inspAny(box, m) {
    setPopHead('ANY_STATE', ' in machine ', tokM(m.name));
    const outs = m.trans.filter(t => t.from === '*');
    box.append(el('p', { class: 'bexplain' }, 'Arrows from ', tokS('ANY_STATE'), ' are checked first, on every loop(), whatever state machine ', tokM(m.name), ' is in. Use one for a transition that must be available from every state, such as returning to the start after the match. The arrow is skipped when the machine is already in its target state, so that state\'s timer does not keep restarting.'));
    box.append(H('Arrows out', outs.length > 1 ? 'checked in this order, the first true condition takes priority' : ''));
    const tl = el('div', { class: 'blist' });
    outs.forEach((t, k) => {
      const to = G.stateById(m, t.to);
      tl.append(el('div', { class: 'brow link', onclick: e => { if (!e.target.closest('button')) pick('t:' + t.id); } },
        el('span', { class: 'bpr' }, outs.length > 1 ? ORD(k + 1) : '→'), el('span', { class: 'bfields' }, el('span', {}, 'to ', tokS(to ? to.name : '?'), ' when ', ...rich(G.descTrans(P, t)))), el('span')));
    });
    if (!outs.length) tl.append(el('div', { class: 'bmuted' }, 'None yet. Drag from the + on its right edge to a state, or pick one below.'));
    box.append(tl, el('div', { class: 'bbar' }, select([['', '+ Arrow to…'], ...m.states.map(x => [x.id, x.name])], '', v => { if (!v) return; let t; mut(() => { t = G.newTrans('*', v, [{ k: 'track', is: 'open', ms: 1000 }]); m.trans.push(t); }); pick('t:' + t.id); }, { class: 'bsel selst', 'aria-label': 'Add an arrow to' })));
    box.append(el('div', { class: 'bbar' }, twoClick('Remove ANY_STATE', 'Click again to remove', delSel)));
  }
  function moveTrans(m, t, d) {
    const outs = m.trans.filter(x => x.from === t.from), k = outs.indexOf(t), o = outs[k + d]; if (!o) return;
    const a = m.trans.indexOf(t), b = m.trans.indexOf(o); m.trans[a] = o; m.trans[b] = t;
  }
  function explainState(m, s) {
    const lines = stateLines(P, m, s).filter(x => x[1] !== 'none').map(x => x[0]);
    const outs = m.trans.filter(t => t.from === s.id).length;
    return ['When machine ', tokM(m.name), ' enters state ', tokS(s.name), `, its timer restarts${lines.length ? ' and it sets: ' + lines.join(', ') : ''}. That happens once. Then every loop() checks ${outs ? `the ${outs} arrow${outs > 1 ? 's' : ''} out` : 'for arrows out, and there are none, so the machine stays here'}.`];
  }
  function inspTrans(box, m, t) {
    const a = G.stateById(m, t.from), b = G.stateById(m, t.to);
    setPopHead('Arrow', a ? tokS(a.name) : '?', ' → ', b ? tokS(b.name) : '?', ' in machine ', tokM(m.name));
    box.append(el('div', { class: 'bfields wide' },
      'From', select([...(m.any ? [['*', 'ANY_STATE']] : []), ...m.states.map(s => [s.id, s.name])], t.from, v => mut(() => t.from = v, { insp: true }), { class: 'bsel narrow selst', 'aria-label': 'From state' }),
      el('b', { class: 'barrow' }, '→'), 'to',
      select(m.states.map(s => [s.id, s.name]), t.to, v => mut(() => t.to = v, { insp: true }), { class: 'bsel narrow selst', 'aria-label': 'To state' })));
    box.append(H('Move when', t.conds.length ? '' : 'no condition yet: the arrow is taken on the next loop()'));
    if (t.conds.length > 1) box.append(el('div', { class: 'bfields wide' }, select([['and', 'ALL of these are true (AND)'], ['or', 'ANY one of these is true (OR)']], t.join, v => mut(() => t.join = v, { insp: true }), { class: 'bsel' , 'aria-label': 'Combine conditions' })));
    const cl = el('div', { class: 'blist' });
    t.conds.forEach((c, i) => cl.append(condRow(m, t, c, i)));
    box.append(cl, chips('Add', CKINDS, k => mut(() => t.conds.push(defaultCond(k, m)), { insp: true }), k => k === 'machine' && P.machines.length < 2));
    const outs = m.trans.filter(x => x.from === t.from), k = outs.indexOf(t);
    if (outs.length > 1) box.append(el('div', { class: 'bfields wide' }, el('span', {}, `Checked ${ORD(k + 1)} of ${outs.length} arrows leaving `, tokS(a ? a.name : '?'), '.'),
      btn('Earlier', () => mut(() => moveTrans(m, t, -1), { insp: true })), btn('Later', () => mut(() => moveTrans(m, t, 1), { insp: true }))));
    box.append(el('p', { class: 'bexplain' }, ...(t.from === '*' ? ['Whatever state machine ', tokM(m.name), ' is in, every loop() first checks: '] : ['While machine ', tokM(m.name), ' is in state ', tokS(a ? a.name : '?'), ', every loop() checks: ']), ...rich(G.descTrans(P, t)), '. As soon as that is true, ', tokM(m.name), ' switches to ', tokS(b ? b.name : '?'), `${t.from === t.to ? ', which restarts its timer' : ''}.${t.conds.some(c => c.k === 'time') ? ' Time in this state counts from the moment the machine entered it.' : ''}`));
    box.append(el('div', { class: 'bbar' }, twoClick('Delete arrow', 'Click again to delete', delSel)));
  }

  // ------------------------------------------------------------------ code panel and problems
  function renderCode() {
    gen = G.generate(P);
    problems = G.validate(P);
    const html = hooks.highlight(gen.code).split('\n');
    const box = $('#bcode');
    let h = '';
    gen.code.split('\n').forEach((_, i) => { if (i < html.length - 1 || html[i]) h += `<div class="bl" data-l="${i + 1}"><span class="bn">${i + 1}</span><span class="bt">${html[i] || ' '}</span></div>`; });
    box.innerHTML = h;
    markCode(false);
    applyRunCode();
    renderProblems();
  }
  // ---- results of the latest simulation: current states, states never entered, lines that never ran
  let runMarks = null, hitKeys = new Set();
  function applyRun() {
    const r = runMarks;
    svg.classList.toggle('hasrun', !!r);
    if (r) markActive(svg, r.active, r.timeIn); else markActive(svg, {}, {});
    svg.querySelectorAll('g.st').forEach(g => {
      const never = !!r && !g.dataset.any && !r.visited.has(g.dataset.m + ':' + g.dataset.s);
      g.classList.toggle('unvisited', never);
      let tag = g.querySelector('.nevertag');
      if (never && !tag) { const b = g.querySelector('.stbox'); tag = sv('text', { class: 'nevertag', x: +b.getAttribute('x') + +b.getAttribute('width') - 8, y: +b.getAttribute('y') + +b.getAttribute('height') + 13 }, 'never entered'); g.append(tag); }
      if (!never && tag) tag.remove();
    });
    svg.querySelectorAll('g.st, g.trl, g.tr').forEach(g => g.classList.toggle('hit', hitKeys.has(g.dataset.any ? 'a:' + g.dataset.any : g.dataset.t ? 't:' + g.dataset.t : 's:' + g.dataset.s)));
    labelItems();
  }
  function applyRunCode() {
    const r = runMarks, box = $('#bcode'); if (!box) return;
    box.querySelectorAll('.bl').forEach(d => { const l = +d.dataset.l; d.classList.toggle('never', !!(r && r.stmts && r.stmts.has(l) && !r.ran.has(l))); });
  }
  function markRun(r) {
    const same = !!r === !!runMarks && (!r || (r.visited.size === runMarks.visited.size && r.ran.size === runMarks.ran.size));
    runMarks = r;
    if (!r) hitKeys = new Set();
    applyRun(); if (!same) applyRunCode();
  }
  // Findings and timeline clicks name code lines: flash the states and arrows that wrote them.
  function showLines(lines) {
    if (!gen) renderCode();
    const keys = new Set();
    for (const l of lines) { const o = gen.owners[l - 1]; if (o && /^[sta]:/.test(o)) keys.add(o); }
    hitKeys = keys;
    const box = $('#bcode');
    let first = 0;
    box.querySelectorAll('.bl').forEach(d => { const on = lines.includes(+d.dataset.l); d.classList.toggle('sel', on); if (on && !first) first = +d.dataset.l; });
    if (first) { const d = box.querySelector(`.bl[data-l="${first}"]`); box.scrollTop = Math.max(0, d.offsetTop - box.offsetTop - 60); }
    applyRun();
    const g = keys.size && svg.querySelector('g.hit');
    if (g) { const r = g.getBoundingClientRect(), c = canvas.getBoundingClientRect(); if (r.top < c.top || r.bottom > c.bottom) g.scrollIntoView({ block: 'nearest' }); }
    if (!keys.size && lines.length) hooks.status(`Line ${lines[0]} is setup or input code, not a state or arrow. It is highlighted in the generated code.`);
  }
  function ownedLines(key) {
    if (!gen) return [];
    if (key.startsWith('m:')) { const m = itemOf(key); const keys = new Set([key, ...m.states.map(s => 's:' + s.id), ...m.trans.map(t => 't:' + t.id)]); return gen.owners.map((o, i) => keys.has(o) ? i + 1 : 0).filter(Boolean); }
    return gen.map[key] || [];
  }
  function markCode(scroll) {
    const box = $('#bcode'); if (!box) return;
    const lines = new Set(ownedLines(selKey === 'p' ? '' : selKey));
    let first = 0;
    box.querySelectorAll('.bl').forEach(d => { const on = lines.has(+d.dataset.l); d.classList.toggle('sel', on); if (on && !first) first = +d.dataset.l; });
    if (scroll && first) { const d = box.querySelector(`.bl[data-l="${first}"]`); const top = d.offsetTop - box.offsetTop; if (top < box.scrollTop + 10 || top > box.scrollTop + box.clientHeight - 60) box.scrollTop = Math.max(0, top - 40); }
  }
  function renderProblems() {
    const box = $('#bprobs');
    const errs = problems.filter(x => x.sev === 'error'), warns = problems.filter(x => x.sev === 'warn'), infos = problems.filter(x => x.sev === 'info');
    box.textContent = '';
    if (!problems.length) return;
    for (const x of [...errs, ...warns, ...infos]) box.append(el('div', { class: 'bprob ' + x.sev, onclick: () => pick(x.ref) }, el('span', { class: 'sev ' + (x.sev === 'error' ? 'error' : x.sev === 'warn' ? 'warn' : 'info') }, x.sev === 'error' ? 'Fix' : x.sev === 'warn' ? 'Check' : 'Note'), el('span', {}, ...rich(x.msg))));
  }

  // ------------------------------------------------------------------ public
  function setProject(p, msg) {
    P = G.normalize(G.clone(p)); G.bumpSeq(P);
    if (!P.settings) P.settings = { compMode: true, debounce: 15, printStates: true };
    if (!P.vars) P.vars = [];
    if (!Array.isArray(P.script)) P.script = [];
    selKey = 'p'; hist = []; hpos = -1; pushHist(); save();
    refresh(true); renderSide(); clearTimeout(codeTimer); renderCode();
    hooks.onReplace && hooks.onReplace();
    canvas.scrollTop = 0; canvas.scrollLeft = 0;
    if (msg) hooks.status(msg, 'good');
  }
  // Keep a save this version cannot read, so nothing a team made is lost: it stays in browser
  // storage under its own name and can be downloaded from the menu.
  function keepUnreadable(key, data, btn, file) {
    try { hooks.store.set(key + '_unreadable', data); } catch (_) { }
    const b = $(btn); if (!b) return;
    b.style.display = '';
    b.addEventListener('click', () => {
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(hooks.store.get(key + '_unreadable', data), null, 1)], { type: 'application/json' }));
      a.download = file; document.body.appendChild(a); a.click(); a.remove();
    });
  }
  function mount(h) {
    hooks = h;
    svg = $('#bsvg'); canvas = $('#bcanvas'); pop = $('#bpop');
    renderKey();
    $('#bpopclose').addEventListener('click', () => { const k = navKey, back = pop.contains(document.activeElement); pick('p'); if (back) focusItem(k); });
    $('#baddv').addEventListener('click', addVariable);
    const pn = $('#bpname');
    pn.addEventListener('input', () => { fitName(); mut(() => P.name = pn.value, { hist: false }); });
    pn.addEventListener('change', () => { if (!pn.value.trim()) pn.value = 'My robot'; mut(() => P.name = pn.value); });
    window.addEventListener('resize', placePop); window.addEventListener('scroll', placePop, true);
    const saved = hooks.store.get('builder', null);
    P = saved ? G.load(saved) : null;
    if (saved && !P) {
      keepUnreadable('builder', saved, '#bunread', 'unreadable.diagram.json');
      setTimeout(() => hooks.status('The saved diagram could not be read by this version, so the starter example is open. Nothing was deleted: the ⋯ menu has Download unreadable diagram.', 'warn'), 0);
    } else if (hooks.store.get('builder_unreadable', null)) keepUnreadable('builder', hooks.store.get('builder_unreadable', null), '#bunread', 'unreadable.diagram.json');
    if (!P) P = G.clone(G.EXAMPLES[0]);
    G.normalize(P); G.bumpSeq(P);
    pushHist();
    svg.addEventListener('pointerdown', onDown);
    svg.addEventListener('pointermove', onMove);
    svg.addEventListener('pointerup', onUp);
    svg.addEventListener('pointercancel', () => { drag = null; drawCanvas(); });
    canvas.addEventListener('keydown', e => {
      if ((e.key === 'Delete' || e.key === 'Backspace') && /^[sta]:/.test(selKey)) { e.preventDefault(); delSel(); }
      if (e.key === 'Escape') pick('p');
    });
    pop.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); const k = navKey; pick('p'); focusItem(k); } });
    svg.addEventListener('keydown', onDiagramKey);
    // a Tab that commits a text field rebuilds the editor: remember the direction so focus still moves on
    pop.addEventListener('keydown', e => { if (e.key === 'Tab') { pendingTab = e.shiftKey ? -1 : 1; setTimeout(() => { pendingTab = 0; }, 0); } }, true);
    pop.addEventListener('focusin', e => { lastPopFocus = e.target; });
    svg.addEventListener('focusin', e => { const g = e.target.closest && e.target.closest('[data-nav]'); if (g && g.dataset.nav !== navKey) { navKey = g.dataset.nav; svg.querySelectorAll('[data-nav]').forEach(x => x.setAttribute('tabindex', x === g ? '0' : '-1')); } });
    document.addEventListener('keydown', e => {
      if (!document.body.classList.contains('page-builder')) return;
      if (e.key === 'Escape' && pop.classList.contains('show')) { pick('p'); return; }
      if (e.target.closest('input, textarea, select')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(e.shiftKey ? 1 : -1); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); undo(1); }
    });
    $('#bcode').addEventListener('click', e => {
      const d = e.target.closest('.bl'); if (!d || !gen) return;
      const o = gen.owners[+d.dataset.l - 1];
      if (o && /^[mstv]:/.test(o)) pick(o); else pick('p');
    });
    $('#baddm').addEventListener('click', addMachine);
    $('#badds').addEventListener('click', () => addState(machineOf(selKey) || P.machines[0]));
    $('#bundo').addEventListener('click', () => undo(-1));
    $('#bredo').addEventListener('click', () => undo(1));
    const exs = $('#bexamples');
    G.EXAMPLES.forEach((x, i) => exs.append(el('option', { value: i }, x.name)));
    exs.addEventListener('change', () => {
      const x = G.EXAMPLES[+exs.value]; exs.value = ''; if (!x) return;
      const prev = G.clone(P);
      setProject(x, `Loaded "${x.name}". ${x.desc} Undo is not available across a load, so the previous diagram is kept: use Restore previous diagram to bring it back.`);
      app.prev = prev; $('#brestore').style.display = '';
    });
    $('#brestore').addEventListener('click', () => { if (!app.prev) return; setProject(app.prev, 'Previous diagram restored.'); app.prev = null; $('#brestore').style.display = 'none'; });
    const nb = $('#bnew');
    nb.addEventListener('click', () => {
      if (!nb.dataset.arm) { nb.dataset.arm = 1; nb.textContent = 'Click again to clear'; nb.classList.add('danger'); setTimeout(() => { delete nb.dataset.arm; nb.textContent = 'New'; nb.classList.remove('danger'); }, 3000); return; }
      delete nb.dataset.arm; nb.textContent = 'New'; nb.classList.remove('danger');
      app.prev = G.clone(P); $('#brestore').style.display = '';
      setProject(G.newProject('My robot'), 'New diagram with one machine. Rename it, then add states.');
    });
    $('#bopen').addEventListener('change', e => {
      const f = e.target.files[0]; if (!f) return;
      const r = new FileReader();
      r.onload = () => { if (!openText(r.result, f.name)) hooks.status(`${f.name} has no State Builder diagram in it. Open a .json diagram file, or a sketch copied from the Builder.`, 'warn'); };
      r.readAsText(f); e.target.value = '';
    });
    // paste a diagram file's text or a Builder sketch anywhere outside a text field
    document.addEventListener('paste', e => {
      if (!document.body.classList.contains('page-builder') || e.target.closest('input, textarea, select')) return;
      const text = e.clipboardData && e.clipboardData.getData('text'); if (!text) return;
      if (openText(text, 'the pasted text')) e.preventDefault();
    });
    $('#bsave').addEventListener('click', saveDiagram);
    (async () => {
      try { if (window.claude && window.claude.use) downloads = await window.claude.use('downloads'); } catch (_) { downloads = null; }
      $('#bsave').title = 'Save the diagram as a .json file to send or reopen later';
    })();
    $('#bcopy').addEventListener('click', async () => {
      if (!gen) renderCode();
      const full = G.withDiagram(gen.code, P);
      let ok = false; try { await navigator.clipboard.writeText(full); ok = true; } catch (_) { }
      flashCopied($('#bcopy'), ok);
      hooks.status(ok ? 'Code copied. Paste it into the Arduino IDE. The comment block at the end stores the diagram, so pasting the sketch back here reopens it.' : 'Copy was blocked by the browser. Select the code panel text instead.', ok ? 'good' : 'warn');
    });
    new ResizeObserver(() => drawCanvas()).observe(canvas);
    refresh(true); clearTimeout(codeTimer); renderCode(); updUndo();
  }
  // brief "Copied" label on a copy button; the width is held so the toolbar does not shift
  function flashCopied(btn, ok) {
    if (!btn._label) btn._label = btn.innerHTML;
    clearTimeout(btn._flash);
    btn.style.minWidth = btn.offsetWidth + 'px';
    const check = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg>';
    btn.innerHTML = (btn.querySelector('svg') ? check : '') + (ok ? 'Copied' : 'Copy blocked');
    btn.classList.add('copied');
    btn._flash = setTimeout(() => { btn.innerHTML = btn._label; btn.style.minWidth = ''; btn.classList.remove('copied'); }, 1600);
  }
  const app = { prev: null };
  let downloads = null;
  // Diagram file: plain JSON with a format tag. The generated code rides along for reference only.
  function diagramFile() {
    const g = G.generate(P);
    return JSON.stringify({ format: 'me2110-state-builder', version: 1, saved: new Date().toISOString(), project: G.clone(P), code: g.code }, null, 2);
  }
  function openText(text, from) {
    // a timeline (its .json file or a Timeline sketch) opens in Timeline mode instead
    if (hooks.openTimeline && hooks.openTimeline(text, from)) return true;
    let p = null;
    const t = String(text).trim();
    if (t.startsWith('{')) { try { const j = JSON.parse(t); const q = j && j.format === 'me2110-state-builder' ? j.project : j; if (q && Array.isArray(q.machines)) { p = G.load(q); if (!p) { hooks.status(`The diagram from ${from} is damaged and could not be opened. The open diagram was not changed.`, 'bad'); return true; } } } catch (_) { } }
    if (!p) p = G.readDiagram(text);
    if (!p) return false;
    app.prev = G.clone(P); $('#brestore').style.display = '';
    setProject(p, `Opened "${p.name || 'diagram'}" from ${from}. Restore previous diagram brings back the one that was open.`);
    return true;
  }
  async function saveDiagram() {
    const text = diagramFile(), name = (P.name || 'diagram').replace(/[^A-Za-z0-9 _-]+/g, '').trim().replace(/\s+/g, '_') || 'diagram';
    if (downloads) {
      try { await downloads.save({ filename: name + '.json', data: text }); hooks.status(`Saved ${name}.json. Send that file to a teammate; they open it with Open file in the State Builder.`, 'good'); return; }
      catch (err) { if (err && err.code === 'declined') { hooks.status('Save cancelled.'); return; } }
    }
    // a plain file download, for browsers and hosts without the save dialog above
    try {
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      a.download = name + '.json'; document.body.appendChild(a); a.click(); a.remove();
      hooks.status(`Saved ${name}.json to the Downloads folder. Send that file to a teammate; they open it with Open file in the State Builder.`, 'good'); return;
    } catch (_) { }
    let ok = false; try { await navigator.clipboard.writeText(text); ok = true; } catch (_) { }
    hooks.status(ok ? 'Diagram copied as text. Paste it into a message or a .json file. Pasting it back into the State Builder (Ctrl+V outside a text box) reopens it.' : 'The browser blocked the save and the copy.', ok ? 'good' : 'warn');
  }
  B.mount = mount;
  B.open = (p, msg) => { app.prev = G.clone(P); $('#brestore').style.display = ''; setProject(p, msg); };
  B.project = () => P;
  // change the open diagram from outside (the tour's "Do it for me"): one undo step
  B.mutate = fn => mut(() => fn(P), { insp: true });
  B.setProject = setProject;
  B.generated = () => { if (!gen) gen = G.generate(P); return gen; };
  B.fresh = () => { gen = G.generate(P); problems = G.validate(P); return gen; };
  B.problems = () => problems;
  B.select = key => pick(key);
  B.selected = () => (pop && pop.classList.contains('show') ? selKey : null);
  B.show = () => { drawCanvas(); renderCode(); };
  B.markRun = markRun;
  B.showLines = showLines;
  B.scriptRef = () => { if (!Array.isArray(P.script)) P.script = []; return P.script; };
  B.saveScript = () => save();
  window.SandboxBuilder = B;
})();
