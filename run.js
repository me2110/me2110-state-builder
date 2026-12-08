// headless runner: node run.js <sketch> [scenario]
const { compile } = require('./src/compiler.js');
const { Sim, S, MS } = require('./src/runtime.js');
const fs = require('fs');
const f = process.argv[2], scen = process.argv[3] || 'clean';
const c = compile(fs.readFileSync(f, 'utf8'));
const M = { start: 2 * S, end: 42 * S };
let matches = [M], script = [], opts = {}, end = 45 * S, chatter = 0;
if (scen === 'two') { matches = [M, { start: 50 * S, end: 90 * S }]; end = 93 * S; }
if (scen === 'bump') { script = [{ ref: 'power', t: 1.0, input: 'TRACK', action: 'pulse', dur: 15 }]; matches = [{ start: 20 * S, end: 60 * S }]; end = 63 * S; }
if (scen === 'color') { opts.buttons = { 3: true }; }
const sim = new Sim(c, opts);
sim.scheduleMatches(matches, chatter);
sim.loadScript(script, matches);
const t0 = Date.now();
sim.runUntil(end);
const wall = Date.now() - t0;
if (sim.error) console.log('ERROR line', sim.error.line, sim.error.message, sim.error.internal ? sim.error.internal.stack : '');
const ms = t => (t / 1000).toFixed(1).padStart(9);
const ev = [];
for (const [id, edges] of Object.entries(sim.tl.sig)) for (const e of edges) if (e[0] > 0 && !id.startsWith('LED')) ev.push([e[0], id, e[1], e[2], e[3]]);
ev.sort((a, b) => a[0] - b[0]);
for (const e of ev) console.log(ms(e[0]), 'ms', e[1].padEnd(6), String(e[2]).padStart(5), ' line', e[3], e[4]);
console.log('states:'); for (const [k, v] of Object.entries(sim.tl.state)) console.log(' ', k, v.filter(x=>x[0]>0).map(x => `${(x[0]/1000).toFixed(0)}:${x[1]}@${x[2]}`).join(' '));
console.log('loops', sim.loopCount, 'serial lines', sim.serialCount, 'wall ms', wall);
for (const n of sim.notes.values()) console.log('NOTE', n.kind, 'line', n.line, n.msg, 'x' + n.count);
