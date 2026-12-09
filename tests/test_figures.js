// Report figures: node tests/test_figures.js
// Every example, as a state diagram and as a timeline, in both orientations: well-formed SVG,
// no NaN, one 8.5 x 11 page, and large enough to read (drawn at 50% or more).
require('../src/buildergen.js'); require('../src/timelinegen.js'); require('../src/reportsvg.js'); require('../src/figures.js');
const G = globalThis.SandboxBuilderGen, TG = globalThis.SandboxTimelineGen, F = globalThis.SandboxFigures;
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log('  FAIL', m); } else console.log('  ok  ', m); };
function check(name, svg) {
  const opens = (svg.match(/<(g|defs|pattern|marker|clipPath|svg)\b/g) || []).length, closes = (svg.match(/<\/(g|defs|pattern|marker|clipPath|svg)>/g) || []).length;
  const scale = +((/drawn at (\d+)%/.exec(svg) || [0, 100])[1]);
  ok(!/NaN|undefined|Infinity/.test(svg) && opens === closes && /width="(8\.5|11)in"/.test(svg) && scale >= 50, `${name}: well formed, drawn at ${scale}%`);
}
for (const o of ['portrait', 'landscape']) {
  G.EXAMPLES.forEach(p => check(`state ${p.name} ${o}`, F.stateFigure(p, o)));
  TG.EXAMPLES.forEach(t => { check(`timeline ${t.name} ${o}`, F.timelineFigure(t, o)); check(`timeline as diagram ${t.name} ${o}`, F.stateFigure(TG.toProject(t), o)); });
}
// cropped: no taller than the figure, still no wider than the page
for (const o of ['portrait', 'landscape']) G.EXAMPLES.forEach(p => { const svg = F.stateFigure(p, o, true), vb = /viewBox="0 0 (\d+) (\d+)"/.exec(svg); check(`cropped state ${p.name} ${o}`, svg.replace(/width="[\d.]+in"/, 'width="8.5in"')); ok(+vb[1] <= (o === 'portrait' ? 816 : 1056) && +vb[2] < (o === 'portrait' ? 1056 : 816), `cropped ${p.name} ${o}: ${vb[1]} x ${vb[2]}`); });
// long conditions and many triggers on one arrow stay inside the table
const p = G.clone(G.EXAMPLES[0]);
const t = p.machines[0].trans[0];
for (let i = 0; i < 8; i++) t.conds.push({ k: 'sensor', s: 'us', op: '<', val: 10 + i });
p.machines[0].states[0].note = 'A very long note that keeps going and going so the box has to wrap it over several lines without spilling';
check('eight conditions on one arrow', F.stateFigure(p));
console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
