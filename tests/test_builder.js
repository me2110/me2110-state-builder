// Headless tests for the State Builder code generator: node test_builder.js
const fs = require('fs');
require('../src/buildergen.js');
const G = globalThis.SandboxBuilderGen;
const { compile } = require('../src/compiler.js');
const { Sim, S } = require('../src/runtime.js');
const C = require('../src/checks.js');

const projects = [...G.EXAMPLES];
let fail = 0;
for (const p of projects) {
  console.log('\n=====', p.name);
  const v = G.validate(p);
  for (const x of v) console.log('  validate', x.sev, x.msg);
  const g = G.generate(p);
  const file = require('path').join(require('os').tmpdir(), 'builder_' + p.name.replace(/\W+/g, '_') + '.ino');
  fs.writeFileSync(file, g.code);
  let c;
  try { c = compile(g.code); } catch (e) { console.log('  COMPILE ERROR line', e.line, e.message); console.log(g.code.split('\n').map((l, i) => (i + 1) + ': ' + l).join('\n')); fail++; continue; }
  if (c.info.warnings && c.info.warnings.length) console.log('  compiler warnings', JSON.stringify(c.info.warnings));
  const M = C.standardMatch(2);
  const sim = new Sim(c, { pot: 512, buttons: {} });
  sim.scheduleMatches(M, 0);
  sim.loadScript(p.script || [], M);
  sim.runUntil(45 * S);
  if (sim.error) { console.log('  RUNTIME ERROR', sim.error.line, sim.error.message); fail++; }
  const ev = [];
  for (const [id, edges] of Object.entries(sim.tl.sig)) if (!id.startsWith('LED')) for (const e of edges) if (e[0] > 0) ev.push([e[0], id, e[1], e[2]]);
  ev.sort((a, b) => a[0] - b[0]);
  for (const e of ev) console.log('  ', (e[0] / S).toFixed(3).padStart(8), e[1].padEnd(4), String(e[2]).padStart(4), 'line', e[3]);
  console.log('  states:', Object.keys(sim.tl.state).join(', '), '| stateVars:', c.info.stateVars.map(s => s.name).join(', '));
  const F = C.runtimeFindings(sim, c, M);
  for (const f of [...C.staticChecks(g.code, c), ...F]) console.log('  finding', f.sev, f.title);
  const round = G.readDiagram(G.withDiagram(g.code, p));
  if (!round || G.generate(round).code !== g.code) { console.log('  DIAGRAM ROUND TRIP FAILED'); fail++; }
  console.log('  code lines', g.code.split('\n').length, 'embedded block lines', G.withDiagram(g.code, p).split('\n').length - g.code.split('\n').length);
}
// Edge conditions: 'rise' fires once per close and 'fall' once per open, however long the switch is held.
for (const is of ['rise', 'fall']) {
  const p = JSON.parse(JSON.stringify(G.EXAMPLES.find(e => e.name === 'Count switch presses')));
  p.machines = [p.machines[0]];
  p.machines[0].trans[0].conds = [{ k: 'button', n: 2, is }];
  p.machines[0].trans[1].conds = [];
  p.script = [{ ref: 'match', t: 2, input: 'B2', action: 'pulse', dur: 200 }, { ref: 'match', t: 4, input: 'B2', action: 'pulse', dur: 200 },
    { ref: 'match', t: 6, input: 'B2', action: 'pulse', dur: 200 }, { ref: 'match', t: 10, input: 'B2', action: 'pulse', dur: 5000 }];
  const g = G.generate(p);
  const need = is === 'rise' ? 'button2 == 1 && button2Before == 0' : 'button2 == 0 && button2Before == 1';
  if (!g.code.includes(need) || !g.code.includes('button2Before = button2;')) { console.log('  EDGE CODE MISSING', is); fail++; continue; }
  const c = compile(g.code), M = C.standardMatch(1), sim = new Sim(c, { pot: 512, buttons: {} });
  sim.scheduleMatches(M, 0); sim.loadScript(p.script, M); sim.runUntil(45 * S);
  const n = sim.prog.globals().presses;
  console.log(`\n===== switch 2 ${is === 'rise' ? 'just closed' : 'just opened'}: ${n} counted for 4 presses, one held 5 s`);
  if (n !== 4 || sim.error) { console.log('  EDGE COUNT WRONG', n, sim.error && sim.error.message); fail++; }
  if (G.descTrans ? !/just (closed|opened)/.test(G.descTrans(p, p.machines[0].trans[0])) : false) { console.log('  EDGE LABEL WRONG'); fail++; }
}
// ---- damaged and older saves: repaired or refused, never an exception
console.log('damaged saves');
{
  const chk = (cond, msg) => { if (!cond) { fail++; console.log('  FAIL', msg); } else console.log('  ok  ', msg); };
  const base = () => G.clone(G.EXAMPLES[1]);
  const cases = {
    'machine with no states': p => { delete p.machines[0].states; },
    'arrow to a deleted state': p => { p.machines[0].trans[0].to = 'gone'; },
    'no settings, no variables': p => { delete p.settings; delete p.vars; },
    'start state that does not exist': p => { p.machines[0].init = 'gone'; },
    'null machine, null arrow, null action': p => { p.machines.push(null); p.machines[0].trans.push(null); p.machines[0].states[0].actions.push(null); },
    'arrows list missing': p => { delete p.machines[0].trans; },
  };
  for (const [name, breakIt] of Object.entries(cases)) {
    const p = base(); breakIt(p);
    let out = null, threw = false;
    try { out = G.load(JSON.parse(JSON.stringify(p))); } catch (_) { threw = true; }
    let runs = false;
    if (out) { try { compile(G.generate(out).code); runs = true; } catch (_) { } }
    chk(!threw && out && runs, `${name}: opens repaired, generates and compiles`);
  }
  chk(G.load(null) === null && G.load({ machines: 5 }) === null && G.load('x') === null, 'not a diagram: refused, no exception');
  for (const ex of G.EXAMPLES) chk(G.generate(G.load(G.clone(ex))).code === G.generate(G.normalize(G.clone(ex))).code, `${ex.name}: a good diagram generates the same code after loading`);
}
console.log(fail ? `\n${fail} FAILED` : '\nall passed');
