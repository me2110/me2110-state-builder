// Library v1.3.0 inputs in the simulator: timer-sampled switches and range sensor reads that do not
// wait. Mirrors the firmware's desktop test (me2110/extras/hosttest): node tests/test_inputs.js
const { compile } = require('../src/compiler.js');
const { S, MS } = require('../src/runtime.js');
const C = require('../src/checks.js');
let fail = 0;
const ok = (cond, msg) => { if (!cond) { fail++; console.log('  FAIL', msg); } else console.log('  ok  ', msg); };
const M = [{ start: 2 * S, end: 42 * S }];
const run = (src, extra, inputs) => C.runScenario(compile(src), { script: [], inputs: { switchBounce: false, us: { noise: false }, lidar: { noise: false }, ...(inputs || {}) }, matches: M, extra: extra || [], end: 12 * S });
const H = '#include <me2110.h>\nme2110 robot;\n';
// counts closures of switch 4 in the variable presses, with a loop() that takes slowMs per pass
const counter = (windowMs, slowMs) => `${H}int presses = 0;\nint last = 0;\nvoid setup() { robot.debounceInputs(${windowMs}); robot.telemetry(true); robot.watch("presses", presses); }\nvoid loop() {\n  int now = robot.readButton(4);\n  if (now == 1 && last == 0) presses = presses + 1;\n  last = now;\n  ${slowMs ? `delay(${slowMs});` : ''}\n}\n`;
const presses = sim => sim.prog.globals().presses;
const pulse = (t, dur) => ({ ref: 'match', t, input: 'B4', action: 'pulse', dur });

console.log('switches');
ok(presses(run(counter(5, 30), [pulse(1.007, 10)])) === 1, '10 ms closure, loop() every 30 ms, window 5: counted once');
ok(presses(run(counter(5, 45), [pulse(1.03, 10), pulse(1.13, 10), pulse(1.23, 10)])) === 3, 'three 10 ms closures 100 ms apart, loop() every 45 ms: all three counted');
ok(presses(run(counter(5, 30), [pulse(1.007, 3)])) === 0, '3 ms closure is ignored as bounce');
ok(presses(run(counter(10, 0), [pulse(1.007, 10)])) === 0, '10 ms closure with a 10 ms window is ignored: the window must be shorter than the closure');
ok(presses(run(counter(5, 0), [pulse(1.0, 300)])) === 1, 'a held switch counts once');
for (const slow of [30, 100]) { // a switch read in two places in one slow pass: both reads see the closure, once
  const src = `${H}int a = 0;\nint b = 0;\nint lastA = 0;\nint lastB = 0;\nvoid setup() { robot.debounceInputs(15); robot.telemetry(true); robot.watch("a", a); robot.watch("b", b); }\nvoid loop() {\n  int x = robot.readButton(4);\n  int y = robot.readButton(4);\n  if (x == 1 && lastA == 0) a = a + 1;\n  if (y == 1 && lastB == 0) b = b + 1;\n  lastA = x;\n  lastB = y;\n  delay(${slow});\n}\n`;
  const g = run(src, [1.003, 1.311, 1.619, 1.927, 2.235, 2.543].map(t => pulse(t, 25))).prog.globals();
  ok(g.a === 6 && g.b === 6, `six 25 ms closures read twice per pass, loop() every ${slow} ms: first read counted ${g.a}, second ${g.b}`);
}
{ // the sketch stops reading the switch for a while: a closure in that gap is not reported late
  const src = `${H}int presses = 0;\nint last = 0;\nvoid setup() { robot.debounceInputs(5); robot.telemetry(true); robot.watch("presses", presses); }\nvoid loop() {\n  if (millis() > 3500 && millis() < 4500) { delay(1); return; }\n  int now = robot.readButton(4);\n  if (now == 1 && last == 0) presses = presses + 1;\n  last = now;\n}\n`;
  ok(presses(run(src, [pulse(2.0, 10)])) === 0, 'closure while the sketch was not reading the switch is not reported late');
}

console.log('range sensors');
const rate = (call, inputs) => { const sim = run(`${H}int d = 0;\nvoid setup() { robot.competitionMode(true); }\nvoid loop() { d = ${call}; robot.digital(1, d >= 0 && d < 30 ? 1 : 0); }\n`, [], inputs); return { hz: sim.loopCount / 12, sim }; };
{ const r = rate('robot.readUltrasonic()', { us: { cm: 100, noise: false } }); ok(r.hz > 900, `readUltrasonic() every pass, target at 100 cm: ${Math.round(r.hz)} passes per second`); }
{ const r = rate('robot.readUltrasonic()', { us: { noTarget: true, noise: false } }); ok(r.hz > 900, `readUltrasonic() every pass, nothing in range: ${Math.round(r.hz)} passes per second`); }
{ const r = rate('robot.readLIDAR()', { lidar: { mm: 400, noise: false } }); ok(r.hz > 850, `readLIDAR() every pass: ${Math.round(r.hz)} passes per second`); }
{ const r = rate('robot.readLIDAR()', { lidar: { unplugged: true, noise: false } }); ok(r.hz > 850 && !(r.sim.tl.sig.D1 || []).some(e => e[1]), `readLIDAR() unplugged: ${Math.round(r.hz)} passes per second and -1 is never treated as close`); }
{ // the reading follows a target that moves in, and the output reacts
  const sim = run(`${H}void setup() { robot.competitionMode(true); }\nvoid loop() { int d = robot.readUltrasonic(); robot.digital(1, d >= 0 && d < 30 ? 1 : 0); }\n`, [{ ref: 'match', t: 1, input: 'US', action: 'ramp', value: 10, dur: 2000 }], { us: { cm: 100, noise: false } });
  const on = (sim.tl.sig.D1 || []).find(e => e[1] === 1);
  ok(on && on[0] > 3 * S && on[0] < 5.3 * S, `MOSFET 1 turns on as the target passes 30 cm (${on ? (on[0] / S).toFixed(2) : 'never'} s)`);
}
{ // several reads in one pass return the same measurement, and the sandbox says so
  const sim = run(`${H}void setup() {}\nvoid loop() { long sum = 0; for (int i = 0; i < 5; i++) sum = sum + robot.readUltrasonic(); delay(5); }\n`, [], { us: { cm: 80, noise: false } });
  ok([...sim.notes.values()].some(n => n.kind === 'sameread'), 'five reads in one pass of loop() raise the "same measurement" note');
}

console.log('new-reading checks');
// n: how often the check was true, bad: how many of those reads were -1, over about 6 s in the match
const ready = (body, inputs, slow) => { const sim = run(`${H}int n = 0;\nint bad = 0;\nint d = 0;\nvoid setup() { robot.telemetry(true); robot.watch("n", n); robot.watch("bad", bad); robot.watch("d", d); }\nvoid loop() {\n  if (millis() > 6000) return;\n${body}\n${slow ? `  delay(${slow});\n` : ''}}\n`, [], inputs); return { ...sim.prog.globals(), sim }; };
const US = '  if (robot.ultrasonicReady()) { n = n + 1; d = robot.readUltrasonic(); if (d < 0) bad = bad + 1; }', LI = US.replace('ultrasonicReady', 'lidarReady').replace('readUltrasonic', 'readLIDAR');
const has = (r, kind) => [...r.sim.notes.values()].some(x => x.kind === kind);
{ const r = ready(US, { us: { cm: 100, noise: false } }); ok(r.n >= 85 && r.n <= 101 && r.bad === 0 && r.d >= 99, `ultrasonicReady() alone keeps the sensor going: ${r.n} new readings in 5.7 s`); ok(!has(r, 'sameread') && !has(r, 'readytwice'), 'check then read raises no note'); }
{ const r = ready('  d = robot.readUltrasonic();\n  if (robot.ultrasonicReady()) n = n + 1;', { us: { cm: 100, noise: false } }); ok(r.n >= 85 && r.n <= 101, `reading first, then checking: ${r.n} new readings`); }
{ const r = ready(US, { us: { noTarget: true, noise: false } }); ok(r.bad === r.n && r.n >= 85 && r.n <= 101, `nothing in range: each missed echo counts once (${r.bad})`); }
{ const r = ready(US, { us: { cm: 100, noise: false } }, 300); ok(r.n >= 16, `loop() every 300 ms: every check has a new reading (${r.n})`); }
{ const r = ready(LI, { lidar: { mm: 400, noise: false } }); ok(r.n >= 155 && r.n <= 175 && r.bad === 0 && r.d === 400, `lidarReady() alone keeps the sensor going: ${r.n} new readings`); }
{ const r = ready(LI, { lidar: { unplugged: true, noise: false } }); ok(r.bad === r.n && r.n >= 150 && r.n <= 175, `LIDAR unplugged: misses arrive at the measurement rate (${r.bad})`); }
{ const r = ready('  if (robot.ultrasonicReady()) n = n + 1;\n  if (robot.ultrasonicReady()) bad = bad + 1;', { us: { cm: 100, noise: false } }); ok(r.bad === 0 && has(r, 'readytwice'), 'checking in two places in one pass raises a note'); }
console.log(fail ? `\n${fail} FAILED` : '\nall passed'); process.exit(fail ? 1 : 0);
