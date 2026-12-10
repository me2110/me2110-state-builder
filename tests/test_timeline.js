// Headless tests for Timeline mode: node tests/test_timeline.js
// Every example converts to a State Builder project, validates, compiles, runs a match, and each block
// drives its output inside its window. Start conditions wait, halt conditions stop for good, and a
// timeline survives the trip through the sketch.
require('../src/buildergen.js'); require('../src/timelinegen.js');
const G = globalThis.SandboxBuilderGen, TG = globalThis.SandboxTimelineGen;
const { compile } = require('../src/compiler.js');
const { Sim, S } = require('../src/runtime.js');
const C = require('../src/checks.js');
let fail = 0;
const ok = (cond, msg) => { if (!cond) { fail++; console.log('  FAIL', msg); } else console.log('  ok  ', msg); };

function run(tl, script, opts) {
  const p = TG.toProject(tl), g = G.generate(p);
  const errs = G.validate(p).filter(x => x.sev === 'error');
  if (errs.length) { console.log('  project errors', errs.map(e => G.plain(e.msg))); fail++; }
  const c = compile(g.code);
  const M = C.standardMatch(1);
  const sim = new Sim(c, { pot: 512, buttons: {}, ...(opts || {}) });
  sim.scheduleMatches(M, 0); sim.loadScript(script || [], M); sim.runUntil(45 * S);
  if (sim.error) { console.log('  RUNTIME ERROR', sim.error.line, sim.error.message); fail++; }
  return { p, g, c, sim, M };
}
// times (match seconds) when an output turned on and off
function spans(r, sig) {
  const m0 = r.M[0].start, out = []; let on = null;
  for (const e of r.sim.tl.sig[sig] || []) { const v = !!e[1]; const t = (e[0] - m0) / S; if (v && on === null) on = t; if (!v && on !== null) { out.push([+on.toFixed(2), +t.toFixed(2)]); on = null; } }
  if (on !== null) out.push([+on.toFixed(2), null]);
  return out;
}
const near = (a, b) => Math.abs(a - b) < 0.05;

for (const tl of TG.EXAMPLES) {
  console.log('\n=====', tl.name);
  const v = TG.validate(tl).filter(x => x.sev === 'error');
  ok(!v.length, 'timeline validates' + (v.length ? ': ' + v.map(x => x.msg).join(' | ') : ''));
  const r = run(tl);
  ok(C.prototypeCheck(r.g.code).length === 0, 'Arduino IDE prototype check');
  const round = TG.readTimeline(TG.withTimeline(r.g.code, tl));
  ok(round && G.generate(TG.toProject(round)).code === r.g.code, 'timeline round trip through the sketch');
  ok(/robot\.competitionMode\(true\)/.test(r.g.code) && /robot\.telemetry\(true\)/.test(r.g.code), 'competition mode and telemetry on');
}

console.log('\n===== Drive out and back: windows');
{
  const r = run(TG.EXAMPLES[0]);
  const m1 = spans(r, 'M1'), m2 = spans(r, 'M2');
  console.log('  M1', JSON.stringify(m1), 'M2', JSON.stringify(m2));
  ok(m1.length === 2 && near(m1[0][0], 0.5) && near(m1[0][1], 4.5) && near(m1[1][0], 8) && near(m1[1][1], 12), 'Motor 1 runs 0.5 to 4.5 s, then 8 to 12 s');
  ok(m2.length === 1 && near(m2[0][0], 5) && near(m2[0][1], 7), 'Motor 2 runs 5 to 7 s');
  ok(/MOTOR_1/.test(r.g.code), 'shared Motor 1 gets an output machine');
}

console.log('\n===== Start condition waits inside the window; halt is permanent');
{
  const tl = TG.EXAMPLES[1];
  // switch 4 closes at 3.0 s (LIFT halts), ultrasonic ramps down to 10 cm by 6 s (APPROACH halts at 15 cm)
  const script = [{ ref: 'match', t: 3, input: 'B4', action: 'on' }, { ref: 'match', t: 0, input: 'US', action: 'set', value: 100 }, { ref: 'match', t: 1, input: 'US', action: 'ramp', value: 10, dur: 5000 }, { ref: 'match', t: 7, input: 'US', action: 'set', value: 100 }];
  const r = run(tl, script);
  const m1 = spans(r, 'M1'), m2 = spans(r, 'M2'), d1 = spans(r, 'D1');
  console.log('  M1', JSON.stringify(m1), 'M2', JSON.stringify(m2), 'D1', JSON.stringify(d1));
  ok(m1.length === 1 && near(m1[0][0], 0) && m1[0][1] > 4 && m1[0][1] < 6, 'APPROACH halts when the ultrasonic reads under 15 cm');
  ok(m2.length === 1 && near(m2[0][0], 2) && near(m2[0][1], 3), 'LIFT halts when switch 4 closes');
  ok(d1.length === 1 && near(d1[0][0], 6) && near(d1[0][1], 9), 'PUSH starts at 6 s, switch 4 already closed');
  // switch 4 closes late, at 7.5 s: PUSH starts then and still ends at 9 s
  const r2 = run(tl, [{ ref: 'match', t: 7.5, input: 'B4', action: 'on' }]);
  const d2 = spans(r2, 'D1');
  ok(d2.length === 1 && near(d2[0][0], 7.5) && near(d2[0][1], 9), 'a late start condition starts the block late, and it still ends on time: ' + JSON.stringify(d2));
  // switch 4 never closes: PUSH never runs (SKIPPED)
  const r3 = run(tl, []);
  ok(spans(r3, 'D1').length === 0, 'a start condition that never comes true skips the block');
  const sv = r3.g.meta[tl.blocks[2].id].stateVar, st = r3.sim.tl.state[sv] || [];
  const names = TG.blockMeta(tl, r3.g)[tl.blocks[2].id].states;
  ok(st.some(e => names[e[1]] === 's'), 'PUSH ends in SKIPPED');
  // halt is permanent: the ultrasonic recovers at 7 s but APPROACH does not restart
  ok(m1.length === 1, 'a halted block stays off when the halt condition clears');
}

console.log('\n===== Normal match or rewind');
{
  const tl = TG.EXAMPLES[2];
  ok(!TG.validate(tl).some(x => x.sev === 'error'), 'REWIND may overlap SPOOL_OUT on Motor 2: one waits for switch 6 closed, the other for it open');
  ok(!tl.pre.length && tl.blocks.every(b => b.start.conds.every(c => c.k === 'button' && +c.n === 6)), 'the example uses switch 6 itself, no saved reading');
  const a = run(tl, [], { buttons: { 6: false } });
  const close = (got, want) => got.length === want.length && got.every((g, i) => near(g[0], want[i][0]) && near(g[1], want[i][1]));   // the start depends on the debounce window by a few ms
  ok(close(spans(a, 'M1'), [[0.5, 4.5], [10, 14]]) && close(spans(a, 'M2'), [[5, 9]]), 'switch 6 open: the normal match runs: M1 ' + JSON.stringify(spans(a, 'M1')) + ' M2 ' + JSON.stringify(spans(a, 'M2')));
  const b = run(tl, [{ ref: 'match', t: 6, input: 'B5', action: 'on' }], { buttons: { 6: true } });
  ok(spans(b, 'M1').length === 0, 'switch 6 closed: the robot does not drive');
  const m2 = spans(b, 'M2');
  ok(m2.length === 1 && near(m2[0][0], 0) && near(m2[0][1], 6) && (b.sim.tl.sig.M2 || []).some(e => e[1] < 0), 'switch 6 closed: REWIND reverses Motor 2 until the home switch closes: ' + JSON.stringify(m2));
  // conditions that can both be true are still flagged as an overlap
  const t2 = TG.clone(tl); t2.blocks.find(x => x.name === 'REWIND').start.conds = [{ k: 'button', n: 4, is: 'closed' }];
  ok(TG.validate(t2).some(x => x.sev === 'error' && /both drive Motor 2/.test(x.msg)), 'REWIND waiting for switch 4 can overlap SPOOL_OUT, so it is an error');
  // saved readings still work as modes
  const t3 = TG.clone(tl); t3.pre = [{ id: 'v900', name: 'rewind', src: 'b6' }];
  t3.blocks.forEach(x => { x.start.conds = [{ k: 'var', v: 'v900', op: '==', val: x.name === 'REWIND' ? 1 : 0 }]; });
  ok(!TG.validate(t3).some(x => x.sev === 'error'), 'saved readings rewind == 0 and rewind == 1 also make separate modes');
}

console.log('\n===== Outputs stay off before the track closes');
{
  const tl = TG.newTimeline('t'); tl.blocks.push(TG.newBlock(tl, 'M1', 0, 0, 3));
  const r = run(tl);
  const first = (r.sim.tl.sig.M1 || []).find(e => e[1]);
  ok(first && first[0] >= r.M[0].start, 'a block at 0 s starts when the track closes, not at power on');
  // a second match without a power cycle runs the block again
  const p = TG.toProject(tl), c = compile(G.generate(p).code);
  const M = [{ start: 2 * S, end: 42 * S }, { start: 50 * S, end: 90 * S }], sim = new Sim(c, { buttons: {} }); sim.scheduleMatches(M, 0); sim.runUntil(M[1].end + 2 * S);
  const ons = (sim.tl.sig.M1 || []).filter(e => e[1]).map(e => e[0]);
  ok(ons.some(t => t >= M[1].start && t < M[1].start + S), 'the block runs again in the next match');
}

console.log('\n===== Validation');
{
  const tl = TG.newTimeline('t');
  tl.blocks.push(TG.newBlock(tl, 'M1', 0, 0, 5), TG.newBlock(tl, 'M1', 1, 4, 8), TG.newBlock(tl, 'D1', 2, 38, 41));
  const v = TG.validate(tl);
  ok(v.some(x => x.sev === 'error' && /both drive Motor 1/.test(x.msg)), 'overlap on one output is an error');
  ok(v.some(x => x.sev === 'error' && /match ends at 40 s/.test(x.msg)), 'a block past 40 s is an error');
  tl.blocks[1].name = tl.blocks[0].name;
  ok(TG.validate(tl).some(x => /Two blocks are named/.test(x.msg)), 'duplicate names are an error');
}

// ---- a 50 ms track dropout mid-match must not restart the timeline
console.log('track dropout');
for (const ex of TG.EXAMPLES) {
  const res = C.stressTests(compile(G.generate(TG.toProject(TG.clone(ex))).code), [], {}).find(t => t.name === 'Track dropout mid-match');
  ok(res && res.status === 'pass', `${ex.name}: the sequence carries on through a dropout`);
  const bump = C.stressTests(compile(G.generate(TG.toProject(TG.clone(ex))).code), [], {}).find(t => t.name === 'Bump before the match');
  ok(bump && bump.status === 'pass', `${ex.name}: a 15 ms short 10 s or 0.5 s before the start does not shift the timeline: ${bump && bump.summary.slice(0, 90)}`);
}

// ---- damaged and older saves: repaired or refused, never an exception
console.log('damaged saves');
{
  const base = () => TG.clone(TG.EXAMPLES[1]);
  const cases = {
    'no saved readings list (older save)': t => { delete t.pre; },
    'block with no output': t => { delete t.blocks[0].o; },
    'block with no conditions lists': t => { t.blocks[0].start = { join: 'and' }; delete t.blocks[0].halt; },
    'condition on an unknown sensor': t => { t.blocks[0].halt.conds = [{ k: 'sensor', s: 'nope', op: '<', val: 'x' }]; },
    'null condition and null block': t => { t.blocks[0].halt.conds = [null]; t.blocks.push(null); },
    'two blocks with one id': t => { t.blocks[1].id = t.blocks[0].id; },
    'every block unnamed': t => { t.blocks.forEach(b => { b.name = ''; }); },
    'times that are not numbers': t => { t.blocks[0].t0 = 'abc'; t.blocks[0].t1 = null; },
    'switch 99': t => { t.blocks[0].halt.conds = [{ k: 'button', n: 99, is: 'closed' }]; },
  };
  for (const [name, breakIt] of Object.entries(cases)) {
    const t = base(); breakIt(t);
    let out = null, threw = false;
    try { out = TG.fromJson(JSON.stringify(t)); } catch (_) { threw = true; }
    let runs = false;
    if (out) { try { const g = G.generate(TG.toProject(out)); compile(g.code); runs = true; } catch (_) { } }
    ok(!threw && out && runs && out.blocks.length >= 3, `${name}: opens repaired, generates and compiles`);
  }
  ok(TG.fromJson('{"kind":"timeline","blocks":"nope"}') === null && TG.load(null) === null && TG.load({ blocks: 5 }) === null, 'not a timeline: refused, no exception');
  const kept = TG.fromJson(JSON.stringify(TG.EXAMPLES[2]));
  ok(JSON.stringify(kept.blocks.map(b => [b.name, b.o, b.t0, b.t1, b.start.conds.length, b.halt.conds.length])) === JSON.stringify(TG.EXAMPLES[2].blocks.map(b => [b.name, b.o, b.t0, b.t1, b.start.conds.length, b.halt.conds.length])), 'a good timeline is unchanged by loading');
}

console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
