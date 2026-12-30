// Files kept identical across repos: node tests/test_learn_sync.js
// The Learn pages, the simulator and the report figure helper are the same in the Logic Sandbox and the State Builder.
// The kit test sketches in examples/kit are copies of the examples in the me2110 library.
// Compares with checkouts of the other repos next to this one. Skips a repo that is not there.
const fs = require('fs'), path = require('path');
const here = path.join(__dirname, '..');
const name = require(path.join(here, 'package.json')).name;
const read = f => fs.readFileSync(f, 'utf8').replace(/\r\n?/g, '\n');
let bad = 0;
function same(label, mine, theirs, from) {
  if (read(mine) === read(theirs)) console.log(`Sync: ${label} matches`);
  else { bad++; console.log(`Sync: ${label} differs from ${from}. Copy the newer one across.`); }
}
const otherName = name === 'me2110-logic-sandbox' ? 'me2110-state-builder' : 'me2110-logic-sandbox', other = path.join(here, '..', otherName);
if (!fs.existsSync(path.join(other, 'src'))) console.log(`Sync: skipped, no checkout at ${other}`);
else for (const f of ['compiler', 'runtime', 'checks', 'board', 'learn', 'learn_lib', 'learn_concepts', 'reportsvg'].map(f => `src/${f}.js`)) same(f, path.join(here, f), path.join(other, f), otherName);
const lib = path.join(here, '..', 'me2110', 'examples');
if (!fs.existsSync(lib)) console.log(`Sync: skipped, no library checkout at ${path.dirname(lib)}`);
else for (const f of fs.readdirSync(path.join(here, 'examples/kit'))) same(`examples/kit/${f}`, path.join(here, 'examples/kit', f), path.join(lib, f.replace(/\.ino$/, ''), f), 'the me2110 library');
process.exit(bad ? 1 : 0);
