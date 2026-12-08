// Arduino IDE prototype placement check: node test_proto.js
const path = require('path');
const ROOT = path.join(__dirname, '..');
// every .ino under examples/ (the demos and the kit test sketches)
const sketchFiles = () => ['examples', 'examples/kit'].flatMap(d => require('fs').readdirSync(path.join(ROOT, d)).filter(f => f.endsWith('.ino')).map(f => path.join(ROOT, d, f)));
const fs = require('fs');
const C = require('../src/checks.js');
require('../src/buildergen.js');
const G = globalThis.SandboxBuilderGen;
let fail = 0;
const expect = (name, src, n) => { const f = C.prototypeCheck(src); const ok = f.length === n; if (!ok) fail++; console.log((ok ? 'ok   ' : 'FAIL ') + name + ': ' + f.length + ' flagged' + (f.length ? ' (' + f.map(x => x.title.split(': ')[0].replace('The Arduino IDE will not compile ', '')).join(', ') + ')' : '')); if (!ok || process.argv[2]) f.forEach(x => console.log('     ' + x.title + '\n     ' + x.msg)); };
expect('user report (old generator order)', fs.readFileSync(path.join(__dirname, 'fixtures/full_robot_old_generator_order.ino'), 'utf8'), 1);
expect('enum after a void function', 'void foo() {}\nenum Bar { A, B };\nvoid baz(Bar b) {}\nvoid setup(){}\nvoid loop(){}\n', 1);
expect('enum keyword in the parameter', 'void foo() {}\nenum Bar { A, B };\nvoid baz(enum Bar b) {}\nvoid setup(){}\nvoid loop(){}\n', 0);
expect('own prototype after the enum', 'void foo() {}\nenum Bar { A, B };\nvoid baz(Bar b);\nvoid baz(Bar b) {}\nvoid setup(){}\nvoid loop(){}\n', 0);
expect('enum first', 'enum Bar { A, B };\nvoid foo() {}\nvoid baz(Bar b) {}\nvoid setup(){}\nvoid loop(){}\n', 0);
expect('struct return type late', 'void foo() {}\nstruct P { int x; };\nP make() { P p; return p; }\nvoid setup(){}\nvoid loop(){}\n', 1);
expect('enum declared late, not in any signature', 'void foo() {}\nenum Bar { A, B };\nBar b = A;\nvoid setup(){ if (b == A) foo(); }\nvoid loop(){}\n', 0);
expect('comment mentioning a type', '// void x(Bar b) {}\nvoid foo() {}\nenum Bar { A };\nvoid setup(){}\nvoid loop(){}\n', 0);
for (const file of sketchFiles()) expect('example ' + path.basename(file), fs.readFileSync(file, 'utf8'), 0);
for (const p of G.EXAMPLES) expect('builder ' + p.name, G.generate(p).code, 0);
console.log(fail ? fail + ' FAILED' : 'all passed'); process.exit(fail ? 1 : 0);
