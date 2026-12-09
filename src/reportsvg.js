// ME2110 report figures: SVG pages for design reports, and the preview window that saves them.
// The same file is in the Logic Sandbox and the State Builder (tests/test_learn_sync.js checks it).
//   SandboxReport.match(...)   a run's timeline, landscape 11 x 8.5 in
//   SandboxReport.preview(...) the preview window with orientation and Save SVG
//   page, text, wrap, measure  helpers the State Builder's figures (figures.js) build on
// Pages are 96 units per inch. Text is Roboto with Arial as the fallback. Every color also carries
// a pattern, a label or a line style, so a figure still reads when printed in black and white.
'use strict';
(function () {
  const root = typeof window !== 'undefined' ? window : globalThis;
  const R = root.SandboxReport = {};
  const FONT = "Roboto, 'Roboto Flex', Arial, Helvetica, sans-serif";
  const MONO = "'Roboto Mono', Consolas, 'Courier New', monospace";
  const PAGE = { portrait: [816, 1056], landscape: [1056, 816] };
  const MARGIN = 42;
  const INK = '#1b1e23', MUTED = '#5a616c', LINE = '#8c939c', FAINT = '#d9dce1';
  R.FONT = FONT; R.MONO = MONO; R.PAGE = PAGE; R.MARGIN = MARGIN; R.INK = INK; R.MUTED = MUTED; R.LINE = LINE; R.FAINT = FAINT;

  // ------------------------------------------------------------------ text
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  R.esc = esc;
  let cvx = null;
  const cache = new Map();
  // width of a string in px at a font size; canvas in the browser, an estimate in Node
  function measure(text, size, weight, mono) {
    const key = (mono ? 'm' : 's') + (weight || 400) + ':' + size + ':' + text;
    if (cache.has(key)) return cache.get(key);
    let w;
    if (typeof document !== 'undefined') {
      if (!cvx) cvx = document.createElement('canvas').getContext('2d');
      cvx.font = `${weight || 400} ${size}px ${mono ? MONO : FONT}`;
      w = cvx.measureText(text).width;
    } else w = String(text).length * size * (mono ? 0.6 : (weight >= 600 ? 0.56 : 0.52));
    if (cache.size > 5000) cache.clear();
    cache.set(key, w);
    return w;
  }
  R.measure = measure;
  // greedy word wrap; a word longer than the width breaks at characters
  function wrap(text, size, width, weight, mono) {
    const out = [];
    for (const para of String(text).split('\n')) {
      let line = '';
      for (const word of para.split(/\s+/).filter(Boolean)) {
        const t = line ? line + ' ' + word : word;
        if (measure(t, size, weight, mono) <= width) { line = t; continue; }
        if (line) out.push(line);
        if (measure(word, size, weight, mono) <= width) { line = word; continue; }
        let piece = '';
        for (const ch of word) { if (measure(piece + ch, size, weight, mono) > width && piece) { out.push(piece); piece = ch; } else piece += ch; }
        line = piece;
      }
      out.push(line);
    }
    return out.length ? out : [''];
  }
  R.wrap = wrap;
  // fit one line, ending in … when it is too long
  function clip(text, size, width, weight, mono) {
    let t = String(text);
    if (measure(t, size, weight, mono) <= width) return t;
    while (t.length > 1 && measure(t + '…', size, weight, mono) > width) t = t.slice(0, -1);
    return t.length > 1 ? t + '…' : '';
  }
  R.clip = clip;
  // <text>: a = { x, y, size, weight, fill, anchor, mono, italic }
  function text(s, a) {
    return `<text x="${num(a.x)}" y="${num(a.y)}" font-size="${a.size || 10}"${a.weight ? ` font-weight="${a.weight}"` : ''}${a.mono ? ` font-family="${MONO}"` : ''}${a.italic ? ' font-style="italic"' : ''}${a.anchor ? ` text-anchor="${a.anchor}"` : ''} fill="${a.fill || INK}">${esc(s)}</text>`;
  }
  R.text = text;
  const num = v => (Math.round(v * 100) / 100).toString();
  R.num = num;
  const rect = (x, y, w, h, a = '') => `<rect x="${num(x)}" y="${num(y)}" width="${num(Math.max(0, w))}" height="${num(Math.max(0, h))}" ${a}/>`;
  R.rect = rect;
  const line = (x1, y1, x2, y2, a = '') => `<line x1="${num(x1)}" y1="${num(y1)}" x2="${num(x2)}" y2="${num(y2)}" ${a}/>`;
  R.line = line;

  // ------------------------------------------------------------------ patterns for black and white prints
  // fill="url(#p-diag)" etc. Each pattern is dark lines on transparent, laid over a light tint.
  R.PATTERNS = ['none', 'diag', 'dots', 'cross', 'horiz', 'vert', 'back'];
  function patternDefs(color = '#000', op = 0.55) {
    const s = `stroke="${color}" stroke-opacity="${op}" stroke-width="1"`;
    return `<pattern id="p-diag" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" ${s}/></pattern>`
      + `<pattern id="p-back" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><line x1="0" y1="0" x2="0" y2="6" ${s}/></pattern>`
      + `<pattern id="p-dots" width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="2.5" cy="2.5" r="0.9" fill="${color}" fill-opacity="${op + 0.1}"/></pattern>`
      + `<pattern id="p-cross" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 3H6M3 0V6" ${s}/></pattern>`
      + `<pattern id="p-horiz" width="4" height="4" patternUnits="userSpaceOnUse"><line x1="0" y1="2" x2="4" y2="2" ${s}/></pattern>`
      + `<pattern id="p-vert" width="4" height="4" patternUnits="userSpaceOnUse"><line x1="2" y1="0" x2="2" y2="4" ${s}/></pattern>`;
  }
  R.patternDefs = patternDefs;
  R.arrowDefs = () => `<marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${INK}"/></marker>`;

  // ------------------------------------------------------------------ page
  // body: SVG markup drawn at scale 1 in a content box of cw x ch, placed inside the margins and
  // scaled down when it is larger than the page. Returns the whole SVG document.
  // o.crop: trim the empty space, so the SVG is only as large as the figure (still no larger than the page)
  function page(o) {
    const [PW, PH] = PAGE[o.orient || 'portrait'];
    const aw = PW - 2 * MARGIN, ah = PH - 2 * MARGIN - 14;
    const s = Math.min(1, aw / o.cw, ah / o.ch);
    const M = o.crop ? 14 : MARGIN;
    const W = o.crop ? Math.ceil(o.cw * s + 2 * M) : PW, H = o.crop ? Math.ceil(o.ch * s + 2 * M + 14) : PH;
    const foot = o.footer || '';
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W / 96}in" height="${H / 96}in" viewBox="0 0 ${W} ${H}" font-family="${FONT}" font-size="10" fill="${INK}">
<title>${esc(o.title || 'ME2110 figure')}</title>
<defs>${patternDefs()}${R.arrowDefs()}${o.defs || ''}</defs>
<rect width="${W}" height="${H}" fill="#fff"/>
<g transform="translate(${M} ${M}) scale(${num(s)})">
${o.body}
</g>
${text(foot, { x: M, y: H - M + 4, size: 8, fill: MUTED })}
${text((o.crop ? 'Fits on 8.5 x 11 in' : 'Page fits 8.5 x 11 in') + (s < 1 ? `, drawn at ${Math.round(s * 100)}%` : ''), { x: W - M, y: H - M + 4, size: 8, fill: MUTED, anchor: 'end' })}
</svg>`;
  }
  R.page = page;
  R.scaleFor = (orient, cw, ch) => { const [W, H] = PAGE[orient]; return Math.min(1, (W - 2 * MARGIN) / cw, (H - 2 * MARGIN - 14) / ch); };
  // title block across the top: returns { svg, h }
  function titleBlock(title, sub, right, width) {
    const t = clip(title, 17, width - 220, 700);
    let s = text(t, { x: 0, y: 17, size: 17, weight: 700 }) + text(sub, { x: 0, y: 33, size: 10, fill: MUTED });
    if (right) right.forEach((r, i) => { s += text(r, { x: width, y: 12 + i * 12, size: 9, fill: MUTED, anchor: 'end' }); });
    s += line(0, 42, width, 42, `stroke="${INK}" stroke-width="1.2"`);
    return { svg: s, h: 52 };
  }
  R.titleBlock = titleBlock;
  R.today = () => { const d = new Date(); return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }); };

  // ------------------------------------------------------------------ table with wrapped cells
  // cols: [{ head, w, mono, bold }]; rows: arrays of cell strings (a cell may hold '\n' line breaks)
  // Returns { svg, h }. Rows shade in alternate light gray; text never overflows its cell.
  function table(cols, rows, o = {}) {
    const fs = o.size || 8.5, lh = fs * 1.28, pad = 4, x0 = o.x || 0;
    let y = o.y || 0, s = '';
    const W = cols.reduce((a, c) => a + c.w, 0);
    s += rect(x0, y, W, lh + 2 * pad - 2, `fill="#eceef1"`);
    let x = x0;
    for (const c of cols) { s += text(c.head, { x: x + pad, y: y + pad + fs, size: fs - 0.5, weight: 700, fill: MUTED }); x += c.w; }
    y += lh + 2 * pad - 2;
    rows.forEach((r, i) => {
      const cells = r.map((v, k) => {
        const c = cols[k], parts = String(v == null ? '' : v).split('\n');
        const out = [];
        for (const p of parts) {
          // a line starting with "AND " or "OR " keeps its word in bold small caps
          const m = /^(AND|OR|THEN|IF|NOT) (.*)$/.exec(p);
          // each line: [keyword, text, indent]
          if (m) wrap(m[2], fs, c.w - 2 * pad - 22, 400, c.mono).forEach((l, j) => out.push([j ? '' : m[1], l, 22]));
          else wrap(p, fs, c.w - 2 * pad, c.bold ? 700 : 400, c.mono).forEach(l => out.push(['', l, 0]));
        }
        return out;
      });
      const n = Math.max(...cells.map(c => c.length));
      const h = n * lh + 2 * pad - 2;
      if (i % 2) s += rect(x0, y, W, h, `fill="#f6f7f8"`);
      x = x0;
      cells.forEach((lines, k) => {
        const c = cols[k];
        lines.forEach(([kw, l, indent], j) => {
          const yy = y + pad + fs + j * lh - 1;
          if (kw) s += text(kw, { x: x + pad, y: yy, size: fs - 1.5, weight: 700, fill: MUTED });
          s += text(l, { x: x + pad + indent, y: yy, size: fs, weight: c.bold && !indent ? 700 : undefined, mono: c.mono });
        });
        x += c.w;
      });
      y += h;
      s += line(x0, y, x0 + W, y, `stroke="${FAINT}" stroke-width="0.6"`);
    });
    s += rect(x0, o.y || 0, W, y - (o.y || 0), `fill="none" stroke="${LINE}" stroke-width="0.8"`);
    return { svg: s, h: y - (o.y || 0) };
  }
  R.table = table;

  // ------------------------------------------------------------------ a run's timeline
  // d = { title, sub, kind, rows, sim, t0, t1, mstart, stName, S }
  //   rows: the rows shown on the Analysis timeline (id, label, kind, src, unit, out)
  //   t0, t1: the time range in view (µs); mstart: match start (µs), the zero of the time axis
  function match(d, orient = 'landscape', crop = false) {
    const [PW, PH] = PAGE[orient];
    const W = PW - 2 * MARGIN, S = d.S, sim = d.sim;
    const t0 = d.t0, t1 = Math.max(d.t1, d.t0 + 1);
    const zero = d.mstart || 0;
    const tb = titleBlock(d.title || 'Robot run', d.sub || '', [R.today(), d.kind || ''], W);
    let svg = tb.svg, y = tb.h;
    const LW = 120, X0 = LW, X1 = W - 4, PW2 = X1 - X0;
    const tx = t => X0 + (t - t0) / (t1 - t0) * PW2;
    const shown = d.rows.filter(r => r.kind !== 'loops');
    // row heights: stretch to fill the page, within limits, so short runs are not tiny
    const base = r => r.sep ? 6 : r.kind === 'ana' ? (r.hgt || 30) + 8 : r.kind === 'serial' ? 16 : 20;
    const axisH = 26, legendH = 48;
    const avail = PH - 2 * MARGIN - 14 - y - axisH - legendH - 10;
    const need = shown.reduce((a, r) => a + base(r), 0);
    // cropped: rows keep their natural height instead of stretching to fill the page
    const k = Math.max(0.6, Math.min(crop ? 1 : 1.7, avail / need));
    const rh = r => r.sep ? 6 : base(r) * k;
    // axis: match time when there is a match, otherwise time since power on
    const span = (t1 - t0) / S;
    const step = [0.01, 0.05, 0.1, 0.5, 1, 2, 5, 10, 20, 30].find(s => span / s <= 20) || 60;
    const unit = d.mstart ? 'Match time (s)' : 'Time since power on (s)';
    svg += text(unit, { x: 0, y: y + 14, size: 9, weight: 700, fill: MUTED });
    const yAxis = y + axisH, H = shown.reduce((a, r) => a + rh(r), 0);
    for (let t = Math.ceil((t0 - zero) / S / step) * step; t <= (t1 - zero) / S + 1e-9; t += step) {
      const x = tx(zero + t * S);
      const major = Math.abs(t / (step * 5) - Math.round(t / (step * 5))) < 1e-6 || span / step <= 10;
      svg += line(x, yAxis - 5, x, yAxis + H, `stroke="${major ? '#c5c9cf' : '#e6e8eb'}" stroke-width="${major ? 0.8 : 0.5}"`);
      svg += text((Math.round(t * 100) / 100).toString(), { x, y: yAxis - 8, size: 8.5, fill: MUTED, anchor: 'middle' });
    }
    // match window: shaded, with start and end lines
    for (const m of sim.tl.matches || []) {
      const a = Math.max(X0, tx(m.start)), b = Math.min(X1, tx(m.end));
      if (b > a) svg += rect(a, yAxis, b - a, H, `fill="#003057" fill-opacity="0.04"`);
      for (const [t, l] of m.open ? [[m.start, 'match start']] : [[m.start, 'match start'], [m.end, 'match end']]) {
        const x = tx(t); if (x < X0 - 0.5 || x > X1 + 0.5) continue;
        svg += line(x, yAxis - 2, x, yAxis + H, `stroke="${INK}" stroke-width="1.2" stroke-dasharray="4 2"`);
        svg += text(l, { x: x + 3, y: yAxis - 18, size: 8, weight: 700 });
      }
    }
    // rows
    let yy = yAxis;
    const clipId = 'plot';
    let defs = `<clipPath id="${clipId}"><rect x="${X0}" y="${yAxis}" width="${PW2}" height="${H}"/></clipPath>`;
    let plot = '';
    for (const r of shown) {
      const h = rh(r);
      if (r.sep) { svg += line(0, yy + h / 2, X1, yy + h / 2, `stroke="${LINE}" stroke-width="0.6"`); yy += h; continue; }
      const top = yy + 3, ih = h - 6, mid = yy + h / 2;
      svg += text(clip(r.label, 9, LW - 10, r.out ? 700 : 400), { x: 0, y: mid + 3, size: 9, weight: r.out ? 700 : undefined });
      svg += line(X0, yy + h, X1, yy + h, `stroke="#eef0f2" stroke-width="0.5"`);
      const ed = ((sim.tl[r.src] || {})[r.id]) || [];
      const segs = [];
      for (let i = 0; i < ed.length; i++) { const a = ed[i][0], b = i + 1 < ed.length ? ed[i + 1][0] : sim.now; if (b < t0 || a > t1) continue; segs.push([Math.max(a, t0), Math.min(b, t1), ed[i][1]]); }
      if (r.kind === 'serial') {
        let last = -9;
        for (const [t] of sim.tl.serial) { if (t < t0 || t > t1) continue; const x = tx(t); if (x - last < 1.2) continue; plot += line(x, top + 1, x, top + ih - 1, `stroke="${INK}" stroke-width="0.8"`); last = x; }
      } else if (r.kind === 'ana') {
        const reads = (sim.tl.reads || {})[r.id], bad = v => v < 0 || v >= 8190, cap = r.id === 'LIDAR' ? 1000 : Infinity;
        let mn = Infinity, mx = -Infinity;
        for (const [, , v] of segs) { const c = Math.min(v, cap); mn = Math.min(mn, c); mx = Math.max(mx, c); }
        if (reads) for (const q of reads) if (q[0] >= t0 && q[0] <= t1 && !bad(q[1])) { const c = Math.min(q[1], cap); mn = Math.min(mn, c); mx = Math.max(mx, c); }
        if (!isFinite(mn)) { mn = 0; mx = 1; }
        if (mx - mn < 2) { const c = (mx + mn) / 2; mn = c - 1; mx = c + 1; }
        const pad = (mx - mn) * 0.08; mn -= pad; mx += pad;
        const Y = v => top + ih - (Math.min(mx, Math.max(mn, Math.min(v, cap))) - mn) / (mx - mn) * ih;
        plot += rect(X0, top, PW2, ih, `fill="#f7f8f9"`);
        let p = '';
        segs.forEach(([a, b, v], i) => { p += `${i ? 'L' : 'M'}${num(tx(a))} ${num(Y(v))}L${num(tx(b))} ${num(Y(v))}`; });
        if (p) plot += `<path d="${p}" fill="none" stroke="${INK}" stroke-width="${reads ? 0.8 : 1.3}"${reads ? ' stroke-dasharray="3 2" stroke-opacity="0.6"' : ''}/>`;
        if (reads) {
          let q = '', pen = false, last = -9, ticks = '';
          for (const [t, v] of reads) {
            if (t < t0 || t > t1 || bad(v)) { pen = false; if (bad(v) && t >= t0 && t <= t1) { const x = tx(t); if (x - last >= 1.5) { ticks += line(x, top, x, top + ih, `stroke="#ba1a1a" stroke-width="1"`); last = x; } } continue; }
            q += `${pen ? 'L' : 'M'}${num(tx(t))} ${num(Y(v))}`; pen = true;
          }
          if (q) plot += `<path d="${q}" fill="none" stroke="#003057" stroke-width="1.3"/>`;
          plot += ticks;
        }
        const u = r.unit ? ' ' + r.unit : '', f = v => (Math.abs(mx - mn) >= 20 ? Math.round(v) : Math.round(v * 10) / 10) + u;
        svg += text(f(mx - pad), { x: LW - 6, y: top + 8, size: 7.5, fill: MUTED, anchor: 'end' }) + text(f(mn + pad), { x: LW - 6, y: top + ih, size: 7.5, fill: MUTED, anchor: 'end' });
      } else {
        for (const [a, b, v] of segs) {
          const xa = tx(a), w = Math.max(0.8, tx(b) - xa);
          if (r.kind === 'bin') {
            if (!v) continue;
            plot += rect(xa, top, w, ih, r.out ? `fill="#EAAA00" stroke="${INK}" stroke-width="0.6"` : `fill="#003057"`);
            if (r.out) plot += rect(xa, top, w, ih, `fill="url(#p-dots)"`);
          } else if (r.kind === 'mot') {
            if (!v) continue;
            const f = Math.abs(v) / 255;
            plot += rect(xa, top, w, ih, `fill="${v > 0 ? '#003057' : '#B3A369'}" fill-opacity="${num(0.35 + 0.65 * f)}" stroke="${INK}" stroke-width="0.5"`);
            if (v < 0) plot += rect(xa, top, w, ih, `fill="url(#p-diag)"`);
            const lbl = (v > 0 ? 'F' : 'R') + Math.abs(v), fs = Math.min(8.5, ih - 2);
            if (measure(lbl, fs, 700) + 4 < w) plot += rect(xa + 1.5, mid - fs / 2 - 1.5, measure(lbl, fs, 700) + 3, fs + 3, `fill="#fff" fill-opacity="0.85"`) + text(lbl, { x: xa + 3, y: mid + fs / 2 - 1, size: fs, weight: 700 });
          } else if (r.kind === 'state') {
            const even = typeof v === 'number' && v % 2 === 0;
            plot += rect(xa, top, w, ih, `fill="${even ? '#6d2e9e' : '#e9dcf5'}" stroke="#fff" stroke-width="0.8"`);
            const name = d.stName(r.id, v), fs = Math.min(8, ih - 2);
            const t = clip(name, fs, w - 4, 600);
            if (t) plot += text(t, { x: xa + 2.5, y: mid + fs / 2 - 1, size: fs, weight: 600, fill: even ? '#fff' : '#3b1360' });
          }
        }
        if (r.kind === 'bin' || r.kind === 'mot' || r.kind === 'state') plot += rect(X0, top, PW2, ih, `fill="none" stroke="#e1e3e6" stroke-width="0.5"`);
      }
      yy += h;
    }
    svg += `<g clip-path="url(#${clipId})">${plot}</g>`;
    svg += rect(X0, yAxis, PW2, H, `fill="none" stroke="${LINE}" stroke-width="0.8"`);
    // legend
    let ly = yAxis + H + 28, lx = 0;
    const key = (sw, label) => { const s = sw(lx, ly - 8) + text(label, { x: lx + 22, y: ly, size: 8.5 }); lx += 22 + measure(label, 8.5) + 16; if (lx > W - 120) { lx = 0; ly += 15; } return s; };
    svg += text('Key', { x: 0, y: ly - 12, size: 8.5, weight: 700, fill: MUTED });
    ly += 2;
    svg += key((x, y2) => rect(x, y2, 16, 9, 'fill="#003057"'), 'Input on (switch closed)');
    svg += key((x, y2) => rect(x, y2, 16, 9, `fill="#EAAA00" stroke="${INK}" stroke-width="0.6"`) + rect(x, y2, 16, 9, 'fill="url(#p-dots)"'), 'Output on (DO)');
    svg += key((x, y2) => rect(x, y2, 16, 9, 'fill="#003057" fill-opacity="0.8"'), 'Motor forward, F = speed (darker is faster)');
    svg += key((x, y2) => rect(x, y2, 16, 9, 'fill="#B3A369"') + rect(x, y2, 16, 9, 'fill="url(#p-diag)"'), 'Motor reverse, R = speed');
    svg += key((x, y2) => rect(x, y2, 8, 9, 'fill="#6d2e9e"') + rect(x + 8, y2, 8, 9, 'fill="#e9dcf5"'), 'State (alternating shades)');
    svg += key((x, y2) => line(x, y2 + 4.5, x + 16, y2 + 4.5, `stroke="#003057" stroke-width="1.3"`), 'Sensor value the sketch read');
    svg += key((x, y2) => line(x, y2 + 4.5, x + 16, y2 + 4.5, `stroke="${INK}" stroke-dasharray="3 2" stroke-opacity="0.6"`), 'True distance');
    svg += key((x, y2) => line(x + 8, y2, x + 8, y2 + 9, 'stroke="#ba1a1a" stroke-width="1.5"'), 'Failed sensor read');
    svg += key((x, y2) => line(x + 8, y2 - 1, x + 8, y2 + 10, `stroke="${INK}" stroke-width="1.2" stroke-dasharray="4 2"`), 'Match start and end');
    const ch = ly + 6;
    return page({ orient, crop, cw: W, ch, title: d.title, defs, body: svg, footer: d.footer || 'ME2110 robot run' });
  }
  R.match = match;

  // ------------------------------------------------------------------ preview window
  // o = { title, name (file name stem), orient, render(orient) -> svg text, onSave }
  let dlg = null;
  function preview(o) {
    if (typeof document === 'undefined') return;
    if (!dlg) {
      dlg = document.createElement('div');
      dlg.id = 'figdlg'; dlg.setAttribute('role', 'dialog'); dlg.setAttribute('aria-modal', 'true'); dlg.setAttribute('aria-labelledby', 'figtitle');
      dlg.innerHTML = `<div class="figcard"><div class="fighead"><b id="figtitle"></b><span class="figsub" id="figsub"></span><span style="flex:1"></span>
        <label class="figor">Page <select id="figorient" aria-label="Page orientation"><option value="portrait">Portrait 8.5 × 11</option><option value="landscape">Landscape 11 × 8.5</option></select></label>
        <label class="figor"><input type="checkbox" id="figcrop" checked> Crop to the figure</label>
        <button id="figsave" class="btn primary">Save SVG</button><button id="figclose" class="btn" aria-label="Close the preview">Close</button></div>
        <div class="figbody" id="figbody" tabindex="0" aria-label="Figure preview"></div>
        <p class="fignote">Crop to the figure trims the empty page around it, and the figure still fits on one page. An SVG stays sharp at any size. Insert it in Word or Google Docs as a picture, or open it in a browser to print. It uses Roboto, or Arial where Roboto is not installed.</p></div>`;
      document.body.appendChild(dlg);
      const st = document.createElement('style');
      st.textContent = `#figdlg{position:fixed;inset:0;z-index:60;background:rgba(16,24,40,.45);display:none;align-items:center;justify-content:center;padding:16px}
#figdlg.show{display:flex}#figdlg .figcard{background:#fff;border-radius:14px;box-shadow:0 18px 48px rgba(16,24,40,.35);width:min(1100px,100%);height:min(94vh,100%);display:flex;flex-direction:column;overflow:hidden}
#figdlg .fighead{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:10px 14px;border-bottom:1px solid #e1e3e6}#figdlg .fighead b{font-size:15px;color:#003057}
#figdlg .figsub{font-size:12px;color:#5a616c}#figdlg .figor{font-size:12px;color:#5a616c;display:flex;align-items:center;gap:6px}#figdlg select{height:32px;border-radius:8px;border:1px solid #c4c7cc;padding:0 6px;font:inherit;font-size:13px}
#figdlg .figbody{flex:1;min-height:0;overflow:auto;background:#e9ebee;display:flex;justify-content:center;align-items:flex-start;padding:18px}
#figdlg .figbody svg{background:#fff;box-shadow:0 2px 10px rgba(0,0,0,.18);height:auto;max-width:100%}#figdlg .fignote{margin:0;padding:8px 14px;font-size:12px;color:#5a616c;border-top:1px solid #e1e3e6}`;
      document.head.appendChild(st);
      dlg.addEventListener('click', e => { if (e.target === dlg) close(); });
      dlg.addEventListener('keydown', e => {
        if (e.key === 'Escape') { e.stopPropagation(); close(); }
        if (e.key === 'Tab') { const f = [...dlg.querySelectorAll('select,button,[tabindex="0"]')]; const i = f.indexOf(document.activeElement); if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); } }
      });
      dlg.querySelector('#figclose').addEventListener('click', close);
    }
    let svg = '', orient = o.orient || 'portrait';
    const sel = dlg.querySelector('#figorient'), cropBox = dlg.querySelector('#figcrop');
    cropBox.checked = R.crop !== false;
    const draw = () => {
      svg = o.render(orient, cropBox.checked);
      const box = dlg.querySelector('#figbody');
      box.innerHTML = svg.replace(/^<\?xml[^>]*>\s*/, '');
      const el = box.querySelector('svg');
      // as large as the window allows, up to twice its printed size
      const [, , vw, vh] = el.getAttribute('viewBox').split(' ').map(Number);
      const fit = Math.min(2, (box.clientWidth - 36) / vw, (box.clientHeight - 36) / vh);
      el.style.width = Math.max(240, Math.floor(vw * Math.max(0.3, fit))) + 'px';
    };
    sel.value = orient;
    sel.onchange = () => { orient = sel.value; draw(); };
    cropBox.onchange = () => { R.crop = cropBox.checked; draw(); };
    dlg.querySelector('#figtitle').textContent = o.title;
    dlg.querySelector('#figsub').textContent = o.sub || '';
    dlg.querySelector('#figsave').onclick = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
      a.download = `${o.name || 'figure'}${cropBox.checked ? '' : '-' + orient}.svg`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      if (o.onSave) o.onSave(a.download);
    };
    R.lastFocus = document.activeElement;
    dlg.classList.add('show');
    requestAnimationFrame(() => { draw(); dlg.querySelector('#figsave').focus(); });
  }
  function close() { if (!dlg) return; dlg.classList.remove('show'); if (R.lastFocus && R.lastFocus.focus) R.lastFocus.focus(); }
  R.preview = preview;
  R.close = close;
  R.isOpen = () => !!dlg && dlg.classList.contains('show');
})();
