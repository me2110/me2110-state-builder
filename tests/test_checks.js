const path = require('path');
const ROOT = path.join(__dirname, '..');
// every .ino under examples/ (the demos and the kit test sketches)
const sketchFiles = () => ['examples', 'examples/kit'].flatMap(d => require('fs').readdirSync(path.join(ROOT, d)).filter(f => f.endsWith('.ino')).map(f => path.join(ROOT, d, f)));
const { compile } = require('../src/compiler.js');
const C = require('../src/checks.js');
const fs = require('fs');
const only = process.argv[2];
for (const file of sketchFiles()) {
  const f = path.basename(file);
  if (only && !f.includes(only)) continue;
  const src = fs.readFileSync(file, 'utf8');
  const c = compile(src);
  console.log('\n######## ' + f);
  for (const x of C.staticChecks(src, c)) console.log(`  [static ${x.sev}] ${x.title} (lines ${x.lines.join(',')})`);
  const M = C.standardMatch(2);
  const sim = C.runScenario(c, { matches: M, script: [], end: M[0].end + 3e6 });
  for (const x of C.runtimeFindings(sim, c, M)) console.log(`  [run ${x.sev}] ${x.title} (lines ${x.lines.slice(0,8).join(',')})`);
  const t0 = Date.now();
  for (const r of C.stressTests(c, [], {})) console.log(`  [stress ${r.status}] ${r.name}: ${r.summary}`);
  console.log('  stress wall ms', Date.now() - t0);
}
