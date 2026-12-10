// ME2110 State Builder: report figures for design reports.
//   stateFigure(project)  state machines as flowcharts, with every trigger listed in a numbered table
//   timelineFigure(tl)    the match timeline as a Gantt chart, with a table of every block
// Both are one page (8.5 x 11 in, portrait or landscape) and scale down to fit, so a figure never
// spills onto a second page. Text never overflows a box: arrows carry short tags (T1, T2…) and
// the full conditions sit in a table, one condition per line. Colors also have patterns, line
// styles and labels, so the figures read in black and white. Built on reportsvg.js.
'use strict';
(function () {
  const root = typeof window !== 'undefined' ? window : globalThis;
  const F = root.SandboxFigures = {};
  const R = () => root.SandboxReport, G = () => root.SandboxBuilderGen, TG = () => root.SandboxTimelineGen;

  // machine colors: a dark line color and a light fill that prints as a pale gray
  const PAL = [['#003057', '#e3ebf3'], ['#1d6f87', '#ddeff3'], ['#6d2e9e', '#efe6f7'], ['#2e6b45', '#e2f1e7'], ['#8a5a00', '#fbf1d6'], ['#9c2b2b', '#f8e4e4']];
  const plain = s => G().plain(s);

  // ================================================================== state machines
  // Order states for a top-to-bottom flowchart: breadth-first from the starting state, following
  // arrows in the student's order, so most arrows point down. States no arrow reaches go last.
  function orderStates(m) {
    const seen = new Set(), out = [], q = [];
    const byId = id => m.states.find(s => s.id === id);
    if (byId(m.init)) { q.push(m.init); seen.add(m.init); }
    while (q.length) {
      const id = q.shift(); out.push(byId(id));
      const next = m.trans.filter(t => t.from === id).map(t => byId(t.to)).filter(Boolean).sort((a, b) => a.x - b.x || a.y - b.y);
      for (const s of next) if (!seen.has(s.id)) { seen.add(s.id); q.push(s.id); }
    }
    m.states.slice().sort((a, b) => a.y - b.y || a.x - b.x).forEach(s => { if (!seen.has(s.id)) { seen.add(s.id); out.push(s); } });
    return out;
  }
  // the transitions of a machine in the order the generated code checks them: any-state arrows first
  function orderTrans(m, states) {
    const any = m.trans.filter(t => t.from === '*');
    const rest = states.flatMap(s => m.trans.filter(t => t.from === s.id));
    return [...any, ...rest];
  }
  function trigLines(p, t) {
    if (!t.conds.length) return 'always (on the next pass)';
    return t.conds.map((c, i) => (i ? (t.join === 'or' ? 'OR ' : 'AND ') : '') + plain(G().descCond(p, c))).join('\n');
  }

  // One machine's flowchart. Returns { svg, w, h }, drawn at (0,0).
  // compact: no notes, and no 'outputs off' line in a state with no outputs
  function machineDiagram(p, m, mi, tags, compact) {
    const r = R(), [ink, tint] = PAL[mi % PAL.length];
    const states = orderStates(m);
    const idx = new Map(states.map((s, i) => [s.id, i]));
    const hasAny = m.trans.some(t => t.from === '*');
    // box sizes: the name and each action on its own line, wrapped inside the box
    const BWmin = 112, BWmax = 168;
    const lines = s => {
      const acts = s.actions.map(a => plain(G().descAct(p, a)));
      // a state with no actions turns this machine's outputs off: name them
      const owned = G().ownedOutputs(m).map(o => G().OUT_LABEL[o]);
      const body = acts.length ? acts : compact ? [] : [owned.length ? `${owned.join(', ')} off` : 'no outputs'];
      return { acts: body, off: !acts.length, note: compact ? '' : s.note || '' };
    };
    let BW = BWmin;
    for (const s of states) {
      const L = lines(s);
      BW = Math.max(BW, Math.min(BWmax, r.measure(s.name, 9.5, 700) + 16, ...L.acts.map(a => Math.min(BWmax, r.measure(a, 8) + 14))));
    }
    const boxes = states.map(s => {
      const L = lines(s);
      const body = L.acts.flatMap(a => r.wrap(a, 8, BW - 12));
      const note = L.note ? r.wrap(L.note, 7.5, BW - 12, 400) : [];
      const h = 17 + body.length * 10 + (note.length ? note.length * 9.5 + 2 : 0) + (body.length || note.length ? 6 : 0);
      return { s, body, note, off: L.off, h };
    });
    // arcs: [fromIndex (-1 for ANY), toIndex, tag, any]
    const arcs = [];
    for (const t of orderTrans(m, states)) {
      const a = t.from === '*' ? -1 : idx.get(t.from), b = idx.get(t.to);
      if (a === undefined || b === undefined) continue;
      arcs.push({ a, b, tag: tags.get(t.id), any: t.from === '*' });
    }
    // the first arrow from a state to the next one down goes straight between them
    const straightUsed = new Set();
    for (const c of arcs) if (c.b === c.a + 1 && !straightUsed.has(c.a)) { c.straight = true; straightUsed.add(c.a); }
    // lanes: forward arcs on the right, backward on the left; short spans get the inner lanes
    const LS = 24;
    const laneOf = side => {
      const list = arcs.filter(c => !c.straight && (side === 'R' ? c.b > c.a : c.b <= c.a)).sort((x, y) => Math.abs(x.b - x.a) - Math.abs(y.b - y.a));
      const lanes = [];
      for (const c of list) {
        const lo = Math.min(c.a, c.b), hi = Math.max(c.a, c.b);
        let L = 0; while ((lanes[L] || []).some(([l2, h2]) => lo <= h2 && l2 <= hi)) L++;
        (lanes[L] = lanes[L] || []).push([lo, hi]); c.lane = L; c.side = side;
      }
      return lanes.length;
    };
    const nR = laneOf('R'), nL = laneOf('L');
    const left = nL ? 14 + nL * LS : 6, bx = left;
    const w = left + BW + (nR ? 14 + nR * LS : 6);
    // vertical placement
    const GAP = 24;
    let y = 0;
    const anyBox = hasAny ? { y: 0, h: 18 } : null;
    if (anyBox) y = anyBox.h + GAP;
    boxes.forEach(b => { b.y = y; y += b.h + GAP; });
    const h = y - GAP;
    const top = i => i < 0 ? anyBox.y : boxes[i].y, bot = i => i < 0 ? anyBox.y + anyBox.h : boxes[i].y + boxes[i].h;
    // ports: each side of each box spreads its arcs so horizontal runs never cross a lane
    const ports = new Map();
    for (const side of ['L', 'R']) {
      for (let i = anyBox ? -1 : 0; i < boxes.length; i++) {
        const touch = arcs.filter(c => !c.straight && c.side === side && (c.a === i || c.b === i));
        const above = touch.filter(c => (c.a === i ? c.b : c.a) < i).sort((x, y2) => x.lane - y2.lane);
        const below = touch.filter(c => (c.a === i ? c.b : c.a) > i).sort((x, y2) => y2.lane - x.lane);
        const all = [...above, ...below];
        const t0 = top(i) + (i < 0 ? 3 : 8), t1 = bot(i) - (i < 0 ? 3 : 5);
        for (const c of all) if (!ports.has(c)) ports.set(c, {});
        all.forEach((c, k) => { const pt = ports.get(c); pt[c.a === i ? 'ya' : 'yb'] = all.length === 1 ? (t0 + t1) / 2 : t0 + (t1 - t0) * k / (all.length - 1); });
      }
    }
    let svg = '', marks = '';
    const badges = [];
    const badge = (tag, x, y0, y1) => {
      // a tag on its arrow, nudged along the arrow until it clears the other tags
      const bw = r.measure(tag, 8, 700) + 8, bh = 12;
      const lo = Math.min(y0, y1) + 2, hi = Math.max(y0, y1) - bh - 2;
      let yy = Math.max(lo, Math.min(hi, (y0 + y1) / 2 - bh / 2));
      const hit = q => badges.some(b => Math.abs(b.x - x) < (b.w + bw) / 2 + 1 && Math.abs(b.y - q) < bh + 1);
      for (let k = 1; hit(yy) && k < 40; k++) { const c = (y0 + y1) / 2 - bh / 2 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 7; if (c >= lo && c <= hi) yy = c; }
      badges.push({ x, y: yy, w: bw });
      return r.rect(x - bw / 2, yy, bw, bh, `rx="6" fill="#fff" stroke="${r.INK}" stroke-width="0.8"`) + r.text(tag, { x, y: yy + 9, size: 8, weight: 700, anchor: 'middle' });
    };
    for (const c of arcs) {
      const dash = c.any ? ' stroke-dasharray="4 2.5"' : '';
      const st = `fill="none" stroke="${r.INK}" stroke-width="1" marker-end="url(#arr)"${dash}`;
      if (c.straight) {
        const x = bx + BW / 2, y0 = bot(c.a), y1 = top(c.b);
        svg += `<path d="M${r.num(x)} ${r.num(y0)}V${r.num(y1 - 0.5)}" ${st}/>`;
        marks += badge(c.tag, x + 4 + (r.measure(c.tag, 8, 700) + 8) / 2, y0, y1 + 2);
        continue;
      }
      const pt = ports.get(c);
      const xe = c.side === 'R' ? bx + BW : bx, dir = c.side === 'R' ? 1 : -1;
      const xl = xe + dir * (14 + c.lane * LS);
      const xs = c.a < 0 ? anyRight() : xe;
      svg += `<path d="M${r.num(xs)} ${r.num(pt.ya)}H${r.num(xl)}V${r.num(pt.yb)}H${r.num(xe + dir * 0.5)}" ${st}/>`;
      marks += badge(c.tag, xl, pt.ya, pt.yb);
    }
    function anyRight() { return bx + BW / 2 + anyW() / 2; }
    function anyW() { return Math.min(BW, r.measure('ANY STATE', 8, 700) + 18); }
    // boxes
    let boxSvg = '';
    if (anyBox) {
      const aw = anyW(), ax = bx + BW / 2 - aw / 2;
      boxSvg += r.rect(ax, 0, aw, anyBox.h, `rx="9" fill="#fff" stroke="${ink}" stroke-width="1" stroke-dasharray="4 2.5"`) + r.text('ANY STATE', { x: bx + BW / 2, y: 12, size: 8, weight: 700, anchor: 'middle', fill: ink });
    }
    boxes.forEach((b, i) => {
      const init = b.s.id === m.init;
      if (init) boxSvg += r.rect(bx - 2.5, b.y - 2.5, BW + 5, b.h + 5, `rx="7.5" fill="none" stroke="${ink}" stroke-width="1"`);
      boxSvg += r.rect(bx, b.y, BW, b.h, `rx="5" fill="#fff" stroke="${ink}" stroke-width="1.2"`);
      boxSvg += `<path d="M${r.num(bx)} ${r.num(b.y + 15)}V${r.num(b.y + 5)}a5 5 0 0 1 5 -5H${r.num(bx + BW - 5)}a5 5 0 0 1 5 5V${r.num(b.y + 15)}z" fill="${tint}" stroke="${ink}" stroke-width="1.2"/>`;
      boxSvg += r.text(r.clip(b.s.name, 9.5, BW - 10, 700), { x: bx + 6, y: b.y + 11.5, size: 9.5, weight: 700, fill: ink });
      let ly = b.y + 26;
      b.body.forEach(l => { boxSvg += r.text(l, { x: bx + 6, y: ly, size: 8, italic: b.off, fill: b.off ? r.MUTED : r.INK }); ly += 10; });
      if (b.note.length) { ly += 1; b.note.forEach(l => { boxSvg += r.text(l, { x: bx + 6, y: ly, size: 7.5, italic: true, fill: r.MUTED }); ly += 9.5; }); }
      void i;
    });
    return { svg: svg + boxSvg + marks, w, h, BW };
  }

  // One machine: header, flowchart and trigger table. mode 'side' puts the table beside the
  // flowchart, 'stack' puts it below. Returns { svg, h } in a box of width W.
  function machineSection(p, m, mi, tags, W, mode, compact) {
    const r = R(), [ink, tint] = PAL[mi % PAL.length];
    const d = machineDiagram(p, m, mi, tags, compact);
    const outs = G().ownedOutputs(m).map(o => G().OUT_LABEL[o]);
    const init = m.states.find(s => s.id === m.init);
    const head = `${p.machines.length > 1 ? `Machine ${mi + 1} of ${p.machines.length}: ` : 'Machine: '}${m.name}`;
    const info = [init ? `starts in ${init.name}` : '', outs.length ? `controls ${outs.join(', ')}` : 'controls no outputs'].filter(Boolean).join('  ·  ');
    // the details go beside the name, or on a second line when they do not fit
    const oneLine = r.measure(head, 10, 700) + r.measure(info, 8.5) + 30 <= W;
    const hh = oneLine ? 18 : 30;
    let svg = r.rect(0, 0, W, hh, `fill="${tint}" stroke="${ink}" stroke-width="1"`) + r.rect(0, 0, 5, hh, `fill="${ink}"`);
    svg += r.text(r.clip(head, 10, W - 16, 700), { x: 11, y: 12.5, size: 10, weight: 700, fill: ink });
    svg += oneLine ? r.text(info, { x: W - 6, y: 12.5, size: 8.5, anchor: 'end' }) : r.text(r.clip(info, 8.5, W - 16), { x: 11, y: 24.5, size: 8.5 });
    const states = orderStates(m), trans = orderTrans(m, states);
    const sn = id => id === '*' ? 'Any state' : (m.states.find(s => s.id === id) || {}).name || '?';
    const rows = trans.map(t => [tags.get(t.id), `${sn(t.from)} → ${sn(t.to)}`, trigLines(p, t)]);
    const y0 = hh + 8;
    if (mode === 'side') {
      const tw = W - d.w - 14;
      const tb = rows.length ? r.table([{ head: '#', w: 26, bold: true }, { head: 'From → to', w: Math.min(150, Math.max(96, tw * 0.34)), bold: true }, { head: 'Trigger (checked every pass)', w: tw - 26 - Math.min(150, Math.max(96, tw * 0.34)) }], rows, { x: d.w + 14, y: y0 }) : { svg: r.text('No arrows: this machine stays in its starting state.', { x: d.w + 14, y: y0 + 10, size: 8.5, italic: true, fill: r.MUTED }), h: 14 };
      svg += `<g transform="translate(0 ${y0 + 4})">${d.svg}</g>` + tb.svg;
      return { svg, h: y0 + Math.max(d.h + 8, tb.h) + 4, minTable: tw };
    }
    const dx = Math.max(0, (W - d.w) / 2);
    svg += `<g transform="translate(${r.num(dx)} ${y0 + 4})">${d.svg}</g>`;
    const ty = y0 + d.h + 18;
    const fw = Math.min(118, Math.max(90, W * 0.3));
    const tb = rows.length ? r.table([{ head: '#', w: 26, bold: true }, { head: 'From → to', w: fw, bold: true }, { head: 'Trigger (checked every pass)', w: W - 26 - fw }], rows, { x: 0, y: ty }) : { svg: '', h: 0 };
    svg += tb.svg;
    return { svg, h: ty + tb.h + 4, dw: d.w };
  }

  // inputs, outputs and variables used by the project, for the reference tables at the bottom
  function ioRows(p) {
    const G0 = G(), u = G0.usage(p), rows = [];
    const users = test => p.machines.filter(m => m.trans.some(t => t.conds.some(test)) || m.states.some(s => s.actions.some(a => test(a)))).map(m => m.name).join(', ');
    if (u.track) rows.push(['Track (D37)', 'input', users(c => c.k === 'track' || c.k === 'match') || 'competition mode']);
    [...u.buttons].sort((a, b) => a - b).forEach(n => rows.push([`Switch ${n}`, 'input', users(c => (c.k === 'button' && +c.n === n) || c.from === 'b' + n)]));
    [...u.sensors].forEach(k => rows.push([G0.SENS[k].label + (G0.SENS[k].unit ? ` (${G0.SENS[k].unit})` : ''), 'sensor', users(c => (c.k === 'sensor' && c.s === k) || c.from === k || c.val === k || c.spdFrom === k)]));
    G0.OUTS.forEach(o => { const ms = p.machines.filter(m => G0.ownedOutputs(m).includes(o)); if (ms.length) rows.push([G0.OUT_LABEL[o], 'output', ms.map(m => m.name).join(', ')]); });
    return rows;
  }
  function varRows(p) {
    return p.vars.map(v => {
      const by = p.machines.filter(m => m.states.some(s => s.actions.some(a => (a.k === 'set' || a.k === 'change') && a.v === v.id))).map(m => m.name);
      return [v.name, v.type === 'bool' ? 'true/false' : 'whole number', v.type === 'bool' ? (v.init ? 'true' : 'false') : String(v.init || 0), by.join(', ') || 'never changed'];
    });
  }
  function settingsLine(p) {
    const s = p.settings || {};
    return [s.compMode ? 'Competition mode on: every output is off while the track is open.' : 'Competition mode off.',
      s.compMode && +s.trackHold > 0 ? `A track dropout shorter than ${Math.round(+s.trackHold)} ms does not end the match: the outputs pause and the machines carry on.` : '',
      s.debounceOn !== false && +s.debounce > 0 ? `Switches must hold steady ${Math.round(+s.debounce)} ms to count.` : '',
      'Each pass through loop() reads every input once, then each machine checks the arrows out of its current state, in the order numbered.'].filter(Boolean).join(' ');
  }

  // a page laid out at width W: returns { body, ch }
  function stateLayout(p, W, layout, compact) {
    const r = R();
    const tags = new Map();
    let n = 0;
    p.machines.forEach(m => orderTrans(m, orderStates(m)).forEach(t => tags.set(t.id, 'T' + (++n))));
    const tb = r.titleBlock(p.name || 'Robot program', `State machine diagram  ·  ${p.machines.length} machine${p.machines.length === 1 ? '' : 's'} running side by side  ·  me2110 library v1.2.0`, [r.today(), 'ME2110 State Builder'], W);
    let body = tb.svg, y = tb.h;
    if (p.desc) { const ls = r.wrap(p.desc, 9, W); ls.forEach((l, i) => { body += r.text(l, { x: 0, y: y + 9 + i * 11.5, size: 9, fill: r.MUTED }); }); y += ls.length * 11.5 + 6; }
    if (layout === 'side') {
      for (let i = 0; i < p.machines.length; i++) {
        const sec = machineSection(p, p.machines[i], i, tags, W, 'side', compact);
        if (sec.minTable < 230) return null;
        body += `<g transform="translate(0 ${r.num(y)})">${sec.svg}</g>`; y += sec.h + 12;
      }
    } else {
      // two or three columns: each machine goes in the shortest column
      const n = layout === 'cols3' ? 3 : 2, cw = (W - 18 * (n - 1)) / n, col = Array(n).fill(y);
      if (p.machines.length < n) return null;
      for (let i = 0; i < p.machines.length; i++) {
        const sec = machineSection(p, p.machines[i], i, tags, cw, 'stack', compact);
        if (sec.dw > cw) return null;
        const k = col.indexOf(Math.min(...col));
        body += `<g transform="translate(${r.num(k * (cw + 18))} ${r.num(col[k])})">${sec.svg}</g>`; col[k] += sec.h + 12;
      }
      y = Math.max(...col);
    }
    // reference: inputs and outputs, variables, settings, key
    y += 2;
    body += r.line(0, y, W, y, `stroke="${r.INK}" stroke-width="0.8"`); y += 10;
    // inputs and outputs as a compact list in columns, variables as a table beside it
    const io = ioRows(p), vr = varRows(p);
    const ioW = vr.length ? (W - 18) * 0.55 : W, ncol = vr.length ? 2 : 3, colW = ioW / ncol;
    body += r.text('Inputs and outputs', { x: 0, y: y + 8, size: 8.5, weight: 700, fill: r.MUTED });
    const per = Math.ceil(Math.max(1, io.length) / ncol);
    io.forEach(([name, kind, by], i) => {
      const cx = Math.floor(i / per) * colW, cy = y + 21 + (i % per) * 11.5;
      const nw = r.measure(name, 8.5, 700);
      body += r.text(name, { x: cx, y: cy, size: 8.5, weight: 700 }) + r.text(r.clip(`${kind}: ${by}`, 8.5, colW - nw - 14), { x: cx + nw + 5, y: cy, size: 8.5, fill: r.MUTED });
    });
    if (!io.length) body += r.text('none', { x: 0, y: y + 21, size: 8.5, fill: r.MUTED });
    let h2 = 14 + per * 11.5;
    if (vr.length) {
      const vw = W - ioW - 18;
      const t2 = r.table([{ head: 'Variable', w: vw * 0.28, bold: true, mono: true }, { head: 'Type', w: vw * 0.22 }, { head: 'Starts at', w: vw * 0.16 }, { head: 'Changed by', w: vw * 0.34 }], vr, { x: ioW + 18, y });
      body += t2.svg; h2 = Math.max(h2, t2.h);
    }
    y += h2 + 16;
    const sl = r.wrap(settingsLine(p), 8.5, W);
    sl.forEach((l, i) => { body += r.text(l, { x: 0, y: y + i * 11, size: 8.5 }); });
    y += sl.length * 11 + 16;
    // key
    const kx = [0];
    const key = (sw, label) => {
      const w = 30 + r.measure(label, 8.5) + 18;
      if (kx[0] && kx[0] + w - 18 > W) { kx[0] = 0; y += 16; }   // wrap the key onto another line
      const s = sw(kx[0], y - 9) + r.text(label, { x: kx[0] + 30, y, size: 8.5 }); kx[0] += w; return s;
    };
    body += r.text('Key', { x: 0, y: y - 13, size: 8.5, weight: 700, fill: r.MUTED });
    y += 2;
    body += key((x, yy) => r.rect(x, yy, 24, 11, `rx="3" fill="#fff" stroke="${r.INK}" stroke-width="1"`), 'state: what runs while in it');
    body += key((x, yy) => r.rect(x - 1.5, yy - 1.5, 27, 14, `rx="4" fill="none" stroke="${r.INK}"`) + r.rect(x, yy, 24, 11, `rx="3" fill="#fff" stroke="${r.INK}"`), 'starting state');
    body += key((x, yy) => `<path d="M${x} ${yy + 5.5}H${x + 23}" stroke="${r.INK}" marker-end="url(#arr)"/>`, 'arrow: taken when its trigger is true');
    body += key((x, yy) => `<path d="M${x} ${yy + 5.5}H${x + 23}" stroke="${r.INK}" stroke-dasharray="4 2.5" marker-end="url(#arr)"/>`, 'from any state (not from the target itself)');
    body += key((x, yy) => r.rect(x + 2, yy - 0.5, 20, 12, `rx="6" fill="#fff" stroke="${r.INK}" stroke-width="0.8"`) + r.text('T1', { x: x + 12, y: yy + 8.5, size: 8, weight: 700, anchor: 'middle' }), 'trigger, listed in the table');
    y += 6;
    return { body, ch: y };
  }
  F.stateFigure = (p, orient = 'portrait', crop = false) => {
    const r = R(), W = r.PAGE[orient][0] - 2 * r.MARGIN;
    // try every layout, full and compact; compact (no state notes) only wins when it is clearly larger
    const opts = [];
    for (const compact of [false, true]) for (const l of ['side', 'cols', 'cols3']) {
      const L = stateLayout(p, W, l, compact);
      if (L) opts.push({ ...L, score: r.scaleFor(orient, W, L.ch) - (compact ? 0.1 : 0) - (l === 'cols3' ? 0.03 : 0) });
    }
    const best = opts.sort((a, b) => b.score - a.score)[0];
    return r.page({ orient, crop, cw: W, ch: best.ch, title: (p.name || 'Robot program') + ': state machine diagram', body: best.body, footer: `${p.name || 'Robot program'}  ·  state machine diagram  ·  made with the ME2110 State Builder` });
  };

  // ================================================================== timeline
  const OUT_STYLE = { M1: ['#003057', '#d7e2ee', 'none'], M2: ['#1d6f87', '#d6ecf1', 'diag'], D1: ['#8a6200', '#fbeec4', 'dots'], D2: ['#6b5a22', '#efe8d0', 'cross'], D3: ['#6d2e9e', '#ece0f6', 'horiz'], D4: ['#2e6b45', '#dcefe3', 'vert'] };
  function timelineLayout(tl, W) {
    const r = R(), T = TG(), MATCH = T.MATCH_S;
    const tb = r.titleBlock(tl.name || 'Robot program', `Timeline  ·  ${tl.blocks.length} block${tl.blocks.length === 1 ? '' : 's'}  ·  40 s match  ·  me2110 library v1.2.0`, [r.today(), 'ME2110 State Builder'], W);
    let body = tb.svg, y = tb.h;
    if (tl.desc) { const ls = r.wrap(tl.desc, 9, W); ls.forEach((l, i) => { body += r.text(l, { x: 0, y: y + 9 + i * 11.5, size: 9, fill: r.MUTED }); }); y += ls.length * 11.5 + 6; }
    // number blocks by start time, then row
    const blocks = tl.blocks.slice().sort((a, b) => a.t0 - b.t0 || a.row - b.row);
    const tag = new Map(blocks.map((b, i) => [b.id, 'B' + (i + 1)]));
    // before the match
    const pre = tl.pre.length ? tl.pre.map(v => `${v.name} = ${T.PRE_LABEL[v.src] || v.src}`).join(',   ') : 'nothing saved';
    const preL = r.wrap(`Before the match: every output is off until the track closes (match time 0 s). Saved when the track closes: ${pre}.`, 8.5, W);
    preL.forEach((l, i) => { body += r.text(l, { x: 0, y: y + 9 + i * 11, size: 8.5 }); });
    y += preL.length * 11 + 10;
    // chart
    const LW = 116, X0 = LW, X1 = W, PW = X1 - X0, RH = 34;
    const tx = t => X0 + t / MATCH * PW;
    const yA = y + 16;
    for (let s = 0; s <= MATCH; s++) {
      const x = tx(s), maj = s % 5 === 0;
      body += r.line(x, yA - (maj ? 5 : 2), x, yA + tl.rows * RH, `stroke="${maj ? '#b9bec5' : '#e6e8eb'}" stroke-width="${maj ? 0.8 : 0.5}"`);
      if (maj) body += r.text(s + ' s', { x, y: yA - 7, size: 8.5, fill: r.MUTED, anchor: 'middle' });
    }
    body += r.text('Match time', { x: 0, y: yA - 7, size: 8.5, weight: 700, fill: r.MUTED });
    for (let k = 0; k < tl.rows; k++) {
      const ry = yA + k * RH, name = T.rowName(tl, k);
      if (k % 2) body += r.rect(0, ry, W, RH, 'fill="#f6f7f8"');
      body += r.text(`Row ${k + 1}`, { x: 0, y: ry + (name ? 13 : 20), size: 8, fill: r.MUTED });
      if (name) body += r.text(r.clip(name, 9.5, LW - 8, 700), { x: 0, y: ry + 25, size: 9.5, weight: 700 });
      body += r.line(0, ry + RH, W, ry + RH, `stroke="${r.FAINT}" stroke-width="0.6"`);
    }
    body += r.rect(X0, yA, PW, tl.rows * RH, `fill="none" stroke="${r.LINE}" stroke-width="0.8"`);
    for (const b of blocks) {
      const [ink, tint, pat] = OUT_STYLE[b.o] || OUT_STYLE.M1;
      const x = tx(b.t0), w = Math.max(3, tx(b.t1) - x), by = yA + b.row * RH + 4, bh = RH - 8;
      body += r.rect(x, by, w, bh, `rx="3" fill="${tint}" stroke="${ink}" stroke-width="1.1"`);
      if (pat !== 'none') body += r.rect(x, by, w, bh, `rx="3" fill="url(#p-${pat})"`);
      // a block that waits: dashed left edge; a block that can halt: heavy right edge
      if (b.start.conds.length) body += r.line(x + 1.5, by + 1, x + 1.5, by + bh - 1, `stroke="${r.INK}" stroke-width="1.6" stroke-dasharray="2.5 1.5"`);
      if (b.halt.conds.length) body += r.rect(x + w - 3.5, by, 3.5, bh, `fill="${r.INK}"`);
      // label on a white chip so it reads over any pattern
      const t = tag.get(b.id);
      const full = `${t} ${b.name}`, avail = w - 8;
      let lbl = r.measure(full, 8.5, 700) <= avail ? full : r.measure(t, 8.5, 700) <= avail ? t : '';
      if (!lbl && w >= 4) { body += r.text(t, { x: x + w / 2, y: by - 2, size: 7.5, weight: 700, anchor: 'middle' }); }
      if (lbl) {
        const lw = r.measure(lbl, 8.5, 700) + 6;
        body += r.rect(x + 3, by + 3, lw, 12, `rx="2" fill="#fff" fill-opacity="0.92"`) + r.text(lbl, { x: x + 6, y: by + 12.5, size: 8.5, weight: 700 });
        const sub = T.outWord(b);
        if (r.measure(sub, 7.5) + 8 <= avail) body += r.rect(x + 3, by + 15.5, r.measure(sub, 7.5) + 6, 10, `rx="2" fill="#fff" fill-opacity="0.92"`) + r.text(sub, { x: x + 6, y: by + 23.5, size: 7.5 });
      }
    }
    y = yA + tl.rows * RH + 14;
    // key for outputs and edges
    let kx = 0;
    const used = T.OUTS.filter(o => tl.blocks.some(b => b.o === o));
    for (const o of used) {
      const [ink, tint, pat] = OUT_STYLE[o];
      body += r.rect(kx, y - 8, 20, 10, `rx="2" fill="${tint}" stroke="${ink}"`) + (pat !== 'none' ? r.rect(kx, y - 8, 20, 10, `fill="url(#p-${pat})"`) : '') + r.text(T.OUT_LABEL[o], { x: kx + 24, y, size: 8.5 });
      kx += 24 + r.measure(T.OUT_LABEL[o], 8.5) + 14;
    }
    body += r.line(kx + 2, y - 8, kx + 2, y + 2, `stroke="${r.INK}" stroke-width="1.6" stroke-dasharray="2.5 1.5"`) + r.text('waits for a start condition', { x: kx + 8, y, size: 8.5 });
    kx += 8 + r.measure('waits for a start condition', 8.5) + 14;
    body += r.rect(kx, y - 8, 3.5, 10, `fill="${r.INK}"`) + r.text('can halt early', { x: kx + 8, y, size: 8.5 });
    y += 14;
    // block table
    const rows = blocks.map(b => {
      const mode = T.modeText(tl, b), waits = b.start.conds.filter(c => !(c.k === 'var' && T.gates(b).includes(c)));
      const startTxt = [`at ${T.fmt(b.t0)} s`];
      if (mode) startTxt.push(`IF ${mode}`);
      if (waits.length) {
        const j = b.start.join === 'or' && b.start.conds.length > 1 ? 'OR' : 'AND';
        waits.forEach((c, i) => startTxt.push(`${i ? j : 'THEN'} wait for ${T.descCond(tl, c)}`));
        startTxt.push(`skipped if not started by ${T.fmt(b.t1)} s`);
      }
      const haltTxt = [`at ${T.fmt(b.t1)} s`];
      b.halt.conds.forEach((c, i) => haltTxt.push(`${i ? (b.halt.join === 'and' ? 'AND' : 'OR') : 'OR'} ${T.descCond(tl, c)}${i === b.halt.conds.length - 1 ? ' (stays off)' : ''}`));
      return [tag.get(b.id), b.name, T.rowName(tl, b.row) || `Row ${b.row + 1}`, T.outWord(b), `${T.fmt(b.t0)} to ${T.fmt(b.t1)} s`, startTxt.join('\n'), haltTxt.join('\n')];
    });
    if (rows.length) {
      const cw = [24, 0.14, 0.11, 0.15, 0.1, 0.27, 0.23].map((f, i) => i === 0 ? f : f * (W - 24));
      const t = r.table([{ head: '#', w: cw[0], bold: true }, { head: 'Block', w: cw[1], bold: true }, { head: 'Subsystem', w: cw[2] }, { head: 'Output', w: cw[3] }, { head: 'Window', w: cw[4] }, { head: 'Starts', w: cw[5] }, { head: 'Stops', w: cw[6] }], rows, { x: 0, y });
      body += t.svg; y += t.h + 10;
    }
    y += 4;
    const notes = r.wrap('Each block is one state machine in the generated code: it WAITs, RUNs its output inside its window, and ends DONE, HALTED (a halt condition came true) or SKIPPED (its start condition was not true before its end). A block never runs outside its window. Every machine returns to WAIT when the track opens. Competition mode, contact debouncing (10 ms) and telemetry are on.', 8.5, W);
    notes.forEach((l, i) => { body += r.text(l, { x: 0, y: y + 6 + i * 11, size: 8.5, fill: r.MUTED }); });
    y += notes.length * 11 + 4;
    return { body, ch: y };
  }
  F.timelineFigure = (tl, orient = 'landscape', crop = false) => {
    const r = R(), W = r.PAGE[orient][0] - 2 * r.MARGIN;
    const L = timelineLayout(tl, W);
    return r.page({ orient, crop, cw: W, ch: L.ch, title: (tl.name || 'Robot program') + ': timeline', body: L.body, footer: `${tl.name || 'Robot program'}  ·  timeline  ·  made with the ME2110 State Builder` });
  };
})();
