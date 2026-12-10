// Names the Arduino IDE's compiler rejects must be refused by the simulator and the builders too,
// so a clean simulation is never followed by a confusing upload error: node tests/test_names.js
const { compile } = require('../src/compiler.js');
let fail = 0;
const ok = (cond, msg) => { if (!cond) { fail++; console.log('  FAIL', msg); } else console.log('  ok  ', msg); };
const H = '#include <me2110.h>\nme2110 robot;\n';
const compiles = src => { try { const c = compile(src); return !(c.errors && c.errors.length); } catch (_) { return false; } };
const message = src => { try { compile(src); return ''; } catch (e) { return e.message; } };

for (const n of ['class', 'or', 'new', 'PI', 'HIGH', 'LED_BUILTIN', 'B101', 'A0', 'index', 'y1', 'min', 'abs', 'Serial', 'millis'])
  ok(!compiles(`${H}int ${n} = 0;\nvoid setup(){}\nvoid loop(){}\n`), `global variable named ${n} is refused`);
for (const n of ['HIGH', 'PI', 'new'])
  ok(!compiles(`${H}void setup(){}\nvoid loop(){ int ${n} = 0; }\n`), `local variable named ${n} is refused`);
for (const n of ['index', 'y1', 'min', 'count', 'time', 'state', 'speed'])
  ok(compiles(`${H}void setup(){}\nvoid loop(){ int ${n} = 0; ${n} = ${n} + 1; }\n`), `local variable named ${n} is allowed`);
for (const n of ['count', 'state', 'speed', 'distance', 'target', 'step', 'mode', 'timer', 'start', 'done'])
  ok(compiles(`${H}int ${n} = 0;\nvoid setup(){}\nvoid loop(){ ${n} = ${n} + 1; }\n`), `global variable named ${n} is allowed`);
ok(!compiles(`${H}enum S { LOW, MID };\nvoid setup(){}\nvoid loop(){}\n`), 'enum member named LOW is refused');
ok(!compiles(`${H}void round() {}\nvoid setup(){}\nvoid loop(){}\n`), 'function named round is refused');
ok(/Rename it/.test(message(`${H}int index = 0;\nvoid setup(){}\nvoid loop(){}\n`)), 'the message says to rename');

if (require('fs').existsSync(require('path').join(__dirname, '../src/buildergen.js'))) {
  require('../src/buildergen.js'); require('../src/timelinegen.js');
  const G = globalThis.SandboxBuilderGen, TG = globalThis.SandboxTimelineGen;
  for (const n of ['class', 'PI', 'index', 'A0', 'trackHeld', 'matchTime']) {
    const tl = TG.clone(TG.EXAMPLES[2]); tl.pre = [{ id: 'v901', name: n, src: 'b6' }];
    ok(TG.validate(tl).some(x => x.sev === 'error' && x.msg.includes(`"${n}"`)), `Timeline: saved reading named ${n} is an error`);
    const p = G.clone(G.EXAMPLES[2]); p.vars = [{ id: 'v900', name: n, type: 'int', init: 0 }];
    ok(G.validate(G.normalize(p)).some(x => x.sev === 'error' && x.msg.includes(`"${n}"`)), `State Builder: variable named ${n} is an error`);
  }
  { const p = G.newProject('X'); p.machines[0].name = 'LED'; p.machines[0].states[0].name = 'BUILTIN';
    ok(G.validate(G.normalize(p)).some(x => x.sev === 'error' && x.msg.includes('LED_BUILTIN')), 'State Builder: machine LED with state BUILTIN is an error'); }
  { const p = G.newProject('X'); p.machines[0].name = 'DRIVE'; p.vars = [{ id: 'v901', name: 'driveState', type: 'int', init: 0 }];
    ok(G.validate(G.normalize(p)).some(x => x.sev === 'error' && x.msg.includes('driveState')), 'State Builder: variable named like a machine state variable is an error'); }
  ok(!G.validate(G.normalize(G.clone(G.EXAMPLES[4]))).some(x => x.sev === 'error'), 'the Full robot example still has no errors');
}
console.log(fail ? `\n${fail} FAILED` : '\nall passed'); process.exit(fail ? 1 : 0);
