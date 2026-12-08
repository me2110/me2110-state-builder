// ME2110 Logic Sandbox: driver board drawing (redrawn from Mechatronics Manual Fig. 2 and Fig. 31).
'use strict';
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs, parent, text) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  };

  // Board window stage: the SVG viewBox and the on-screen control positions share these units
  const STAGE = [-200, 0, 1080, 530];
  const SWITCH_POS = {
    3: { x: 700, y: 246, w: 170, h: 30, pin: 'ENCB' }, 2: { x: 700, y: 280, w: 170, h: 30, pin: 'ENCA' },
    4: { x: 700, y: 322, w: 170, h: 30, pin: 'SCK1' }, 5: { x: 700, y: 356, w: 170, h: 30, pin: 'MOSI1' },
    6: { x: 700, y: 390, w: 170, h: 30, pin: 'MISO1' }, 7: { x: 700, y: 424, w: 170, h: 30, pin: 'CS1' },
    8: { x: -190, y: 222, w: 170, h: 30, pin: 'A0' }, 9: { x: -190, y: 256, w: 170, h: 30, pin: 'A1' },
  };
  function terminalBlock(g, x, y, n, orient, pins, labelSide) {
    // orient: 'L' (wires exit left), 'R', 'T', 'B'. pins: [{label, color}]
    const vertical = orient === 'L' || orient === 'R';
    const w = vertical ? 22 : n * 16 + 6, h = vertical ? n * 16 + 6 : 22;
    el('rect', { x, y, width: w, height: h, rx: 3, class: 'term' }, g);
    const pinPos = [];
    for (let i = 0; i < n; i++) {
      const cx = vertical ? x + 11 : x + 11 + i * 16, cy = vertical ? y + 11 + i * 16 : y + 11;
      el('rect', { x: cx - 6, y: cy - 6, width: 12, height: 12, rx: 2, class: 'termhole' }, g);
      el('line', { x1: cx - 3, y1: cy, x2: cx + 3, y2: cy, class: 'screw' }, g);
      // wire stub
      const p = pins[i];
      if (p && p.color) {
        const [x1, y1, x2, y2] = orient === 'L' ? [x, cy, x - 18, cy] : orient === 'R' ? [x + w, cy, x + w + 18, cy] : orient === 'T' ? [cx, y, cx, y - 18] : [cx, y + h, cx, y + h + 18];
        el('line', { x1, y1, x2, y2, stroke: p.color, 'stroke-width': 3, 'stroke-linecap': 'round' }, g);
      }
      if (p && p.label) {
        const tx = orient === 'L' ? x - 22 : orient === 'R' ? x + w + 22 : cx;
        const ty = orient === 'T' ? y - 22 : orient === 'B' ? y + h + 30 : cy + 3;
        el('text', { x: tx, y: ty, class: 'pinlbl', 'text-anchor': orient === 'L' ? 'end' : orient === 'R' ? 'start' : 'middle' }, g, p.label);
      }
      pinPos.push([cx, cy]);
    }
    return { x, y, w, h, pinPos };
  }

  function led(g, x, y, id, label, anchor) {
    const grp = el('g', { class: 'led', 'data-led': id }, g);
    el('circle', { cx: x, cy: y, r: 8, class: 'ledglow' }, grp);
    el('circle', { cx: x, cy: y, r: 5, class: 'ledbody' }, grp);
    if (label) el('text', { x: x + (anchor === 'end' ? -10 : anchor === 'middle' ? 0 : 10), y: y + (anchor === 'middle' ? 16 : 3), class: 'ledlbl', 'text-anchor': anchor || 'start' }, g, label);
    return grp;
  }

  function build(svg) {
    svg.innerHTML = '';
    svg.setAttribute('viewBox', STAGE.join(' '));
    const defs = el('defs', {}, svg);
    const pat = el('pattern', { id: 'pcbgrid', width: 12, height: 12, patternUnits: 'userSpaceOnUse' }, defs);
    el('path', { d: 'M12 0H0V12', fill: 'none', stroke: 'rgba(179,163,105,0.07)', 'stroke-width': 1 }, pat);
    const g = el('g', {}, svg);
    // PCB
    el('rect', { x: 140, y: 92, width: 400, height: 350, rx: 14, class: 'pcb' }, g);
    el('rect', { x: 140, y: 92, width: 400, height: 350, rx: 14, fill: 'url(#pcbgrid)' }, g);
    for (const [cx, cy] of [[156, 108], [524, 108], [156, 426], [524, 426]]) el('circle', { cx, cy, r: 6, class: 'mount' }, g);
    el('text', { x: 236, y: 404, class: 'silk', 'text-anchor': 'middle' }, g, 'ME2110 DRIVER BOARD');

    // L298 and MOSFET area (decorative)
    el('rect', { x: 205, y: 205, width: 58, height: 34, rx: 3, class: 'chip' }, g);
    el('text', { x: 234, y: 226, class: 'chiplbl', 'text-anchor': 'middle' }, g, 'L298');
    for (let i = 0; i < 4; i++) el('rect', { x: 460, y: 130 + i * 24, width: 14, height: 12, rx: 1, class: 'chip' }, g);
    el('text', { x: 450, y: 232, class: 'silk', 'text-anchor': 'end' }, g, 'MOSFETS');

    // Teensy 4.1 module
    const tx = 300, ty = 260;
    el('rect', { x: tx, y: ty, width: 80, height: 170, rx: 4, class: 'teensy' }, g);
    for (let i = 0; i < 24; i++) {
      el('circle', { cx: tx + 6, cy: ty + 8 + i * 6.8, r: 1.8, class: 'tpin' }, g);
      el('circle', { cx: tx + 74, cy: ty + 8 + i * 6.8, r: 1.8, class: 'tpin' }, g);
    }
    el('rect', { x: tx + 22, y: ty + 52, width: 36, height: 36, rx: 2, class: 'chip' }, g);
    el('rect', { x: tx + 30, y: ty + 158, width: 20, height: 14, rx: 2, class: 'usb' }, g);
    el('text', { x: tx + 40, y: ty + 30, class: 'chiplbl', 'text-anchor': 'middle' }, g, 'TEENSY');
    el('text', { x: tx + 40, y: ty + 42, class: 'chiplbl', 'text-anchor': 'middle' }, g, '4.1');
    led(g, tx + 40, ty + 112, 'LED13', 'D13', 'middle');

    // Top connectors (manual Fig. 2): #4 M1 M2, #2 12V input, #3 main switch
    terminalBlock(g, 196, 70, 2, 'T', [{ color: '#c0392b' }, { color: '#222' }]);
    terminalBlock(g, 236, 70, 2, 'T', [{ color: '#c0392b' }, { color: '#222' }]);
    el('text', { x: 236, y: 24, class: 'conn', 'text-anchor': 'middle' }, g, '#4');
    el('text', { x: 213, y: 38, class: 'pinlbl', 'text-anchor': 'middle' }, g, 'M1');
    el('text', { x: 253, y: 38, class: 'pinlbl', 'text-anchor': 'middle' }, g, 'M2');
    terminalBlock(g, 300, 70, 2, 'T', [{ color: '#c0392b' }, { color: '#222' }]);
    el('text', { x: 317, y: 24, class: 'conn', 'text-anchor': 'middle' }, g, '#2');
    el('text', { x: 317, y: 38, class: 'pinlbl', 'text-anchor': 'middle' }, g, '12V');
    el('rect', { x: 352, y: 66, width: 46, height: 28, rx: 4, class: 'switch' }, g);
    el('rect', { x: 356, y: 70, width: 18, height: 20, rx: 2, class: 'switchon' }, g);
    el('text', { x: 375, y: 24, class: 'conn', 'text-anchor': 'middle' }, g, '#3');
    el('text', { x: 375, y: 38, class: 'pinlbl', 'text-anchor': 'middle' }, g, 'ON');

    // Left connectors (sensors)
    const L = [
      ['#9', 'US', ['3.3V', 'TRIG', 'ECHO', 'GND'], ['#c0392b', '#27ae60', '#27ae60', '#222'], 112],
      ['#10', 'IR', ['3.3V', 'GND', 'IRDAT'], ['#c0392b', '#222', '#27ae60'], 186],
      ['#11', 'A0/A1', ['A0', 'GND', 'A1'], ['#8e44ad', '#222', '#8e44ad'], 244],
      ['#12', 'POT', ['GND', 'A2', '3.3V'], ['#222', '#8e44ad', '#c0392b'], 302],
      ['#13', 'LIDAR', ['3.3V', 'SDA', 'SCL'], ['#c0392b', '#27ae60', '#27ae60'], 360],
    ];
    for (const [num, name, labels, colors, y] of L) {
      terminalBlock(g, 140, y, labels.length, 'L', labels.map((l, i) => ({ label: l, color: colors[i] })));
      el('text', { x: 24, y: y + 8, class: 'conn' }, g, num);
      el('text', { x: 24, y: y + 22, class: 'connsub' }, g, name);
    }
    // Right connectors (#6 outputs, #7 encoder, #8 SPI)
    const R6 = ['DO1+', 'DO1-', 'DO2+', 'DO2-', 'DO3+', 'DO3-', 'DO4+', 'DO4-'];
    terminalBlock(g, 518, 112, 8, 'R', R6.map((l, i) => ({ label: l, color: i % 2 ? '#222' : '#c0392b' })));
    el('text', { x: 596, y: 104, class: 'conn', 'text-anchor': 'middle' }, g, '#6 OUT');
    terminalBlock(g, 518, 252, 4, 'R', ['GND', 'ENCB', 'ENCA', '3.3V'].map((l, i) => ({ label: l, color: ['#222', '#27ae60', '#27ae60', '#c0392b'][i] })));
    el('text', { x: 640, y: 288, class: 'conn', 'text-anchor': 'middle' }, g, '#7');
    terminalBlock(g, 518, 330, 4, 'R', ['SCK1', 'MOSI1', 'MISO1', 'CS1'].map(l => ({ label: l, color: '#27ae60' })));
    el('text', { x: 640, y: 366, class: 'conn', 'text-anchor': 'middle' }, g, '#8');

    // Bottom: #1 track; #5 is a switch that is disconnected on current boards
    terminalBlock(g, 180, 420, 2, 'B', [{ color: '#222' }, { color: '#c0392b' }]);
    el('text', { x: 197, y: 476, class: 'pinlbl', 'text-anchor': 'middle' }, g, 'GND  D37');
    el('text', { x: 197, y: 498, class: 'conn', 'text-anchor': 'middle' }, g, '#1 TRACK');
    el('rect', { x: 400, y: 418, width: 44, height: 22, rx: 3, class: 'switch' }, g);
    el('rect', { x: 404, y: 421, width: 16, height: 16, rx: 2, class: 'switchon' }, g);
    el('text', { x: 422, y: 460, class: 'connsub', 'text-anchor': 'middle' }, g, '#5 NOT USED');

    // LEDs (Fig. 31 mapping)
    const ledg = el('g', {}, g);
    led(ledg, 172, 122, 'PWR_SENS', '', null); led(ledg, 192, 122, 'PWR_LCD', '', null);
    led(ledg, 172, 142, 'LED23', '', null); led(ledg, 192, 142, 'LED22', '', null);
    el('text', { x: 162, y: 126, class: 'ledlbl', 'text-anchor': 'end' }, ledg, '3');
    el('text', { x: 202, y: 126, class: 'ledlbl' }, ledg, '4');
    el('text', { x: 162, y: 146, class: 'ledlbl', 'text-anchor': 'end' }, ledg, '1');
    el('text', { x: 202, y: 146, class: 'ledlbl' }, ledg, '2');
    el('text', { x: 182, y: 165, class: 'silk', 'text-anchor': 'middle' }, ledg, 'LEDS 2');
    led(ledg, 290, 122, 'PWR_1', '', null); led(ledg, 310, 122, 'PWR_2', '', null);
    led(ledg, 290, 142, 'PWR_TEENSY', '', null); led(ledg, 310, 142, 'PWR_L298', '', null);
    el('text', { x: 300, y: 165, class: 'silk', 'text-anchor': 'middle' }, ledg, 'LEDS 1');
    led(ledg, 176, 200, 'TRACK', 'LED 0', null);
    led(ledg, 452, 396, 'PWR_GATE', '', null); led(ledg, 472, 396, 'PWR_ENC', '', null);
    el('text', { x: 462, y: 416, class: 'silk', 'text-anchor': 'middle' }, ledg, 'LEDS 3');

    // Virtual indicators (dashed): motors above #4, MOSFETs right of #6, inputs
    const vg = el('g', { class: 'virtual' }, svg);
    const motor = (cx, id) => {
      const m = el('g', { 'data-motor': id }, vg);
      el('circle', { cx, cy: 0, r: 0 }, m);
      return m;
    };
    // motor dials placed left of #4, above board edge
    const mot = (x, id, label) => {
      const grp = el('g', { class: 'vmotor', 'data-motor': id, transform: `translate(${x},52)` }, vg);
      el('rect', { x: -26, y: -24, width: 52, height: 40, rx: 6, class: 'vbox' }, grp);
      el('circle', { cx: 0, cy: -6, r: 10, class: 'vmotorbody' }, grp);
      el('path', { d: 'M0 -14 A8 8 0 1 1 -7.5 -9', class: 'vmotorarrow', fill: 'none' }, grp);
      el('text', { x: 0, y: 12, class: 'vtxt', 'text-anchor': 'middle' }, grp, '');
      return grp;
    };
    mot(86, 'M1'); mot(150, 'M2');
    el('text', { x: 118, y: 18, class: 'vlbl', 'text-anchor': 'middle' }, vg, 'M1      M2');
    for (let i = 0; i < 4; i++) {
      const grp = el('g', { class: 'vmos', 'data-mos': 'D' + (i + 1) }, vg);
      el('rect', { x: 600, y: 112 + i * 32 + 2, width: 40, height: 26, rx: 13, class: 'vpill' }, grp);
      el('text', { x: 620, y: 112 + i * 32 + 19, class: 'vtxt', 'text-anchor': 'middle' }, grp, 'DO' + (i + 1));
    }
    // input state dots
    const dot = (x, y, id) => { const d = el('circle', { cx: x, cy: y, r: 4.5, class: 'vin', 'data-in': id }, vg); return d; };
    dot(152, 497, 'B1');
    dot(600, 279, 'B3'); dot(600, 295, 'B2');      // ENCB / ENCA
    dot(600, 341, 'B4'); dot(600, 357, 'B5'); dot(600, 373, 'B6'); dot(600, 389, 'B7');
    dot(78, 255, 'B8'); dot(78, 287, 'B9');
    // leader lines from the right-side switch pins to their on-screen controls
    const pinY = { 3: 279, 2: 295, 4: 341, 5: 357, 6: 373, 7: 389 };
    for (const b in pinY) { const p = SWITCH_POS[b]; el('path', { d: `M606 ${pinY[b]} C650 ${pinY[b]} 655 ${p.y + p.h / 2} ${p.x} ${p.y + p.h / 2}`, class: 'lead' }, vg); }
    el('text', { x: 24, y: 150, class: 'vval', 'data-val': 'US' }, vg, '');
    el('text', { x: 24, y: 338, class: 'vval', 'data-val': 'POT' }, vg, '');
    el('text', { x: 24, y: 396, class: 'vval', 'data-val': 'LIDAR' }, vg, '');
    el('text', { x: 660, y: 316, class: 'vval', 'data-val': 'ENC', 'text-anchor': 'end' }, vg, '');
    // current state (shown only for sketches with state variables)
    const cs = el('g', { class: 'curstate', style: 'display:none' }, vg);
    el('text', { x: 500, y: 24, class: 'conn' }, cs, 'STATE:');
    for (let i = 0; i < 5; i++) el('text', { x: 554, y: 24 + i * 14, class: 'cstate', 'data-cs': i }, cs, '');
    // legend
    el('rect', { x: 452, y: 470, width: 22, height: 12, rx: 6, class: 'vpill' }, vg);
    el('text', { x: 480, y: 480, class: 'legend' }, vg, 'Dashed outline: simulator only');
  }

  function update(svg, s) {
    // s: {leds:{id:bool}, motors:{M1:v,M2:v}, mos:{D1..D4}, inputs:{B1..B9}, vals:{US,POT,LIDAR,ENC}, t}
    svg.querySelectorAll('.led').forEach(g => { g.classList.toggle('on', !!s.leds[g.dataset.led]); });
    svg.querySelectorAll('.vmotor').forEach(g => {
      const v = s.motors[g.dataset.motor] || 0;
      g.classList.toggle('on', v !== 0); g.classList.toggle('rev', v < 0);
      g.querySelector('text').textContent = v === 0 ? 'stop' : (v > 0 ? 'F ' : 'R ') + Math.abs(v);
      const arrow = g.querySelector('.vmotorarrow');
      // important so the global reduced-motion rule does not freeze it; the Spin option (html.nospin) decides instead
      arrow.style.setProperty('animation-duration', v === 0 ? '0s' : (2.2 - Math.abs(v) / 255 * 1.8).toFixed(2) + 's', 'important');
      arrow.style.animationDirection = v < 0 ? 'reverse' : 'normal';
    });
    svg.querySelectorAll('.vmos').forEach(g => g.classList.toggle('on', !!s.mos[g.dataset.mos]));
    svg.querySelectorAll('.vin').forEach(d => d.classList.toggle('on', !!s.inputs[d.dataset.in]));
    svg.querySelectorAll('.vval').forEach(t => { t.textContent = s.vals[t.dataset.val] || ''; });
    const cs = svg.querySelector('.curstate'), st = s.states || [];
    cs.style.display = st.length ? '' : 'none';
    cs.querySelectorAll('[data-cs]').forEach(t => {
      const i = +t.dataset.cs, r = st[i];
      let txt = '';
      if (r) txt = r[1];
      if (i === 4 && st.length > 5) txt = `+${st.length - 4} more: see Variables`;
      else if (txt.length > 19) txt = txt.slice(0, 18) + '…';
      t.textContent = txt;
      t.classList.toggle('v', !!r && !(i === 4 && st.length > 5));
      const tip = t.querySelector('title') || el('title', {}, t); tip.textContent = r ? `${r[0]} = ${r[1]}` : '';
    });
  }
  window.SandboxBoard = { build, update, STAGE, SWITCH_POS };
})();
