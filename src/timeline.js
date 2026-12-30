// ME2110 State Builder: Timeline mode editor.
// A 40 s match laid out like a video editor: rows of blocks, each block one output, on at its
// start and off at its end. A side panel edits the selected block. The code comes from the
// State Builder generator (see timelinegen.js), so the same timeline also opens as a diagram.
'use strict';
(function () {
  const G = window.SandboxBuilderGen, TG = window.SandboxTimelineGen;
  const T = window.SandboxTimeline = {};
  const $ = s => document.querySelector(s);
  const MATCH = TG.MATCH_S, SNAP = 0.1;
  const OUT_OPTS = TG.OUTS.map(o => [o, TG.OUT_LABEL[o]]);
  const SENS_OPTS = Object.entries(G.SENS).map(([k, s]) => [k, s.label]);

  let hooks = null, tl = null, sel = null, gen = null, problems = [], runInfo = null, prev = null;
  const hist = [], redo = [];

  // ------------------------------------------------------------------ small DOM helpers
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'style') e.style.cssText = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'value') e.value = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(3)) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
    return e;
  }
  function select(options, value, onchange, attrs) {
    const s = el('select', { class: 'bsel', ...attrs });
    for (const o of options) s.append(el('option', { value: o[0] }, o[1]));
    s.value = String(value);
    s.addEventListener('change', () => onchange(s.value));
    return s;
  }
  function numIn(value, onchange, a = {}) {
    const i = el('input', { type: 'number', value, step: a.step || 1, min: a.min, max: a.max, class: 'bnum', style: a.w ? `width:${a.w}px` : null, 'aria-label': a.label });
    i.addEventListener('input', () => { if (i.value !== '' && !isNaN(+i.value)) onchange(+i.value, false); });
    i.addEventListener('change', () => { if (i.value === '' || isNaN(+i.value)) i.value = value; onchange(+i.value, true); });
    return i;
  }
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const snap = (x, step = SNAP) => Math.round(x / step) * step;
  const clampT = x => Math.max(0, Math.min(MATCH, TG.r2(x)));

  // ------------------------------------------------------------------ model, history, storage
  function save() { hooks.store.set('timeline', tl); }
  function snapshot() { hist.push(JSON.stringify(tl)); if (hist.length > 100) hist.shift(); redo.length = 0; updUndo(); }
  // mut: change the model. hist false while a drag or a number box is still moving.
  function mut(fn, opt = {}) {
    if (opt.hist !== false) snapshot();
    fn(tl);
    TG.normalize(tl);
    changed(opt);
  }
  function changed(opt = {}) {
    gen = null; save();
    if (opt.insp) renderInspector(); else syncInspectorHead();
    renderAll();
    hooks.onChange();
  }
  function undo(back) {
    const from = back ? hist : redo, to = back ? redo : hist;
    if (!from.length) return;
    to.push(JSON.stringify(tl)); tl = JSON.parse(from.pop()); TG.bump(tl);
    if (sel && !itemOf(sel)) sel = null;
    changed({ insp: true }); updUndo();
  }
  function updUndo() { const u = $('#tundo'), r = $('#tredo'); if (u) u.disabled = !hist.length; if (r) r.disabled = !redo.length; }
  function setTimeline(t, msg) {
    tl = TG.normalize(t); TG.bump(tl); sel = null; hist.length = 0; redo.length = 0; updUndo();
    $('#tname').value = tl.name || '';
    changed({ insp: true }); hooks.onReplace();
    if (msg) hooks.status(msg, 'good');
  }
  const itemOf = key => { if (!key) return null; const [k, id] = key.split(':'); return k === 'b' ? tl.blocks.find(b => b.id === id) : k === 'v' ? tl.pre.find(v => v.id === id) : null; };

  // ------------------------------------------------------------------ generated code and problems
  function generated() { if (!gen) gen = G.generate(TG.toProject(tl)); return gen; }
  function fresh() {
    gen = G.generate(TG.toProject(tl));
    const own = TG.validate(tl);
    // the generator's own checks, pointed back at blocks: machine ids are block ids
    const seen = new Set(own.map(p => p.msg));
    const ext = G.validate(TG.toProject(tl)).filter(p => p.sev === 'error').map(p => {
      const id = String(p.ref || '').split(':')[1] || '', b = tl.blocks.find(x => id === x.id || id.startsWith(x.id + '_'));
      return { sev: p.sev, msg: G.plain(p.msg), ref: b ? 'b:' + b.id : 'p' };
    }).filter(p => !seen.has(p.msg));
    problems = [...own, ...ext];
    return gen;
  }

  // ------------------------------------------------------------------ rendering
  const area = () => $('#tlarea');
  function renderAll() { fresh(); renderProblems(); renderPre(); renderTracks(); renderCodeIfOpen(); }
  function renderCodeIfOpen() { if (hooks.codeChanged) hooks.codeChanged(); }
  function renderProblems() {
    const box = $('#tprobs'); box.textContent = '';
    const shown = problems.filter(p => p.sev !== 'info' || !tl.blocks.length);
    box.hidden = !shown.length;
    for (const p of shown) {
      const b = el('button', { class: 'tprob ' + p.sev, onclick: () => { if (p.ref && p.ref !== 'p') pick(p.ref, true); } },
        el('span', { class: 'sev ' + (p.sev === 'error' ? 'error' : p.sev === 'warn' ? 'warn' : 'info') }, p.sev === 'error' ? 'Error' : p.sev === 'warn' ? 'Check' : 'Note'), el('span', {}, p.msg));
      box.append(b);
    }
  }
  function renderPre() {
    const box = $('#tpre'); box.textContent = '';
    box.append(el('span', { class: 'tprel' }, 'Before the match'),
      el('span', { class: 'tprenote' }, 'All outputs stay off until the track closes at 0 s.'));
    for (const v of tl.pre) {
      const on = sel === 'v:' + v.id;
      box.append(el('button', { class: 'tvchip' + (on ? ' on' : ''), 'data-v': v.id, 'aria-pressed': on ? 'true' : 'false', title: 'Saved the moment the track closes', onclick: () => pick('v:' + v.id) },
        el('b', {}, v.name), ' = ', TG.PRE_LABEL[v.src] || v.src));
    }
    box.append(el('button', { class: 'tvchip add', id: 'taddpre', title: 'Save a switch or sensor reading when the track closes, for blocks to check', onclick: addPre }, '+ Saved reading'));
  }
  function tx(t) { return (t / MATCH * 100).toFixed(4) + '%'; }
  function renderTracks() {
    const a = area(); if (!a) return;
    const keep = document.activeElement && a.contains(document.activeElement) ? document.activeElement.dataset.b : null;
    a.textContent = '';
    // ruler
    const ruler = el('div', { class: 'truler', 'aria-hidden': 'true' });
    for (let s = 0; s <= MATCH; s++) ruler.append(el('i', { class: s % 5 === 0 ? 'maj' : '', style: `left:${tx(s)}` }, s % 5 === 0 ? el('span', {}, s + ' s') : null));
    a.append(el('div', { class: 'trow head' }, el('div', { class: 'trlbl' }, 'Match time'), el('div', { class: 'trlane' }, ruler)));
    const err = new Set(problems.filter(p => p.sev === 'error' && p.ref && p.ref[0] === 'b').map(p => p.ref.slice(2)));
    const warn = new Set(problems.filter(p => p.sev === 'warn' && p.ref && p.ref[0] === 'b').map(p => p.ref.slice(2)));
    for (let r = 0; r < tl.rows; r++) {
      const lane = el('div', { class: 'trlane', 'data-row': r });
      for (let s = 5; s < MATCH; s += 5) lane.append(el('i', { class: 'tgrid', style: `left:${tx(s)}` }));
      for (const b of tl.blocks.filter(x => x.row === r)) lane.append(blockEl(b, err.has(b.id), warn.has(b.id)));
      lane.addEventListener('dblclick', e => { if (e.target !== lane && !e.target.classList.contains('tgrid')) return; const t = timeAt(e.clientX); addBlock(r, snap(t - 1), snap(t + 1)); });
      const empty = !tl.blocks.some(x => x.row === r);
      a.append(el('div', { class: 'trow' }, el('div', { class: 'trlbl' },
        el('span', { class: 'trnum' }, `Row ${r + 1}`, empty && tl.rows > 1 ? el('button', { class: 'trdel', title: 'Remove this empty row', 'aria-label': `Remove row ${r + 1}`, onclick: () => mut(t => { t.rows--; t.rowNames.splice(r, 1); for (const b of t.blocks) if (b.row > r) b.row--; }) }, '×') : null),
        rowNameIn(r)), lane));
    }
    a.append(el('div', { class: 'trow foot' }, el('div', { class: 'trlbl' }, tl.rows < 12 ? el('button', { class: 'tbtn small', onclick: () => { mut(t => { t.rows++; }); const ins = area().querySelectorAll('.trname'); if (ins.length) ins[ins.length - 1].focus(); } }, '+ Row') : null), el('div', { class: 'trlane hint' }, 'Double-click an empty spot on a row to add a block there. Drag a block to move it, or drag its edges to change its start and end.')));
    // playhead while a simulation runs
    const ph = el('div', { class: 'tplay', id: 'tplay', 'aria-hidden': 'true' }, el('span', {}));
    a.append(ph);
    markRun(runInfo);
    if (keep) { const e = a.querySelector(`.tblk[data-b="${keep}"]`); if (e) e.focus(); }
  }
  // the row's subsystem name: asked for in an empty box until the student names it
  function rowNameIn(r) {
    const i = el('input', { type: 'text', class: 'trname' + (tl.rowNames[r] ? '' : ' ask'), value: tl.rowNames[r] || '', maxlength: 20, spellcheck: 'false',
      placeholder: 'Subsystem?', 'aria-label': `Row ${r + 1}: subsystem name`, title: 'Name the part of the robot this row drives, such as DRIVE, ARM or PUSHER' });
    i.addEventListener('input', () => { const c = G.cleanName(i.value); if (c !== i.value) { const p = i.selectionStart; i.value = c; i.setSelectionRange(p, p); } i.classList.toggle('ask', !i.value); });
    i.addEventListener('change', () => { const c = G.cleanName(i.value, true).slice(0, 20); i.value = c; mut(t => { t.rowNames[r] = c; }); });
    i.addEventListener('keydown', e => { if (e.key === 'Enter') i.blur(); });
    return i;
  }
  function condBadges(b) {
    const out = [];
    for (const [cls, word] of badgeWords(b)) out.push(el('span', { class: 'tbadge ' + cls, title: word }, word));
    return out;
  }
  // the badges on a block: its start condition (a saved-reading mode reads "if …") and its halt condition
  function badgeWords(b) {
    // short words first, so a narrow block still shows the switch or sensor
    const out = [];
    if (b.start.conds.length) out.push([b.start.conds.every(c => c.k === 'var') ? 'md' : 'st', 'if ' + TG.descList(tl, b.start)]);
    if (b.halt.conds.length) out.push(['ht', 'stop if ' + TG.descList(tl, b.halt)]);
    return out;
  }
  // The accessible name starts with the text the block shows, in the same order, then the details
  function blockLabel(b, stat) {
    const shown = [b.name, TG.outWord(b), ...badgeWords(b).map(w => w[1]), stat || ''].filter(Boolean).join(' ');
    const sub = TG.rowName(tl, b.row);
    let s = `${shown}. From ${TG.fmt(b.t0)} s to ${TG.fmt(b.t1)} s, row ${b.row + 1}${sub ? ', ' + sub : ''}.`;
    if (b.start.conds.length) s += ` Waits for ${TG.descList(tl, b.start)}.`;
    if (b.halt.conds.length) s += ` Halts when ${TG.descList(tl, b.halt)}.`;
    return s;
  }
  function blockEl(b, bad, chk) {
    const on = sel === 'b:' + b.id;
    const e = el('div', {
      class: `tblk o-${b.o}${on ? ' on' : ''}${bad ? ' bad' : chk ? ' chk' : ''}`, 'data-b': b.id, tabindex: '0', role: 'button',
      'aria-pressed': on ? 'true' : 'false', 'aria-label': blockLabel(b), title: blockLabel(b), 'aria-describedby': 'tkbhelp',
      style: `left:${tx(b.t0)};width:calc(${tx(Math.max(0.05, b.t1 - b.t0))} - 2px)`,
    },
    el('i', { class: 'tfill', 'aria-hidden': 'true' }),
    el('span', { class: 'th l', 'data-edge': 'l', 'aria-hidden': 'true' }),
    el('span', { class: 'tbody', 'aria-hidden': 'true' }, el('b', {}, b.name), ' ', el('span', { class: 'tsub' }, TG.outWord(b)), ' ', el('span', { class: 'tbadges' }, condBadges(b).map((x, i) => i ? [' ', x] : x))),
    ' ', el('span', { class: 'tstat', 'aria-hidden': 'true' }),
    el('span', { class: 'th r', 'data-edge': 'r', 'aria-hidden': 'true' }));
    e.addEventListener('pointerdown', ev => startDrag(ev, b, e));
    e.addEventListener('keydown', ev => blockKey(ev, b));
    e.addEventListener('click', () => { if (!e._dragged) pick('b:' + b.id); e._dragged = false; });
    return e;
  }
  function timeAt(clientX) {
    const lane = area().querySelector('.trlane[data-row]'); if (!lane) return 0;
    const r = lane.getBoundingClientRect();
    return Math.max(0, Math.min(MATCH, (clientX - r.left) / r.width * MATCH));
  }
  function rowAt(clientY) {
    const lanes = [...area().querySelectorAll('.trlane[data-row]')];
    for (const l of lanes) { const r = l.getBoundingClientRect(); if (clientY >= r.top && clientY < r.bottom) return +l.dataset.row; }
    if (!lanes.length) return 0;
    return clientY < lanes[0].getBoundingClientRect().top ? 0 : lanes.length - 1;
  }
  // Rows keep the timeline readable: a block that lands on another block in its row moves to the
  // nearest row with room, below first, adding a row when every row is taken.
  function settle(b) {
    const hits = r => tl.blocks.some(x => x !== b && x.row === r && x.t0 < b.t1 - 1e-9 && b.t0 < x.t1 - 1e-9);
    if (!hits(b.row)) return false;
    for (let d = 1; d < 12; d++) for (const r of [b.row + d, b.row - d]) if (r >= 0 && r < 12 && !hits(r)) { b.row = r; if (r >= tl.rows) tl.rows = r + 1; return true; }
    return false;
  }
  const settleSay = (b, moved) => { if (moved) hooks.status(`${b.name} moved to row ${b.row + 1}, where it does not cover another block.`); };
  // drag: move the block (time and row), or one edge (start or end)
  let drag = null;
  function startDrag(ev, b, node) {
    if (ev.button !== 0 || hooks.locked()) return;
    const edge = ev.target.dataset.edge || '';
    drag = { b, node, edge, x0: ev.clientX, y0: ev.clientY, t0: b.t0, t1: b.t1, row: b.row, moved: false, snap: JSON.stringify(tl) };
    ev.preventDefault();
    const move = e => {
      const d = drag; if (!d) return;
      const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
      if (!d.moved && Math.hypot(dx, dy) < 4) return;
      d.moved = true; node._dragged = true; document.body.classList.add('tdragging');
      const lw = area().querySelector('.trlane[data-row]').getBoundingClientRect().width, dt = dx / lw * MATCH;
      const len = d.t1 - d.t0;
      if (d.edge === 'l') b.t0 = clampT(Math.min(snap(d.t0 + dt), d.t1 - SNAP));
      else if (d.edge === 'r') b.t1 = clampT(Math.max(snap(d.t1 + dt), d.t0 + SNAP));
      else { const n0 = Math.max(0, Math.min(MATCH - len, snap(d.t0 + dt))); b.t0 = TG.r2(n0); b.t1 = TG.r2(n0 + len); b.row = rowAt(e.clientY); }
      // move the block's own element: rebuilding the rows mid-drag would drop the pointer capture
      gen = null;
      node.style.left = tx(b.t0); node.style.width = `calc(${tx(Math.max(0.05, b.t1 - b.t0))} - 2px)`;
      const lane = area().querySelector(`.trlane[data-row="${b.row}"]`); if (lane && node.parentNode !== lane) lane.appendChild(node);
      syncInspectorTimes();
      hooks.status(`${b.name}: ${TG.fmt(b.t0)} s to ${TG.fmt(b.t1)} s, row ${b.row + 1}`);
    };
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      document.body.classList.remove('tdragging');
      const d = drag; drag = null;
      if (d && d.moved) { const mv = settle(b); hist.push(d.snap); redo.length = 0; updUndo(); changed(); settleSay(b, mv); pick('b:' + b.id, false, true); setTimeout(() => { node._dragged = false; }, 0); }
    };
    // listen on the window: the block's element moves between rows during the drag
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  }
  function blockKey(ev, b) {
    const k = ev.key, big = ev.shiftKey ? 1 : SNAP;
    if (k === 'Enter' || k === ' ') { ev.preventDefault(); pick('b:' + b.id, false); const f = $('#tinsp input, #tinsp select'); if (f) f.focus(); return; }
    if (k === 'Delete' || k === 'Backspace') { ev.preventDefault(); delBlock(b); return; }
    if (hooks.locked()) return;
    const len = b.t1 - b.t0;
    if (k === 'ArrowLeft' || k === 'ArrowRight') {
      ev.preventDefault();
      const d = k === 'ArrowLeft' ? -big : big;
      let mv = false;
      if (ev.altKey) mut(() => { b.t1 = clampT(Math.max(b.t0 + SNAP, b.t1 + d)); mv = settle(b); });
      else mut(() => { const n0 = Math.max(0, Math.min(MATCH - len, b.t0 + d)); b.t0 = TG.r2(n0); b.t1 = TG.r2(n0 + len); mv = settle(b); });
      sel = 'b:' + b.id; renderTracks(); syncInspectorTimes();
      hooks.status(`${b.name}: ${TG.fmt(b.t0)} s to ${TG.fmt(b.t1)} s`); settleSay(b, mv);
    } else if (k === 'ArrowUp' || k === 'ArrowDown') {
      ev.preventDefault();
      const r = b.row + (k === 'ArrowUp' ? -1 : 1);
      if (r < 0) return;
      let mv = false;
      mut(() => { b.row = r; if (r >= tl.rows) tl.rows = r + 1; mv = settle(b); });
      sel = 'b:' + b.id; renderTracks(); syncInspectorTimes();
      hooks.status(mv ? `${b.name}: row ${r + 1} has no room there, so it went to row ${b.row + 1}.` : `${b.name}: row ${b.row + 1}`);
    }
  }

  // ------------------------------------------------------------------ selection and the side panel
  function pick(key, scroll, quiet) {
    sel = key;
    renderPre(); renderTracks(); renderInspector();
    if (scroll) { const e = key && key[0] === 'b' ? area().querySelector(`.tblk[data-b="${key.slice(2)}"]`) : null; if (e) { e.scrollIntoView({ block: 'nearest' }); e.focus(); } }
    if (!quiet && hooks.picked) hooks.picked(key);
  }
  function syncInspectorHead() {
    const it = itemOf(sel), h = $('#tinsp .tihead b');
    if (it && h) h.textContent = it.name;
  }
  function syncInspectorTimes() {
    const b = itemOf(sel); if (!b || !sel.startsWith('b:')) return;
    const a = $('#tinsp [aria-label="Start time"]'), z = $('#tinsp [aria-label="End time"]'), r = $('#tinsp [aria-label="Row"]');
    if (a && document.activeElement !== a) a.value = b.t0;
    if (z && document.activeElement !== z) z.value = b.t1;
    if (r && document.activeElement !== r) r.value = b.row + 1;
  }
  function renderInspector() {
    const box = $('#tinsp'); if (!box) return;
    box.textContent = '';
    const it = itemOf(sel);
    if (!it) { sel = null; box.append(...emptyPanel()); return; }
    if (sel[0] === 'b') inspBlock(box, it); else inspPre(box, it);
  }
  function emptyPanel() {
    return [el('div', { class: 'tihead' }, el('b', {}, 'Timeline')),
      el('p', {}, 'Each block runs one output during the match: on at its start, off at its end. Rows only keep the timeline readable. Any block can sit on any row.'),
      el('p', {}, 'Select a block to edit it. A block can also ', el('b', {}, 'wait'), ' for a switch or sensor before it starts, and ', el('b', {}, 'halt'), ' for the rest of the match when a switch or sensor condition becomes true.'),
      el('div', { class: 'tibar' }, el('button', { class: 'btn small primary', onclick: () => addBlock() }, '+ Block'))];
  }
  const field = (label, ...kids) => el('label', { class: 'tfield' }, el('span', {}, label), ...kids);
  function inspBlock(box, b) {
    const upd = (fn, opt) => mut(fn, opt);
    const nameIn = el('input', { type: 'text', class: 'btext', value: b.name, maxlength: 32, 'aria-label': 'Block name', spellcheck: 'false' });
    nameIn.addEventListener('input', () => { const c = G.cleanName(nameIn.value); if (c !== nameIn.value) { const p = nameIn.selectionStart; nameIn.value = c; nameIn.setSelectionRange(p, p); } });
    nameIn.addEventListener('change', () => { const c = G.cleanName(nameIn.value, true); if (!c) { nameIn.value = b.name; return; } nameIn.value = c; upd(() => { b.name = c; }); });
    box.append(el('div', { class: 'tihead' }, el('b', {}, b.name), el('span', {}, 'Block')),
      field('Name', nameIn),
      field('Output', select(OUT_OPTS, b.o, v => upd(() => { const auto = b.name === TG.defaultName({ blocks: tl.blocks.filter(x => x !== b) }, b.o, b.dir); b.o = v; if (auto) b.name = TG.defaultName({ blocks: tl.blocks.filter(x => x !== b) }, b.o, b.dir); }, { insp: true }), { 'aria-label': 'Output' })));
    if (b.o[0] === 'M') box.append(el('div', { class: 'tfrow' },
      field('Direction', select([['fwd', 'forward'], ['rev', 'reverse']], b.dir, v => upd(() => b.dir = v), { 'aria-label': 'Direction' })),
      field('Speed', numIn(b.spd, (v, h) => upd(() => b.spd = Math.max(0, Math.min(255, Math.round(v))), { hist: h }), { min: 0, max: 255, w: 76, label: 'Speed 0 to 255' }), el('span', { class: 'bunit' }, '0 to 255'))));
    else box.append(el('p', { class: 'tnote' }, `${TG.OUT_LABEL[b.o]} is on while the block runs.`));
    const tIn = (key, label) => numIn(b[key], (v, h) => { let mv = false; upd(() => { b[key] = clampT(v); if (h) mv = settle(b); }, { hist: h }); if (mv) { syncInspectorTimes(); settleSay(b, mv); } }, { min: 0, max: MATCH, step: 0.1, w: 76, label });
    box.append(el('div', { class: 'tfrow' },
      field('Start', tIn('t0', 'Start time'), el('span', { class: 'bunit' }, 's')),
      field('End', tIn('t1', 'End time'), el('span', { class: 'bunit' }, 's')),
      field('Row', numIn(b.row + 1, (v, h) => { let mv = false; upd(() => { b.row = Math.max(0, Math.min(11, Math.round(v) - 1)); if (b.row >= tl.rows) tl.rows = b.row + 1; if (h) mv = settle(b); }, { hist: h }); if (mv) { syncInspectorTimes(); settleSay(b, mv); } }, { min: 1, max: 12, w: 56, label: 'Row' }))));
    box.append(condSection(b, 'start', 'Wait before starting', b.start.conds.length
      ? `Starts at ${TG.fmt(b.t0)} s once ${b.start.join === 'or' && b.start.conds.length > 1 ? 'any' : 'all'} of these are true. If they are still not true at ${TG.fmt(b.t1)} s, the block is skipped.`
      : `Starts at ${TG.fmt(b.t0)} s. Add a condition to make it wait for a switch or sensor as well.`));
    box.append(condSection(b, 'halt', 'Halt for good', b.halt.conds.length
      ? `Stops as soon as ${b.halt.join === 'and' && b.halt.conds.length > 1 ? 'all' : 'any'} of these are true, and stays off for the rest of the match. Otherwise it stops at ${TG.fmt(b.t1)} s.`
      : `Stops at ${TG.fmt(b.t1)} s. Add a condition to stop it early, for example at a limit switch.`));
    box.append(el('div', { class: 'tibar' },
      el('button', { class: 'btn small', onclick: () => dupBlock(b) }, 'Duplicate'),
      el('button', { class: 'btn small', onclick: () => hooks.openInBuilder(b.id), title: 'Open the whole timeline as a State Builder diagram, with this block\'s machine selected' }, 'See as a state machine'),
      el('span', { class: 'grow' }),
      el('button', { class: 'btn small danger', onclick: () => delBlock(b) }, 'Delete')));
  }
  function condSection(b, part, title, note) {
    const P = b[part];
    const sec = el('section', { class: 'tcond ' + part, 'aria-label': title });
    sec.append(el('h3', {}, title), el('p', { class: 'tnote' }, note));
    P.conds.forEach((c, i) => sec.append(condRow(b, P, c, i)));
    if (P.conds.length > 1) sec.append(field('Combine', select([['and', 'all of these'], ['or', 'any of these']], P.join, v => mut(() => P.join = v, { insp: true }), { 'aria-label': title + ': all or any' })));
    const add = kind => mut(() => P.conds.push(defaultCond(kind, part)), { insp: true });
    const chips = el('div', { class: 'bchips' }, el('button', { class: 'bchip', onclick: () => add('button') }, '+ Switch'), el('button', { class: 'bchip', onclick: () => add('sensor') }, '+ Sensor'),
      tl.pre.length ? el('button', { class: 'bchip', onclick: () => add('var') }, '+ Saved reading') : null);
    sec.append(chips);
    return sec;
  }
  function defaultCond(kind, part) {
    if (kind === 'button') return { k: 'button', n: 4, is: 'closed' };
    if (kind === 'sensor') return { k: 'sensor', s: 'us', op: '<', val: 15 };
    return { k: 'var', v: tl.pre[0].id, op: '==', val: 1 };
  }
  function condRow(b, P, c, i) {
    const f = el('div', { class: 'bfields' });
    const upd = (fn, opt) => mut(fn, opt);
    if (c.k === 'button') {
      f.append(select([2, 3, 4, 5, 6, 7, 8, 9].map(n => [n, 'Switch ' + n]), c.n, v => upd(() => c.n = +v), { 'aria-label': 'Switch' }), ' is ',
        select([['closed', 'closed'], ['open', 'open'], ['rise', 'just closed'], ['fall', 'just opened']], c.is, v => upd(() => c.is = v), { 'aria-label': 'Closed or open' }));
    } else if (c.k === 'sensor') {
      f.append(select(SENS_OPTS, c.s, v => upd(() => { c.s = v; c.val = G.SENS[v].def; c.op = v === 'us' || v === 'lidar' ? '<' : '>'; }, { insp: true }), { 'aria-label': 'Sensor' }),
        select(G.OPS.map(o => [o, o]), c.op, v => upd(() => c.op = v), { class: 'bsel narrow', 'aria-label': 'Comparison' }),
        numIn(c.val, (v, h) => upd(() => c.val = Math.round(v), { hist: h }), { w: 72, label: 'Value' }), el('span', { class: 'bunit' }, G.SENS[c.s].unit));
      if (G.SENS[c.s].guard) f.append(el('div', { class: 'bhint' }, 'A failed reading never passes this check.'));
    } else if (c.k === 'var') {
      f.append(select(tl.pre.map(v => [v.id, v.name]), c.v, v => upd(() => c.v = v), { 'aria-label': 'Saved reading' }),
        select(G.OPS.map(o => [o, o]), c.op, v => upd(() => c.op = v), { class: 'bsel narrow', 'aria-label': 'Comparison' }),
        numIn(c.val, (v, h) => upd(() => c.val = Math.round(v), { hist: h }), { w: 72, label: 'Value' }));
      const v = tl.pre.find(x => x.id === c.v);
      if (v && v.src[0] === 'b') f.append(el('div', { class: 'bhint' }, 'A switch reads 1 when closed and 0 when open.'));
    }
    const label = { button: 'Switch', sensor: 'Sensor', var: 'Saved reading' }[c.k];
    return el('div', { class: 'brow' }, el('span', { class: 'bkind' }, label),
      el('button', { class: 'bdel', title: 'Remove this condition', 'aria-label': 'Remove this condition', onclick: () => upd(() => P.conds.splice(i, 1), { insp: true }) }, '×'), f);
  }
  function inspPre(box, v) {
    const nameIn = el('input', { type: 'text', class: 'btext', value: v.name, maxlength: 32, 'aria-label': 'Reading name', spellcheck: 'false' });
    nameIn.addEventListener('change', () => { const n = nameIn.value.replace(/[^A-Za-z0-9_]/g, '').replace(/^[0-9]+/, ''); if (!n) { nameIn.value = v.name; return; } nameIn.value = n; mut(() => { v.name = n; }); });
    const users = tl.blocks.filter(b => [...b.start.conds, ...b.halt.conds].some(c => c.k === 'var' && c.v === v.id));
    box.append(el('div', { class: 'tihead' }, el('b', {}, v.name), el('span', {}, 'Saved reading')),
      el('p', {}, 'Read once, the moment the track closes. Set a switch or a sensor during setup, and blocks can check the saved value to pick a plan.'),
      field('Name', nameIn),
      field('Reads', select(TG.PRE_SRC, v.src, s => mut(() => { v.src = s; }), { 'aria-label': 'Reads' })),
      el('p', { class: 'tnote' }, users.length ? `Checked by ${users.map(b => b.name).join(', ')}.` : 'No block checks it yet. Add a Saved reading condition to a block.'),
      el('div', { class: 'tibar' }, el('span', { class: 'grow' }), el('button', { class: 'btn small danger', onclick: () => {
        mut(t => { t.pre = t.pre.filter(x => x !== v); for (const b of t.blocks) for (const P of [b.start, b.halt]) P.conds = P.conds.filter(c => !(c.k === 'var' && c.v === v.id)); }, { insp: true }); sel = null; renderInspector(); renderPre();
      } }, 'Delete')));
  }

  // ------------------------------------------------------------------ add, duplicate, delete
  function freeSpot(row, len) {
    const bs = tl.blocks.filter(b => b.row === row).sort((a, b) => a.t0 - b.t0);
    let t = 0; for (const b of bs) { if (b.t0 - t >= len) return t; t = Math.max(t, b.t1); }
    return MATCH - t >= len ? t : null;
  }
  function addBlock(row, t0, t1) {
    if (hooks.locked()) return;
    let r = row, a = t0, z = t1;
    if (r === undefined) { r = 0; while (r < 12 && freeSpot(r, 2) === null) r++; if (r >= 12) r = 0; a = freeSpot(r, 2) || 0; z = a + 2; }
    a = clampT(a); z = clampT(Math.max(z, a + SNAP)); if (z > MATCH) { z = MATCH; a = Math.max(0, z - 2); }
    // the first output with nothing on it at that time
    const busy = o => tl.blocks.some(b => b.o === o && b.t0 < z && a < b.t1);
    const o = TG.OUTS.find(x => !busy(x)) || 'M1';
    let b;
    mut(t => { b = TG.newBlock(t, o, r, a, z); t.blocks.push(b); if (r >= t.rows) t.rows = r + 1; });
    pick('b:' + b.id, true);
    hooks.status(`Added ${b.name}: ${TG.outWord(b)} from ${TG.fmt(b.t0)} s to ${TG.fmt(b.t1)} s. Edit it on the right.`, 'good');
  }
  function dupBlock(b) {
    const len = b.t1 - b.t0;
    let c;
    mut(t => {
      c = TG.clone(b); c.id = TG.nid('b'); c.name = G.cleanName(b.name + '_COPY', true).slice(0, 28);
      let r = b.row + 1; while (r < 12 && tl.blocks.some(x => x.row === r && x.t0 < b.t1 && b.t0 < x.t1)) r++;
      c.row = r < 12 ? r : b.row; if (c.row >= t.rows) t.rows = c.row + 1;
      if (c.row === b.row) { c.t0 = TG.r2(Math.min(MATCH - len, b.t1)); c.t1 = TG.r2(c.t0 + len); }
      t.blocks.push(c);
    }, { insp: true });
    pick('b:' + c.id, true);
  }
  function delBlock(b) {
    mut(t => { t.blocks = t.blocks.filter(x => x !== b); });
    sel = null; renderInspector();
    hooks.status(`Deleted ${b.name}. Undo (Ctrl+Z) brings it back.`);
    const f = area().querySelector('.tblk'); if (f) f.focus();
  }
  function addPre() {
    let v; mut(t => { v = TG.newPre(t, 'b6'); t.pre.push(v); });
    pick('v:' + v.id);
    const f = $('#tinsp input'); if (f) f.focus();
  }

  // ------------------------------------------------------------------ run marks: playhead and block status
  // info: { t: match seconds or null, status: { blockId: 'w'|'r'|'d'|'h'|'s' }, frac: { blockId: 0..1 } }
  const STAT = { w: ['wait', 'waiting'], r: ['run', 'running'], d: ['done', 'done'], h: ['halt', 'halted'], s: ['skip', 'skipped'] };
  function markRun(info) {
    runInfo = info;
    const a = area(); if (!a) return;
    const ph = $('#tplay');
    if (ph) {
      if (info && info.t !== null && info.t !== undefined) {
        const lane = a.querySelector('.trlane[data-row]');
        if (lane) {
          const lr = lane.getBoundingClientRect(), ar = a.getBoundingClientRect();
          ph.style.display = 'block';
          ph.style.left = (lr.left - ar.left + a.scrollLeft + Math.min(MATCH, info.t) / MATCH * lr.width) + 'px';
          ph.firstChild.textContent = info.label || (info.t > MATCH ? 'match over' : TG.fmt(Math.floor(info.t * 10) / 10) + ' s');
          ph.classList.toggle('idle', !!info.label);
        }
      } else ph.style.display = 'none';
    }
    a.querySelectorAll('.tblk').forEach(e => {
      const st = info && info.status ? info.status[e.dataset.b] : null;
      for (const k of Object.values(STAT)) e.classList.toggle('s-' + k[0], !!st && STAT[st] && STAT[st][0] === k[0]);
      const s = e.querySelector('.tstat'), word = st && STAT[st] ? STAT[st][1] : '';
      if (s && s.textContent !== word) { s.textContent = word; const b = tl.blocks.find(x => x.id === e.dataset.b); if (b) e.setAttribute('aria-label', blockLabel(b, word)); }
    });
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
  // ------------------------------------------------------------------ mount
  function mount(h) {
    hooks = h;
    const saved = hooks.store.get('timeline', null);
    tl = saved ? TG.load(saved) : null;
    if (saved && !tl) {
      keepUnreadable('timeline', saved, '#tunread', 'unreadable.timeline.json');
      setTimeout(() => hooks.status('The saved timeline could not be read by this version, so the starter example is open. Nothing was deleted: the ⋯ menu has Download unreadable timeline.', 'warn'), 0);
    } else if (hooks.store.get('timeline_unreadable', null)) keepUnreadable('timeline', hooks.store.get('timeline_unreadable', null), '#tunread', 'unreadable.timeline.json');
    if (!tl) tl = TG.clone(TG.EXAMPLES[0]);
    TG.bump(tl);
    $('#tname').value = tl.name || '';
    $('#tname').addEventListener('change', () => mut(t => { t.name = $('#tname').value.trim() || 'My robot'; }));
    $('#taddb').addEventListener('click', () => addBlock());
    $('#tundo').addEventListener('click', () => undo(true));
    $('#tredo').addEventListener('click', () => undo(false));
    const ex = $('#texamples');
    TG.EXAMPLES.forEach((e, i) => ex.append(el('option', { value: i }, e.name)));
    ex.addEventListener('change', () => { const e = TG.EXAMPLES[+ex.value]; ex.value = ''; if (!e) return; T.open(TG.clone(e), `Opened "${e.name}". ${e.desc} Restore previous timeline, in the ⋯ menu, brings back the one that was replaced.`); });
    $('#tnew').addEventListener('click', () => T.open(TG.newTimeline('My robot'), 'New timeline. Restore previous timeline, in the ⋯ menu, brings back the one that was replaced.'));
    $('#trestore').addEventListener('click', () => { if (!prev) return; const p = prev; prev = null; $('#trestore').style.display = 'none'; setTimeline(p, 'Restored the previous timeline.'); });
    $('#tsave').addEventListener('click', () => {
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(tl, null, 1)], { type: 'application/json' }));
      a.download = (G.cleanName(tl.name, true) || 'timeline').toLowerCase() + '.timeline.json'; document.body.appendChild(a); a.click(); a.remove();
      hooks.status('Saved the timeline as a .json file. Open timeline or sketch, in the ⋯ menu, reopens it.', 'good');
    });
    $('#topen').addEventListener('change', e => {
      const f = e.target.files[0]; if (!f) return; e.target.value = '';
      const r = new FileReader();
      r.onload = () => { if (!hooks.openText(String(r.result), f.name)) hooks.status('That file holds no timeline or State Builder diagram. Sketches copied from the State Builder carry one in a comment at the end.', 'bad'); };
      r.readAsText(f);
    });
    document.addEventListener('keydown', e => {
      if (!document.body.classList.contains('page-timeline') || e.target.closest('input, textarea, select')) return;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(true); }
      else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) { e.preventDefault(); undo(false); }
    });
    window.addEventListener('resize', () => markRun(runInfo));
    renderInspector(); renderAll(); updUndo();
  }

  T.mount = mount;
  T.project = () => tl;
  T.generated = generated;
  T.fresh = fresh;
  T.problems = () => problems;
  T.show = () => { renderAll(); renderInspector(); };
  T.select = key => pick(key, true);
  T.markRun = markRun;
  T.open = (t, msg) => { prev = TG.clone(tl); $('#trestore').style.display = ''; setTimeline(t, msg); };
  T.exportCode = () => TG.withTimeline(generated().code, tl);
  T.meta = () => TG.blockMeta(tl, generated());
  T.addBlock = addBlock;
  T.blockEl = id => area() && area().querySelector(`.tblk[data-b="${id}"]`);
  T.selected = () => sel;
  T.mutate = fn => mut(fn, { insp: true });
  const noScript = [];
  T.scriptRef = () => noScript;   // Timeline mode has no input script: switches and sensors change by hand while simulating
  T.saveScript = () => { };
})();
