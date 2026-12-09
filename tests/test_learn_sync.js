// The Learn pages and the report figure helper are the same files in the Logic Sandbox and the State Builder: node tests/test_learn_sync.js
// Compares src/learn*.js with a checkout of the other repo next to this one. Skips when there is none.
const fs = require('fs'), path = require('path');
const here = path.join(__dirname, '..');
const name = require(path.join(here, 'package.json')).name;
const other = path.join(here, '..', name === 'me2110-logic-sandbox' ? 'me2110-state-builder' : 'me2110-logic-sandbox');
const files = ['src/learn.js', 'src/learn_lib.js', 'src/learn_concepts.js', 'src/reportsvg.js'];
if (!fs.existsSync(path.join(other, 'src'))) { console.log(`Learn sync: skipped, no checkout at ${other}`); process.exit(0); }
let bad = 0;
for (const f of files) {
  const a = fs.readFileSync(path.join(here, f), 'utf8'), b = fs.readFileSync(path.join(other, f), 'utf8');
  if (a !== b) { bad++; console.log(`Learn sync: ${f} differs from ${path.basename(other)}. Copy the newer one across.`); }
  else console.log(`Learn sync: ${f} matches`);
}
process.exit(bad ? 1 : 0);
