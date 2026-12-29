// ME2110 Logic Sandbox: scenarios, static checks, runtime findings and stress tests.
'use strict';
const _rtmod = (typeof module !== 'undefined') ? require('./runtime.js') : window.SandboxRuntime;
const { Sim, S, MS } = _rtmod;

const MATCH_LEN = 40 * S;
const OUT_IDS = ['M1', 'M2', 'D1', 'D2', 'D3', 'D4'];
const OUT_NAME = { M1: 'Motor 1', M2: 'Motor 2', D1: 'MOSFET 1', D2: 'MOSFET 2', D3: 'MOSFET 3', D4: 'MOSFET 4' };
const sec = t => (t / S).toFixed(3) + ' s';
const fmtOut = (id, v) => (id[0] === 'M' ? (v === 0 ? 'stopped' : `${v > 0 ? 'forward' : 'reverse'} ${Math.abs(v)}`) : (v ? 'ON' : 'OFF'));

// ------------------------------------------------------------ scenarios
// cfg: {matches:[{start,end}], script, inputs, buttons, chatterMs, extra:[rows], end}
function runScenario(compiled, cfg) {
  const opts = { ...(cfg.inputs || {}) };
  if (cfg.buttons) opts.buttons = cfg.buttons;
  const sim = new Sim(compiled, opts);
  sim.scheduleMatches(cfg.matches, cfg.chatterMs || 0);
  sim.loadScript([...(cfg.script || []), ...(cfg.extra || [])], cfg.matches);
  sim.runUntil(cfg.end);
  return sim;
}
function standardMatch(startS = 2) { return [{ start: startS * S, end: startS * S + MATCH_LEN }]; }

// ------------------------------------------------------------ helpers
function enumName(info, varName, v) {
  const sv = info.stateVars.find(s => s.name === varName);
  if (sv && sv.enumName && info.enumNames && info.enumNames[sv.enumName] && v in info.enumNames[sv.enumName]) return info.enumNames[sv.enumName][v];
  return String(v);
}
function stmtLines(js) {
  const set = new Set(); const re = /L\((\d+)\)/g; let m;
  while ((m = re.exec(js))) set.add(+m[1]);
  return set;
}
function ranges(lines) {
  const a = [...lines].sort((x, y) => x - y), out = [];
  for (const l of a) { const r = out[out.length - 1]; if (r && l <= r[1] + 2) r[1] = l; else out.push([l, l]); }
  return out;
}
function valueAt(edges, t) {
  let v = 0;
  if (!edges) return 0;
  for (const e of edges) { if (e[0] <= t) v = e[1]; else break; }
  return v;
}
// commanded edges for an output within [start, start+len), relative to start
function cmdSeq(sim, id, start, len = MATCH_LEN) {
  const ed = sim.tl.cmd[id] || [];
  const out = [];
  for (const e of ed) if (e[0] >= start && e[0] < start + len) out.push({ t: e[0] - start, v: e[1], line: e[2], fn: e[3], abs: e[0] });
  return out;
}
// first divergence between two runs, comparing commanded outputs
function firstDivergence(simA, startA, simB, startB, tolUs = 100 * MS, ignore) {
  let best = null;
  for (const id of OUT_IDS) {
    const a = cmdSeq(simA, id, startA), b = cmdSeq(simB, id, startB);
    const n = Math.max(a.length, b.length);
    for (let i = 0; i < n; i++) {
      const ea = a[i], eb = b[i];
      if (ea && eb && ea.v === eb.v && Math.abs(ea.t - eb.t) <= tolUs) continue;
      if (ignore && ((ea && ignore(ea.t)) || (eb && ignore(eb.t)))) continue;
      const t = Math.min(ea ? ea.t : Infinity, eb ? eb.t : Infinity);
      if (!best || t < best.t) best = { id, t, a: ea || null, b: eb || null };
      break;
    }
  }
  return best;
}
function describeDiv(d, labelA, labelB) {
  if (!d) return '';
  const nm = OUT_NAME[d.id];
  const pa = d.a ? `${fmtOut(d.id, d.a.v)} at ${sec(d.a.t)} (line ${d.a.line})` : 'no change';
  const pb = d.b ? `${fmtOut(d.id, d.b.v)} at ${sec(d.b.t)}${d.b.line ? ` (line ${d.b.line})` : ''}` : 'no change';
  return `${nm}: ${labelA} → ${pa}; ${labelB} → ${pb}.`;
}

// ------------------------------------------------------------ Arduino IDE prototype placement
// The Arduino IDE adds a prototype for every function that lacks one and puts them all just above the
// first function in the sketch. A function whose parameters or return type use an enum, struct or class
// declared below that point then fails to compile in the IDE ("'X' was not declared in this scope"),
// even though the code is valid C++. This scan reproduces that placement.
function prototypeCheck(src) {
  // blank out comments, strings and char literals, keeping line breaks so line numbers stay right
  const clean = src.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, m => m.replace(/[^\n]/g, ' '));
  // top level text only: drop everything inside braces (keep the braces themselves)
  let top = '', depth = 0;
  for (const ch of clean) {
    if (ch === '{') { top += depth === 0 ? ch : ' '; depth++; continue; }
    if (ch === '}') { depth = Math.max(0, depth - 1); top += depth === 0 ? ch : ' '; continue; }
    top += depth === 0 || ch === '\n' ? ch : ' ';
  }
  const lineAt = i => top.slice(0, i).split('\n').length;
  const types = new Map();
  for (const m of top.matchAll(/\b(?:enum(?:\s+class|\s+struct)?|struct|class|union)\s+([A-Za-z_]\w*)\s*(?::[^{;]*)?\{/g)) if (!types.has(m[1])) types.set(m[1], lineAt(m.index));
  for (const m of top.matchAll(/\btypedef\b[^;]*?\b([A-Za-z_]\w*)\s*;/g)) if (!types.has(m[1])) types.set(m[1], lineAt(m.index + m[0].length - 1));
  if (!types.size) return [];
  const KW = new Set(['if', 'for', 'while', 'switch', 'return', 'sizeof', 'else']);
  const defs = [], protos = new Set();
  for (const m of top.matchAll(/(^|[;}\n])\s*((?:[A-Za-z_][\w:<>,*&\s]*?[\s*&]))([A-Za-z_]\w*)\s*\(([^()]*)\)\s*(?:const\s*)?([{;])/g)) {
    const ret = m[2].trim(), name = m[3];
    if (!ret || KW.has(name) || /\b(?:enum|struct|class|union|typedef|return|else)\s*$/.test(ret) || /=/.test(m[4])) continue;
    if (m[5] === ';') protos.add(name);
    else defs.push({ name, ret, params: m[4], line: lineAt(m.index + m[0].length - m[0].slice(m[1].length).trimStart().length) });
  }
  if (!defs.length) return [];
  const first = Math.min(...defs.map(d => d.line)), firstFn = defs.find(x => x.line === first).name, bad = [];
  for (const d of defs) {
    if (protos.has(d.name)) continue;
    // "enum State x" names the type itself, so it compiles wherever the prototype lands
    const words = (d.ret + ' ' + d.params).replace(/\b(?:enum|struct|class|union)\s+[A-Za-z_]\w*/g, ' ').match(/[A-Za-z_]\w*/g) || [];
    const late = [...new Set(words)].filter(w => types.has(w) && types.get(w) > first);
    if (late.length) bad.push({ d, t: late[0] });
  }
  if (!bad.length) return [];
  const { d, t } = bad[0], proto = x => `${x.d.ret} ${x.d.name}(${x.d.params.trim().replace(/\s+/g, ' ')});`;
  const fns = bad.map(x => x.d.name + '()'), tps = [...new Set(bad.map(x => x.t))];
  const listOf = a => a.length < 3 ? a.join(' and ') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
  const out = [{ sev: 'error', id: 'proto', lines: [...new Set([...bad.map(x => x.d.line), ...tps.map(x => types.get(x)), first])].sort((a, b) => a - b),
    title: `The Arduino IDE will not compile ${bad.length > 1 ? fns.length + ' functions' : fns[0]}: ${listOf(tps)} ${tps.length > 1 ? 'are' : 'is'} declared after the first function`,
    msg: `The sandbox runs this sketch, but the Arduino IDE stops with "'${t}' was not declared in this scope". The IDE writes a prototype for each function and places them all just above the first function in the sketch, ${firstFn}() on line ${first}. ${listOf(tps)} ${tps.length > 1 ? 'are' : 'is'} declared lower (line${tps.length > 1 ? "s" : ""} ${listOf(tps.map(x => types.get(x)))}), so the prototype${bad.length > 1 ? 's' : ''} for ${listOf(fns)} use${bad.length > 1 ? '' : 's'} a type that does not exist yet. Fix: move the declaration${tps.length > 1 ? 's' : ''} of ${listOf(tps)} above line ${first}, or write ${bad.length > 1 ? 'each prototype' : 'the prototype'} yourself just below the declaration: ${bad.map(proto).join(' ')}` }];
  return out;
}

// ------------------------------------------------------------ static checks
function staticChecks(src, compiled) {
  const info = compiled.info, F = [];
  for (const w of info.warnings || []) F.push({ sev: 'warn', id: 'code-' + w.id, title: w.title, lines: [w.line], msg: w.msg });
  const lines = src.split('\n');
  F.push(...prototypeCheck(src));
  // call graph from loop and ISRs
  const reach = (root) => { const seen = new Set([root]), st = [root]; while (st.length) { const f = st.pop(); for (const c of info.calls) if (c.from === f && !seen.has(c.to)) { seen.add(c.to); st.push(c.to); } } return seen; };
  const fromLoop = reach('loop');
  const fromSetup = reach('setup');
  // delay in loop path
  const delays = info.libCalls.filter(c => c.name === 'delay' && fromLoop.has(c.fn));
  for (const d of delays) {
    const v = d.args && d.args[0];
    if (v === undefined || v >= 10) {
      F.push({ sev: 'warn', id: 'delay', title: `delay(${v === undefined ? '…' : v}) runs inside loop()`, lines: [d.line],
        msg: `While delay() runs, the Teensy ignores every input and cannot change any output${v !== undefined ? ` for ${v} ms` : ''}. Use a millis() timer instead (see "Non-Blocking Code" in the manual).` });
    }
  }
  // while(!Serial)
  lines.forEach((l, i) => {
    if (/while\s*\(\s*!\s*Serial\s*\)/.test(l)) F.push({ sev: 'warn', id: 'serialwait', title: 'while(!Serial) waits for a computer that is never connected', lines: [i + 1],
      msg: 'This line waits until a computer opens the Serial Monitor. On the track the robot runs from the power supplies with no computer connected, so the sketch waits at this line indefinitely and never responds to activation.' });
  });
  // inputs read in setup
  for (const r of info.setupReads) {
    if (!fromSetup.has(r.fn) || fromLoop.has(r.fn)) continue;
    const what = r.what.startsWith('button') ? `readButton(${r.what.slice(6)})` : r.what === 'track' ? 'trackCircuit()' : r.what === 'pot' ? 'readPOT()' : r.what === 'ultrasonic' ? 'readUltrasonic()' : 'readLIDAR()';
    F.push({ sev: 'info', id: 'setupread', title: `${what} is read once in setup()`, lines: [r.line],
      msg: 'setup() runs once, when the power supplies are connected during the setup window. A value saved here describes the robot while it was being placed and gauged, not during the match. Read the input when the decision is made, or capture it when that state begins.' });
  }
  // outputs commanded on with no off anywhere
  for (let ch = 1; ch <= 4; ch++) {
    const w = info.writes.filter(x => x.kind === 'digital' && x.ch === ch);
    if (!w.length) continue;
    const ons = w.filter(x => x.val === 1), offOrVar = w.filter(x => x.val !== 1);
    if (ons.length && !offOrVar.length) F.push({ sev: 'warn', id: 'neveroff', title: `MOSFET ${ch} is turned on but never off`, lines: ons.map(x => x.line),
      msg: `No line in the sketch turns MOSFET ${ch} off. Competition mode cuts it when the track opens, but it turns back on as soon as the track closes again, including at the start of the next match.` });
  }
  for (let m = 1; m <= 2; m++) {
    const w = info.writes.filter(x => x.kind === 'motor' && x.ch === m);
    if (!w.length) continue;
    const runs = w.filter(x => x.val !== 0), stops = w.filter(x => x.val === 0 || x.val === undefined);
    if (runs.length && !stops.length) F.push({ sev: 'warn', id: 'neverstop', title: `Motor ${m} is started but never stopped`, lines: runs.map(x => x.line),
      msg: `No moveMotor(${m}, …, 0) appears in the sketch. Competition mode stops it when the track opens, but it restarts as soon as the track closes again.` });
  }
  // raw writes to library pins
  const LIBP = new Set([4, 5, 6, 7, 22, 23, 28, 29, 30, 31, 32, 33]);
  for (const c of info.libCalls) if ((c.name === 'digitalWrite' || c.name === 'analogWrite') && c.args && LIBP.has(c.args[0]))
    F.push({ sev: 'warn', id: 'raw', title: `${c.name}(${c.args[0]}, …) bypasses the library`, lines: [c.line],
      msg: 'This drives a board output directly. Competition mode cannot turn it off. Use robot.digital() or robot.moveMotor().' });
  // encoder + readButton(2/3)
  const encAttached = info.libCalls.some(c => c.name === 'attachInterrupt' && c.args && (c.args[0] === 2 || c.args[0] === 3));
  const btn23 = info.setupReads.filter(r => r.what === 'button2' || r.what === 'button3');
  if (encAttached && btn23.length) F.push({ sev: 'info', id: 'shared', title: 'D2/D3 used for both the encoder and buttons', lines: btn23.map(r => r.line),
    msg: 'Encoder interrupts are attached to D2/D3, and the sketch also reads them as buttons. Every switch change also runs the encoder handler. The manual recommends choosing one role.' });
  // competition mode
  if (!info.libCalls.some(c => c.name === 'robot.competitionMode') && info.writes.length)
    F.push({ sev: 'info', id: 'nocomp', title: 'Competition mode is not enabled', lines: [],
      msg: 'Outputs run whenever the sketch commands them, even with the track open. During the setup window, any output the code turns on is a false start. Add robot.competitionMode(true) in setup().' });
  // uncalled functions
  const called = new Set(info.calls.map(c => c.to));
  const isrs = new Set(info.libCalls.filter(c => c.name === 'attachInterrupt').map(c => c.fnArg));
  for (const [name, f] of Object.entries(info.funcs)) {
    if (name === 'setup' || name === 'loop' || called.has(name)) continue;
    if (new RegExp(`\\b${name}\\b\\s*[,)]`).test(src.replace(new RegExp(`\\b${name}\\s*\\(`, 'g'), ''))) continue; // used as ISR/timer callback
    F.push({ sev: 'info', id: 'uncalled', title: `${name}() is never called`, lines: [f.line], msg: 'This function is defined, but no line calls it.' });
  }
  return F;
}

// ------------------------------------------------------------ runtime findings
function runtimeFindings(sim, compiled, matches) {
  const info = compiled.info, F = [];
  const m0 = matches[0];
  if (sim.error) {
    F.push({ sev: 'error', id: 'runtime', title: 'The sketch stopped with an error', lines: sim.error.line ? [sim.error.line] : [], msg: sim.error.message, t: sim.now });
  }
  // short-lived states
  for (const sv of info.stateVars) {
    const ed = sim.tl.state[sv.name] || [];
    for (let i = 1; i < ed.length - 1; i++) {
      const [t, v, line] = ed[i], [t2, , line2] = ed[i + 1];
      if (t < m0.start || t > m0.end) continue;
      if (t2 - t <= 2 * MS) {
        F.push({ sev: 'warn', id: 'shortstate', title: `${sv.name} was ${enumName(info, sv.name, v)} for ${Math.round((t2 - t) / MS)} ms`, lines: [line, line2], t,
          msg: `Entered on line ${line} at ${sec(t - m0.start)} into the match, and left on line ${line2} on the next pass through loop(). If this state is meant to last, check the timer it compares against: it may not have been reset when the state began.` });
        break;
      }
    }
  }
  // loop rate
  const byB = new Map(sim.tl.loops.map(b => [b.b, b]));
  const inMatch = [];
  for (let k = Math.ceil(m0.start / (100 * MS)); (k + 1) * 100 * MS <= Math.min(m0.end, sim.now); k++) inMatch.push(byB.get(k) || { b: k, n: 0, max: 0 });
  if (inMatch.length) {
    const slow = inMatch.filter(b => b.n < 10);
    if (slow.length >= 10) {
      const worst = Object.entries(sim.blockByLine).sort((a, b) => b[1].total - a[1].total)[0];
      const minHz = Math.min(...inMatch.map(b => b.n * 10));
      F.push({ sev: 'warn', id: 'slowloop', title: minHz === 0 ? `loop() stalled for ${(slow.length / 10).toFixed(1)} s during the match` : `loop() slowed to ${minHz} Hz during the match`, lines: worst ? [+worst[0]] : [],
        msg: `A robot loop must run at 100 Hz or faster, so that every input is read at least every 10 ms. ${worst ? `The largest wait is ${worst[1].what} on line ${worst[0]}: ${(worst[1].total / S).toFixed(1)} s in total over ${worst[1].count} calls (up to ${(worst[1].max / MS).toFixed(0)} ms each).` : ''}` });
    }
  }
  // serial flood
  const perLine = {};
  for (const [t, , line] of sim.tl.serial) if (t >= m0.start && t <= m0.end) perLine[line] = (perLine[line] || 0) + 1;
  const top = Object.entries(perLine).sort((a, b) => b[1] - a[1])[0];
  if (top && top[1] / 40 > 100) F.push({ sev: 'info', id: 'flood', title: `Serial line ${top[0]} prints ${Math.round(top[1] / 40)} times per second`, lines: [+top[0]],
    msg: 'Output at this rate is too fast to read and obscures other messages. Print only when a value changes, or at most every 100 ms.' });
  // outputs on before match start (after setup) or after match end
  for (const id of OUT_IDS) {
    const ed = sim.tl.sig[id] || [];
    const pre = ed.find(e => e[0] > 0 && e[0] < m0.start && e[1] !== 0);
    if (pre) F.push({ sev: 'warn', id: 'premove', title: `${OUT_NAME[id]} turned on before the match started`, lines: pre[2] ? [pre[2]] : [], t: pre[0],
      msg: `${OUT_NAME[id]} went ${fmtOut(id, pre[1])} at ${sec(pre[0])} after power was connected, before activation. During setup this is a false start: the robot must be deactivated and static until the track closes, and it would have to be gauged again.` });
    const v = valueAt(ed, m0.end + 200 * MS);
    if (v !== 0) {
      const last = [...ed].reverse().find(e => e[0] <= m0.end + 200 * MS);
      F.push({ sev: 'warn', id: 'postmove', title: `${OUT_NAME[id]} is still on after the match ended`, lines: last && last[2] ? [last[2]] : [], t: m0.end,
        msg: `${OUT_NAME[id]} is ${fmtOut(id, v)} 0.2 s after the track opened. Motors and solenoids must be unpowered and the robot static at the end of the 40 s run, or the run is disqualified.` });
    }
  }
  // nothing moved
  const moved = OUT_IDS.some(id => (sim.tl.sig[id] || []).some(e => e[0] >= m0.start && e[0] <= m0.end && e[1] !== 0));
  if (!sim.error && !moved) F.push({ sev: 'warn', id: 'nomove', title: 'No output turned on during the match', lines: [],
    msg: 'Neither motor nor any MOSFET switched on in 40 s. Check the start condition and the inputs the sketch is waiting on.' });
  // notes from the runtime
  for (const n of sim.notes.values()) F.push({ sev: n.kind === 'divzero' || n.kind === 'rawwrite' || n.kind === 'isrdelay' || n.kind === 'notimer' || n.kind === 'comprepeat' ? 'warn' : 'info', id: 'note-' + n.kind, title: n.msg.split('. ')[0] + '.', lines: n.line ? [n.line] : [], msg: n.msg + (n.count > 1 ? ` (happened ${n.count} times)` : ''), t: n.t });
  // coverage
  const all = stmtLines(compiled.js);
  const never = [...all].filter(l => !sim.cov[l]);
  if (never.length && !sim.error) {
    const rs = ranges(never);
    F.push({ sev: 'info', id: 'coverage', title: `${never.length} line${never.length > 1 ? 's' : ''} never ran`, lines: never,
      msg: `${never.length === 1 ? 'Line' : 'Lines'} ${rs.map(r => (r[0] === r[1] ? r[0] : `${r[0]}–${r[1]}`)).join(', ')} never executed in this run. They are marked with a red bar and a \u201cnever ran\u201d tag in the editor. That is expected for branches this run did not need, but check any timeout, fallback or state that this run was expected to reach.` });
  }
  return F;
}

// ------------------------------------------------------------ stress tests
function stressTests(compiled, script, inputs) {
  const info = compiled.info;
  // Noise is random; comparisons between runs need identical sensor data, so stress tests run noise-free.
  inputs = { ...(inputs || {}) };
  inputs.us = { ...(inputs.us || {}), noise: false };
  inputs.lidar = { ...(inputs.lidar || {}), noise: false };
  inputs.switchBounce = false;   // random bounce would also make runs differ
  const base = { script, inputs };
  const M = standardMatch(2);
  const baseline = runScenario(compiled, { ...base, matches: M, end: M[0].end + 3 * S });
  const results = [];
  // A sketch that commands outputs before the track ever closes is free-running (e.g. the kit test sketches).
  const freeRunning = OUT_IDS.some(id => (baseline.tl.cmd[id] || []).some(e => e[0] > 0 && e[0] < M[0].start && e[1] !== 0));
  const skipFree = () => ({ status: 'skip', summary: 'Skipped: this sketch drives outputs without waiting for the track, so track-timing tests do not apply.', lines: [] });
  const add = (name, desc, fn) => {
    try { results.push({ name, desc, ...fn() }); }
    catch (e) { results.push({ name, desc, status: 'error', summary: 'Test could not run: ' + e.message, lines: [] }); }
  };
  if (baseline.error) {
    return [{ name: 'Clean match', desc: 'One 40 s match with clean track contacts.', status: 'error', summary: baseline.error.message, lines: [baseline.error.line] }];
  }
  add('Clean match', 'One 40 s match with clean track contacts and the input script.', () => {
    const F = runtimeFindings(baseline, compiled, M).filter(f => f.sev !== 'info');
    return F.length ? { status: 'flag', summary: F.map(f => f.title).join('; '), lines: F.flatMap(f => f.lines).slice(0, 6) } : { status: 'pass', summary: 'No warnings in a clean match.', lines: [] };
  });
  // Between the trials the robot is placed back at the start, so what it senses of the field reads as it did
  // before match 1: the range sensors and the switches the input script changes go back to their power-on
  // values at 46 s. Its own mechanism (potentiometer, encoder) and the sketch's memory carry over.
  add('Second match, no reset', 'Two matches without disconnecting power, as in consecutive sprint trials. Between them the robot is placed back at the start, so the range sensors and switches read as they did before match 1.', () => {
    if (freeRunning) return skipFree();
    const MM = [{ start: 2 * S, end: 42 * S }, { start: 50 * S, end: 90 * S }];
    const s0 = new Sim(compiled, { ...(base.inputs || {}), ...(base.buttons ? { buttons: base.buttons } : {}) });
    const touched = new Set((base.script || []).map(r => r.input));
    const reset = [{ ref: 'power', t: 46, input: 'US', action: 'set', value: s0.inputs.us.cm }, { ref: 'power', t: 46, input: 'LIDAR', action: 'set', value: s0.inputs.lidar.mm }];
    for (let n = 2; n <= 9; n++) if (touched.has('B' + n)) reset.push({ ref: 'power', t: 46, input: 'B' + n, action: s0.buttons[n] ? 'on' : 'off' });
    const sim = runScenario(compiled, { ...base, matches: MM, extra: [...(base.extra || []), ...reset], end: 93 * S });
    if (sim.error) return { status: 'flag', summary: `Match 2 stopped with an error: ${sim.error.message}`, lines: [sim.error.line] };
    const d = firstDivergence(baseline, M[0].start, sim, MM[1].start);
    const leftovers = [];
    for (const id of OUT_IDS) {
      const ed = sim.tl.sig[id] || [];
      const on = ed.find(e => e[0] >= MM[1].start && e[0] <= MM[1].start + 100 * MS && e[1] !== 0 && !e[2]);
      if (on) {
        const lastCmd = [...(sim.tl.cmd[id] || [])].reverse().find(e => e[0] <= on[0]);
        if (lastCmd && lastCmd[0] < MM[1].start) leftovers.push(`${OUT_NAME[id]} switched on the moment match 2 began, from a command left over from match 1 (line ${lastCmd[2]}).`);
      }
    }
    if (!d && !leftovers.length) return { status: 'pass', summary: 'Match 2 commanded the same outputs at the same times as match 1.', lines: [] };
    const lines = [d && d.b && d.b.line, d && d.a && d.a.line].filter(Boolean);
    return { status: 'flag', summary: [...leftovers, d ? `Match 2 differs from match 1. ${describeDiv(d, 'match 1', 'match 2')} Look for variables or states that are not reset when a match starts. (If the robot is always power-cycled between matches, this may not matter.)` : ''].join(' ').trim(), lines, sim, at: MM[1].start };
  });
  // Two dropouts at 15 s: 50 ms (a loose banana plug) and 0.5 s (a robot bumped off the track for a moment).
  // The result names the shortest one that changed the sequence.
  add('Track dropout mid-match', 'The track contact opens at 15 s: first for 50 ms, like a loose banana plug, then for 0.5 s, like a robot bumped off the track for a moment.', () => {
    if (freeRunning) return skipFree();
    for (const [ms, label] of [[50, '50 ms'], [500, '0.5 s']]) {
      const extra = [{ ref: 'match', t: 15.0, input: 'TRACK', action: 'off' }, { ref: 'match', t: 15 + ms / 1000, input: 'TRACK', action: 'on' }];
      const sim = runScenario(compiled, { ...base, matches: M, extra, end: M[0].end + 3 * S });
      if (sim.error) return { status: 'flag', summary: `With a ${label} dropout: ${sim.error.message}`, lines: [sim.error.line] };
      const d = firstDivergence(baseline, M[0].start, sim, M[0].start);
      if (d) {
        const lead = ms === 50 ? 'The 50 ms dropout changed the sequence.' : 'The sketch tolerated a 50 ms dropout, but a 0.5 s dropout changed the sequence.';
        const fix = ms === 50 ? 'Check the response of the sketch when trackCircuit() reads 0 during the match.' : 'The sketch treats a 0.5 s opening as the end of the match. If a bump should not restart the robot, wait longer before treating the track as open (in the State Builder: Track dropout tolerance, in the diagram settings).';
        return { status: 'flag', summary: `${lead} ${describeDiv(d, 'clean', 'with dropout')} ${fix}`, lines: [d.b && d.b.line].filter(Boolean), sim, at: M[0].start };
      }
    }
    return { status: 'pass', summary: 'The sketch kept its sequence through dropouts of 50 ms and 0.5 s. Outputs paused for the dropouts only.', lines: [] };
  });
  // Two shorts of the banana plugs: 10 s before activation, then 0.5 s before (a hand still near the
  // robot as the track closes). The second catches a sketch that counts the short as the start of the match.
  add('Bump before the match', 'The banana plugs short for 15 ms while being handled during setup: 10 s before activation, then 0.5 s before.', () => {
    if (freeRunning) return skipFree();
    const MB = standardMatch(12);
    for (const before of [10, 0.5]) {
      const tb = 12 - before;
      const extra = [{ ref: 'power', t: tb, input: 'TRACK', action: 'pulse', dur: 15 }];
      const sim = runScenario(compiled, { ...base, matches: MB, extra, end: MB[0].end + 3 * S });
      if (sim.error) return { status: 'flag', summary: sim.error.message, lines: [sim.error.line] };
      const d = firstDivergence(baseline, M[0].start, sim, MB[0].start);
      const earlyPhys = OUT_IDS.some(id => (sim.tl.sig[id] || []).some(e => e[0] > tb * S && e[0] < MB[0].start && e[1] !== 0));
      if (!d && earlyPhys) return { status: 'flag', summary: `A 15 ms short ${before} s before activation made outputs move during setup, which is a false start and requires gauging again. Enable competition mode, and make the start condition ignore short pulses.`, lines: [] };
      if (!d) continue;
      const st = info.stateVars.map(sv => (sim.tl.state[sv.name] || []).find(e => e[0] >= tb * S && e[0] < (tb + 0.2) * S)).find(Boolean);
      const why = before > 1
        ? 'Check whether the start condition latches on a short pulse (it should ignore pulses shorter than a real activation, or reset if the track opens again), and whether any timer runs from power-up instead of from activation.'
        : 'The sketch interpreted the short circuit as the start of the match and did not reset before the real start, so its sequence ran early. Make the start ignore closings shorter than about 0.2 s.';
      return { status: 'flag', summary: `A 15 ms short ${before} s before activation changed the run. ${st ? `The sketch started its sequence during the bump (line ${st[2]}). ` : ''}${describeDiv(d, 'clean', 'after bump')} ${why}`, lines: [st && st[2], d.b && d.b.line].filter(Boolean), sim, at: MB[0].start };
    }
    return { status: 'pass', summary: 'Shorts 10 s and 0.5 s before activation did not affect the match.', lines: [] };
  });
  add('Long wait before activation', 'Power is connected 3 minutes before activation, as during the setup window and the wait for the start.', () => {
    if (freeRunning) return skipFree();
    const ML = standardMatch(180);
    const sim = runScenario(compiled, { ...base, matches: ML, end: ML[0].end + 3 * S });
    if (sim.error) return { status: 'flag', summary: sim.error.message, lines: [sim.error.line] };
    const earlyPhys = OUT_IDS.map(id => (sim.tl.sig[id] || []).find(e => e[0] > 0.5 * S && e[0] < ML[0].start && e[1] !== 0)).find(Boolean);
    if (earlyPhys) return { status: 'flag', summary: `An output turned on ${sec(earlyPhys[0])} after power was connected, before activation${earlyPhys[2] ? ` (line ${earlyPhys[2]})` : ''}. During setup this is a false start.`, lines: [earlyPhys[2]].filter(Boolean), sim, at: earlyPhys[0] };
    const d = firstDivergence(baseline, M[0].start, sim, ML[0].start);
    if (!d) return { status: 'pass', summary: 'The run was the same after a 3-minute wait.', lines: [] };
    return { status: 'flag', summary: `A 3-minute wait before activation changed the run. ${describeDiv(d, 'short wait', 'long wait')} Check for timers measured from power-up (millis() since setup()) instead of from the moment the track closed.`, lines: [d.b && d.b.line, d.a && d.a.line].filter(Boolean), sim, at: ML[0].start };
  });
  add('Contact bounce at the start', 'The track contact bounces for 20 ms as the circuit closes.', () => {
    if (freeRunning) return skipFree();
    const sim = runScenario(compiled, { ...base, matches: M, chatterMs: 20, end: M[0].end + 3 * S });
    if (sim.error) return { status: 'flag', summary: sim.error.message, lines: [sim.error.line] };
    const d = firstDivergence(baseline, M[0].start, sim, M[0].start, 150 * MS);
    if (!d) return { status: 'pass', summary: 'The start was clean despite contact bounce.', lines: [] };
    return { status: 'flag', summary: `Contact bounce changed the run. ${describeDiv(d, 'clean', 'with bounce')}`, lines: [d.b && d.b.line].filter(Boolean), sim, at: M[0].start };
  });
  const usesUS = info.setupReads.some(r => r.what === 'ultrasonic'), usesL = info.setupReads.some(r => r.what === 'lidar');
  if (usesUS || usesL) add('Range sensor unplugged', `${[usesUS && 'readUltrasonic()', usesL && 'readLIDAR()'].filter(Boolean).join(' and ')} return${usesUS && usesL ? '' : 's'} -1 for the whole match, as with a loose sensor wire.`, () => {
    const inp = { ...(inputs || {}), us: { ...((inputs && inputs.us) || {}), unplugged: true }, lidar: { ...((inputs && inputs.lidar) || {}), unplugged: true } };
    const sim = runScenario(compiled, { script: script.filter(r => r.input !== 'US' && r.input !== 'LIDAR'), inputs: inp, matches: M, end: M[0].end + 3 * S });
    if (sim.error) return { status: 'flag', summary: sim.error.message, lines: [sim.error.line] };
    // A machine is stuck when it stops changing state well before it did in the normal run.
    // Skipping a state through a timeout or fallback is the goal, so that alone passes with a note.
    const stuck = [], skipped = [];
    for (const sv of info.stateVars) {
      const inM = e => e[0] >= M[0].start && e[0] <= M[0].end;
      const bE = (baseline.tl.state[sv.name] || []).filter(inM), sE = (sim.tl.state[sv.name] || []).filter(inM);
      const reached = new Set(sE.map(e => e[1]));
      const missing = [...new Set(bE.map(e => e[1]))].filter(v => !reached.has(v));
      if (!missing.length) continue;
      const lastB = bE.length ? bE[bE.length - 1][0] : M[0].start, lastS = sE.length ? sE[sE.length - 1][0] : M[0].start;
      const names = missing.map(v => enumName(info, sv.name, v)).join(', ');
      if (lastS < lastB - S) { const last = (sim.tl.state[sv.name] || []).filter(e => e[0] <= M[0].end).pop(); stuck.push(`${sv.name} never reached ${names}; it stopped at ${enumName(info, sv.name, last ? last[1] : 0)}${last && last[2] ? ` (set on line ${last[2]})` : ''}.`); }
      else skipped.push(`${sv.name} skipped ${names}`);
    }
    const moved = OUT_IDS.some(id => (sim.tl.cmd[id] || []).some(e => e[0] >= M[0].start && e[1] !== 0));
    const baseMoved = OUT_IDS.some(id => (baseline.tl.cmd[id] || []).some(e => e[0] >= M[0].start && e[1] !== 0));
    const lostMotion = baseMoved && !moved;
    if (!stuck.length && !lostMotion) return { status: 'pass', summary: skipped.length ? `A fallback kept the sequence going with the sensor returning -1 (${skipped.join('; ')}).` : 'The sketch completed its sequence with the sensor returning -1.', lines: [] };
    const onlyHere = [...stmtLines(compiled.js)].filter(l => sim.cov[l] && !baseline.cov[l]);
    const rs = ranges(onlyHere).map(r => (r[0] === r[1] ? `${r[0]}` : `${r[0]}–${r[1]}`));
    return { status: 'flag', summary: `With the sensor returning -1: ${stuck.join(' ')}${lostMotion ? ' No output turned on.' : ''}${rs.length ? ` Lines ${rs.join(', ')} ran only in this case; start there.` : ''} Check that any timeout or fallback can still run when the reading is -1.`, lines: onlyHere, sim, at: M[0].start };
  });
  const btns = [...new Set(info.setupReads.filter(r => /^button[2-9]$/.test(r.what)).map(r => +r.what.slice(6)))];
  if (btns.length) add('Switch held during setup', `Each switch the sketch reads (${btns.map(b => 'button ' + b).join(', ')}) is held closed when power is connected, as while the robot is handled and positioned, and released when the match starts.`, () => {
    const out = [];
    for (const b of btns) {
      const extra = [{ ref: 'match', t: 0, input: 'B' + b, action: 'off' }];
      const sim = runScenario(compiled, { ...base, matches: M, buttons: { [b]: true }, extra, end: M[0].end + 3 * S });
      if (sim.error) { out.push(`Button ${b}: ${sim.error.message}`); continue; }
      const d = firstDivergence(baseline, M[0].start, sim, M[0].start);
      if (d) out.push(`Button ${b}: ${describeDiv(d, 'normal', 'held during setup')}`);
    }
    if (!out.length) return { status: 'pass', summary: 'Switch positions during setup did not change the match.', lines: [] };
    const sr = info.setupReads.filter(r => r.fn === 'setup').map(r => r.line);
    return { status: 'flag', summary: out.join(' ') + ' The behavior of the sketch depends on the switch position when power was connected during setup.', lines: sr };
  });
  return results;
}

const api = { prototypeCheck, runScenario, standardMatch, staticChecks, runtimeFindings, stressTests, enumName, stmtLines, OUT_IDS, OUT_NAME, fmtOut, sec, MATCH_LEN };
if (typeof module !== 'undefined') module.exports = api;
if (typeof window !== 'undefined') window.SandboxChecks = api;
