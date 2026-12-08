const path = require('path');
const ROOT = path.join(__dirname, '..');
// every .ino under examples/ (the demos and the kit test sketches)
const sketchFiles = () => ['examples', 'examples/kit'].flatMap(d => require('fs').readdirSync(path.join(ROOT, d)).filter(f => f.endsWith('.ino')).map(f => path.join(ROOT, d, f)));
const { compile } = require('../src/compiler.js');
const fs = require('fs');
let fail = 0;
for (const file of sketchFiles()) {
  const f = path.basename(file);
  try { const r = compile(fs.readFileSync(file, 'utf8')); console.log('OK  ', f, r.js.length, 'chars'); }
  catch (e) { fail++; console.log('FAIL', f, 'line', e.line, e.message); if (!e.line) console.log(e.stack); }
}
console.log(fail ? fail + ' FAILED' : 'all passed'); process.exit(fail ? 1 : 0);
