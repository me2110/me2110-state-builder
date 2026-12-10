// ME2110 State Builder: State Builder model, examples, validation and code generation.
// Pure functions, no DOM. The generated sketch uses only the me2110 library and plain Arduino C++.
'use strict';
(function () {
  const root = typeof window !== 'undefined' ? window : globalThis;

  // ------------------------------------------------------------------ vocabulary
  const OUTS = ['M1', 'M2', 'D1', 'D2', 'D3', 'D4'];
  const OUT_LABEL = { M1: 'Motor 1', M2: 'Motor 2', D1: 'DO1', D2: 'DO2', D3: 'DO3', D4: 'DO4' };
  const SENS = {
    pot: { label: 'Potentiometer', v: 'pot', unit: '', read: 'robot.readPOT()', note: 'potentiometer: 0 to 1023', def: 512, guard: false },
    us: { label: 'Ultrasonic distance', v: 'ultrasonic', unit: 'cm', read: 'robot.readUltrasonic()', note: 'ultrasonic distance in cm (-1 means no echo)', def: 20, guard: true },
    lidar: { label: 'LIDAR distance', v: 'lidar', unit: 'mm', read: 'robot.readLIDAR()', note: 'LIDAR distance in mm (-1 means a failed read, 8190 means nothing reflected)', def: 200, guard: true },
    enc: { label: 'Encoder count', v: 'encoder', unit: 'counts', read: 'robot.encoderCount()', note: 'encoder count since power on', def: 500, guard: false },
  };
  const OPS = ['<', '<=', '>', '>=', '==', '!='];
  const OP_WORD = { '<': 'below', '<=': 'at or below', '>': 'above', '>=': 'at or above', '==': 'equal to', '!=': 'not equal to' };
  const RESERVED = new Set(('robot track pot ultrasonic lidar encoder setup loop millis micros delay true false int bool long unsigned float double char void const static enum switch case break default if else while for do return Serial String ' +
    'button1 button2 button3 button4 button5 button6 button7 button8 button9 timeInState next encHandler trackHeld trackSeen trackSince trackRaw trackBefore matchStart matchTime ultrasonicAt lidarAt').split(' '));
  // Names the Arduino IDE's compiler rejects (C++ keywords, core macros, core and C library functions):
  // the same lists the simulator checks, so a name refused here is never a surprise at upload. A few more
  // that some core versions declare are refused here too, since another name costs nothing.
  const CN = (typeof module !== 'undefined' && typeof require === 'function') ? require('./compiler.js') : root.SandboxCompiler;
  for (const n of [...CN.NAMES_ANYWHERE, ...CN.NAMES_GLOBAL]) RESERVED.add(n);
  for (const n of 'time clock signal read write open close sleep link pipe remove rename printf sprintf puts getchar putchar short signed auto register volatile extern inline typedef F'.split(' ')) RESERVED.add(n);
  // true for names like A0 or B101, which the core defines as pins and binary constants
  const corePattern = n => /^A\d{1,2}$/.test(n) || /^B[01]{1,8}$/.test(n);
  const isReserved = n => RESERVED.has(n) || corePattern(n);

  // ------------------------------------------------------------------ names shown to students
  // Machine and state names are always UPPER_SNAKE, so the diagram matches the code exactly.
  function cleanName(v, final) {
    let s = String(v || '').toUpperCase().replace(/[^A-Z0-9_]+/g, '_').replace(/_+/g, '_').replace(/^[_0-9]+/, '');
    if (final) s = s.replace(/_+$/, '');
    return s.slice(0, 32);
  }
  // Repair a project that came from a file, the clipboard or browser storage, so a missing or
  // damaged part (an older save, a hand-edited file) can never stop the page from loading.
  // Fills in what is missing and drops what cannot be used. Never throws.
  const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
  const arr = x => Array.isArray(x) ? x : [];
  const DEFAULT_SETTINGS = { compMode: true, debounce: 15, printStates: true, telemetry: true };
  function repair(p) {
    p.v = 1;
    p.name = typeof p.name === 'string' && p.name.trim() ? p.name : 'My robot';
    if (!isObj(p.settings)) p.settings = { ...DEFAULT_SETTINGS };
    const seen = new Set();
    const uid = (o, pre) => { if (typeof o.id !== 'string' || !o.id || seen.has(o.id)) o.id = nid(pre); seen.add(o.id); };
    p.vars = arr(p.vars).filter(v => isObj(v) && typeof v.name === 'string' && v.name);
    p.vars.forEach(v => { uid(v, 'v'); if (v.type !== 'bool') v.type = 'int'; });
    p.script = arr(p.script).filter(isObj);
    if (p.smooth !== undefined && !isObj(p.smooth)) delete p.smooth;
    const things = list => arr(list).filter(x => isObj(x) && typeof x.k === 'string');
    p.machines = arr(p.machines).filter(isObj);
    for (const m of p.machines) {
      uid(m, 'm');
      const sids = new Set();   // state ids are unique within a machine
      m.states = arr(m.states).filter(isObj);
      if (!m.states.length) m.states.push({ id: nid('s'), name: 'WAIT', x: 40, y: 40, note: '', actions: [] });
      m.states.forEach((st, j) => {
        if (typeof st.id !== 'string' || !st.id || st.id === '*' || sids.has(st.id)) st.id = nid('s');
        sids.add(st.id);
        st.x = Number.isFinite(+st.x) ? +st.x : 40 + 250 * (j % 4); st.y = Number.isFinite(+st.y) ? +st.y : 40 + 150 * Math.floor(j / 4);
        st.note = typeof st.note === 'string' ? st.note : '';
        st.actions = things(st.actions);
      });
      if (m.any !== undefined) {
        if (isObj(m.any)) { m.any.id = '*'; m.any.name = 'ANY_STATE'; m.any.actions = things(m.any.actions); if (!Number.isFinite(+m.any.x)) m.any.x = 40; if (!Number.isFinite(+m.any.y)) m.any.y = 190; }
        else delete m.any;
      }
      if (!sids.has(m.init)) m.init = m.states[0].id;
      // an arrow needs both ends: one that points at a deleted state is dropped
      const tids = new Set();
      m.trans = arr(m.trans).filter(t => isObj(t) && sids.has(t.to) && (sids.has(t.from) || t.from === '*'));
      m.trans.forEach(t => { if (typeof t.id !== 'string' || !t.id || tids.has(t.id)) t.id = nid('t'); tids.add(t.id); t.join = t.join === 'or' ? 'or' : 'and'; t.conds = things(t.conds); });
    }
    return p;
  }
  // True when the project checks and generates code without an exception. Anything that fails
  // this is refused before it replaces the open project or reaches browser storage.
  function usable(p) { try { validate(p); generate(p); return true; } catch (_) { return false; } }

  function normalize(p) {
    repair(p);
    p.machines.forEach((m, i) => { m.name = cleanName(m.name, true) || 'MACHINE_' + (i + 1); m.states.forEach((st, j) => { st.name = cleanName(st.name, true) || 'STATE_' + (j + 1); }); });
    return p;
  }
  // Text tokens: \u0001s<name>\u0002 is a state, \u0001m<name>\u0002 is a machine. plain() strips them.
  const MK = (k, n) => '\u0001' + k + n + '\u0002';
  const Sn = s => MK('s', s.name), Mn = m => MK('m', m.name);
  const plain = t => String(t).replace(/\u0001[sm]([^\u0002]*)\u0002/g, '$1');
  function tokens(t) { const out = []; String(t).split(/(\u0001[sm][^\u0002]*\u0002)/).forEach(x => { if (!x) return; if (x[0] === '\u0001') out.push([x.slice(2, -1), x[1]]); else out.push([x, '']); }); return out; }

  // ------------------------------------------------------------------ ids
  let seq = 1;
  const nid = p => p + (seq++);
  function bumpSeq(p) { const re = /"id":"[a-z]+(\d+)"/g, s = JSON.stringify(p); let m; while ((m = re.exec(s))) seq = Math.max(seq, +m[1] + 1); }
  const clone = o => JSON.parse(JSON.stringify(o));

  // ------------------------------------------------------------------ names
  function words(name) { return String(name || '').replace(/[^A-Za-z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean); }
  function capsName(name, fallback) {
    let w = words(name).join('_').toUpperCase();
    if (!w) w = fallback;
    if (/^\d/.test(w)) w = 'S' + w;
    return w;
  }
  function pascal(name, fallback) {
    const w = words(name);
    if (!w.length) return fallback;
    let s = w.map(x => x[0].toUpperCase() + x.slice(1).toLowerCase()).join('');
    if (/^\d/.test(s)) s = 'M' + s;
    return s;
  }
  function lowerFirst(s) { return /^[A-Z0-9]+$/.test(s) ? s.toLowerCase() : s[0].toLowerCase() + s.slice(1); }
  function machineNames(m, i) {
    const P = pascal(m.name, 'Machine' + (i + 1)), low = lowerFirst(P), pre = capsName(m.name, 'MACHINE' + (i + 1));
    return { P, type: P + 'State', stateVar: low + 'State', since: low + 'Since', enter: 'enter' + P, run: 'run' + P, outputs: 'outputs' + P, prefix: pre,
      member: s => pre + '_' + capsName(s.name, 'STATE') };
  }

  // ------------------------------------------------------------------ factories
  function newState(name, x, y, actions) { return { id: nid('s'), name, x, y, note: '', actions: actions || [] }; }
  function newTrans(from, to, conds, join) { return { id: nid('t'), from, to, join: join || 'and', conds: conds || [] }; }
  function newMachine(name, states) { const s = states && states.length ? states : [newState('WAIT', 40, 40)]; return { id: nid('m'), name, states: s, trans: [], init: s[0].id }; }
  function newProject(name) {
    const p = { v: 1, name: name || 'My robot', settings: { compMode: true, debounce: 15, printStates: true, telemetry: true }, vars: [], machines: [] };
    p.machines.push(newMachine('MAIN'));
    return p;
  }
  // Compact example builder: states by name, transitions by state name, machine conditions by machine and state name.
  function example(name, desc, spec) {
    const p = { v: 1, name, desc, settings: { compMode: true, debounce: 15, printStates: true, telemetry: true, ...(spec.settings || {}) }, vars: [], machines: [], script: spec.script || [] };
    for (const v of spec.vars || []) p.vars.push({ id: nid('v'), name: v[0], type: v[1], init: v[2] || 0 });
    const varId = n => (p.vars.find(v => v.name === n) || {}).id;
    const pend = [];
    for (const ms of spec.machines) {
      const states = ms.states.map(([n, x, y, acts]) => newState(n, x, y, (acts || []).map(a => fixAct(a, varId))));
      const m = { id: nid('m'), name: ms.name, states, trans: [], init: states[0].id };
      if (ms.any) { m.any = { id: '*', name: 'ANY_STATE', x: ms.any.x, y: ms.any.y, actions: [] }; }
      const fixConds = conds => conds.map(c => { const r = { ...c }; if (r.k === 'var') r.v = varId(r.v); if (r.k === 'sensor' && r.vv) r.vv = varId(r.vv); if (r.k === 'machine') pend.push(r); return r; });
      const sid = n => states.find(s => s.name === n).id;
      for (const [a, b, conds, join] of ms.trans) {
        const t = newTrans(sid(a), sid(b), fixConds(conds), join);
        m.trans.push(t);
      }
      if (ms.any) for (const ar of (ms.any.arrows || [{ to: ms.any.to, conds: ms.any.conds }]).slice().reverse()) m.trans.unshift(newTrans('*', sid(ar.to), fixConds(ar.conds), ar.join));
      p.machines.push(m);
    }
    if (spec.smooth) p.smooth = { ...spec.smooth };
    for (const c of pend) { const m = p.machines.find(x => x.name === c.m); c.m = m.id; c.st = m.states.find(s => s.name === c.st).id; }
    return normalize(p);
  }
  function fixAct(a, varId) { const r = { ...a }; if (r.v) r.v = varId(r.v); if (r.k === 'print' && r.val && !SENS[r.val]) r.val = varId(r.val) || r.val; if (r.k === 'set' && r.from === 'var' && r.fv) r.fv = varId(r.fv) || r.fv; return r; }

  const EXAMPLES = [
    example('Start, drive, stop', 'One machine. DRIVE waits for the track to hold closed for 0.1 s, drives Motor 1 until the ultrasonic sees something within 20 cm or 5 s pass, and resets after the track stays open for 1 s.', {
      machines: [{
        name: 'Drive',
        states: [['Wait', 40, 40], ['Armed', 260, 40], ['Forward', 480, 40, [{ k: 'motor', o: 'M1', dir: 'fwd', spd: 200 }]], ['Stopped', 700, 40], ['Resetting', 480, 220]],
        trans: [
          ['Wait', 'Armed', [{ k: 'track', is: 'closed' }]],
          ['Armed', 'Wait', [{ k: 'track', is: 'open' }]],
          ['Armed', 'Forward', [{ k: 'time', sec: 0.1 }]],
          ['Forward', 'Stopped', [{ k: 'sensor', s: 'us', op: '<', val: 20 }, { k: 'time', sec: 5 }], 'or'],
          ['Stopped', 'Resetting', [{ k: 'track', is: 'open' }]],
          ['Resetting', 'Stopped', [{ k: 'track', is: 'closed' }]],
          ['Resetting', 'Wait', [{ k: 'time', sec: 1 }]],
        ],
      }],
      script: [{ ref: 'match', t: 1, input: 'US', action: 'ramp', value: 10, dur: 4000 }],
    }),
    example('Two machines working together', 'The DRIVE machine moves out and stops. The ARM machine waits until DRIVE reaches STOPPED, raises the arm until switch 4 closes (or 3 s pass), then pushes with DO1 for 0.5 s.', {
      machines: [{
        name: 'Drive',
        states: [['Wait', 40, 40], ['Armed', 260, 40], ['Forward', 480, 40, [{ k: 'motor', o: 'M1', dir: 'fwd', spd: 200 }]], ['Stopped', 700, 40], ['Resetting', 480, 220]],
        trans: [
          ['Wait', 'Armed', [{ k: 'track', is: 'closed' }]],
          ['Armed', 'Wait', [{ k: 'track', is: 'open' }]],
          ['Armed', 'Forward', [{ k: 'time', sec: 0.1 }]],
          ['Forward', 'Stopped', [{ k: 'time', sec: 3 }]],
          ['Stopped', 'Resetting', [{ k: 'track', is: 'open' }]],
          ['Resetting', 'Stopped', [{ k: 'track', is: 'closed' }]],
          ['Resetting', 'Wait', [{ k: 'time', sec: 1 }]],
        ],
      }, {
        name: 'Arm',
        states: [['Ready', 40, 40], ['Raise', 260, 40, [{ k: 'motor', o: 'M2', dir: 'fwd', spd: 150 }]], ['Push', 480, 40, [{ k: 'dout', o: 'D1' }]], ['Done', 700, 40]],
        trans: [
          ['Ready', 'Raise', [{ k: 'machine', m: 'Drive', is: 'in', st: 'Stopped' }]],
          ['Raise', 'Push', [{ k: 'button', n: 4, is: 'closed' }, { k: 'time', sec: 3 }], 'or'],
          ['Push', 'Done', [{ k: 'time', sec: 0.5 }]],
          ['Done', 'Ready', [{ k: 'machine', m: 'Drive', is: 'in', st: 'Wait' }]],
        ],
      }],
      script: [{ ref: 'trigger', trigger: { sig: 'M2', cond: 'fwd' }, delay: 1200, input: 'B4', action: 'on' }, { ref: 'trigger', trigger: { sig: 'M2', cond: 'stop' }, delay: 300, input: 'B4', action: 'off' }],
    }),
    example('Count switch presses', 'Counts presses of switch 2. Each press must close and then open, so holding the switch counts once. After three presses, DO1 turns on for 2 s, then the LIGHT machine returns to OFF, which resets the count. Uncheck Debounce switches above the diagram to see contact bounce add extra counts.', {
      vars: [['presses', 'int', 0]],
      machines: [{
        name: 'Counter',
        states: [['Released', 40, 40], ['Pressed', 300, 40, [{ k: 'change', v: 'presses', val: 1 }]]],
        trans: [
          ['Released', 'Pressed', [{ k: 'button', n: 2, is: 'closed' }]],
          ['Pressed', 'Released', [{ k: 'button', n: 2, is: 'open' }]],
        ],
      }, {
        name: 'Light',
        states: [['Off', 40, 40, [{ k: 'set', v: 'presses', from: 'num', val: 0 }]], ['On', 300, 40, [{ k: 'dout', o: 'D1' }]]],
        trans: [
          ['Off', 'On', [{ k: 'var', v: 'presses', op: '>=', val: 3 }]],
          ['On', 'Off', [{ k: 'time', sec: 2 }]],
        ],
      }],
      script: [2, 4, 6, 11, 13, 15].map(t => ({ ref: 'match', t, input: 'B2', action: 'pulse', dur: 200 })),
    }),
    example('Smoothing, held start and ANY_STATE', 'One machine that uses the newer tools. Starts when the track has been closed for 100 ms, drives at a speed set by the pot, stops when the averaged ultrasonic reading drops below 20 cm (or after 5 s, in case the sensor fails), and returns to WAIT from any state once the track has been open for 1 s.', {
      settings: {},
      machines: [{
        name: 'Drive',
        states: [['Wait', 40, 60], ['Forward', 300, 60, [{ k: 'motor', o: 'M1', dir: 'fwd', spd: 200, spdFrom: 'pot' }]], ['Stopped', 560, 60]],
        trans: [
          ['Wait', 'Forward', [{ k: 'track', is: 'closed', ms: 100 }]],
          ['Forward', 'Stopped', [{ k: 'sensor', s: 'us', op: '<', val: 20 }, { k: 'time', sec: 5 }], 'or'],
        ],
        any: { x: 300, y: 210, to: 'Wait', conds: [{ k: 'track', is: 'open', ms: 1000 }] },
      }],
      smooth: { us: 5 },
      script: [{ ref: 'match', t: 1, input: 'US', action: 'ramp', value: 10, dur: 4000 }],
    }),
    example('Full robot: four machines', 'A complete robot built from four machines. MATCH starts the run after the track holds closed for 100 ms, parks everything at 38 s, and resets 1 s after the track opens. DRIVE approaches a wall on the averaged ultrasonic and stops on a bumper (switch 2), with timeouts on every move. LIFT raises to a top switch (4) and lowers to a bottom switch (5), flagging a fault if the top is not reached. PUSHER fires a solenoid (DO1) and a retract valve (DO2) three times while a part-loaded switch (6) is closed, counting with a variable that DRIVE watches.', {
      vars: [['pushes', 'int', 0], ['liftFault', 'bool', 0]],
      machines: [{
        name: 'Match',
        states: [['Idle', 40, 40, [{ k: 'set', v: 'pushes', from: 'num', val: 0 }, { k: 'set', v: 'liftFault', from: 'num', val: 0 }]], ['Running', 300, 40], ['Shutdown', 560, 40, [{ k: 'print', text: 'Time is almost up: every machine parks', val: '' }]]],
        trans: [
          ['Idle', 'Running', [{ k: 'track', is: 'closed', ms: 100 }]],
          ['Running', 'Shutdown', [{ k: 'time', sec: 38 }]],
        ],
        any: { x: 300, y: 190, arrows: [{ to: 'Idle', conds: [{ k: 'track', is: 'open', ms: 1000 }] }] },
      }, {
        name: 'Drive',
        states: [['Parked', 40, 40], ['To wall', 280, 40, [{ k: 'motor', o: 'M1', dir: 'fwd', spd: 220 }]], ['Creep', 520, 40, [{ k: 'motor', o: 'M1', dir: 'fwd', spd: 110 }]], ['Hold', 760, 40],
          ['Back up', 520, 210, [{ k: 'motor', o: 'M1', dir: 'rev', spd: 180 }]], ['Done', 760, 210]],
        trans: [
          ['Parked', 'To wall', [{ k: 'machine', m: 'Match', is: 'in', st: 'Running' }]],
          ['To wall', 'Creep', [{ k: 'sensor', s: 'us', op: '<', val: 30 }]],
          ['To wall', 'Hold', [{ k: 'time', sec: 6 }]],
          ['Creep', 'Hold', [{ k: 'button', n: 2, is: 'closed', ms: 20 }, { k: 'time', sec: 3 }], 'or'],
          ['Hold', 'Back up', [{ k: 'var', v: 'pushes', op: '>=', val: 3 }, { k: 'var', v: 'liftFault', op: '==', val: 1 }, { k: 'time', sec: 15 }], 'or'],
          ['Back up', 'Done', [{ k: 'time', sec: 2 }]],
        ],
        any: { x: 40, y: 210, arrows: [{ to: 'Parked', conds: [{ k: 'machine', m: 'Match', is: 'notin', st: 'Running' }] }] },
      }, {
        name: 'Lift',
        states: [['Stowed', 40, 40], ['Raising', 280, 40, [{ k: 'motor', o: 'M2', dir: 'fwd', spd: 160 }]], ['Up', 520, 40], ['Lowering', 520, 210, [{ k: 'motor', o: 'M2', dir: 'rev', spd: 140 }]],
          ['Fault', 280, 210, [{ k: 'set', v: 'liftFault', from: 'num', val: 1 }, { k: 'print', text: 'LIFT: top switch not reached in 3 s', val: '' }]]],
        trans: [
          ['Stowed', 'Raising', [{ k: 'machine', m: 'Drive', is: 'in', st: 'Hold' }]],
          ['Raising', 'Up', [{ k: 'button', n: 4, is: 'closed', ms: 20 }]],
          ['Raising', 'Fault', [{ k: 'time', sec: 3 }]],
          ['Up', 'Lowering', [{ k: 'machine', m: 'Drive', is: 'in', st: 'Back up' }]],
          ['Lowering', 'Stowed', [{ k: 'button', n: 5, is: 'closed', ms: 20 }, { k: 'time', sec: 3 }], 'or'],
        ],
        any: { x: 40, y: 210, arrows: [{ to: 'Stowed', conds: [{ k: 'machine', m: 'Match', is: 'notin', st: 'Running' }] }] },
      }, {
        name: 'Pusher',
        states: [['Ready', 40, 40], ['Push', 280, 40, [{ k: 'dout', o: 'D1' }, { k: 'change', v: 'pushes', val: 1 }]], ['Retract', 520, 40, [{ k: 'dout', o: 'D2' }]], ['Empty', 760, 40]],
        trans: [
          ['Ready', 'Push', [{ k: 'machine', m: 'Lift', is: 'in', st: 'Up' }, { k: 'button', n: 6, is: 'closed', ms: 50 }]],
          ['Push', 'Retract', [{ k: 'time', sec: 0.3 }]],
          ['Retract', 'Empty', [{ k: 'time', sec: 0.8 }, { k: 'var', v: 'pushes', op: '>=', val: 3 }]],
          ['Retract', 'Push', [{ k: 'time', sec: 0.8 }, { k: 'button', n: 6, is: 'closed' }]],
          ['Retract', 'Ready', [{ k: 'time', sec: 0.8 }]],
        ],
        any: { x: 40, y: 210, arrows: [{ to: 'Ready', conds: [{ k: 'machine', m: 'Match', is: 'notin', st: 'Running' }] }] },
      }],
      smooth: { us: 5 },
      script: [
        { ref: 'match', t: 0, input: 'US', action: 'set', value: 100 },
        { ref: 'match', t: 0, input: 'B6', action: 'off' },
        { ref: 'match', t: 0.5, input: 'US', action: 'ramp', value: 5, dur: 5000 },
        { ref: 'match', t: 5, input: 'B2', action: 'pulse', dur: 300 },
        { ref: 'trigger', trigger: { sig: 'M2', cond: 'fwd' }, delay: 1200, input: 'B4', action: 'on' },
        { ref: 'trigger', trigger: { sig: 'M2', cond: 'rev' }, delay: 100, input: 'B4', action: 'off' },
        { ref: 'trigger', trigger: { sig: 'M2', cond: 'rev' }, delay: 900, input: 'B5', action: 'on' },
        { ref: 'trigger', trigger: { sig: 'M2', cond: 'fwd' }, delay: 100, input: 'B5', action: 'off' },
        { ref: 'match', t: 6.5, input: 'B6', action: 'on' },
      ],
    }),
  ];

  // ------------------------------------------------------------------ descriptions
  function varById(p, id) { return p.vars.find(v => v.id === id); }
  function machineById(p, id) { return p.machines.find(m => m.id === id); }
  function stateById(m, id) { return m && (m.states.find(s => s.id === id) || (id === '*' && m.any ? m.any : undefined)); }
  const fmtSec = s => (Math.round(s * 1000) / 1000) + ' s';
  // An operand is a number, a sensor (pot, us, lidar, enc) or a variable ('var' plus an id).
  const clampSpd = n => Math.max(0, Math.min(255, Math.round(+n || 0)));
  const OPW = { '+': '+', '-': '−', '*': '×', '/': '÷' };
  function opnd(p, src, n, vid) { if (src === 'var') { const v = varById(p, vid); return v ? v.name : '?'; } if (SENS[src]) return SENS[src].v; if (isSw(src)) return 'button' + src.slice(1); return String(Math.round(+n || 0)); }
  // a switch as a value source: 'b2' to 'b9' reads 1 (closed) or 0 (open)
  const isSw = k => /^b[2-9]$/.test(String(k || ''));
  function setRhs(p, a, code) { const A = opnd(p, a.from || 'num', a.val, a.fv); if (!a.op) return A; return `${A} ${code ? a.op : OPW[a.op]} ${opnd(p, a.from2 || 'num', a.val2, a.fv2)}`; }
  function speedExpr(p, a, code) {
    const f = a.spdFrom || 'num';
    if (f === 'num') return String(clampSpd(a.spd));
    if (f === 'pot') return code ? 'constrain(pot / 4, 0, 255)' : 'pot ÷ 4';
    const v = varById(p, f); return v ? (code ? `constrain(${v.name}, 0, 255)` : v.name) : '?';
  }
  const ascii = t => String(t).replace(/÷/g, '/').replace(/×/g, '*').replace(/−/g, '-');
  const dynSpeed = a => a.k === 'motor' && a.spdFrom && a.spdFrom !== 'num';
  const held = c => +c.ms > 0 && !isEdge(c) ? ` for ${Math.round(+c.ms)} ms` : '';
  // a switch condition can also fire on a change: 'rise' is the pass it closes, 'fall' the pass it opens
  const isEdge = c => c.is === 'rise' || c.is === 'fall';
  const swState = c => c.is === 'rise' ? 'just closed' : c.is === 'fall' ? 'just opened' : c.is;
  function descCond(p, c) {
    switch (c.k) {
      case 'time': return `after ${fmtSec(c.sec)}`;
      case 'match': return +c.sec > 0 ? `match time ${fmtSec(c.sec)}` : 'the match starts';
      case 'track': return `track ${swState(c)}${held(c)}`;
      case 'button': return `switch ${c.n} ${swState(c)}${held(c)}`;
      case 'sensor': { const S = SENS[c.s]; if (c.vv) { const v = varById(p, c.vv); return `${S.v} ${c.op} ${v ? v.name : '?'}`; } return `${S.v} ${c.op} ${c.val}${S.unit && S.unit !== 'counts' ? ' ' + S.unit : ''}`; }
      case 'var': { const v = varById(p, c.v); if (!v) return '(missing variable)'; return v.type === 'bool' ? `${v.name} is ${c.val ? 'true' : 'false'}` : `${v.name} ${c.op} ${c.val}`; }
      case 'machine': { const m = machineById(p, c.m), s = stateById(m, c.st); if (!m || !s) return '(missing machine)'; return `${Mn(m)} ${c.is === 'in' ? 'is in' : 'is not in'} ${Sn(s)}`; }
    }
    return '?';
  }
  function descTrans(p, t) { return t.conds.length ? t.conds.map(c => descCond(p, c)).join(t.join === 'or' ? ' or ' : ' and ') : 'always'; }
  function descAct(p, a) {
    switch (a.k) {
      case 'motor': return `${OUT_LABEL[a.o]} ${a.dir === 'rev' ? 'reverse' : 'forward'} ${speedExpr(p, a, false)}`;
      case 'dout': return `${OUT_LABEL[a.o]} on`;
      case 'print': return `print "${a.text}"${a.val ? ' + ' + valName(p, a.val) : ''}`;
      case 'set': { const v = varById(p, a.v); if (isSw(a.from) && !a.op) return `${v ? v.name : '?'} = switch ${a.from.slice(1)} (1 closed, 0 open)`; return `${v ? v.name : '?'} = ${v && v.type === 'bool' ? (a.val ? 'true' : 'false') : setRhs(p, a, false)}`; }
      case 'change': { const v = varById(p, a.v); return `${v ? v.name : '?'} ${a.val < 0 ? '- ' + -a.val : '+ ' + a.val}`; }
    }
    return '?';
  }
  function valName(p, key) { if (SENS[key]) return SENS[key].v; const v = varById(p, key); return v ? v.name : '?'; }
  function ownedOutputs(m) { const s = new Set(); for (const st of m.states) for (const a of st.actions) if (a.k === 'motor' || a.k === 'dout') s.add(a.o); return OUTS.filter(o => s.has(o)); }

  // ------------------------------------------------------------------ usage scan
  function usage(p) {
    const u = { track: false, buttons: new Set(), sensors: new Set(), time: new Set(), held: new Set(), edge: new Set() };
    const touchVal = k => { if (SENS[k]) u.sensors.add(k); if (isSw(k)) u.buttons.add(+k.slice(1)); };
    for (const m of p.machines) {
      for (const t of m.trans) for (const c of t.conds) {
        if (c.k === 'track') { u.track = true; if (isEdge(c)) u.edge.add('track'); else if (+c.ms > 0) u.held.add('track'); }
        if (c.k === 'button') { u.buttons.add(+c.n); if (isEdge(c)) u.edge.add('b' + c.n); else if (+c.ms > 0) u.held.add('b' + c.n); }
        if (c.k === 'sensor') u.sensors.add(c.s);
        if (c.k === 'time') u.time.add(m.id);
        if (c.k === 'match') { u.track = true; u.edge.add('track'); u.match = true; }
      }
      for (const s of m.states) for (const a of s.actions) {
        if (a.k === 'print' && a.val) touchVal(a.val);
        if (a.k === 'set') { touchVal(a.from); if (a.op) touchVal(a.from2); }
        if (a.k === 'motor' && a.spdFrom === 'pot') u.sensors.add('pot');
      }
    }
    return u;
  }

  // ------------------------------------------------------------------ validation
  function validate(p) {
    const out = [], add = (sev, msg, ref) => out.push({ sev, msg, ref });
    const mn = new Map();
    if (p.settings && p.settings.telemetry !== false) {
      const nw = p.machines.filter(m => m.states.length).length + p.vars.length;
      if (nw > 16) add('warn', `Telemetry watches ${nw} machines and variables, but the library streams 16. The first 16 appear in the Hardware view.`, 'p');
    }
    p.vars.forEach(v => {
      if (!/^[A-Za-z_]\w*$/.test(v.name)) add('error', `Variable name "${v.name}" must start with a letter and use only letters, digits and _.`, 'p');
      else if (isReserved(v.name)) add('error', `"${v.name}" is already used by Arduino or by the generated code, so the sketch would not compile. Pick another variable name.`, 'p');
      if (p.vars.filter(x => x.name === v.name).length > 1) add('error', `Two variables are named "${v.name}".`, 'p');
    });
    // every name the generated sketch declares for a machine must be free: not an Arduino name, not a variable
    const varNames = new Set(p.vars.map(v => v.name));
    p.machines.forEach((m, i) => {
      if (!m.states.length) return;
      const N = machineNames(m, i);
      for (const id of [N.type, N.stateVar, N.since, N.enter, N.run, N.outputs]) {
        if (varNames.has(id)) add('error', `The variable "${id}" has the name the sketch uses for machine ${m.name}. Rename the variable.`, 'm:' + m.id);
      }
      for (const st of m.states) {
        const id = N.member(st);
        if (isReserved(id)) add('error', `Machine ${m.name} with state ${st.name} makes the name ${id}, which Arduino already uses. Rename the state or the machine.`, 's:' + st.id);
        else if (varNames.has(id)) add('error', `The variable "${id}" has the name the sketch uses for state ${st.name} of ${m.name}. Rename the variable.`, 's:' + st.id);
      }
    });
    if (!p.machines.length) add('error', 'Add a machine to start.', 'p');
    const owners = {};
    p.machines.forEach((m, i) => {
      const N = machineNames(m, i);
      if (mn.has(N.P)) add('error', `Machines ${MK('m', mn.get(N.P))} and ${Mn(m)} produce the same code name. Rename one.`, 'm:' + m.id);
      mn.set(N.P, m.name);
      if (p.vars.some(v => v.name === N.stateVar || v.name === N.since)) add('error', `A variable name clashes with machine ${Mn(m)}. Rename the variable.`, 'm:' + m.id);
      if (!m.states.length) { add('error', `Machine ${Mn(m)} has no states.`, 'm:' + m.id); return; }
      const seen = new Map();
      for (const s of m.states) { const k = N.member(s); if (seen.has(k)) add('error', `${MK('s', seen.get(k))} and ${Sn(s)} in ${Mn(m)} produce the same code name. Rename one.`, 's:' + s.id); seen.set(k, s.name); }
      for (const o of ownedOutputs(m)) (owners[o] = owners[o] || []).push(Mn(m));
      // reachability (arrows from ANY_STATE can lead anywhere)
      const reach = new Set([m.init]), q = [m.init];
      for (const t of m.trans) if (t.from === '*' && !reach.has(t.to)) { reach.add(t.to); q.push(t.to); }
      while (q.length) { const a = q.shift(); for (const t of m.trans) if (t.from === a && !reach.has(t.to)) { reach.add(t.to); q.push(t.to); } }
      for (const s of m.states) if (!reach.has(s.id)) add('warn', `${Mn(m)}: no arrow path leads to ${Sn(s)} from the start state, so it can never run.`, 's:' + s.id);
      for (const t of m.trans) {
        const a = stateById(m, t.from), b = stateById(m, t.to);
        if (!a || !b) { add('error', `${Mn(m)}: an arrow points to a deleted state.`, 't:' + t.id); continue; }
        for (const c of t.conds) {
          if (c.k === 'var' && !varById(p, c.v)) add('error', `${Mn(m)}: ${Sn(a)} to ${Sn(b)} checks a deleted variable.`, 't:' + t.id);
          if (c.k === 'machine') { const mm = machineById(p, c.m); if (!mm || !stateById(mm, c.st)) add('error', `${Mn(m)}: ${Sn(a)} to ${Sn(b)} checks a deleted machine or state.`, 't:' + t.id); else if (mm === m) add('warn', `${Mn(m)}: ${Sn(a)} to ${Sn(b)} checks its own machine. Use the arrows of this machine instead.`, 't:' + t.id); }
          if (c.k === 'time' && !(c.sec > 0)) add('warn', `${Mn(m)}: ${Sn(a)} to ${Sn(b)} waits 0 s, so it fires on the first check.`, 't:' + t.id);
          if (c.k === 'button' && c.n === 1) add('info', 'Switch 1 is the track circuit. Use the Track condition instead.', 't:' + t.id);
        }
        if (!t.conds.length && m.trans.some(r => r.from === t.to && r.to === t.from && !r.conds.length)) add('error', `${Mn(m)}: ${Sn(a)} and ${Sn(b)} point at each other with no conditions, so the machine flips between them on every loop.`, 't:' + t.id);
        if (t.from === '*' && !t.conds.length) add('error', `${Mn(m)}: the arrow from ANY_STATE has no condition, so it would fire on every loop. Give it a condition.`, 't:' + t.id);
        if (t.from === t.to && !t.conds.length) add('error', `${Mn(m)}: the arrow from ${Sn(a)} back to itself has no condition, so the state restarts on every loop.`, 't:' + t.id);
      }
      for (const s of m.states) {
        const outs = m.trans.filter(t => t.from === s.id);
        const firstAlways = outs.findIndex(t => !t.conds.length);
        if (firstAlways >= 0 && firstAlways < outs.length - 1) add('warn', `${Mn(m)}: in ${Sn(s)}, the arrow with no condition is checked before others, so the later arrows never fire. Move it to the end of the list.`, 's:' + s.id);
        if (!outs.length && !m.trans.some(t => t.from === '*') && s.actions.some(a => a.k === 'motor' || a.k === 'dout')) add('info', `${Mn(m)}: ${Sn(s)} turns an output on and has no way out, so that output stays on until power is removed or the track opens.`, 's:' + s.id);
      }
    });
    const vref = (id, where, ref) => { if (id && !varById(p, id)) add('error', `${where} uses a deleted variable.`, ref); };
    for (const m of p.machines) {
      for (const st of m.states) for (const a of st.actions) {
        if (a.k === 'set') { vref(a.v, `${Mn(m)}: ${Sn(st)}`, 's:' + st.id); if (a.from === 'var') vref(a.fv, `${Mn(m)}: ${Sn(st)}`, 's:' + st.id); if (a.op && a.from2 === 'var') vref(a.fv2, `${Mn(m)}: ${Sn(st)}`, 's:' + st.id);
          if (a.op === '/' && (a.from2 || 'num') === 'num' && !Math.round(+a.val2 || 0)) add('error', `${Mn(m)}: ${Sn(st)} divides by 0.`, 's:' + st.id); }
        if (a.k === 'change') vref(a.v, `${Mn(m)}: ${Sn(st)}`, 's:' + st.id);
        if ((a.k === 'motor' || a.k === 'dout') && st.actions.filter(x => (x.k === 'motor' || x.k === 'dout') && x.o === a.o).length > 1 && st.actions.find(x => x.o === a.o) === a) add('error', `${Mn(m)}: ${Sn(st)} sets ${OUT_LABEL[a.o]} twice. Remove one.`, 's:' + st.id);
        if (a.k === 'motor' && a.spdFrom && a.spdFrom !== 'num' && a.spdFrom !== 'pot') vref(a.spdFrom, `${Mn(m)}: ${Sn(st)}`, 's:' + st.id);
      }
      for (const t of m.trans) for (const c of t.conds) if (c.k === 'sensor' && c.vv) vref(c.vv, `${Mn(m)}: an arrow`, 't:' + t.id);
    }
    for (const [o, ms] of Object.entries(owners)) if (ms.length > 1) add('error', `${OUT_LABEL[o]} is used by ${ms.join(' and ')}. Each output belongs to one machine, or the machines fight over it.`, 'p');
    const u = usage(p);
    if (u.sensors.has('enc') && (u.buttons.has(2) || u.buttons.has(3))) add('warn', 'The encoder uses pins D2 and D3, which are also switches 2 and 3. Use other switches.', 'p');
    return out;
  }

  // ------------------------------------------------------------------ code generation
  const q = s => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
  function pad(s, col) { return s.length >= col ? s + '  ' : s + ' '.repeat(col - s.length); }
  function generate(p) {
    const lines = [], owners = [];
    const E = (s, o) => { for (const l of String(s).split('\n')) { lines.push(l); owners.push(o || ''); } };
    const C = (code, comment, o, col = 34) => E(comment ? pad(code, col) + '// ' + comment : code, o);
    const u = usage(p);
    const names = {};
    p.machines.forEach((m, i) => { names[m.id] = machineNames(m, i); });
    const memberOf = (m, sid) => names[m.id].member(stateById(m, sid));

    E(`// ${p.name || 'My robot'}`, 'p');
    if (Array.isArray(p.header)) for (const l of p.header) E('// ' + l, 'p');
    else {
      E('// Made with the ME2110 State Builder.', 'p');
      E(`// ${p.machines.length > 1 ? `${p.machines.length} state machines run side by side.` : 'One state machine.'} Every pass through loop() reads`, 'p');
      E('// the inputs once, then each machine checks the arrows out of its current state.', 'p');
    }
    E('#include <me2110.h>', 'p');
    E('', '');
    E('me2110 robot;', 'p');
    E('', '');
    // state declarations come first, ahead of every function: the Arduino IDE inserts its automatic
    // function prototypes just above the first function in the sketch, and enterX(State next) needs its enum declared by then.
    // All machines are declared together so any machine can check any other.
    E('// ---------- States: one list per machine ----------', 'p');
    E('// Declared above every function so the Arduino IDE can compile the functions that take a state.', 'p');
    for (const m of p.machines) {
      const N = names[m.id], mo = 'm:' + m.id;
      if (!m.states.length) continue;
      E(`enum ${N.type} { ${m.states.map(s => N.member(s)).join(', ')} };`, mo);
      C(`${N.type} ${N.stateVar} = ${memberOf(m, m.init)};`, `${m.name}: current state`, mo);
      C(`unsigned long ${N.since} = 0;`, `${m.name}: millis() when that state began`, mo);
      E('', '');
    }
    // inputs
    // each input: declarations [code, comment] and the lines that read it in loop()
    const inputs = [];
    const digitalIn = (v, label, read, key) => {
      const edge = u.edge.has(key);
      const decl = [[`int ${v} = 0;`, `${label}: 1 = closed, 0 = open`]];
      if (edge) decl.push([`int ${v}Before = 0;`, `${label} on the previous pass, to catch the change`]);
      const keep = edge ? [`${v}Before = ${v};`] : [];
      if (!u.held.has(key)) return { decl, read: [...keep, `${v} = ${read};`], init: edge ? [`${v} = ${read};`] : [] };
      const nv = 'new' + v[0].toUpperCase() + v.slice(1);
      decl.push([`unsigned long ${v}Changed = 0;`, `millis() when ${label} last opened or closed`]);
      return { decl, read: [...keep, `int ${nv} = ${read};`, `if (${nv} != ${v}) ${v}Changed = millis();`, `${v} = ${nv};`], init: edge ? [`${v} = ${read};`] : [] };
    };
    // Track hold: a dropout shorter than this many ms does not count as the track opening, so a loose plug
    // mid-match pauses the outputs (competition mode) without restarting the sequence. Only with competition
    // mode: it is what keeps every output off once the track opens, so the robot cannot run past the end
    // of the match while the sketch waits out the hold. At most 2 s.
    const trackHold = u.track && p.settings && p.settings.compMode ? Math.max(0, Math.min(2000, Math.round(+p.settings.trackHold || 0))) : 0;
    if (u.track && trackHold) {
      const t = digitalIn('track', 'track circuit', 'trackHeld()', 'track');
      t.decl[0][1] = `track circuit: 1 = closed, 0 = open. Stays 1 through dropouts shorter than ${trackHold} ms`;
      t.decl.push(['unsigned long trackSeen = 0;', 'millis() when the track last read closed'], ['unsigned long trackSince = 0;', 'millis() when this closing began'], ['int trackRaw = 0;', 'the track as the library read it last pass']);
      inputs.push(t);
    } else if (u.track) inputs.push(digitalIn('track', 'track circuit', 'robot.trackCircuit()', 'track'));
    for (const n of [...u.buttons].sort((a, b) => a - b)) inputs.push(digitalIn('button' + n, 'switch ' + n, `robot.readButton(${n})`, 'b' + n));
    const smooth = p.smooth || {}, smoothN = k => (k === 'pot' || k === 'us' || k === 'lidar') && +smooth[k] > 1 ? Math.min(50, Math.round(+smooth[k])) : 0;
    const smoothFn = k => 'smooth' + SENS[k].v[0].toUpperCase() + SENS[k].v.slice(1);
    // Library v1.3.0: a range sensor read returns the latest finished measurement without waiting, and a new
    // one arrives about every 60 ms (ultrasonic) or 33 ms (LIDAR). An average must take one sample per
    // measurement, not one per pass of loop(), or it would average copies of the same reading.
    const SAMPLE_MS = { us: 60, lidar: 35 };
    for (const k of Object.keys(SENS)) if (u.sensors.has(k)) {
      const v = SENS[k].v, n = smoothN(k);
      const decl = [[`int ${v} = 0;`, SENS[k].note + (n ? `, averaged over ${n} readings` : '')]];
      if (n && SAMPLE_MS[k]) {
        decl.push([`unsigned long ${v}At = 0;`, `millis() when the last ${v} reading was added to the average`]);
        inputs.push({ decl, read: [`if (millis() - ${v}At >= ${SAMPLE_MS[k]}) {   // the sensor has a new measurement about every ${SAMPLE_MS[k]} ms`, `  ${v}At = millis();`, `  ${v} = ${smoothFn(k)}(${SENS[k].read});`, '}'] });
      } else inputs.push({ decl, read: [`${v} = ${n ? `${smoothFn(k)}(${SENS[k].read})` : SENS[k].read};`] });
    }
    if (u.match) inputs.push({
      decl: [['unsigned long matchStart = 0;', 'millis() when the track closed'], ['unsigned long matchTime = 0;', 'ms since the track closed, 0 while it is open']],
      read: ['if (track == 1 && trackBefore == 0) matchStart = millis();   // the track just closed: the match starts', 'if (track == 1) matchTime = millis() - matchStart;', 'else matchTime = 0;'],
    });
    if (inputs.length) {
      E('// ---------- Inputs: read once at the top of every loop() ----------', 'in');
      for (const r of inputs) for (const d of r.decl) C(d[0], d[1], 'in', 38);
      E('', '');
    }
    if (trackHold) {
      E('// ---------- Track circuit, with short dropouts ignored ----------', 'in');
      E(`// Returns 1 while the track is closed, and keeps returning 1 until it has been open for ${trackHold} ms.`, 'in');
      E('// A loose plug mid-match then pauses the robot without restarting its sequence: competition mode', 'in');
      E('// still turns every output off within 20 ms, and the match clock keeps running. Timed moves lose', 'in');
      E('// the time the dropout lasted.', 'in');
      E('// Only a closing that lasted 200 ms or more is held. A brief short of the plugs during setup', 'in');
      E('// ends as soon as it opens, so it can never be mistaken for the start of the match.', 'in');
      E('int trackHeld() {', 'in');
      E('  int now = robot.trackCircuit();', 'in');
      E('  if (now == 1 && trackRaw == 0 && track == 0) trackSince = millis();   // a new closing begins', 'in');
      E('  trackRaw = now;', 'in');
      E('  if (now == 1) {', 'in');
      E('    trackSeen = millis();', 'in');
      E('    return 1;', 'in');
      E('  }', 'in');
      E(`  if (track == 1 && trackSeen - trackSince >= 200 && millis() - trackSeen < ${trackHold}) return 1;   // a dropout, not the end of the match`, 'in');
      E('  return 0;', 'in');
      E('}', 'in');
      E('', '');
    }
    for (const k of Object.keys(SENS)) {
      const n = smoothN(k); if (!u.sensors.has(k) || !n) continue;
      const v = SENS[k].v, N0 = v.toUpperCase() + '_AVG_N', guard = SENS[k].guard;
      E(`// ---------- Smoothing: moving average of the last ${n} ${v} readings ----------`, 'in');
      C(`const int ${N0} = ${n};`, 'how many readings to average', 'in', 38);
      C(`int ${v}Buf[${N0}];`, 'the most recent readings', 'in', 38);
      C(`int ${v}Count = 0;`, `readings stored so far, up to ${N0}`, 'in', 38);
      C(`int ${v}Next = 0;`, 'slot for the next reading', 'in', 38);
      if (guard) C(`int ${v}Fails = 0;`, 'failed reads in a row', 'in', 38);
      E('', 'in');
      E(guard ? `// Store a new reading and return the average. Failed reads (${k === 'lidar' ? '-1 or 8190' : '-1'}) are skipped,` : '// Store a new reading and return the average of the stored readings.', 'in');
      if (guard) E(`// and ${n} failures in a row clear the average and return -1.`, 'in');
      E(`int ${smoothFn(k)}(int raw) {`, 'in');
      if (guard) {
        E(k === 'lidar' ? '  if (raw < 0 || raw >= 8190) {' : '  if (raw < 0) {', 'in');
        E(`    ${v}Fails = ${v}Fails + 1;`, 'in');
        E(`    if (${v}Fails >= ${N0}) ${v}Count = 0;`, 'in');
        E('  } else {', 'in');
        E(`    ${v}Fails = 0;`, 'in');
      } else E('  {', 'in');
      E(`    ${v}Buf[${v}Next] = raw;`, 'in');
      E(`    ${v}Next = (${v}Next + 1) % ${N0};`, 'in');
      E(`    if (${v}Count < ${N0}) ${v}Count = ${v}Count + 1;`, 'in');
      E('  }', 'in');
      E(`  if (${v}Count == 0) return -1;`, 'in');
      E('  long sum = 0;', 'in');
      E(`  for (int i = 0; i < ${v}Count; i++) sum = sum + ${v}Buf[i];`, 'in');
      E(`  return sum / ${v}Count;`, 'in');
      E('}', 'in');
      E('', '');
    }
    if (p.vars.length) {
      E('// ---------- Variables ----------', 'p');
      for (const v of p.vars) C(v.type === 'bool' ? `bool ${v.name} = ${v.init ? 'true' : 'false'};` : `int ${v.name} = ${Math.round(+v.init || 0)};`, '', 'v:' + v.id);
      E('', '');
    }
    if (u.sensors.has('enc')) {
      E('// Encoder: the library counts pulses from pins D2 and D3.', 'in');
      E('void encHandler() {', 'in');
      E('  robot.doEncoder();', 'in');
      E('}', 'in');
      E('', '');
    }
    // machine functions
    for (const m of p.machines) {
      if (!m.states.length) continue;
      const N = names[m.id], mo = 'm:' + m.id, owned = ownedOutputs(m);
      E(`// ========== Machine: ${m.name} ==========`, mo);
      const once = st => p.settings.printStates || st.note || st.actions.some(a => a.k === 'print' || a.k === 'set' || a.k === 'change');
      E('// Switch to a new state: restart its timer' + (m.states.some(once) ? ' and run its one-time actions.' : '.'), mo);
      E(`void ${N.enter}(${N.type} next) {`, mo);
      E(`  ${N.stateVar} = next;`, mo);
      E(`  ${N.since} = millis();`, mo);
      if (m.states.some(once)) {
        E('  switch (next) {', mo);
        for (const s of m.states) {
          if (!once(s)) continue;
          const so = 's:' + s.id;
          E(`    case ${N.member(s)}:`, so);
          if (s.note) for (const l of s.note.split('\n')) E(`      // ${l}`, so);
          if (p.settings.printStates) E(`      Serial.println(${q(m.name + ' -> ' + s.name)});`, so);
          for (const a of s.actions) {
            if (a.k === 'print') {
              if (a.val) { E(`      Serial.print(${q(a.text + ' ')});`, so); E(`      Serial.println(${valName(p, a.val)});`, so); }
              else E(`      Serial.println(${q(a.text)});`, so);
            } else if (a.k === 'set') {
              const v = varById(p, a.v); if (!v) continue;
              const rhs = v.type === 'bool' ? (a.val ? 'true' : 'false') : setRhs(p, a, true);
              E(`      ${v.name} = ${rhs};`, so);
            } else if (a.k === 'change') {
              const v = varById(p, a.v); if (!v) continue;
              const n = Math.round(+a.val || 0);
              E(`      ${v.name} = ${v.name} ${n < 0 ? '-' : '+'} ${Math.abs(n)};`, so);
            }
          }
          E('      break;', so);
        }
        if (!m.states.every(once)) { E('    default:', mo); E('      break;', mo); }
        E('  }', mo);
      }
      E('}', mo);
      if (owned.length) {
        E('', '');
        E('// Set this machine\'s outputs for the current state. Runs on every loop(),', mo);
        E('// so competition mode can stop them the moment the track opens.', mo);
        E(`void ${N.outputs}() {`, mo);
        E(`  switch (${N.stateVar}) {`, mo);
        for (const s of m.states) {
          const so = 's:' + s.id;
          E(`    case ${N.member(s)}:`, so);
          for (const o of owned) {
            const a = s.actions.find(x => (x.k === 'motor' || x.k === 'dout') && x.o === o);
            if (o[0] === 'M') {
              const n = o[1];
              if (a) C(`      robot.moveMotor(${n}, ${a.dir === 'rev' ? 2 : 1}, ${speedExpr(p, a, true)});`, `Motor ${n} ${a.dir === 'rev' ? 'reverse' : 'forward'}, speed ${ascii(speedExpr(p, a, false))}`, so);
              else C(`      robot.moveMotor(${n}, 1, 0);`, `Motor ${n} stopped`, so);
            } else {
              const n = o[1];
              C(`      robot.digital(${n}, ${a ? 1 : 0});`, `DO${n} ${a ? 'on' : 'off'}`, so);
            }
          }
          E('      break;', so);
        }
        E('  }', mo);
        E('}', mo);
      }
      E('', '');
      E(`// Check the arrows out of the current state. Runs on every loop().`, mo);
      E(`void ${N.run}() {`, mo);
      if (u.time.has(m.id)) C(`  unsigned long timeInState = millis() - ${N.since};`, 'ms in the current state', mo, 50);
      const anyOuts = m.any ? m.trans.filter(t => t.from === '*' && m.states.some(x => x.id === t.to)) : [];
      if (anyOuts.length) {
        E('  // Arrows from ANY_STATE: checked first, on every loop(), whatever the current state', 'a:' + m.id);
        anyOuts.forEach(t => {
          const to = stateById(m, t.to), to_ = 't:' + t.id;
          E(`  // ANY_STATE -> ${to.name}: ${ascii(plain(descTrans(p, t)))}`, to_);
          const expr = joinConds(p, t, names);
          E(`  if (${t.join === 'or' && t.conds.length > 1 ? `(${expr})` : expr} && ${N.stateVar} != ${N.member(to)}) {`, to_);
          E(`    ${N.enter}(${N.member(to)});`, to_);
          E('    return;', to_);
          E('  }', to_);
        });
      }
      E(`  switch (${N.stateVar}) {`, mo);
      for (const s of m.states) {
        const so = 's:' + s.id;
        E(`    case ${N.member(s)}:`, so);
        const outs = m.trans.filter(t => t.from === s.id && stateById(m, t.to));
        if (!outs.length) E('      // no arrows out: the machine stays here', so);
        outs.forEach((t, k) => {
          const to = stateById(m, t.to), to_ = 't:' + t.id;
          E(`      // ${s.name} -> ${to.name}: ${ascii(plain(descTrans(p, t)))}`, to_);
          const expr = joinConds(p, t, names);
          E(`      ${k ? 'else if' : 'if'} (${expr}) {`, to_);
          E(`        ${N.enter}(${N.member(to)});`, to_);
          E('      }', to_);
        });
        E('      break;', so);
      }
      E('  }', mo);
      E('}', mo);
      E('', '');
    }
    // setup and loop
    E('void setup() {', 'p');
    E('  Serial.begin(9600);', 'p');
    if (u.sensors.has('enc')) { C('  attachInterrupt(digitalPinToInterrupt(2), encHandler, CHANGE);', 'encoder channel A', 'in', 66); C('  attachInterrupt(digitalPinToInterrupt(3), encHandler, CHANGE);', 'encoder channel B', 'in', 66); }
    if (p.settings.debounceOn !== false && +p.settings.debounce > 0) C(`  robot.debounceInputs(${Math.round(+p.settings.debounce)});`, `a switch must hold steady ${Math.round(+p.settings.debounce)} ms to count`, 'p', 38);
    if (p.settings.compMode) C('  robot.competitionMode(true);', 'outputs run only while the track is closed', 'p', 38);
    for (const r of inputs) for (const l of r.init || []) C('  ' + l, 'start from the current reading, so a switch already closed is not a change', 'in', 38);
    if (p.settings.telemetry !== false) {   // on unless turned off in ⚙ settings
      C('  robot.telemetry(true);', 'the Logic Sandbox Hardware view can stream this robot', 'p', 38);
      for (const m of p.machines) if (m.states.length) C(`  robot.watch("${names[m.id].stateVar}", ${names[m.id].stateVar});`, `${m.name} state, live in the Hardware view`, 'm:' + m.id, 38);
      for (const v of p.vars) C(`  robot.watch("${v.name}", ${v.name});`, 'live in the Hardware view', 'p', 38);
    }
    for (const m of p.machines) if (m.states.length) C(`  ${names[m.id].enter}(${memberOf(m, m.init)});`, `${m.name} starts in ${stateById(m, m.init).name}`, 'm:' + m.id, 38);
    E('}', 'p');
    E('', '');
    E('void loop() {', 'p');
    if (inputs.length) {
      E('  // 1. Read every input once', 'in');
      for (const r of inputs) for (const l of r.read) E('  ' + l, 'in');
      E('', 'p');
      E('  // 2. Each machine checks its arrows', 'p');
    }
    for (const m of p.machines) if (m.states.length) E(`  ${names[m.id].run}();`, 'm:' + m.id);
    const withOuts = p.machines.filter(m => m.states.length && ownedOutputs(m).length);
    if (withOuts.length) {
      E('', 'p');
      E(`  // ${inputs.length ? '3' : '2'}. Set the outputs for each machine's current state`, 'p');
      for (const m of withOuts) E(`  ${names[m.id].outputs}();`, 'm:' + m.id);
    }
    E('}', 'p');

    const map = {};
    owners.forEach((o, i) => { if (o) (map[o] = map[o] || []).push(i + 1); });
    const meta = {};
    for (const m of p.machines) meta[m.id] = { stateVar: names[m.id].stateVar, states: m.states.map(s => s.id) };
    return { code: lines.join('\n') + '\n', owners, map, meta };
  }
  // Join an arrow's conditions. A compound condition gets parentheses only when it sits inside an OR.
  function joinConds(p, t, names) {
    if (!t.conds.length) return 'true';
    const parts = t.conds.map(c => condCode(p, c, names));
    if (t.join === 'or' && parts.length > 1) return parts.map(x => x.includes('&&') ? `(${x})` : x).join(' || ');
    return parts.join(' && ');
  }
  function swCode(v, c) {
    if (c.is === 'rise') return `${v} == 1 && ${v}Before == 0`;
    if (c.is === 'fall') return `${v} == 0 && ${v}Before == 1`;
    const e = `${v} == ${c.is === 'open' ? 0 : 1}`;
    return +c.ms > 0 ? `${e} && millis() - ${v}Changed >= ${Math.round(+c.ms)}` : e;
  }
  function condCode(p, c, names) {
    switch (c.k) {
      case 'time': return `timeInState >= ${Math.max(0, Math.round(+c.sec * 1000))}`;
      case 'match': return +c.sec > 0 ? `matchTime >= ${Math.round(+c.sec * 1000)}` : 'track == 1';
      case 'track': return swCode('track', c);
      case 'button': return swCode('button' + c.n, c);
      case 'sensor': { const S = SENS[c.s], vv = c.vv && varById(p, c.vv), e = `${S.v} ${c.op} ${vv ? vv.name : Math.round(+c.val || 0)}`; return S.guard ? (c.s === 'lidar' ? `${S.v} >= 0 && ${S.v} < 8190 && ${e}` : `${S.v} >= 0 && ${e}`) : e; }
      case 'var': { const v = varById(p, c.v); if (!v) return 'false'; return v.type === 'bool' ? `${v.name} == ${c.val ? 'true' : 'false'}` : `${v.name} ${c.op} ${Math.round(+c.val || 0)}`; }
      case 'machine': { const m = machineById(p, c.m), s = stateById(m, c.st); if (!m || !s) return 'false'; return `${names[m.id].stateVar} ${c.is === 'in' ? '==' : '!='} ${names[m.id].member(s)}`; }
    }
    return 'false';
  }

  // ------------------------------------------------------------------ embedding the diagram in the sketch
  // The diagram travels with the sketch as a comment block, so a saved .ino can reopen in the Builder.
  const TAG0 = '/* ME2110 State Builder diagram. Open this whole sketch in the ME2110 State Builder to edit the diagram.', TAG1 = '*/';
  const TAG_OLD = '/* ME2110 State Builder diagram. Paste this whole sketch into the Logic Sandbox to reopen it.';
  const tagAt = src => { for (const t of [TAG0, TAG_OLD]) { const i = src.indexOf(t); if (i >= 0) return [i, t]; } return [-1, '']; };
  function b64(s) { return typeof btoa === 'function' ? btoa(unescape(encodeURIComponent(s))) : Buffer.from(s, 'utf8').toString('base64'); }
  function unb64(s) { return typeof atob === 'function' ? decodeURIComponent(escape(atob(s))) : Buffer.from(s, 'base64').toString('utf8'); }
  function slim(p) { const c = clone(p); delete c.desc; return c; }
  function withDiagram(code, p) {
    const data = 'SB1:' + b64(JSON.stringify(slim(p)));
    const rows = data.match(/.{1,96}/g);
    return code + '\n' + TAG0 + '\n' + rows.join('\n') + '\n' + TAG1 + '\n';
  }
  function stripDiagram(src) { const [i] = tagAt(src); return i < 0 ? src : src.slice(0, i).replace(/\n+$/, '\n'); }
  function readDiagram(src) {
    const [i, tag] = tagAt(src); if (i < 0) return null;
    const j = src.indexOf(TAG1, i + tag.length); if (j < 0) return null;
    const body = src.slice(i + tag.length, j).replace(/\s+/g, '');
    if (!body.startsWith('SB1:')) return null;
    try { return load(JSON.parse(unb64(body.slice(4)))); } catch (_) { return null; }
  }
  // Reads a stored or opened diagram object. Returns the repaired project, or null when it cannot be used.
  function load(obj) {
    try { if (!obj || typeof obj !== 'object' || !Array.isArray(obj.machines)) return null; const p = normalize(clone(obj)); bumpSeq(p); return usable(p) ? p : null; } catch (_) { return null; }
  }

  root.SandboxBuilderGen = {
    OUTS, OUT_LABEL, SENS, OPS, OP_WORD, EXAMPLES, RESERVED,
    nid, bumpSeq, clone, newState, newTrans, newMachine, newProject,
    descCond, descTrans, descAct, ownedOutputs, usage, validate, generate, machineNames,
    withDiagram, stripDiagram, readDiagram, varById, machineById, stateById,
    cleanName, normalize, repair, usable, load, isReserved, plain, tokens, speedExpr, setRhs, OPW, example, b64, unb64, isSw,
  };
})();
