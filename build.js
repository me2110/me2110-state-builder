// Build index.html: one self-contained file, served by GitHub Pages at the repo root.
const fs = require('fs');
const path = require('path');
const R = p => fs.readFileSync(path.join(__dirname, p), 'utf8');
const scripts = ['src/compiler.js', 'src/runtime.js', 'src/checks.js', 'src/board.js', 'src/buildergen.js', 'src/timelinegen.js', 'src/builder.js',
  'src/learn.js', 'src/learn_lib.js', 'src/learn_concepts.js', 'src/reportsvg.js', 'src/figures.js', 'src/timeline.js', 'src/tour.js', 'src/app.js']
  .map(f => '(function(){\n' + R(f).replace(/<\/script/gi, '<\\/script') + '\n})();').join('\n');
const html = R('src/template.html').replace('/*__SCRIPTS__*/', () => scripts);
fs.writeFileSync(path.join(__dirname, 'index.html'), html);
console.log('built index.html', (html.length / 1024).toFixed(0), 'KB');
