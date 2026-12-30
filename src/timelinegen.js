// ME2110 State Builder: Timeline model, validation and conversion to a State Builder project.
// Pure functions, no DOM. A timeline is a 40 s match drawn as blocks on rows, like a video editor.
// Each block drives one output: on at the block's start, off at its end.
//   start conditions: the block waits inside its window until they are true (it never runs outside the window)
//   halt conditions:  the block stops for good when they are true
// The code comes from the State Builder generator, so a timeline also opens as a diagram:
// every block becomes one state machine (WAIT, RUN, DONE, HALTED, SKIPPED).
'use strict';
(function () {
  const root = typeof window !== 'undefined' ? window : globalThis;
  const G = () => root.SandboxBuilderGen;

  const MATCH_S = 40;
  // A track dropout shorter than this does not restart the timeline (see trackHeld() in the generated sketch).
  const TRACK_HOLD_MS = 1000;
  const OUTS = ['M1', 'M2', 'D1', 'D2', 'D3', 'D4'];
  const OUT_LABEL = { M1: 'Motor 1', M2: 'Motor 2', D1: 'DO1', D2: 'DO2', D3: 'DO3', D4: 'DO4' };
  const OUT_MACHINE = { M1: 'MOTOR_1', M2: 'MOTOR_2', D1: 'DO_1', D2: 'DO_2', D3: 'DO_3', D4: 'DO_4' };
  // what a saved reading can come from
  const PRE_SRC = [['b2', 'Switch 2'], ['b3', 'Switch 3'], ['b4', 'Switch 4'], ['b5', 'Switch 5'], ['b6', 'Switch 6'], ['b7', 'Switch 7'], ['b8', 'Switch 8'], ['b9', 'Switch 9'],
    ['pot', 'Potentiometer'], ['us', 'Ultrasonic (cm)'], ['lidar', 'LIDAR (mm)'], ['enc', 'Encoder count']];
  const PRE_LABEL = Object.fromEntries(PRE_SRC);
  const RESERVED_M = new Set(['PRE_MATCH', ...Object.values(OUT_MACHINE)]);

  const clone = o => JSON.parse(JSON.stringify(o));
  let seq = 1;
  const nid = p => p + (seq++);
  function bump(tl) { const re = /"id":"[a-z]+(\d+)"/g, s = JSON.stringify(tl); let m; while ((m = re.exec(s))) seq = Math.max(seq, +m[1] + 1); }
  const r2 = x => Math.round(+x * 100) / 100;
  const fmt = x => String(r2(x));

  // ------------------------------------------------------------------ factories
  function newTimeline(name) { return { v: 1, kind: 'timeline', name: name || 'My robot', rows: 3, rowNames: ['', '', ''], pre: [], blocks: [] }; }
  function defaultName(tl, o, dir) {
    const base = o[0] === 'M' ? `M${o[1]}_${dir === 'rev' ? 'REV' : 'FWD'}` : `DO${o[1]}_ON`;
    const used = new Set(tl.blocks.map(b => b.name));
    if (!used.has(base)) return base;
    for (let i = 2; ; i++) if (!used.has(base + '_' + i)) return base + '_' + i;
  }
  function newBlock(tl, o, row, t0, t1, extra) {
    const b = { id: nid('b'), name: '', row: row | 0, t0: r2(t0), t1: r2(t1), o: o || 'M1', dir: 'fwd', spd: 200, start: { join: 'and', conds: [] }, halt: { join: 'or', conds: [] }, ...(extra || {}) };
    if (!b.name) b.name = defaultName(tl, b.o, b.dir);
    return b;
  }
  function newPre(tl, src) {
    const base = src && src[0] === 'b' ? 'startSwitch' : 'startReading';
    const used = new Set(tl.pre.map(v => v.name));
    let name = base; for (let i = 2; used.has(name); i++) name = base + i;
    return { id: nid('v'), name, src: src || 'b6' };
  }
  // Repairs a timeline from a file, the clipboard or browser storage, so a missing or damaged part
  // (a save from an older version, a hand-edited file) can never stop the page from loading.
  // Fills in what is missing and drops what cannot be used. Never throws.
  const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
  const num = (x, d) => Number.isFinite(+x) && x !== null && x !== '' ? +x : d;
  function goodCond(c) {
    const Gx = G();
    if (!isObj(c)) return false;
    if (c.k === 'button') return Number.isInteger(+c.n) && +c.n >= 2 && +c.n <= 9;
    if (c.k === 'sensor') return !!Gx.SENS[c.s] && Gx.OPS.includes(c.op);
    if (c.k === 'var') return typeof c.v === 'string' && Gx.OPS.includes(c.op);
    return false;
  }
  function normalize(tl) {
    const Gx = G();
    tl.v = 1; tl.kind = 'timeline';
    tl.name = typeof tl.name === 'string' && tl.name.trim() ? tl.name : 'My robot';
    const ids = new Set();
    const uid = (o, pre) => { if (typeof o.id !== 'string' || !/^[a-z]+\d+$/.test(o.id) || ids.has(o.id)) o.id = nid(pre); ids.add(o.id); };
    tl.pre = (Array.isArray(tl.pre) ? tl.pre : []).filter(isObj);
    for (const v of tl.pre) { uid(v, 'v'); v.name = typeof v.name === 'string' ? v.name : 'startReading'; if (!PRE_LABEL[v.src]) v.src = 'b6'; }
    tl.blocks = (Array.isArray(tl.blocks) ? tl.blocks : []).filter(isObj);
    tl.rows = Math.max(1, Math.min(12, tl.rows | 0 || 1));
    // each row stands for one subsystem of the robot, named by the student
    const rn = Array.isArray(tl.rowNames) ? tl.rowNames : [];
    const names = new Set();
    for (const b of tl.blocks) {
      uid(b, 'b');
      if (!OUTS.includes(b.o)) b.o = 'M1';
      b.dir = b.dir === 'rev' ? 'rev' : 'fwd';
      b.spd = Math.max(0, Math.min(255, Math.round(num(b.spd, 200))));
      b.t0 = r2(Math.max(0, num(b.t0, 0))); b.t1 = r2(num(b.t1, b.t0 + 1));
      let name = Gx.cleanName(typeof b.name === 'string' ? b.name : '', true) || 'BLOCK';
      if (names.has(name)) { let i = 2; while (names.has(name + '_' + i)) i++; name = name + '_' + i; }   // two blocks with one name would not compile
      b.name = name; names.add(name);
      for (const [key, join] of [['start', 'and'], ['halt', 'or']]) {
        const part = isObj(b[key]) ? b[key] : {};
        b[key] = { join: part.join === 'and' || part.join === 'or' ? part.join : join, conds: (Array.isArray(part.conds) ? part.conds : []).filter(goodCond) };
      }
      b.row = Math.max(0, Math.min(11, b.row | 0)); if (b.row >= tl.rows) tl.rows = b.row + 1;
    }
    tl.rowNames = Array.from({ length: tl.rows }, (_, i) => Gx.cleanName(typeof rn[i] === 'string' ? rn[i] : '', true).slice(0, 20));
    return tl;
  }
  // True when the timeline checks, converts and generates code without an exception. Anything
  // that fails this is refused before it replaces the open timeline or reaches browser storage.
  function usable(tl) { try { validate(tl); const p = toProject(clone(tl)); G().validate(p); G().generate(p); return true; } catch (_) { return false; } }
  // Reads a stored or opened timeline object. Returns the repaired timeline, or null when it cannot be used.
  function load(obj) {
    try { if (!isObj(obj) || !Array.isArray(obj.blocks)) return null; const t = normalize(clone(obj)); bump(t); return usable(t) ? t : null; } catch (_) { return null; }
  }

  // ------------------------------------------------------------------ descriptions
  const outWord = b => b.o[0] === 'M' ? `${OUT_LABEL[b.o]} ${b.dir === 'rev' ? 'reverse' : 'forward'} ${Math.round(+b.spd || 0)}` : `${OUT_LABEL[b.o]} on`;
  function descCond(tl, c) {
    if (c.k === 'var') { const v = tl.pre.find(x => x.id === c.v); return `${v ? v.name : '(deleted reading)'} ${c.op} ${c.val}`; }
    return G().plain(G().descCond({ vars: [], machines: [] }, c));
  }
  const rowName = (tl, r) => (tl.rowNames && tl.rowNames[r]) || '';
  const descList = (tl, part) => part.conds.map(c => descCond(tl, c)).join(part.join === 'or' ? ' or ' : ' and ');

  // ------------------------------------------------------------------ validation
  // refs: 'b:<id>' a block, 'v:<id>' a saved reading, 'p' the timeline
  function validate(tl) {
    const out = [], add = (sev, msg, ref) => out.push({ sev, msg, ref });
    const names = new Map();
    if (!tl.blocks.length) add('info', 'Add a block to start: pick an output and drag on a row, or press + Block.', 'p');
    for (const b of tl.blocks) {
      const ref = 'b:' + b.id;
      if (!b.name) add('error', 'A block needs a name.', ref);
      else if (names.has(b.name)) add('error', `Two blocks are named ${b.name}. Rename one.`, ref);
      else if (RESERVED_M.has(b.name)) add('error', `${b.name} is used by the generated code. Rename the block.`, ref);
      names.set(b.name, b);
      if (!(b.t1 > b.t0)) add('error', `${b.name} ends before it starts.`, ref);
      if (b.t0 < 0) add('error', `${b.name} starts before the match.`, ref);
      if (b.t1 > MATCH_S) add('error', `${b.name} ends at ${fmt(b.t1)} s. The match ends at ${MATCH_S} s, and the track opening turns every output off.`, ref);
      if (b.o[0] === 'M' && !(+b.spd > 0)) add('warn', `${b.name} runs ${OUT_LABEL[b.o]} at speed 0, so the motor will not turn.`, ref);
      for (const part of [b.start, b.halt]) for (const c of part.conds) {
        if (c.k === 'var' && !tl.pre.some(v => v.id === c.v)) add('error', `${b.name} checks a saved reading that was deleted.`, ref);
      }
      if (b.halt.conds.length && b.start.conds.length && JSON.stringify(b.halt.conds) === JSON.stringify(b.start.conds)) add('warn', `${b.name} has the same start and halt conditions, so it halts as soon as it starts.`, ref);
    }
    // one output, one block at a time. Blocks for different modes (start conditions on one saved
    // reading that can never both be true) may share an output at the same time: only one of them runs.
    for (const o of OUTS) {
      const bs = tl.blocks.filter(b => b.o === o).sort((a, c) => a.t0 - c.t0);
      for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) if (bs[j].t0 < bs[i].t1 - 1e-9 && !exclusive(bs[i], bs[j])) add('error', `${bs[i].name} and ${bs[j].name} both drive ${OUT_LABEL[o]} from ${fmt(bs[j].t0)} s to ${fmt(Math.min(bs[j].t1, bs[i].t1))} s. Move one so they do not overlap, or make one wait for a switch closed and the other for the same switch open.`, 'b:' + bs[j].id);
    }
    const vn = new Set();
    for (const v of tl.pre) {
      if (!/^[A-Za-z_]\w*$/.test(v.name)) add('error', `Saved reading "${v.name}" must start with a letter and use only letters, digits and _.`, 'v:' + v.id);
      else if (G().isReserved(v.name)) add('error', `"${v.name}" is already used by Arduino or by the generated code, so the sketch would not compile. Pick another name.`, 'v:' + v.id);
      else if (vn.has(v.name)) add('error', `Two saved readings are named "${v.name}".`, 'v:' + v.id);
      vn.add(v.name);
      if (!tl.blocks.some(b => [...b.start.conds, ...b.halt.conds].some(c => c.k === 'var' && c.v === v.id))) add('info', `The saved reading ${v.name} is not used by any block yet.`, 'v:' + v.id);
    }
    const u = new Set(tl.blocks.flatMap(b => [...b.start.conds, ...b.halt.conds]).filter(c => c.k === 'button').map(c => +c.n));
    for (const v of tl.pre) if (/^b\d$/.test(v.src)) u.add(+v.src[1]);
    const enc = tl.blocks.some(b => [...b.start.conds, ...b.halt.conds].some(c => c.k === 'sensor' && c.s === 'enc')) || tl.pre.some(v => v.src === 'enc');
    if (enc && (u.has(2) || u.has(3))) add('warn', 'The encoder uses pins D2 and D3, which are also switches 2 and 3. Use other switches.', 'p');
    const nw = tl.blocks.length + tl.pre.length + (tl.pre.length ? 1 : 0) + sharedOutputs(tl).length;
    if (nw > 16) add('warn', `Telemetry watches ${nw} machines and readings, but the library streams 16. The first 16 appear in the Logic Sandbox Hardware view.`, 'p');
    return out;
  }
  // ------------------------------------------------------------------ modes
  // A start condition on a saved reading, as the whole numbers it allows: [low, high], or { not: v }
  function range(c) {
    const v = Math.round(+c.val || 0), I = Infinity;
    return { '==': [v, v], '<': [-I, v - 1], '<=': [-I, v], '>': [v + 1, I], '>=': [v, I], '!=': { not: v } }[c.op] || [-I, I];
  }
  function apart(a, b) {
    if (a.not !== undefined || b.not !== undefined) { const n = a.not !== undefined ? a : b, o = n === a ? b : a; return o.not === undefined && o[0] === n.not && o[1] === n.not; }
    return a[1] < b[0] || b[1] < a[0];
  }
  // the conditions a block must meet before it can start (only when its start conditions are all required):
  // saved readings, and switches held closed or open
  const gates = b => (b.start.join === 'or' && b.start.conds.length > 1) ? [] : b.start.conds.filter(c => c.k === 'var' || (c.k === 'button' && (c.is === 'closed' || c.is === 'open')));
  // Two blocks can never both start when one needs a switch closed and the other needs it open, or
  // when their saved-reading conditions allow no common value. They may share an output at the same time.
  function exclusive(a, b) {
    return gates(a).some(x => gates(b).some(y => x.k === 'var' ? (y.k === 'var' && x.v === y.v && apart(range(x), range(y))) : (y.k === 'button' && +x.n === +y.n && x.is !== y.is)));
  }
  // the saved-reading mode a block runs in, as text for its badge: "rewind == 1", or null
  function modeText(tl, b) { const g = gates(b).filter(c => c.k === 'var'); return g.length ? g.map(c => descCond(tl, c)).join(' and ') : null; }
  function sharedOutputs(tl) { return OUTS.filter(o => tl.blocks.filter(b => b.o === o).length > 1); }

  // ------------------------------------------------------------------ conversion to a State Builder project
  // Every block is a machine. Machine ids match block ids, so the State Builder's problems point back at blocks.
  // Two blocks on one output share it through an output machine, which follows whichever block is running.
  function toProject(tl) {
    const Gx = G();
    const order = tl.blocks.slice().sort((a, b) => a.t0 - b.t0 || a.row - b.row);
    const p = {
      v: 1, name: tl.name || 'My robot', fromTimeline: true,
      header: ['Made with the ME2110 State Builder, Timeline mode.',
        'Each block on the timeline is one state machine: it WAITs, RUNs its output inside its time window,',
        'and ends DONE, HALTED (a halt condition came true) or SKIPPED (its start condition never came true).',
        'Every machine returns to WAIT once the track has been open for 1 s, ready for the next match.',
        'A shorter dropout (a loose plug) pauses the outputs and the sequence carries on.',
        ...(tl.rowNames || []).some(Boolean) ? ['Subsystems: ' + [...new Set(order.map(b => rowName(tl, b.row)).filter(Boolean))].map(n => `${n} (${order.filter(b => rowName(tl, b.row) === n).map(b => b.name).join(', ')})`).join(', ') + '.'] : []],
      settings: { compMode: true, debounce: 15, debounceOn: true, printStates: true, telemetry: true, trackHold: TRACK_HOLD_MS },
      vars: tl.pre.map(v => ({ id: v.id, name: v.name, type: 'int', init: 0 })),
      machines: [], script: [],
    };
    const trackOpen = [{ k: 'track', is: 'open' }];
    if (tl.pre.length) {
      const ready = { id: 'pre_r', name: 'READY', x: 40, y: 40, note: 'Before the match: outputs stay off', actions: [] };
      const saved = { id: 'pre_s', name: 'SAVED', x: 300, y: 40, note: 'Readings saved the moment the track closed', actions: tl.pre.map(v => ({ k: 'set', v: v.id, from: v.src, val: 0 })) };
      p.machines.push({ id: 'pre', name: 'PRE_MATCH', states: [ready, saved], init: ready.id, any: { id: '*', name: 'ANY_STATE', x: 300, y: 190, actions: [] },
        trans: [{ id: 'pre_t1', from: '*', to: ready.id, join: 'and', conds: clone(trackOpen) }, { id: 'pre_t2', from: ready.id, to: saved.id, join: 'and', conds: [{ k: 'track', is: 'closed' }] }] });
    }
    const shared = new Set(sharedOutputs(tl));
    const act = b => b.o[0] === 'M' ? { k: 'motor', o: b.o, dir: b.dir === 'rev' ? 'rev' : 'fwd', spd: Math.max(0, Math.min(255, Math.round(+b.spd || 0))) } : { k: 'dout', o: b.o };
    const conds = list => clone(list.map(c => c));
    for (const b of order) {
      const id = b.id, S = n => id + '_' + n;
      const wait = { id: S('w'), name: 'WAIT', x: 40, y: 40, note: `Waits for match time ${fmt(b.t0)} s${b.start.conds.length ? ' and its start condition' : ''}`, actions: [] };
      const sub = rowName(tl, b.row);
      const run = { id: S('r'), name: 'RUN', x: 290, y: 40, note: `${sub ? sub + ': ' : ''}${outWord(b)} until match time ${fmt(b.t1)} s`, actions: shared.has(b.o) ? [] : [act(b)] };
      const done = { id: S('d'), name: 'DONE', x: 540, y: 40, note: 'The block\'s time is up', actions: [] };
      const states = [wait, run, done];
      const trans = [{ id: S('ta'), from: '*', to: wait.id, join: 'and', conds: clone(trackOpen) }];
      const at0 = { k: 'match', sec: r2(b.t0) }, at1 = { k: 'match', sec: r2(b.t1) };
      if (b.start.conds.length) {
        const skip = { id: S('s'), name: 'SKIPPED', x: 290, y: 190, note: 'The start condition was not true before the block\'s end time', actions: [] };
        states.push(skip);
        trans.push({ id: S('t0'), from: wait.id, to: skip.id, join: 'and', conds: [at1] });
        // "any of these" becomes one arrow per condition: start time AND that condition
        if (b.start.join === 'or' && b.start.conds.length > 1) b.start.conds.forEach((c, i) => trans.push({ id: S('t1') + '_' + i, from: wait.id, to: run.id, join: 'and', conds: [at0, ...conds([c])] }));
        else trans.push({ id: S('t1'), from: wait.id, to: run.id, join: 'and', conds: [at0, ...conds(b.start.conds)] });
      } else trans.push({ id: S('t1'), from: wait.id, to: run.id, join: 'and', conds: [at0] });
      trans.push({ id: S('t2'), from: run.id, to: done.id, join: 'and', conds: [at1] });
      if (b.halt.conds.length) {
        const halt = { id: S('h'), name: 'HALTED', x: 540, y: 190, note: 'A halt condition came true: stays off until the track opens', actions: [] };
        states.push(halt);
        trans.push({ id: S('t3'), from: run.id, to: halt.id, join: b.halt.join === 'and' ? 'and' : 'or', conds: conds(b.halt.conds) });
      }
      p.machines.push({ id, name: b.name, states, init: wait.id, any: { id: '*', name: 'ANY_STATE', x: 40, y: 190, actions: [] }, trans });
    }
    // shared outputs: one machine per output follows whichever of its blocks is in RUN
    for (const o of OUTS) {
      if (!shared.has(o)) continue;
      const bs = order.filter(b => b.o === o), mid = 'out_' + o;
      const off = { id: mid + '_off', name: 'OFF', x: 40, y: 40, note: `${OUT_LABEL[o]} is off unless a block is running`, actions: [] };
      const states = [off], trans = [];
      bs.forEach((b, i) => {
        const st = { id: mid + '_' + b.id, name: b.name, x: 290 + 250 * (i % 3), y: 40 + 150 * Math.floor(i / 3), note: `${OUT_LABEL[o]} for block ${b.name}`, actions: [act(b)] };
        states.push(st);
        trans.push({ id: mid + '_t' + b.id, from: '*', to: st.id, join: 'and', conds: [{ k: 'machine', m: b.id, is: 'in', st: b.id + '_r' }] });
      });
      trans.push({ id: mid + '_toff', from: '*', to: off.id, join: 'and', conds: bs.map(b => ({ k: 'machine', m: b.id, is: 'notin', st: b.id + '_r' })) });
      p.machines.push({ id: mid, name: OUT_MACHINE[o], states, init: off.id, any: { id: '*', name: 'ANY_STATE', x: 40, y: 190, actions: [] }, trans });
    }
    // conditions on saved readings point at project variables with the same ids
    return Gx.normalize(p);
  }

  // where each block stands in a run: state names of its machine
  function blockMeta(tl, gen) {
    const out = {};
    for (const b of tl.blocks) {
      const m = gen.meta[b.id]; if (!m) continue;
      out[b.id] = { stateVar: m.stateVar, states: m.states.map(sid => sid.slice(b.id.length + 1)) };   // w r d h s
    }
    return out;
  }

  // ------------------------------------------------------------------ embedding the timeline in the sketch
  const TAG0 = '/* ME2110 Timeline. Open this whole sketch in the ME2110 State Builder to edit the timeline.', TAG1 = '*/';
  function withTimeline(code, tl) {
    const data = 'TL1:' + G().b64(JSON.stringify(tl));
    return code + '\n' + TAG0 + '\n' + data.match(/.{1,96}/g).join('\n') + '\n' + TAG1 + '\n';
  }
  function readTimeline(src) {
    const i = src.indexOf(TAG0); if (i < 0) return null;
    const j = src.indexOf(TAG1, i + TAG0.length); if (j < 0) return null;
    const body = src.slice(i + TAG0.length, j).replace(/\s+/g, '');
    if (!body.startsWith('TL1:')) return null;
    try { return load(JSON.parse(G().unb64(body.slice(4)))); } catch (_) { return null; }
  }
  function fromJson(text) {
    try { const t = JSON.parse(text); if (t && t.kind === 'timeline') return load(t); } catch (_) { }
    return null;
  }

  // ------------------------------------------------------------------ examples
  function example(name, desc, spec) {
    const tl = newTimeline(name); tl.desc = desc; tl.rows = spec.rows || 3; tl.rowNames = spec.rowNames || [];
    for (const v of spec.pre || []) tl.pre.push({ id: nid('v'), name: v[0], src: v[1] });
    const vid = n => (tl.pre.find(v => v.name === n) || {}).id;
    const fix = list => list.map(c => c.k === 'var' ? { ...c, v: vid(c.v) } : { ...c });
    for (const s of spec.blocks) {
      const b = newBlock(tl, s.o, s.row, s.t0, s.t1, { name: s.name, dir: s.dir || 'fwd', spd: s.spd === undefined ? 200 : s.spd });
      if (s.start) b.start = { join: s.startJoin || 'and', conds: fix(s.start) };
      if (s.halt) b.halt = { join: s.haltJoin || 'or', conds: fix(s.halt) };
      tl.blocks.push(b);
    }
    return normalize(tl);
  }
  const EXAMPLES = [
    example('Drive out and back', 'Motor 1 drives forward for 4 s, pauses, then reverses. Motor 2 raises an arm while the robot is stopped.', {
      rowNames: ['DRIVE', 'ARM', ''],
      blocks: [
        { name: 'DRIVE_OUT', o: 'M1', row: 0, t0: 0.5, t1: 4.5, spd: 220 },
        { name: 'RAISE_ARM', o: 'M2', row: 1, t0: 5, t1: 7, spd: 160 },
        { name: 'DRIVE_BACK', o: 'M1', row: 0, t0: 8, t1: 12, dir: 'rev', spd: 200 },
      ],
    }),
    example('Wait for a switch, halt on a sensor', 'The arm waits for its limit switch (switch 4) before it pushes, and the drive stops early when the ultrasonic sensor measures less than 15 cm to a wall.', {
      rowNames: ['DRIVE', 'LIFT', 'PUSHER'],
      blocks: [
        { name: 'APPROACH', o: 'M1', row: 0, t0: 0, t1: 8, spd: 200, halt: [{ k: 'sensor', s: 'us', op: '<', val: 15 }] },
        { name: 'LIFT', o: 'M2', row: 1, t0: 2, t1: 6, spd: 150, halt: [{ k: 'button', n: 4, is: 'closed' }] },
        { name: 'PUSH', o: 'D1', row: 2, t0: 6, t1: 9, start: [{ k: 'button', n: 4, is: 'closed' }] },
      ],
    }),
    example('Normal match or rewind', 'One sketch, two modes, picked by switch 6 (a toggle switch works well). Open: the normal match runs. Closed: only REWIND runs, winding the spool back in until its home switch (switch 5) closes. Every block waits for switch 6 in its position, so the blocks for the other mode are skipped. Set switch 6 before the match and do not change it. Rewind after a run by closing switch 6 and closing the track again, with no new upload. On the bench, close the track with a jumper across D37 and GND or a test track: competition mode keeps every output off until it closes.', {
      rowNames: ['DRIVE', 'SPOOL', 'SPOOL_REWIND'],
      blocks: [
        { name: 'DRIVE_OUT', o: 'M1', row: 0, t0: 0.5, t1: 4.5, spd: 220, start: [{ k: 'button', n: 6, is: 'open' }] },
        { name: 'SPOOL_OUT', o: 'M2', row: 1, t0: 5, t1: 9, spd: 180, start: [{ k: 'button', n: 6, is: 'open' }] },
        { name: 'DRIVE_BACK', o: 'M1', row: 0, t0: 10, t1: 14, dir: 'rev', spd: 200, start: [{ k: 'button', n: 6, is: 'open' }] },
        { name: 'REWIND', o: 'M2', row: 2, t0: 0, t1: 15, dir: 'rev', spd: 180, start: [{ k: 'button', n: 6, is: 'closed' }], halt: [{ k: 'button', n: 5, is: 'closed' }] },
      ],
    }),
  ];

  root.SandboxTimelineGen = {
    MATCH_S, OUTS, OUT_LABEL, OUT_MACHINE, PRE_SRC, PRE_LABEL, EXAMPLES,
    nid, bump, clone, newTimeline, newBlock, newPre, normalize, defaultName,
    outWord, descCond, descList, rowName, exclusive, modeText, gates, validate, sharedOutputs, toProject, blockMeta,
    withTimeline, readTimeline, fromJson, load, usable, r2, fmt,
  };
})();
