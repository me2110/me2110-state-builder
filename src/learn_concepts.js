// Mechatronics concepts: each with a live demo, a code pattern and a State Builder pattern.
const L = window.SandboxLearn, K = L.kit, { h, C } = K;
const add = e => L.con.push(e);

// Small state-diagram drawing for the demos. nodes: {id,x,y,w,h,label,sub,dashed}; arrows: {from,to,label,bend}
function drawSM(g, nodes, arrows, active, tin) {
  const N = Object.fromEntries(nodes.map(n => [n.id, n]));
  const edge = (a, b) => {
    const ax = a.x + a.w / 2, ay = a.y + a.h / 2, bx = b.x + b.w / 2, by = b.y + b.h / 2, dx = bx - ax, dy = by - ay;
    const cut = (n, sx, sy) => { const tx = Math.abs(sx) > 1e-6 ? (n.w / 2) / Math.abs(sx) : 1e9, ty = Math.abs(sy) > 1e-6 ? (n.h / 2) / Math.abs(sy) : 1e9; return Math.min(tx, ty); };
    const ta = cut(a, dx, dy), tb = cut(b, dx, dy);
    return [ax + dx * ta, ay + dy * ta, bx - dx * tb, by - dy * tb];
  };
  for (const ar of arrows) {
    const a = N[ar.from], b = N[ar.to]; const [x1, y1, x2, y2] = edge(a, b);
    const mx = (x1 + x2) / 2 + (ar.bend ? -(y2 - y1) * ar.bend : 0), my = (y1 + y2) / 2 + (ar.bend ? (x2 - x1) * ar.bend : 0);
    g.strokeStyle = '#6b7380'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo(mx, my, x2, y2); g.stroke();
    const ang = Math.atan2(y2 - my, x2 - mx); g.fillStyle = '#6b7380'; g.beginPath(); g.moveTo(x2, y2); g.lineTo(x2 - 9 * Math.cos(ang - .4), y2 - 9 * Math.sin(ang - .4)); g.lineTo(x2 - 9 * Math.cos(ang + .4), y2 - 9 * Math.sin(ang + .4)); g.fill();
    if (ar.label) {
      const lx = (x1 + 2 * mx + x2) / 4 + (ar.lx || 0), ly = (y1 + 2 * my + y2) / 4 + (ar.ly == null ? -10 : ar.ly);
      g.font = '500 10.5px "Roboto Flex", sans-serif'; const w = g.measureText(ar.label).width + 10;
      g.fillStyle = '#fff'; K.rr(g, lx - w / 2, ly - 8, w, 16, 8); g.fill(); g.strokeStyle = C.line2; g.lineWidth = 1; g.stroke();
      K.text(g, ar.label, lx, ly, { align: 'center', size: 10.5, color: C.text2 });
    }
  }
  for (const n of nodes) {
    const on = active === n.id;
    g.fillStyle = on ? '#fff3cc' : n.dashed ? '#fff' : '#fff'; K.rr(g, n.x, n.y, n.w, n.h, 8); g.fill();
    if (n.dashed) g.setLineDash([5, 4]);
    g.strokeStyle = on ? C.buzz : n.dashed ? C.st : '#b9a6cf'; g.lineWidth = on ? 2.5 : 1.5; g.stroke(); g.setLineDash([]);
    K.text(g, n.label, n.x + 10, n.y + 15, { size: 11.5, weight: 700, color: C.st });
    if (on && tin != null) K.text(g, (tin / 1000).toFixed(1) + ' s', n.x + n.w - 8, n.y + 15, { align: 'right', size: 10.5, mono: true, color: C.warn });
    if (n.sub) K.text(g, n.sub, n.x + 10, n.y + n.h - 12, { size: 10.5, color: on ? C.text : C.text3 });
  }
}
function codePanel(lines) {
  const pre = h('pre', { class: 'lcode lcode-mini', tabindex: '0', 'aria-label': 'Code for the current state' }); const els = lines.map(l => { const d = h('div', { class: 'll' }, l || ' '); pre.append(d); return d; });
  return { el: pre, mark(from, to) { els.forEach((d, i) => d.classList.toggle('on', i >= from && i <= to)); } };
}

// ------------------------------------------------------------------ Sketch structure
add({
  id: 'loop', group: 'Sketch structure', title: 'Loop execution', keys: 'loop rate speed blocking budget pass frequency reaction',
  sum: '`loop()` runs from top to bottom, then repeats. The execution time of one pass sets how quickly the sketch responds to an input.',
  demoTitle: 'Loop timing budget', demoHint: 'Add function calls to loop() and compare the pass time',
  demo(box) {
    const items = [
      ['btn', 'readButton() × 4', 0.004, true], ['pot', 'readPOT()', 0.02, true], ['ser', 'Serial.println() every pass', 0.03, false],
      ['us', 'readUltrasonic()', 0.01, false], ['lidar', 'readLIDAR()', 0.1, false], ['d5', 'delay(5)', 5, false], ['d20', 'delay(20)', 20, false], ['del', 'delay(50)', 50, false],
    ];
    const on = Object.fromEntries(items.map(i => [i[0], i[3]]));
    const cv = K.canvas(560, 110), sP = K.stat('One pass of loop()', ''), sR = K.stat('Passes per second', ''), sT = K.stat('20 ms switch taps seen', '');
    const tg = items.map(([id, label]) => K.toggle({ label, value: on[id], on: v => { on[id] = v; draw(); } }).el);
    box.append(cv.el, h('div', { class: 'lgrid2' }, tg), K.stats(sP, sR, sT));
    const COL = { us: C.navy, lidar: C.navy, d5: C.bad, d20: C.bad, del: C.st, ser: C.teal, btn: C.good, pot: C.good };
    function draw() {
      const parts = [['base', 0.01]].concat(items.filter(i => on[i[0]]).map(i => [i[0], i[2]]));
      const pass = parts.reduce((a, p) => a + p[1], 0);
      const g = cv.ctx; cv.clear(); const span = 200, x0 = 12, w = 536, X = t => x0 + t / span * w;
      K.band(g, 10, 12, 540, 62, 'FIRST 200 ms AFTER POWER-UP');
      if (pass < 0.5) { g.fillStyle = C.goodbg; g.fillRect(x0, 28, w, 38); K.text(g, `${Math.round(span / pass).toLocaleString()} passes in 200 ms: every input is read many times per millisecond`, 280, 47, { align: 'center', size: 11.5, weight: 600, color: C.good }); }
      else {
        let t = 0, k = 0;
        while (t < span) {
          let tt = t;
          for (const [id, c] of parts) { const x1 = X(tt), x2 = X(Math.min(span, tt + c)); if (id !== 'base' && x2 - x1 > 0.4) { g.fillStyle = COL[id]; g.globalAlpha = .75; g.fillRect(x1, 30, x2 - x1, 34); g.globalAlpha = 1; } tt += c; }
          g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(X(t), 28); g.lineTo(X(t), 66); g.stroke();
          g.fillStyle = C.good; g.beginPath(); g.arc(X(t) + 2, 70, 2.5, 0, 7); g.fill();
          t += pass; k++;
        }
      }
      for (let t = 0; t <= span; t += 50) K.text(g, t + ' ms', X(t), 88, { align: t === 0 ? 'left' : t === span ? 'right' : 'center', size: 10, color: C.text3 });
      K.text(g, 'green dots: switch reads', 12, 102, { size: 10, color: C.text3 });
      const seen = Math.min(100, Math.round(20 / pass * 100));
      sP.set(pass < 1 ? (pass * 1000).toFixed(0) + ' µs' : pass.toFixed(1) + ' ms', pass > 20 ? 'warn' : '');
      sR.set(Math.round(1000 / pass).toLocaleString()); sT.set(seen + '%', seen < 100 ? 'bad' : 'good');
    }
    draw();
  },
  how: [
    'Each input is read only when its line of code executes. The time for one pass is therefore the maximum delay before the sketch detects a change.',
    'Most calls finish in microseconds. `delay()` and `while` loops that wait for an event block the entire sketch. The distance sensor functions do not block. In library v1.3.0 they return the most recent completed measurement.',
    'The sandbox counts at least 1 ms per pass, so a fast sketch shows about 1000 passes per second. Real hardware runs a short loop many times faster.',
  ],
  watch: [
    'A switch tap shorter than one pass can fall between two reads and be missed. [[debounceInputs|debounceInputs()]] prevents this. With a window set, a press that occurs between two reads is still reported once.',
    'A distance sensor has a new measurement about every 60 ms (ultrasonic) or 33 ms (LIDAR). More frequent reads return the same value.',
    'Printing on every pass produces more lines than the Serial Monitor can display legibly. See [[serial|Serial.print()]].',
  ],
  code: `#include <me2110.h>
me2110 robot(1);

long passes = 0;
unsigned long lastReport = 0;

void setup() {
  robot.competitionMode(true);   // outputs run only while the track is closed
  Serial.begin(9600);
}

void loop() {
  passes = passes + 1;
  int d = robot.readUltrasonic();   // returns the latest measurement without waiting
  robot.digital(1, d >= 0 && d < 20 ? 1 : 0);
  delay(20);                        // try removing this line

  if (millis() - lastReport >= 1000) {
    Serial.print("passes per second: ");
    Serial.println(passes);
    passes = 0;
    lastReport = millis();
  }
}
`,
  codeTitle: 'Measure the loop rate',
  script: [{ ref: 'match', t: 1, input: 'US', action: 'ramp', value: 10, dur: 3000 }],
  builder: { text: 'Builder code reads each sensor the diagram uses once per pass, at the top of `loop()`. The loop rate shows in the board window title bar during a run.' },
  see: ['timing', 'delay', 'readLIDAR'],
});

add({
  id: 'timing', group: 'Sketch structure', title: 'Non-blocking timing', keys: 'millis non-blocking multitask timers concurrent delay blink',
  sum: 'Non-blocking timing runs several tasks in one loop. Each task stores its own start time and checks `millis()` on every pass. No task blocks the others, so every task runs on schedule and inputs are read on every pass.',
  demoHint: 'Switch between the two versions and hold the button',
  demo(box) {
    let mode = 'millis', t = 0, b = 0, l1 = 0, l2 = 0, l3 = 0, t1 = 0, t2 = 0, pc = 0, wait = 0, pressAt = null, lag = null;
    const cv = K.canvas(560, 120), sL = K.stat('Button to DO3', '·');
    const code = codePanel([]);
    const mS = K.seg({ label: 'Version', options: [['millis', 'millis() timers'], ['delay', 'delay()']], value: mode, on: v => { mode = v; pc = 0; wait = 0; setCode(); } });
    function setCode() {
      const L1 = mode === 'millis' ? ['if (millis() - t1 >= 500) { t1 = millis(); led1 = !led1; }', 'if (millis() - t2 >= 150) { t2 = millis(); led2 = !led2; }', 'led3 = robot.readButton(4);'] : ['led1 = !led1;  delay(500);', 'led2 = !led2;  delay(150);', 'led3 = robot.readButton(4);'];
      code.el.innerHTML = ''; ['void loop() {', ...L1.map(x => '  ' + x), '}'].forEach(l => code.el.append(h('div', { class: 'll' }, l)));
    }
    setCode();
    box.append(cv.el, K.row(mS.el, K.hold('Hold switch 4', () => { b = 1; pressAt = t; }, () => { b = 0; pressAt = t; })), code.el, K.stats(sL));
    function draw() {
      const g = cv.ctx; cv.clear();
      const L = [['DO1', 'toggle every 500 ms', l1], ['DO2', 'toggle every 150 ms', l2], ['DO3', 'follows switch 4', l3]];
      L.forEach(([n, d, on], i) => { const x = 20 + i * 180; K.band(g, x, 12, 160, 96, ''); K.led(g, x + 34, 56, 16, on, i === 2 ? C.good : C.buzz); K.text(g, n, x + 62, 46, { size: 13, weight: 700, color: C.navy }); K.text(g, d, x + 62, 66, { size: 10.5, color: C.text2 }); });
      K.text(g, 'switch 4: ' + (b ? 'closed' : 'open'), 380 + 96, 98, { align: 'center', size: 10.5, color: b ? C.good : C.text3 });
    }
    return {
      tick(dt) {
        for (let k = 0; k < Math.round(dt); k++) {
          t++;
          if (mode === 'millis') { if (t - t1 >= 500) { t1 = t; l1 ^= 1; } if (t - t2 >= 150) { t2 = t; l2 ^= 1; } l3 = b; }
          else {
            if (wait > 0) { wait--; continue; }
            if (pc === 0) { l1 ^= 1; wait = 500; pc = 1; } else if (pc === 1) { l2 ^= 1; wait = 150; pc = 2; } else { l3 = b; pc = 0; }
          }
          if (pressAt != null && l3 === b) { lag = t - pressAt; pressAt = null; sL.set(lag + ' ms', lag > 50 ? 'bad' : 'good'); }
        }
        draw();
      },
    };
  },
  how: ['Give every timed task its own `unsigned long` start variable. On each pass, compare the elapsed time with the interval. If the interval has passed, execute the task and store a new start time. Otherwise, continue to the next task.', 'A [[statemachine|state machine]] uses the same method: each state checks its exit conditions and returns immediately.'],
  watch: ['Every timer needs its own start variable. Two tasks that share one start time cannot run independently.', 'Check timers with `millis() - start >= interval`, never `millis() == start + interval`. An exact match can be skipped when a pass takes longer than 1 ms.'],
  code: `#include <me2110.h>
me2110 robot(1);

unsigned long t1 = 0;   // last DO1 toggle
unsigned long t2 = 0;   // last DO2 toggle
bool led1 = false;
bool led2 = false;

void setup() {
  robot.competitionMode(true);   // outputs run only while the track is closed
}

void loop() {
  if (millis() - t1 >= 500) {        // job 1: every 500 ms
    t1 = millis();
    led1 = !led1;
  }
  if (millis() - t2 >= 150) {        // job 2: every 150 ms
    t2 = millis();
    led2 = !led2;
  }
  robot.digital(1, led1 ? 1 : 0);
  robot.digital(2, led2 ? 1 : 0);
  robot.digital(3, robot.readButton(4));   // job 3: no waiting at all
}
`,
  script: [{ ref: 'match', t: 1, input: 'B4', action: 'on' }, { ref: 'match', t: 2, input: 'B4', action: 'off' }],
  builder: { text: 'Every machine in a diagram is an independent task. Each one checks its own transitions on every pass, so two machines never wait for each other. See [[parallel|Parallel state machines]].' },
  see: ['millis', 'delay', 'parallel'],
});

// ------------------------------------------------------------------ State machines
const SM_NODES = [
  { id: 'IDLE', x: 14, y: 46, w: 110, h: 50, label: 'IDLE', sub: 'all off' }, { id: 'DRIVE', x: 160, y: 46, w: 110, h: 50, label: 'DRIVE', sub: 'Motor 1 fwd 200' },
  { id: 'PUSH', x: 306, y: 46, w: 110, h: 50, label: 'PUSH', sub: 'DO1 on' }, { id: 'DONE', x: 446, y: 46, w: 100, h: 50, label: 'DONE', sub: 'all off' },
  { id: 'ANY', x: 160, y: 148, w: 120, h: 40, label: 'ANY_STATE', dashed: true },
];
const SM_ARROWS = [
  { from: 'IDLE', to: 'DRIVE', label: 'track 100 ms', ly: -34 }, { from: 'DRIVE', to: 'PUSH', label: 'switch 4, or 5 s', ly: -34 },
  { from: 'PUSH', to: 'DONE', label: 'after 0.5 s', ly: -34 }, { from: 'ANY', to: 'IDLE', label: 'track open 1 s', ly: 14, lx: -30 },
];
add({
  id: 'statemachine', group: 'State machines', title: 'State machines', keys: 'state machine switch case enum flowchart diagram states transitions',
  sum: 'A state machine divides a robot task into named states. One variable stores the current state, and each pass of `loop()` checks only the exit conditions of that state.',
  demoHint: 'Close the track, then press switch 4',
  demo(box) {
    let state = 'IDLE', since = 0, t = 0, track = 0, tChange = 0, sw = 0, ang = 0;
    const cv = K.canvas(560, 200), msg = K.msg();
    const lines = ['switch (state) {', '  case IDLE:', '    if (track held 100 ms) enter(DRIVE);', '    break;', '  case DRIVE:', '    if (switch 4 closed || time in state >= 5 s) enter(PUSH);', '    break;', '  case PUSH:', '    if (time in state >= 0.5 s) enter(DONE);', '    break;', '  case DONE:', '    break;', '}'];
    const code = codePanel(lines), R = { IDLE: [1, 3], DRIVE: [4, 6], PUSH: [7, 9], DONE: [10, 11] };
    const trS = K.seg({ label: 'Track', options: [[0, 'open'], [1, 'closed']], value: 0, on: v => { if (v !== track) { track = v; tChange = t; } } });
    box.append(cv.el, K.row(trS.el, K.hold('Hold switch 4', () => { sw = 1; }, () => { sw = 0; })), h('div', { class: 'lsplit' }, code.el, msg.el));
    const enter = s => { state = s; since = t; };
    const say = { IDLE: 'Waiting. Only the IDLE arrow is checked: the track must stay closed for 100 ms.', DRIVE: 'Driving. Two ways out: switch 4 closes, or 5 s pass. Whichever happens first wins.', PUSH: 'Pushing for 0.5 s, then done.', DONE: 'Finished. Nothing happens until the track stays open for 1 s, which returns to IDLE from any state.' };
    return {
      tick(dt) {
        for (let k = 0; k < Math.round(dt); k++) {
          t++; const held = t - tChange, tin = t - since;
          if (state !== 'IDLE' && !track && held >= 1000) { enter('IDLE'); continue; }
          if (state === 'IDLE' && track && held >= 100) enter('DRIVE');
          else if (state === 'DRIVE' && (sw || tin >= 5000)) enter('PUSH');
          else if (state === 'PUSH' && tin >= 500) enter('DONE');
        }
        if (state === 'DRIVE') ang += dt * 0.012;
        const g = cv.ctx; cv.clear(); drawSM(g, SM_NODES, SM_ARROWS, state, t - since);
        K.wheel(g, 400, 168, 18, ang, state === 'DRIVE' ? C.navy : C.text3); K.text(g, 'Motor 1', 424, 168, { size: 10.5, color: C.text3 });
        K.led(g, 500, 168, 8, state === 'PUSH', C.buzz); K.text(g, 'DO1', 514, 168, { size: 10.5, color: C.text3 });
        code.mark(...R[state]); msg.set(say[state]);
      },
    };
  },
  how: [
    'A **state** is one step of the task, such as {{DRIVE}} or {{PUSH}}. Name states with verbs or conditions so the diagram describes the task.',
    'A **transition** (arrow) is a change from one state to another, with the condition that triggers it. Each pass checks only the arrows leaving the current state.',
    'Each state has its **outputs**: the motor runs while the machine is in {{DRIVE}}. One-time **entry actions** run once, as the state begins: record the start time, add to a count, print a message. The state then remains active until one of its transition conditions is true.',
    'Nothing in a state machine waits with `delay()` or `while`. Each pass is short, so other machines continue to run and inputs are read on every pass. See [[parallel|Parallel state machines]].',
  ],
  steps: ['List the steps the robot goes through, in order. Each step becomes a state.', 'For each state, write what the outputs do and what ends the state.', 'Draw an arrow for every exit condition, including timeouts and faults.', 'Verify that every waiting state has an exit if the expected event does not occur. See [[timeouts|Timeouts and fail-safes]].'],
  watch: ['Record the state start time on entry, not on every pass. A timer that is reset on every pass never expires.', 'When several arrows leave one state, the first true condition checked takes priority. Check the highest-priority condition first.'],
  trade: ['More lines than a straight sequence of commands with `delay()`, but each state stays short, and a new state or fault transition does not change the others.'],
  code: `#include <me2110.h>
me2110 robot(1);

enum State { IDLE, DRIVE, PUSH, DONE };
State state = IDLE;
unsigned long stateStart = 0;     // millis() when the current state began

int lastTrack = 0;
unsigned long trackChanged = 0;   // millis() when the track last changed

void enter(State next) {
  state = next;
  stateStart = millis();
  // entry actions: set every output for the new state
  robot.moveMotor(1, 1, state == DRIVE ? 200 : 0);
  robot.digital(1, state == PUSH ? 1 : 0);
}

void setup() {
  robot.competitionMode(true);   // outputs run only while the track is closed
  Serial.begin(9600);
  robot.debounceInputs(15);
}

void loop() {
  int track = robot.trackCircuit();
  if (track != lastTrack) {
    lastTrack = track;
    trackChanged = millis();
  }
  unsigned long trackHeld = millis() - trackChanged;
  unsigned long timeInState = millis() - stateStart;

  // from any state: the track open for 1 s ends the run
  if (state != IDLE && track == 0 && trackHeld >= 1000) {
    enter(IDLE);
    return;
  }

  switch (state) {
    case IDLE:
      if (track == 1 && trackHeld >= 100) enter(DRIVE);
      break;
    case DRIVE:
      if (robot.readButton(4) == 1 || timeInState >= 5000) enter(PUSH);
      break;
    case PUSH:
      if (timeInState >= 500) enter(DONE);
      break;
    case DONE:
      break;
  }
}
`,
  script: [{ ref: 'match', t: 2, input: 'B4', action: 'pulse', dur: 200 }],
  scriptNote: 'The input script presses switch 4 two seconds into the match.',
  builder: {
    text: 'This is the same machine as the demo. Each box is a state, each arrow a condition, and the generated code matches the sketch above.',
    make: G => G.example('Pattern: state machine', 'One machine: IDLE waits for the track, DRIVE runs Motor 1 until switch 4 closes or 5 s pass, PUSH turns on DO1 for 0.5 s. The track open for 1 s returns to IDLE from any state.', {
      machines: [{
        name: 'Main',
        states: [['Idle', 40, 40], ['Drive', 260, 40, [{ k: 'motor', o: 'M1', dir: 'fwd', spd: 200 }]], ['Push', 480, 40, [{ k: 'dout', o: 'D1' }]], ['Done', 700, 40]],
        trans: [['Idle', 'Drive', [{ k: 'track', is: 'closed', ms: 100 }]], ['Drive', 'Push', [{ k: 'button', n: 4, is: 'closed' }, { k: 'time', sec: 5 }], 'or'], ['Push', 'Done', [{ k: 'time', sec: 0.5 }]]],
        any: { x: 260, y: 220, to: 'Idle', conds: [{ k: 'track', is: 'open', ms: 1000 }] },
      }],
      script: [{ ref: 'match', t: 2, input: 'B4', action: 'pulse', dur: 200 }],
    }),
  },
  see: ['parallel', 'timeouts', 'timing'],
});

add({
  id: 'parallel', group: 'State machines', title: 'Parallel state machines', keys: 'parallel concurrent multiple machines while blocking two machines',
  sum: 'Independent tasks use separate state machines. `loop()` runs one pass of each machine in turn, so a waiting machine does not block the others.',
  demoHint: 'Compare two machines with a while() wait',
  demo(box) {
    let mode = 'sm', t = 0, sw = 0, d = 'WAIT', dS = 0, bl = 'OFF', bS = 0, pc = 'wait', wt = 0;
    const cv = K.canvas(560, 190), msg = K.msg();
    const mS = K.seg({ label: 'Version', options: [['sm', 'two state machines'], ['while', 'while() and delay()']], value: mode, on: v => { mode = v; d = 'WAIT'; dS = t; pc = 'wait'; } });
    box.append(cv.el, K.row(mS.el, K.hold('Hold switch 4 to start', () => { sw = 1; }, () => { sw = 0; })), msg.el);
    const DN = [{ id: 'WAIT', x: 90, y: 26, w: 120, h: 44, label: 'WAIT', sub: 'for switch 4' }, { id: 'MOVE', x: 260, y: 26, w: 120, h: 44, label: 'MOVE', sub: 'Motor 1, 2 s' }, { id: 'STOP', x: 430, y: 26, w: 120, h: 44, label: 'STOP', sub: '1.5 s' }];
    const BN = [{ id: 'OFF', x: 90, y: 124, w: 120, h: 44, label: 'OFF', sub: 'DO2 off' }, { id: 'ON', x: 260, y: 124, w: 120, h: 44, label: 'ON', sub: 'DO2 on' }];
    return {
      tick(dt) {
        let blinkRan = false;
        for (let k = 0; k < Math.round(dt); k++) {
          t++;
          if (mode === 'sm') {
            if (d === 'WAIT' && sw) { d = 'MOVE'; dS = t; } else if (d === 'MOVE' && t - dS >= 2000) { d = 'STOP'; dS = t; } else if (d === 'STOP' && t - dS >= 1500) { d = 'WAIT'; dS = t; }
            if (t - bS >= 300) { bl = bl === 'ON' ? 'OFF' : 'ON'; bS = t; } blinkRan = true;
          } else {
            if (pc === 'wait') { d = 'WAIT'; if (sw) { pc = 'move'; d = 'MOVE'; wt = 2000; dS = t; } }
            else if (pc === 'move') { if (--wt <= 0) { pc = 'stop'; d = 'STOP'; wt = 1500; dS = t; } }
            else if (pc === 'stop') { if (--wt <= 0) { pc = 'wait'; if (t - bS >= 300) { bl = bl === 'ON' ? 'OFF' : 'ON'; bS = t; } blinkRan = true; d = 'WAIT'; dS = t; } }
          }
        }
        const g = cv.ctx; cv.clear();
        K.text(g, 'DRIVE', 10, 48, { size: 12, weight: 700, color: C.navy }); K.text(g, 'BLINK', 10, 146, { size: 12, weight: 700, color: C.navy });
        drawSM(g, DN, [{ from: 'WAIT', to: 'MOVE' }, { from: 'MOVE', to: 'STOP' }], d, t - dS);
        drawSM(g, BN, [{ from: 'OFF', to: 'ON', bend: .25 }, { from: 'ON', to: 'OFF', bend: .25 }], bl, null);
        K.led(g, 470, 146, 12, bl === 'ON', C.buzz); K.text(g, 'DO2', 490, 146, { size: 11, color: C.text3 });
        g.strokeStyle = C.line; g.beginPath(); g.moveTo(10, 96); g.lineTo(550, 96); g.stroke();
        msg.set(mode === 'sm' ? 'Both machines advance on every pass. BLINK keeps its 300 ms rhythm whatever DRIVE is doing.' : (blinkRan ? 'The blink code runs once per cycle, between the waits.' : `BLINK is blocked. \`loop()\` is waiting inside ${pc === 'wait' ? 'the while() waiting for switch 4' : 'a delay()'} and never reaches the blink code.`), mode === 'sm' ? 'good' : 'bad');
      },
    };
  },
  how: ['Give each mechanism its own machine: one for driving, one for an arm, one for a status light. `loop()` calls each machine\'s run function once per pass.', 'Machines coordinate by checking each other\'s state. "ARM waits until DRIVE is in {{STOP}}" is a standard transition condition.'],
  watch: ['Do not wait inside a machine with `while` or `delay()`. One blocked machine blocks every machine.', 'Give each output exactly one machine that controls it. Two machines that command the same motor overwrite each other on every pass.'],
  code: `#include <me2110.h>
me2110 robot(1);

enum DriveState { WAIT, MOVE, STOP };
DriveState drive = WAIT;
unsigned long driveStart = 0;

enum BlinkState { LIGHT_OFF, LIGHT_ON };
BlinkState blink = LIGHT_OFF;
unsigned long blinkStart = 0;

void runDrive() {
  unsigned long t = millis() - driveStart;
  switch (drive) {
    case WAIT:
      if (robot.readButton(4) == 1) { drive = MOVE; driveStart = millis(); robot.moveMotor(1, 1, 200); }
      break;
    case MOVE:
      if (t >= 2000) { drive = STOP; driveStart = millis(); robot.moveMotor(1, 1, 0); }
      break;
    case STOP:
      if (t >= 1500) { drive = WAIT; driveStart = millis(); }
      break;
  }
}

void runBlink() {
  if (millis() - blinkStart < 300) return;   // nothing to do yet
  blinkStart = millis();
  if (blink == LIGHT_OFF) { blink = LIGHT_ON; robot.digital(2, 1); }
  else { blink = LIGHT_OFF; robot.digital(2, 0); }
}

void setup() {
  robot.competitionMode(true);   // outputs run only while the track is closed
}

void loop() {
  runDrive();   // one pass of each machine, every time
  runBlink();
}
`,
  script: [{ ref: 'match', t: 1, input: 'B4', action: 'pulse', dur: 200 }],
  builder: {
    text: 'Each lane in the diagram is a machine. Add a machine with **+ Machine**, and use a **Machine** condition to make one machine wait for another.',
    make: G => G.example('Pattern: two machines', 'DRIVE runs Motor 1 for 2 s after switch 4 closes. LIGHT blinks DO2 every 0.3 s on its own, and only while DRIVE is in MOVE.', {
            machines: [{
        name: 'Drive', states: [['Wait', 40, 40], ['Move', 260, 40, [{ k: 'motor', o: 'M1', dir: 'fwd', spd: 200 }]], ['Stop', 480, 40]],
        trans: [['Wait', 'Move', [{ k: 'button', n: 4, is: 'closed' }]], ['Move', 'Stop', [{ k: 'time', sec: 2 }]], ['Stop', 'Wait', [{ k: 'time', sec: 1.5 }]]],
      }, {
        name: 'Light', states: [['Off', 40, 40], ['On', 260, 40, [{ k: 'dout', o: 'D2' }]]],
        trans: [['Off', 'On', [{ k: 'time', sec: 0.3 }, { k: 'machine', m: 'Drive', is: 'in', st: 'Move' }]], ['On', 'Off', [{ k: 'time', sec: 0.3 }]]],
      }],
      script: [{ ref: 'match', t: 1, input: 'B4', action: 'pulse', dur: 200 }],
    }),
  },
  see: ['statemachine', 'timing'],
});

// ------------------------------------------------------------------ Inputs
add({
  id: 'edge', group: 'Reading inputs', title: 'Rising and falling edges', keys: 'rising edge falling edge leading edge press count once level trigger',
  sum: 'A switch reads 1 for as long as it is held. To act once per press, watch for the moment the reading changes from 0 to 1: the rising edge.',
  demoHint: 'Hold the switch and compare the level count with the edge count',
  demo(box) {
    let sw = 0, last = 0, level = 0, edges = 0, presses = 0, deb = true, t = 0, acc = 0, physPrev = 0;
    const contact = K.contact(3, 8), db = K.debouncer(15), N = 1500, hr = K.hist(N, 0), he = K.hist(N, 0);
    const cv = K.canvas(560, 130), sP = K.stat('Actual presses', '0'), sL = K.stat('Level count', '0'), sE = K.stat('Edge count', '0');
    const dT = K.toggle({ label: 'Debounce 15 ms', value: true, on: v => { deb = v; } });
    box.append(cv.el, K.row(K.hold('Hold switch 4', () => { sw = 1; }, () => { sw = 0; }), dT.el, K.btn('Reset', () => { level = edges = presses = 0; })), h('div', { class: 'lsplit2' },
      h('div', { class: 'lmini', html: K.md('**Level:** `if (readButton(4) == 1) count++;`') + '<br>' + K.md('Adds 1 on every pass while held.') }),
      h('div', { class: 'lmini', html: K.md('**Edge:** `if (b == 1 && lastB == 0) count++;`') + '<br>' + K.md('Adds 1 only when open changes to closed.') })), K.stats(sP, sL, sE));
    return {
      tick(dt) {
        acc += dt;
        while (acc >= 1) {
          acc--; t++;
          if (sw && !physPrev) presses++; physPrev = sw;
          const r = contact.step(sw), b = deb ? db.read(r, t) : r;
          if (b) level++;
          const e = b && !last; if (e) edges++; last = b; hr.push(b); he.push(e ? 1 : 0);
        }
        sP.set(String(presses)); sL.set(level.toLocaleString(), level > presses ? 'bad' : ''); sE.set(String(edges), edges === presses ? 'good' : 'warn');
        const g = cv.ctx; cv.clear(); K.band(g, 10, 10, 540, 70, 'readButton(4)  (last 1.5 s)');
        K.trace(g, hr.a, { x: 14, y: 30, w: 532, h: 40, min: 0, max: 1, color: C.navy, step: true });
        for (let i = 0; i < N; i++) if (he.a[i]) { const x = 14 + i / (N - 1) * 532; g.strokeStyle = C.good; g.lineWidth = 2; g.beginPath(); g.moveTo(x, 84); g.lineTo(x, 104); g.stroke(); g.fillStyle = C.good; g.beginPath(); g.moveTo(x, 84); g.lineTo(x - 4, 92); g.lineTo(x + 4, 92); g.fill(); }
        K.text(g, 'green marks: rising edges, where the edge count adds 1', 14, 118, { size: 10.5, color: C.text3 });
      },
    };
  },
  how: ['Store last pass\'s reading in a variable. A rising edge is "closed now, open last pass". A falling edge is "open now, closed last pass", which marks a release.', 'Update the stored reading at the end of every pass, whether or not an edge happened.'],
  watch: ['Without debouncing, one press produces several edges. Turn off debouncing in the model to compare the edge count. See [[debounce|Debouncing]].', 'The stored reading must persist between passes. Declare it above `setup()`, not inside `loop()`.'],
  code: `#include <me2110.h>
me2110 robot(1);

int lastButton = 0;   // reading from the previous pass
int presses = 0;

void setup() {
  robot.competitionMode(true);   // outputs run only while the track is closed
  Serial.begin(9600);
  robot.debounceInputs(15);
}

void loop() {
  int b = robot.readButton(4);
  if (b == 1 && lastButton == 0) {   // rising edge: open to closed
    presses = presses + 1;
    Serial.print("presses: ");
    Serial.println(presses);
  }
  lastButton = b;                     // remember for the next pass
  robot.digital(1, presses % 2);      // each press toggles DO1
}
`,
  script: [{ ref: 'match', t: 1, input: 'B4', action: 'pulse', dur: 300 }, { ref: 'match', t: 2, input: 'B4', action: 'pulse', dur: 600 }, { ref: 'match', t: 3.5, input: 'B4', action: 'pulse', dur: 150 }],
  scriptNote: 'The input script presses switch 4 three times. The Serial Monitor shows three counts.',
  builder: {
    text: ['A state machine detects edges by its shape. {{WAIT_PRESS}} moves to {{PRESSED}} when the switch closes, and the count goes up once on entry. The machine cannot count again until the switch opens and it returns to {{WAIT_PRESS}}.', 'For a falling edge, put the count on entry to {{WAIT_PRESS}} instead, from the arrow that leaves {{PRESSED}}.'],
    make: G => G.example('Pattern: count presses', 'Counts switch 4 presses with a rising edge: PRESSED turns on DO1 and adds 1 to presses on entry, and the machine has to return to WAIT_PRESS (switch open) before it can count again.', {
            vars: [['presses', 'int', 0]],
      machines: [{
        name: 'Counter', states: [['Wait press', 40, 40], ['Pressed', 280, 40, [{ k: 'dout', o: 'D1' }, { k: 'change', v: 'presses', val: 1 }, { k: 'print', text: 'presses: ', val: 'presses' }]]],
        trans: [['Wait press', 'Pressed', [{ k: 'button', n: 4, is: 'closed' }]], ['Pressed', 'Wait press', [{ k: 'button', n: 4, is: 'open' }]]],
      }],
      script: [{ ref: 'match', t: 1, input: 'B4', action: 'pulse', dur: 300 }, { ref: 'match', t: 2, input: 'B4', action: 'pulse', dur: 600 }, { ref: 'match', t: 3.5, input: 'B4', action: 'pulse', dur: 150 }],
    }),
  },
  see: ['debounce', 'readButton', 'statemachine'],
});

add({
  id: 'debounce', group: 'Reading inputs', title: 'Debouncing', keys: 'bounce debounce chatter contact noise switch held for',
  sum: 'Switch contacts bounce open and closed for a few milliseconds when they move. Debouncing waits for the reading to settle before accepting a change.',
  demoHint: 'Hold the switch with debouncing off, then on',
  demo(box) { return K.bounceDemo(box, { window: 0, note: 'Set the window to 0 and press a few times: the raw count climbs by several per press. Then set 10 to 20 ms.' }); },
  how: ['Three debouncing methods wait for a constant reading or ignore the bounce period:'],
  steps: [
    '**Library:** `robot.debounceInputs(15);` in `setup()` filters every switch inside [[debounceInputs|readButton()]].',
    '**Held for:** require the reading to stay the same for a time before acting. Good for the track and for limit switches. The sketch below does this by hand.',
    '**Lockout:** after accepting a press, ignore the switch for a short time. This method is short to code, but release bounce is not filtered.',
  ],
  watch: ['Debouncing delays every change by the window. Keep windows short, 10 to 20 ms, for switches the robot must react to quickly.', 'Long held-for times (100 ms or more) also reject brief dropouts, which suits the track circuit.'],
  trade: ['Longer windows reject more bounce and noise but add delay and ignore short taps.'],
  code: `#include <me2110.h>
me2110 robot(1);

// Debounce by hand: accept a new reading only after it holds for 20 ms
int stable = 0;               // the accepted reading
int lastRaw = 0;              // the raw reading on the previous pass
unsigned long changed = 0;    // millis() when the raw reading last changed
int presses = 0;

void setup() {
  robot.competitionMode(true);   // outputs run only while the track is closed
  Serial.begin(9600);
}

void loop() {
  int raw = robot.readButton(4);
  if (raw != lastRaw) {
    lastRaw = raw;
    changed = millis();
  }
  if (millis() - changed >= 20 && stable != raw) {
    stable = raw;                     // held for 20 ms: accept it
    if (stable == 1) {
      presses = presses + 1;
      Serial.print("presses: ");
      Serial.println(presses);
    }
  }
  robot.digital(1, presses % 2);      // each accepted press toggles DO1
}
`,
  script: [{ ref: 'match', t: 1, input: 'B4', action: 'pulse', dur: 300 }, { ref: 'match', t: 2, input: 'B4', action: 'pulse', dur: 300 }],
  scriptNote: 'Contact bounce is on by default in the sandbox, so this sketch reads contact bounce.',
  builder: {
    text: 'Two tools: the **Debounce switches** setting filters every switch, and the **for** time on a Switch or Track condition requires the input to hold. The pattern below counts presses that hold for 20 ms with the global debounce turned off.',
    make: G => G.example('Pattern: held-for debounce', 'Counts switch 4 presses that stay closed for 20 ms. The global debounce setting is off, so the held-for time does the filtering.', {
      settings: { debounceOn: false },
      vars: [['presses', 'int', 0]],
      machines: [{
        name: 'Counter', states: [['Wait press', 40, 40], ['Pressed', 280, 40, [{ k: 'dout', o: 'D1' }, { k: 'change', v: 'presses', val: 1 }, { k: 'print', text: 'presses: ', val: 'presses' }]]],
        trans: [['Wait press', 'Pressed', [{ k: 'button', n: 4, is: 'closed', ms: 20 }]], ['Pressed', 'Wait press', [{ k: 'button', n: 4, is: 'open', ms: 20 }]]],
      }],
      script: [{ ref: 'match', t: 1, input: 'B4', action: 'pulse', dur: 300 }, { ref: 'match', t: 2, input: 'B4', action: 'pulse', dur: 300 }],
    }),
  },
  see: ['debounceInputs', 'edge', 'trackCircuit'],
});

add({
  id: 'smooth', group: 'Reading inputs', title: 'Smoothing sensor readings', keys: 'average moving average filter noise -1 failed read reject dropout smoothing median',
  sum: 'Sensor readings contain noise, and distance sensors return -1 when a measurement fails. A moving average of the most recent valid readings reduces the noise.',
  demoHint: 'Increase the failed reads, then turn off "Skip -1 readings"',
  demo(box) {
    let target = 60, noise = 2, drop = 8, n = 5, skip = true, acc = 0, cur = 60, fails = 0;
    const N = 170, raw = K.hist(N, null), avg = K.hist(N, null), tru = K.hist(N, null), buf = [];
    const cv = K.canvas(560, 190), sR = K.stat('Last reading', '·'), sA = K.stat('Average', '·');
    const tS = K.slider({ label: 'Object distance', min: 10, max: 120, value: target, fmt: v => v + ' cm', on: v => { target = v; } });
    const nS = K.slider({ label: 'Noise', min: 0, max: 6, step: 0.5, value: noise, fmt: v => '±' + v + ' cm', on: v => { noise = v; } });
    const dS = K.slider({ label: 'Failed reads (-1)', min: 0, max: 30, value: drop, fmt: v => v + '%', on: v => { drop = v; } });
    const aS = K.slider({ label: 'Average of', min: 1, max: 15, value: n, fmt: v => v === 1 ? '1 (no smoothing)' : v + ' readings', on: v => { n = v; buf.length = 0; } });
    const kT = K.toggle({ label: 'Skip -1 readings', value: true, on: v => { skip = v; buf.length = 0; } });
    box.append(cv.el, K.row(tS.el, nS.el), K.row(dS.el, aS.el), K.row(kT.el), K.stats(sR, sA));
    return {
      tick(dt) {
        acc += dt;
        while (acc >= 30) {
          acc -= 30; cur += (target - cur) * 0.5;
          const fail = Math.random() * 100 < drop, r = fail ? -1 : Math.round(cur + (Math.random() * 2 - 1) * noise);
          let a;
          if (skip && r < 0) { fails++; if (fails >= n) buf.length = 0; }
          else { fails = 0; buf.push(r); while (buf.length > n) buf.shift(); }
          a = buf.length ? buf.reduce((s, v) => s + v, 0) / buf.length : -1;
          raw.push(r); avg.push(a); tru.push(cur);
          sR.set(String(r), r < 0 ? 'bad' : ''); sA.set(a < 0 ? '-1' : a.toFixed(1), a < 0 || (!skip && a < cur - 5) ? 'bad' : 'good');
        }
        const g = cv.ctx; cv.clear(); const x0 = 40, w = 506, y0 = 14, hh = 150, mn = -24, mx = 130, lane = v => v == null ? null : v < 0 ? -16 : v;
        const Y = v => y0 + hh - (lane(v) - mn) / (mx - mn) * hh, X = i => x0 + i / (N - 1) * w;
        K.band(g, 10, 10, 540, 160, '');
        for (const v of [0, 50, 100]) { g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, Y(v)); g.lineTo(x0 + w, Y(v)); g.stroke(); K.text(g, v + ' cm', 36, Y(v), { align: 'right', size: 10, color: C.text3 }); }
        g.setLineDash([3, 3]); g.strokeStyle = C.bad; g.beginPath(); g.moveTo(x0, Y(-1)); g.lineTo(x0 + w, Y(-1)); g.stroke(); g.setLineDash([]); K.text(g, '-1', 36, Y(-1), { align: 'right', size: 10, color: C.bad });
        K.trace(g, tru.a, { x: x0, y: y0, w, h: hh, min: mn, max: mx, color: C.line2, lw: 6 });
        for (let i = 0; i < N; i++) { const v = raw.a[i]; if (v == null) continue; g.fillStyle = v < 0 ? C.bad : C.navy; g.beginPath(); g.arc(X(i), Y(v), v < 0 ? 3 : 2.2, 0, 7); g.fill(); }
        K.trace(g, avg.a.map(lane), { x: x0, y: y0, w, h: hh, min: mn, max: mx, color: C.good, lw: 2.4 });
        K.text(g, 'dots: readings   green: average   gray: actual distance', 14, 182, { size: 10.5, color: C.text3 });
      },
    };
  },
  how: [
    'A moving average stores the most recent readings in an array and returns their mean. Each new reading replaces the oldest.',
    'A failed read (-1) is not a distance. Including it in the average lowers the result, which falsely indicates a closer object. Discard -1 readings instead of storing them.',
    'If every recent measurement fails, no valid distance exists. Return -1 so the rest of the sketch can identify the missing reading.',
  ],
  watch: ['Averaging delays the response. With 5 readings, a step change takes about 5 readings to show fully. At one reading every 60 ms, that is 300 ms.', 'Take one reading per measurement. The ultrasonic sensor has a new measurement about every 60 ms and the LIDAR about every 33 ms. Reads closer together return the same value, and an average of identical values does not reduce noise. [[ultrasonicReady|ultrasonicReady() and lidarReady()]] are true once for each new one.', 'Check for -1 before any comparison, with or without smoothing: `if (d >= 0 && d < 20)`.'],
  trade: ['More readings reduce noise and increase delay. Fewer readings reduce delay and pass more noise.', 'A median of 3 or 5 readings rejects a single outlier better than an average and preserves step changes, but requires sorting the readings.'],
  code: `#include <me2110.h>
me2110 robot(1);

const int N = 5;     // readings to average
int buf[N];          // the most recent good readings
int count = 0;       // good readings stored so far, up to N
int next = 0;        // slot for the next reading
int fails = 0;       // failed reads in a row

// Store a reading and return the average. -1 readings are skipped.
int smoothDistance(int raw) {
  if (raw < 0) {
    fails = fails + 1;
    if (fails >= N) count = 0;   // too many failures: no reading
  } else {
    fails = 0;
    buf[next] = raw;
    next = (next + 1) % N;
    if (count < N) count = count + 1;
  }
  if (count == 0) return -1;
  long sum = 0;
  for (int i = 0; i < count; i++) sum = sum + buf[i];
  return sum / count;
}

void setup() {
  robot.competitionMode(true);   // outputs run only while the track is closed
  Serial.begin(9600);
}

int d = -1;          // the smoothed distance

void loop() {
  if (robot.ultrasonicReady()) {   // true once per new measurement
    d = smoothDistance(robot.readUltrasonic());
  }
  if (d >= 0 && d < 20) {
    robot.moveMotor(1, 1, 0);
  } else {
    robot.moveMotor(1, 1, 180);
  }
}
`,
  script: [{ ref: 'match', t: 1, input: 'US', action: 'ramp', value: 10, dur: 5000 }],
  scriptNote: 'Sensor noise and missed echoes are on by default in the sandbox board options.',
  builder: {
    text: 'Open the Ultrasonic, LIDAR or Pot condition and set **Smoothing** to the number of readings. The generated code adds an averaging function like the one above, and distance conditions skip -1 automatically.',
    make: G => G.example('Pattern: smoothed distance', 'After the track closes, FORWARD runs Motor 1 until the average of the last 5 ultrasonic readings is under 20 cm. Failed reads are skipped.', {
            machines: [{ name: 'Drive', states: [['Wait', 40, 40], ['Forward', 280, 40, [{ k: 'motor', o: 'M1', dir: 'fwd', spd: 180 }]], ['Stopped', 520, 40]], trans: [['Wait', 'Forward', [{ k: 'track', is: 'closed', ms: 100 }]], ['Forward', 'Stopped', [{ k: 'sensor', s: 'us', op: '<', val: 20 }]]] }],
      smooth: { us: 5 },
      script: [{ ref: 'match', t: 1, input: 'US', action: 'ramp', value: 10, dur: 5000 }],
    }),
  },
  see: ['ultrasonicReady', 'readUltrasonic', 'readLIDAR', 'hysteresis'],
});

add({
  id: 'hysteresis', group: 'Reading inputs', title: 'Thresholds and hysteresis', keys: 'threshold hysteresis chatter flicker two thresholds deadband schmitt',
  sum: 'A noisy reading near a single threshold crosses it repeatedly, so the output switches on and off. Hysteresis uses two thresholds, one to switch on and one to switch off, and keeps the output constant between them.',
  demoHint: 'Set the object distance near 20 cm and compare the three methods',
  demo(box) {
    let base = 20, mode = 'one', out = 0, flips = 0, acc = 0, t = 0, since = 0, cand = 0;
    const N = 200, sig = K.hist(N, null), o = K.hist(N, null);
    const cv = K.canvas(560, 190), sF = K.stat('Output changes', '0');
    const bS = K.slider({ label: 'Object distance', min: 10, max: 30, step: 0.5, value: base, fmt: v => v + ' cm', on: v => { base = v; }, wide: true });
    const mS = K.seg({ label: 'Rule', options: [['one', 'near when < 20'], ['two', 'near < 18, far > 22'], ['held', '< 20 for 150 ms']], value: mode, on: v => { mode = v; flips = 0; } });
    box.append(cv.el, K.row(bS.el), K.row(mS.el, K.btn('Reset count', () => { flips = 0; })), K.stats(sF));
    return {
      tick(dt) {
        acc += dt;
        while (acc >= 30) {
          acc -= 30; t += 30;
          const v = base + Math.sin(t / 900) * 0.8 + (Math.random() * 2 - 1) * 1.2; let n = out;
          if (mode === 'one') n = v < 20 ? 1 : 0;
          else if (mode === 'two') { if (v < 18) n = 1; else if (v > 22) n = 0; }
          else { const c = v < 20 ? 1 : 0; if (c !== cand) { cand = c; since = t; } if (t - since >= 150) n = cand; }
          if (n !== out) { flips++; out = n; }
          sig.push(v); o.push(out);
        }
        sF.set(String(flips), flips > 6 ? 'bad' : 'good');
        const g = cv.ctx; cv.clear(); const x0 = 44, w = 502, mn = 8, mx = 32, Y = v => 14 + 100 - (v - mn) / (mx - mn) * 100;
        K.band(g, 10, 10, 540, 108, '');
        const line = (v, col, lab) => { g.setLineDash([4, 3]); g.strokeStyle = col; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x0, Y(v)); g.lineTo(x0 + w, Y(v)); g.stroke(); g.setLineDash([]); K.text(g, lab, 40, Y(v), { align: 'right', size: 10, color: col }); };
        if (mode === 'two') { line(18, C.good, '18'); line(22, C.bad, '22'); } else line(20, C.st, '20');
        K.trace(g, sig.a, { x: x0, y: 14, w, h: 100, min: mn, max: mx, color: C.navy, lw: 1.5 });
        K.band(g, 10, 128, 540, 50, 'OUTPUT: near');
        K.trace(g, o.a, { x: x0, y: 144, w, h: 26, min: 0, max: 1, color: C.good, step: true, lw: 2.2 });
      },
    };
  },
  how: ['**Two thresholds** (hysteresis): switch on below the low threshold and off above the high one. Between them, keep the previous output. The hysteresis band between them must be wider than the noise.', '**Held for**: accept a change only after the reading stays past the threshold for a time. This method adds a delay equal to the hold time.'],
  watch: ['A single threshold is sufficient when the reading crosses it once. It is not sufficient when the reading remains near it, which is common at a target distance or a fixed knob position.'],
  trade: ['A wider hysteresis band rejects more noise but reduces the precision of the switching point.'],
  code: `#include <me2110.h>
me2110 robot(1);

bool near = false;

void setup() {
  robot.competitionMode(true);   // outputs run only while the track is closed
}

void loop() {
  int d = robot.readUltrasonic();
  if (d >= 0 && d < 18) near = true;    // on below 18 cm
  if (d > 22) near = false;              // off above 22 cm
  // between 18 and 22: keep the previous answer
  robot.digital(1, near ? 1 : 0);
}
`,
  script: [{ ref: 'match', t: 1, input: 'US', action: 'ramp', value: 10, dur: 4000 }, { ref: 'match', t: 6, input: 'US', action: 'ramp', value: 40, dur: 4000 }],
  scriptNote: 'The input script moves a target in to 10 cm and back out to 40 cm. DO1 switches once each way.',
  builder: {
    text: 'Two states provide hysteresis: {{FAR}} moves to {{NEAR}} when the distance drops below 18, and {{NEAR}} moves back only when it rises above 22.',
    make: G => G.example('Pattern: two thresholds', 'DO1 turns on in NEAR. FAR moves to NEAR below 18 cm, and NEAR returns to FAR only above 22 cm, so noise near 20 cm does not flicker the output.', {
            machines: [{ name: 'Range', states: [['Far', 40, 40], ['Near', 280, 40, [{ k: 'dout', o: 'D1' }]]], trans: [['Far', 'Near', [{ k: 'sensor', s: 'us', op: '<', val: 18 }]], ['Near', 'Far', [{ k: 'sensor', s: 'us', op: '>', val: 22 }]]] }],
      script: [{ ref: 'match', t: 1, input: 'US', action: 'ramp', value: 10, dur: 4000 }, { ref: 'match', t: 6, input: 'US', action: 'ramp', value: 40, dur: 4000 }],
    }),
  },
  see: ['smooth', 'readPOT', 'readUltrasonic'],
});

// ------------------------------------------------------------------ Reliability
const TO_N = [
  { id: 'IDLE', x: 14, y: 52, w: 104, h: 48, label: 'IDLE', sub: 'all off' }, { id: 'RAISE', x: 196, y: 52, w: 116, h: 48, label: 'RAISE', sub: 'Motor 2 fwd' },
  { id: 'HOLD', x: 404, y: 10, w: 104, h: 44, label: 'HOLD', sub: 'raised' }, { id: 'FAULT', x: 404, y: 110, w: 104, h: 44, label: 'FAULT', sub: 'all off, print' },
  { id: 'ANY', x: 14, y: 146, w: 120, h: 38, label: 'ANY_STATE', dashed: true },
];
add({
  id: 'timeouts', group: 'Reliability', title: 'Timeouts and fail-safes', keys: 'timeout fail safe fault stuck broken switch any state abort recover',
  sum: 'Every state that waits for an event requires a second exit condition if the event does not occur. A timeout transition moves the robot to a defined fault state.',
  demoHint: 'Simulate a failed switch, then add the timeout',
  demo(box) {
    let state = 'IDLE', since = 0, t = 0, track = 0, tChange = 0, sw = 0, broken = false, tout = false, ang = 0;
    const cv = K.canvas(560, 190), msg = K.msg();
    const trS = K.seg({ label: 'Track', options: [[0, 'open'], [1, 'closed']], value: 0, on: v => { if (v !== track) { track = v; tChange = t; } } });
    const bT = K.toggle({ label: 'Switch 4 is broken (never closes)', value: false, on: v => { broken = v; } });
    const oT = K.toggle({ label: 'Timeout arrow: RAISE to FAULT after 3 s', value: false, on: v => { tout = v; } });
    box.append(cv.el, K.row(trS.el, K.hold('Hold switch 4 (limit)', () => { sw = 1; }, () => { sw = 0; })), K.row(bT.el), K.row(oT.el), msg.el);
    const enter = s => { state = s; since = t; };
    return {
      tick(dt) {
        for (let k = 0; k < Math.round(dt); k++) {
          t++; const held = t - tChange, tin = t - since, s4 = sw && !broken;
          if (state !== 'IDLE' && !track && held >= 1000) { enter('IDLE'); continue; }
          if (state === 'IDLE' && track && held >= 100) enter('RAISE');
          else if (state === 'RAISE' && s4) enter('HOLD');
          else if (state === 'RAISE' && tout && tin >= 3000) enter('FAULT');
        }
        if (state === 'RAISE') ang += dt * 0.012;
        const arrows = [{ from: 'IDLE', to: 'RAISE', label: 'track 100 ms', ly: -36 }, { from: 'RAISE', to: 'HOLD', label: '1st: switch 4', ly: -16, lx: -18 }, { from: 'ANY', to: 'IDLE', label: 'track open 1 s', ly: 4, lx: 58 }];
        if (tout) arrows.push({ from: 'RAISE', to: 'FAULT', label: '2nd: after 3 s', ly: 18, lx: -18 });
        const g = cv.ctx; cv.clear(); drawSM(g, TO_N.filter(n => tout || n.id !== 'FAULT'), arrows, state, t - since);
        K.wheel(g, 536, 76, 18, ang, state === 'RAISE' ? C.navy : C.text3); K.text(g, 'Motor 2', 536, 106, { align: 'center', size: 10.5, color: C.text3 });
        const tin = t - since;
        if (state === 'RAISE' && tin > 3500 && !tout) msg.set(`Stuck in {{RAISE}} for ${(tin / 1000).toFixed(0)} s. Motor 2 continues to drive against the end of travel, and the sketch has no exit condition.`, 'bad');
        else if (state === 'FAULT') msg.set('The timeout expired. Motor 2 is off, the fault is printed, and the run ends in a defined state.', 'warn');
        else if (state === 'RAISE') msg.set('Raising until switch 4 closes' + (tout ? ', or until 3 s pass.' : '.'));
        else if (state === 'HOLD') msg.set('Switch 4 closed: raised.', 'good');
        else msg.set('Close the track to start. Opening it for 1 s returns to IDLE from any state.');
      },
    };
  },
  how: [
    'Identify the failure modes of each waiting state. A switch can fail, a sensor can be disconnected, and a mechanism can jam.',
    'Add a second arrow with a time limit longer than the measured duration of the action. Send it to a {{FAULT}} state that stops the outputs, or to the next step if the action is not critical.',
    'An **ANY_STATE** arrow applies in every state. Use it for conditions with the highest priority, such as the end of a match.',
  ],
  watch: ['Put the normal arrow first and the timeout second, so a switch that closes on the same pass as the timeout is treated as success.', 'Measure the duration of the action before setting the limit. A limit that is too short ends a normal run.'],
  code: `#include <me2110.h>
me2110 robot(1);

enum State { IDLE, RAISE, HOLD, FAULT };
State state = IDLE;
unsigned long stateStart = 0;

void enter(State next) {
  state = next;
  stateStart = millis();
  robot.moveMotor(2, 1, state == RAISE ? 150 : 0);
  if (state == FAULT) Serial.println("FAULT: switch 4 never closed");
}

void setup() {
  robot.competitionMode(true);   // outputs run only while the track is closed
  Serial.begin(9600);
  robot.debounceInputs(15);
}

void loop() {
  unsigned long timeInState = millis() - stateStart;
  switch (state) {
    case IDLE:
      if (robot.trackCircuit() == 1) enter(RAISE);
      break;
    case RAISE:
      if (robot.readButton(4) == 1) enter(HOLD);        // 1st: normal exit
      else if (timeInState >= 3000) enter(FAULT);       // 2nd: timeout
      break;
    case HOLD:
      break;
    case FAULT:
      break;
  }
}
`,
  scriptNote: 'No script: switch 4 never closes, so the timeout fires 3 s after the match starts.',
  builder: {
    text: 'Draw a second arrow out of the waiting state with an **After** condition. The arrow order shows as 1st and 2nd on the diagram. An **ANY_STATE** box holds arrows that apply in every state.',
    make: G => G.example('Pattern: timeout and fault', 'RAISE runs Motor 2 until switch 4 closes. If 3 s pass first, FAULT stops the motor and prints a message. The track open for 1 s returns to IDLE from any state.', {
      machines: [{
        name: 'Lift', states: [['Idle', 40, 40], ['Raise', 260, 40, [{ k: 'motor', o: 'M2', dir: 'fwd', spd: 150 }]], ['Hold', 500, 40], ['Fault', 500, 220, [{ k: 'print', text: 'FAULT: switch 4 never closed' }]]],
        trans: [['Idle', 'Raise', [{ k: 'track', is: 'closed', ms: 100 }]], ['Raise', 'Hold', [{ k: 'button', n: 4, is: 'closed' }]], ['Raise', 'Fault', [{ k: 'time', sec: 3 }]]],
        any: { x: 40, y: 220, to: 'Idle', conds: [{ k: 'track', is: 'open', ms: 1000 }] },
      }],
    }),
  },
  see: ['statemachine', 'competitionMode', 'readButton'],
});
