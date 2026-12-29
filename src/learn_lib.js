// Library reference: every me2110 function plus the Arduino basics used with it.
const L = window.SandboxLearn, K = L.kit, { h, C } = K;
const add = e => L.lib.push(e);

// ------------------------------------------------------------------ shared demos
// Switch bounce, raw reading and the library debounce, in slow motion by default.
K.bounceDemo = function (box, opt = {}) {
  let win = opt.window == null ? 10 : opt.window, slow = true, pressed = false, acc = 0, t = 0;
  const contact = K.contact(3, 8), deb = K.debouncer(win);
  const N = 1200, raw = K.hist(N, 0), out = K.hist(N, 0), phys = K.hist(N, 0);
  let rawPrev = 0, outPrev = 0, rawEdges = 0, outEdges = 0, pressAt = null;
  const cv = K.canvas(560, 200);
  const sEdges = K.stat('Closes counted, raw', '0'), sOut = K.stat('Closes counted, readButton()', '0'), sLag = K.stat('Delay before the press counts', '·');
  const winS = K.slider({ label: 'Debounce window', min: 0, max: 50, value: win, fmt: v => v ? v + ' ms' : 'off (0)', on: v => { win = v; deb.win = v; } });
  const slowT = K.toggle({ label: 'Slow motion (10×)', value: true, on: v => { slow = v; } });
  const reset = K.btn('Reset counts', () => { rawEdges = outEdges = 0; sEdges.set('0'); sOut.set('0'); sLag.set('·'); });
  box.append(cv.el, K.row(K.hold('Hold to press the switch', () => { pressed = true; }, () => { pressed = false; }), winS.el, slowT.el, reset), K.stats(sEdges, sOut, sLag));
  if (opt.note) box.append(K.h('div', { class: 'lnote', html: K.md(opt.note) }));
  function draw() {
    const g = cv.ctx, span = slow ? 120 : 1200, a0 = N - span; cv.clear();
    K.band(g, 10, 14, 540, 70, 'RAW CONTACT  (voltage at the pin)'); K.band(g, 10, 104, 540, 70, 'readButton()  ' + (win ? `(debounced, ${win} ms)` : '(no debounce)'));
    const sl = a => a.slice(a0);
    K.trace(g, sl(phys.a), { x: 14, y: 32, w: 532, h: 44, min: 0, max: 1, color: C.line2, lw: 1.5, step: true });
    K.trace(g, sl(raw.a), { x: 14, y: 32, w: 532, h: 44, min: 0, max: 1, color: C.navy, lw: 2, step: true });
    K.trace(g, sl(out.a), { x: 14, y: 122, w: 532, h: 44, min: 0, max: 1, color: C.good, lw: 2.2, step: true });
    K.text(g, `last ${span} ms`, 546, 190, { align: 'right', size: 10.5, color: C.text3 });
    K.text(g, 'now', 546, 9, { align: 'right', size: 10.5, color: C.text3 });
  }
  draw();
  return {
    tick(dt) {
      acc += slow ? dt / 10 : dt;
      while (acc >= 1) {
        acc -= 1; t++;
        const p = pressed ? 1 : 0, r = contact.step(p), o = deb.read(r, t);
        if (p && phys.a[N - 1] === 0) pressAt = t;
        if (r && !rawPrev) { rawEdges++; sEdges.set(String(rawEdges), rawEdges > outEdges + 1 ? 'warn' : ''); }
        if (o && !outPrev) { outEdges++; sOut.set(String(outEdges)); if (pressAt != null) { sLag.set((t - pressAt) + ' ms'); pressAt = null; } }
        rawPrev = r; outPrev = o; phys.push(p); raw.push(r); out.push(o);
      }
      draw();
    },
  };
};

// ------------------------------------------------------------------ Setup
add({
  id: 'robot', group: 'Setup', nav: 'me2110 robot(1)', title: 'me2110 robot(1);', keys: 'constructor object declare include pins',
  sig: 'me2110 robot(1);   // once, above setup()',
  sum: 'Creates the robot object and configures the mode of every driver board pin. Every library function is called through this object, as in `robot.moveMotor(...)`.',
  demoTitle: 'Pin configuration at power-up', demoHint: 'Replays the pin setup in order',
  demo(box) {
    const rows = [
      ['Motor 1', 'EN D33, IN1 D32, IN2 D28', 'OUTPUT'], ['Motor 2', 'EN D29, IN3 D31, IN4 D30', 'OUTPUT'],
      ['Motor activity LEDs', 'D23, D22', 'OUTPUT, off'], ['MOSFET outputs DO1 to DO4', 'D7, D6, D5, D4', 'OUTPUT'],
      ['Track circuit (switch 1)', 'D37', 'INPUT'], ['Encoder A, B (switches 2, 3)', 'D2, D3', 'INPUT, board pull-ups'],
      ['Switches 4 to 7', 'D27, D26, D1, D0', 'INPUT_PULLUP'], ['Switches 8, 9', 'A0, A1', 'INPUT_PULLUP'],
      ['Potentiometer', 'A2', 'INPUT, analog'], ['Ultrasonic', 'TRIG D34, ECHO D35', 'OUTPUT, INPUT'],
      ['LIDAR', 'SDA A4, SCL A5', 'starts on the first readLIDAR()'],
    ];
    const steps = h('div', { class: 'lflow' }, ['Power on', 'me2110 robot(1) sets pins', 'setup() runs once', 'loop() repeats'].map(s => h('span', null, s)));
    const tb = h('table', { class: 'lpins' }, h('tr', null, h('th', null, 'Board function'), h('th', null, 'Teensy pins'), h('th', null, 'Mode')), rows.map(r => h('tr', null, r.map(c => h('td', null, c)))));
    box.append(steps, tb, K.row(K.btn('Replay', () => { i = -1; acc = 0; })));
    const trs = [...tb.querySelectorAll('tr')].slice(1), fl = [...steps.children];
    let i = -1, acc = 0;
    return {
      tick(dt) {
        acc += dt; if (acc < 160) return; acc = 0; if (i > rows.length + 6) return; i++;
        trs.forEach((tr, k) => { tr.className = k < i ? 'done' : k === i ? 'now' : ''; });
        fl.forEach((f, k) => f.className = (i < 0 ? 0 : i < rows.length ? 1 : i < rows.length + 3 ? 2 : 3) === k ? 'now' : '');
      },
    };
  },
  params: [['1', 'int', 'Not used. Kept so sketches written for the older myDuino library compile unchanged.']],
  how: [
    'Declare the object above `setup()`, outside every function, so `setup()`, `loop()` and every helper function can use it. The constructor runs before `setup()`.',
    'Switches 4 to 9 get internal pull-up resistors, so a switch wired between the pin and GND reads 1 when closed.',
  ],
  watch: [
    'Declare exactly one `me2110` object. A second object configures the same pins again and keeps its own encoder count.',
    'An object declared inside `loop()` is rebuilt on every pass and loses its state.',
    'The constructor does not start the Serial Monitor. Call `Serial.begin(9600)` in `setup()` before printing.',
  ],
  code: `#include <me2110.h>

me2110 robot(1);   // one robot object, shared by every function

void setup() {
  robot.competitionMode(true);   // outputs run only while the track is closed
  Serial.begin(9600);
  Serial.println("Ready");
}

void loop() {
  if (robot.readButton(4) == 1) {
    robot.moveMotor(1, 1, 150);   // switch 4 closed: run Motor 1
  } else {
    robot.moveMotor(1, 1, 0);     // switch 4 open: stop
  }
}
`,
  script: [{ ref: 'match', t: 1, input: 'B4', action: 'on' }, { ref: 'match', t: 3, input: 'B4', action: 'off' }],
  builder: { text: 'Every Builder sketch declares `me2110 robot(1);` at the top. Nothing to set.' },
  see: ['moveMotor', 'readButton', 'loop'],
});

// ------------------------------------------------------------------ Outputs
add({
  id: 'moveMotor', group: 'Outputs', nav: 'moveMotor()', title: 'robot.moveMotor(mot, dir, spd)', keys: 'motor speed pwm direction forward reverse l298 drive',
  sig: 'void moveMotor(int mot, int dir, int spd)',
  sum: 'Runs DC motor 1 or 2 forward or in reverse at a speed from 0 to 255. The motor keeps that command until the next call.',
  demoHint: 'The call runs on every pass with these arguments',
  demo(box) {
    const m = { 1: { dir: 1, spd: 0, ang: 0, led: false, blinkT: 0 }, 2: { dir: 1, spd: 0, ang: 0, led: false, blinkT: 0 } };
    let mot = 1, dir = 1, raw = 180, phase = 0;
    const cv = K.canvas(560, 176), call = K.call(), msg = K.msg();
    const motS = K.seg({ label: 'mot', options: [[1, '1'], [2, '2'], [3, '3']], value: 1, on: v => { mot = v; apply(); } });
    const dirS = K.seg({ label: 'dir', options: [[1, '1 forward'], [2, '2 reverse'], [0, '0']], value: 1, on: v => { dir = v; apply(); } });
    const spdS = K.slider({ label: 'spd', min: -60, max: 320, value: raw, on: v => { raw = v; apply(); } });
    box.append(call.el, cv.el, K.row(motS.el, dirS.el), K.row(spdS.el), msg.el);
    function apply() {
      call.set(`robot.moveMotor(${mot}, ${dir}, ${raw});`);
      if (mot !== 1 && mot !== 2) return msg.set(`Motor ${mot} does not exist, so the call does nothing. Both motors keep their last command.`, 'warn');
      let spd = raw, note = [];
      if (dir !== 1 && dir !== 2) { spd = 0; note.push(`\`dir\` ${dir} is not 1 or 2, so the library treats it as a stop.`); }
      if (spd > 255) { spd = 255; note.push(`Speed ${raw} is clamped to 255.`); } else if (spd < 0) { spd = 0; note.push(`Speed ${raw} is clamped to 0.`); }
      m[mot].dir = dir; m[mot].spd = spd;
      if (!note.length) note.push(spd === 0 ? 'Speed 0: the motor coasts to a stop.' : `Motor ${mot} runs ${dir === 1 ? 'forward' : 'in reverse'} with power ${Math.round(spd / 2.55)}% of each PWM cycle.${spd < 70 ? ' Speeds this low may not overcome friction on a real mechanism.' : ''}`);
      msg.set(note.join(' '), note[0].includes('clamped') || note[0].includes('stop.') && dir !== 1 && dir !== 2 ? 'warn' : '');
    }
    apply();
    function draw() {
      const g = cv.ctx; cv.clear();
      for (const k of [1, 2]) {
        const y = k === 1 ? 46 : 130, s = m[k], on = s.spd > 0;
        K.wheel(g, 52, y, 32, s.ang, on ? C.navy : C.text3);
        K.text(g, 'Motor ' + k, 52, y + 42, { align: 'center', size: 11, weight: 600, color: C.text2 });
        const a = on && s.dir === 1, b = on && s.dir === 2;
        K.text(g, `IN${k === 1 ? 1 : 3}`, 108, y - 12, { size: 11, mono: true, color: C.text3 }); K.text(g, a ? 'HIGH' : 'LOW', 140, y - 12, { size: 11, mono: true, color: a ? C.navy : C.text3, weight: 700 });
        K.text(g, `IN${k === 1 ? 2 : 4}`, 108, y + 10, { size: 11, mono: true, color: C.text3 }); K.text(g, b ? 'HIGH' : 'LOW', 140, y + 10, { size: 11, mono: true, color: b ? C.navy : C.text3, weight: 700 });
        K.band(g, 196, y - 30, 250, 60, `EN  PWM ${Math.round(s.spd / 2.55)}%`);
        const duty = s.spd / 255, per = 46, pts = [];
        for (let x = 0; x <= 236; x++) { const ph = ((x + phase) % per) / per; pts.push(ph < duty ? 1 : 0); }
        K.trace(g, pts, { x: 202, y: y - 10, w: 236, h: 30, min: 0, max: 1, color: on ? C.navy : C.text3, lw: 1.8 });
        K.led(g, 486, y, 9, s.led, C.buzz);
        K.text(g, `D${k === 1 ? 23 : 22}`, 486, y + 22, { align: 'center', size: 10.5, mono: true, color: C.text3 });
        K.text(g, !on ? 'off' : s.dir === 1 ? 'solid' : 'blinks', 506, y, { size: 11, color: C.text2 });
      }
    }
    return {
      tick(dt) {
        phase = (phase + dt * 0.04) % 4600;
        for (const k of [1, 2]) {
          const s = m[k], on = s.spd > 0;
          s.ang += (on ? (s.dir === 1 ? 1 : -1) * s.spd / 255 * dt * 0.012 : 0);
          if (!on) s.led = false; else if (s.dir === 1) s.led = true; else { s.blinkT += dt; if (s.blinkT >= 100) { s.blinkT = 0; s.led = !s.led; } }
        }
        draw();
      },
    };
  },
  params: [
    ['mot', 'int', '1 or 2. Any other number does nothing.'],
    ['dir', 'int', '1 forward, 2 reverse. Any other value stops the motor.'],
    ['spd', 'int', '0 to 255. Values outside the range are clamped. 0 lets the motor coast.'],
  ],
  how: [
    'The L298 driver sets direction with two IN pins and speed with a PWM signal on EN. PWM switches the power fully on and off thousands of times per second. `spd` sets the share of each cycle that is on, so 128 gives about half power.',
    'The activity LED (D23 for Motor 1, D22 for Motor 2) is solid for forward and blinks for reverse. The blink advances only inside `moveMotor()`, so it blinks only when the call runs on every pass of `loop()`.',
  ],
  watch: [
    'Low speed values may not overcome friction. A loaded motor can stall below a value of about 60 to 100. Measure the lowest speed value that moves the completed mechanism.',
    'With [[competitionMode|competition mode]] on, the motor output turns off about 20 ms after the track opens and resumes its last command when the track closes. Command it to stop when a run ends, or it restarts at the next match.',
    'The forward direction depends on the wiring. To reverse it, exchange the motor leads or use `dir` 2 in code.',
    'Reversing a motor at full speed loads the gears and draws high current. Command a stop before reversing.',
  ],
  trade: ['A speed value of 0 lets the motor coast to a stop. For a repeatable stopping position, reduce the speed before commanding 0.'],
  code: `#include <me2110.h>
me2110 robot(1);

void setup() {
  robot.competitionMode(true);   // outputs run only while the track is closed
}

void loop() {
  unsigned long t = millis() % 6000;   // repeats every 6 s

  if (t < 2000) {
    robot.moveMotor(1, 1, 200);        // forward, about 80% power
  } else if (t < 3000) {
    robot.moveMotor(1, 1, 0);          // coast to a stop
  } else if (t < 5000) {
    robot.moveMotor(1, 2, 120);        // reverse, about half power
  } else {
    robot.moveMotor(1, 1, 0);
  }
}
`,
  builder: { text: 'A **Motor** action runs the motor while the machine is in that state. Builder code calls `moveMotor()` on every pass, so a speed taken from the pot or a variable follows it live. Motors the machine uses but the current state does not list are stopped.' },
  see: ['competitionMode', 'map', 'constrain', 'statemachine'],
});

add({
  id: 'digital', group: 'Outputs', nav: 'digital()', title: 'robot.digital(pin, io)', keys: 'mosfet output solenoid valve pneumatic do1 do2 do3 do4 on off',
  sig: 'void digital(int pin, int io)',
  sum: 'Turns MOSFET output DO1 to DO4 on or off. Used for solenoids, pneumatic valves, lights and other on/off loads.',
  demoHint: 'Each call changes one output. The others hold.',
  demo(box) {
    const outs = [0, 0, 0, 0]; let pin = 1, io = 1;
    const cv = K.canvas(560, 120), call = K.call(), msg = K.msg();
    const pinS = K.seg({ label: 'pin', options: [[1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5'], [0, '0']], value: 1, on: v => { pin = v; upd(); } });
    const ioS = K.seg({ label: 'io', options: [[1, '1'], [0, '0'], [2, '2']], value: 1, on: v => { io = v; upd(); } });
    const run = K.btn('Run this call', () => {
      if (pin < 1 || pin > 4) { msg.set(`Pin ${pin} is not 1 to 4, so the call does nothing. All four outputs keep their settings.`, 'warn'); draw(); return; }
      outs[pin - 1] = io === 1 ? 1 : 0;
      msg.set(`DO${pin} is now ${outs[pin - 1] ? 'on' : 'off'}.${io !== 1 && io !== 0 ? ` Only io = 1 turns an output on, so io = ${io} turned it off.` : ''}`, io === 1 || io === 0 ? '' : 'warn');
      draw();
    }, 'primary');
    box.append(call.el, cv.el, K.row(pinS.el, ioS.el, run, K.btn('All off', () => { outs.fill(0); msg.set(''); draw(); })), msg.el);
    function upd() { call.set(`robot.digital(${pin}, ${io});`); }
    function draw() {
      const g = cv.ctx; cv.clear();
      for (let k = 0; k < 4; k++) {
        const x = 30 + k * 132, on = outs[k];
        g.fillStyle = on ? '#fff7dc' : C.bg; K.rr(g, x, 14, 112, 92, 10); g.fill(); g.strokeStyle = on ? C.buzz : C.line2; g.lineWidth = 1.5; g.stroke();
        K.text(g, 'DO' + (k + 1), x + 12, 32, { size: 13, weight: 700, color: C.navy });
        K.text(g, 'D' + [7, 6, 5, 4][k], x + 100, 32, { align: 'right', size: 11, mono: true, color: C.text3 });
        K.led(g, x + 30, 70, 13, on, C.buzz);
        K.text(g, on ? 'ON' : 'OFF', x + 56, 70, { size: 13, weight: 700, color: on ? C.warn : C.text3 });
      }
    }
    upd(); draw();
  },
  params: [['pin', 'int', '1 to 4 for DO1 to DO4. Any other number does nothing.'], ['io', 'int', '1 turns the output on. Any other value turns it off.']],
  how: ['Each output is a MOSFET switch on connector #6 that powers a load from the board supply. The output holds its last setting until the next call.', 'With [[competitionMode|competition mode]] on, the call forces the output off while the track is open.'],
  watch: [
    '`digital(5, 1)` does nothing, with no error. Check the pin number when an output never turns on.',
    '`HIGH` and `true` both equal 1 and work as `io`. A value like 255 turns the output off.',
    'Valves and solenoids take time to move. Hold an output on for a measured time with [[millis|millis()]] instead of switching it on and off in the same pass.',
  ],
  code: `#include <me2110.h>
me2110 robot(1);

unsigned long pulseStart = 0;
bool pulsing = false;

void setup() {
  robot.competitionMode(true);   // outputs run only while the track is closed
}

void loop() {
  // switch 4 starts a 500 ms pulse on DO1
  if (!pulsing && robot.readButton(4) == 1) {
    pulsing = true;
    pulseStart = millis();
  }
  if (pulsing && millis() - pulseStart >= 500) {
    pulsing = false;
  }
  robot.digital(1, pulsing ? 1 : 0);
}
`,
  script: [{ ref: 'match', t: 1, input: 'B4', action: 'pulse', dur: 200 }],
  scriptNote: 'The input script presses switch 4 1 s into the match.',
  builder: { text: 'A **DO** action turns that output on while the machine is in the state. Outputs the machine uses but the current state does not list are off.' },
  see: ['competitionMode', 'millis', 'timeouts'],
});

add({
  id: 'competitionMode', group: 'Outputs', nav: 'competitionMode()', title: 'robot.competitionMode(true)', keys: 'gate track safety match start outputs blocked',
  sig: 'void competitionMode(bool enabled)\nbool competitionMode()',
  sum: 'Enables the motor and MOSFET outputs only while the track circuit is closed, regardless of the commands in the sketch.',
  demoHint: 'Close the track, then try a short and a long dropout',
  demo(box) {
    let comp = true, track = 0, drop = 0, cmd = 1, t = 0, acc = 0, cand = false, candT = 0, gate = false, ang = 0;
    const N = 3000, hT = K.hist(N, 0), hG = K.hist(N, 0), hM = K.hist(N, 0);
    const cv = K.canvas(560, 190), msg = K.msg();
    const trS = K.seg({ label: 'Track', options: [[0, 'open'], [1, 'closed']], value: 0, on: v => { track = v; } });
    const cmS = K.seg({ label: 'Sketch commands Motor 1', options: [[1, 'run'], [0, 'stop']], value: 1, on: v => { cmd = v; } });
    const coT = K.toggle({ label: 'competitionMode(true) in setup()', value: true, on: v => { comp = v; if (v) { gate = false; cand = false; candT = t; } } });
    box.append(cv.el, K.row(trS.el, K.btn('Dropout 10 ms', () => { if (track) drop = 10; }), K.btn('Dropout 80 ms', () => { if (track) drop = 80; })), K.row(cmS.el, coT.el), msg.el);
    function draw() {
      const g = cv.ctx; cv.clear();
      K.band(g, 10, 8, 450, 52, 'TRACK  (contact)'); K.band(g, 10, 68, 450, 52, 'GATE  (changes after 20 ms steady)'); K.band(g, 10, 128, 450, 52, 'MOTOR 1  (commanded AND gate)');
      K.trace(g, hT.a, { x: 14, y: 26, w: 442, h: 28, min: 0, max: 1, color: C.navy, step: true, lw: 1.6 });
      K.trace(g, hG.a, { x: 14, y: 86, w: 442, h: 28, min: 0, max: 1, color: C.st, step: true });
      K.trace(g, hM.a, { x: 14, y: 146, w: 442, h: 28, min: 0, max: 1, color: C.good, step: true });
      const on = hM.a[N - 1]; K.wheel(g, 508, 100, 30, ang, on ? C.navy : C.text3);
      K.text(g, on ? 'running' : 'stopped', 508, 146, { align: 'center', size: 12, weight: 700, color: on ? C.navy : C.text3 });
      K.text(g, 'last 3 s', 456, 186, { align: 'right', size: 10, color: C.text3 });
    }
    return {
      tick(dt) {
        acc += dt;
        while (acc >= 1) {
          acc--; t++;
          const tr = drop > 0 ? 0 : track; if (drop > 0) drop--;
          if (comp) { const a = !!tr; if (a !== cand) { cand = a; candT = t; } if (cand !== gate && t - candT >= 20) gate = cand; }
          const open = comp ? gate : true, m = open && cmd ? 1 : 0;
          hT.push(tr); hG.push(open ? 1 : 0); hM.push(m);
        }
        const on = hM.a[N - 1]; if (on) ang += dt * 0.012;
        if (!comp) msg.set(on ? 'Competition mode is off: the motor runs whenever the sketch says so, track or not.' : 'Competition mode is off.', on && !track ? 'warn' : '');
        else if (!cmd) msg.set('The sketch commands stop, so the motor is off whatever the gate does.');
        else if (!gate) msg.set('Gate closed: the sketch still commands run, but the library holds the motor off. It restarts by itself 20 ms after the track closes.');
        else msg.set('Gate open: the motor runs as commanded. A dropout shorter than 20 ms never reaches the motor. A longer one causes a short pause, then the motor resumes on its own.', 'good');
        draw();
      },
    };
  },
  params: [['enabled', 'bool', '`true` turns the gate on, `false` turns it off. Off by default.']],
  returns: '`robot.competitionMode()` with no argument returns `true` when the gate is on.',
  how: [
    'Call `robot.competitionMode(true);` once in `setup()`. From then on, every driven output equals what the sketch commanded AND the track being closed. The library watches the track 1000 times per second on its own, so outputs stop within about 20 ms of the track opening, even if the sketch never calls `moveMotor()` or `digital()` again.',
    'When the track closes again, every output returns to its last commanded state. A contact dropout pauses the outputs and does not end the run.',
    'The gate changes only after the track holds a new state for 20 ms. This filter is fixed and separate from [[debounceInputs|debounceInputs()]].',
    'The gate starts blocked. Outputs commanded in `setup()` wait until the track has been closed for 20 ms. Inputs, timers and sketch logic are never blocked.',
  ],
  watch: [
    'An output left commanded on turns back on whenever the track closes, including at the start of the next match. Command every output off when a run ends. See [[timeouts|Timeouts and fail-safes]].',
    'The gate uses one of the Teensy\'s four IntervalTimers. If a sketch takes all four, the gate updates only inside `moveMotor()`, `digital()` and `trackCircuit()`, so those calls must then run on every pass.',
    '`readButton(1)` and `trackCircuit()` still report the track with the sketch\'s own debounce setting, not the gate\'s 20 ms filter.',
  ],
  trade: ['Bench tests of outputs need the track input closed. Close it with a switch or jumper, or turn the gate off while testing.'],
  code: `#include <me2110.h>
me2110 robot(1);

void setup() {
  robot.competitionMode(true);   // outputs run only while the track is closed
}

void loop() {
  // commanded on every pass, so the gate is checked on every pass
  int speed = robot.readButton(4) == 1 ? 0 : 200;   // switch 4 also stops it
  robot.moveMotor(1, 1, speed);
}
`,
  scriptNote: 'Quick Match closes the track at 2 s for 40 s. The motor runs only during that window.',
  builder: { text: ['The **Competition mode** setting in the diagram menu adds this call to `setup()`.', 'Builder code sets each machine\'s outputs on every pass, so it also works when the gate falls back to updating inside output calls. An ANY_STATE arrow for "track open" returns each machine to its start state, so nothing restarts at the next match.'] },
  see: ['trackCircuit', 'moveMotor', 'digital', 'timeouts'],
});

// ------------------------------------------------------------------ Inputs
const PINS = { 1: ['D37', 'Track circuit. Same as trackCircuit().'], 2: ['D2', 'Encoder A. Not a switch once the encoder interrupts are attached.'], 3: ['D3', 'Encoder B. Not a switch once the encoder interrupts are attached.'], 4: ['D27', 'SCK1 on connector #8. Internal pull-up.'], 5: ['D26', 'MOSI1 on connector #8. Internal pull-up.'], 6: ['D1', 'MISO1 on connector #8. Internal pull-up.'], 7: ['D0', 'CS1 on connector #8. Internal pull-up.'], 8: ['A0', 'Connector #11. An analog pin: works, but less reliable than 1 to 7.'], 9: ['A1', 'Connector #11. An analog pin: works, but less reliable than 1 to 7.'] };
add({
  id: 'readButton', group: 'Inputs', nav: 'readButton()', title: 'robot.readButton(pin)', keys: 'switch button input limit pull-up pullup closed pressed digital read',
  sig: 'int readButton(int pin)',
  sum: 'Reads a switch input. Returns 1 when the switch is closed and 0 when it is open.',
  demoHint: 'Hold the button to close the switch',
  demo(box) {
    let pin = 4, pressed = false;
    const hist = K.hist(240, 0), cv = K.canvas(560, 176), call = K.call(), msg = K.msg();
    const pinS = K.seg({ label: 'pin', options: [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => [n, String(n)]), value: 4, on: v => { pin = v; upd(); } });
    box.append(call.el, cv.el, K.row(K.hold('Hold to close the switch', () => { pressed = true; }, () => { pressed = false; }), pinS.el), msg.el);
    function upd() { call.set(`robot.readButton(${pin})  →  ${pressed ? 1 : 0}`); msg.set(`Switch ${pin} is Teensy pin ${PINS[pin][0]}. ${PINS[pin][1]}`); }
    upd();
    function draw() {
      const g = cv.ctx; cv.clear();
      const x = 60, low = pressed;
      g.strokeStyle = C.text2; g.lineWidth = 2;
      K.text(g, '3.3 V', x, 12, { align: 'center', size: 11, weight: 600 });
      g.beginPath(); g.moveTo(x, 20); g.lineTo(x, 34); g.stroke();
      g.strokeStyle = C.text2; g.beginPath(); for (let i = 0; i <= 6; i++) g.lineTo(x + (i % 2 ? 8 : -8) * (i && i < 6 ? 1 : 0), 34 + i * 6); g.stroke();
      K.text(g, 'pull-up', x + 16, 52, { size: 10.5, color: C.text3 });
      g.beginPath(); g.moveTo(x, 70); g.lineTo(x, 92); g.stroke();
      g.beginPath(); g.arc(x, 92, 4, 0, 7); g.fillStyle = low ? C.text3 : C.navy; g.fill();
      g.beginPath(); g.moveTo(x, 92); g.lineTo(x + 46, 92); g.stroke(); K.text(g, PINS[pin][0], x + 52, 92, { size: 12, mono: true, weight: 700, color: C.navy });
      g.beginPath(); g.moveTo(x, 92); g.lineTo(x, 114); g.stroke();
      g.beginPath(); g.moveTo(x, 114); g.lineTo(low ? x : x + 14, low ? 140 : 136); g.lineWidth = 2.5; g.strokeStyle = low ? C.good : C.text2; g.stroke(); g.lineWidth = 2; g.strokeStyle = C.text2;
      g.beginPath(); g.arc(x, 114, 3, 0, 7); g.arc(x, 142, 3, 0, 7); g.fillStyle = C.text2; g.fill();
      g.beginPath(); g.moveTo(x, 142); g.lineTo(x, 156); g.moveTo(x - 10, 156); g.lineTo(x + 10, 156); g.moveTo(x - 6, 161); g.lineTo(x + 6, 161); g.stroke();
      K.text(g, 'GND', x + 16, 158, { size: 10.5, color: C.text3 }); K.text(g, low ? 'closed' : 'open', x + 22, 128, { size: 11, weight: 600, color: low ? C.good : C.text3 });
      const rx = 180;
      const r = (label, val, y, hi) => { K.text(g, label, rx, y, { size: 12, color: C.text2 }); K.text(g, val, rx + 200, y, { size: 13, mono: true, weight: 700, color: hi ? C.navy : C.text3 }); };
      r('Pin voltage', low ? 'LOW, 0 V' : 'HIGH, 3.3 V', 34, !low); r('digitalRead() of the pin', low ? '0' : '1', 58, !low); r(`readButton(${pin}) flips it`, low ? '1' : '0', 82, low);
      K.band(g, rx, 104, 370, 62, 'readButton() over the last 2.4 s');
      K.trace(g, hist.a, { x: rx + 6, y: 122, w: 358, h: 36, min: 0, max: 1, color: C.good, step: true });
    }
    return { tick() { hist.push(pressed ? 1 : 0); upd(); draw(); } };
  },
  params: [['pin', 'int', '1 to 9. 1 is the track circuit. Any other number returns 0.']],
  returns: '1 when closed, 0 when open. With [[debounceInputs|debouncing]] on, the debounced state.',
  how: ['Each input idles HIGH through a pull-up resistor. Closing the switch connects the pin to GND and pulls it LOW. The library inverts the reading, so a closed switch returns 1.', 'The read takes about a microsecond and does not slow `loop()`.'],
  table: { head: ['pin', 'Teensy', 'Notes'], rows: Object.entries(PINS).map(([n, [p, d]]) => [n, p, d]) },
  watch: [
    'Mechanical switches bounce for a few milliseconds as they close, so one press can read as several. See [[debounce|Debouncing]].',
    '`readButton()` reports the level, not the press. `if (robot.readButton(4) == 1) count++;` adds 1 on every pass while the switch is held. See [[edge|Edge detection]].',
    'A disconnected switch reads 0 because of the pull-up. A cut wire gives the same reading as an open switch. See [[timeouts|Timeouts and fail-safes]].',
  ],
  code: `#include <me2110.h>
me2110 robot(1);

void setup() {
  robot.competitionMode(true);   // outputs run only while the track is closed
  robot.debounceInputs(15);   // filter contact bounce
}

void loop() {
  // a limit switch on input 4 stops the motor
  if (robot.readButton(4) == 1) {
    robot.moveMotor(1, 1, 0);
  } else {
    robot.moveMotor(1, 1, 180);
  }
}
`,
  script: [{ ref: 'match', t: 2, input: 'B4', action: 'on' }, { ref: 'match', t: 4, input: 'B4', action: 'off' }],
  scriptNote: 'The input script closes switch 4 from 2 s to 4 s into the match.',
  builder: { text: 'A **Switch** condition on an arrow reads `readButton()`. It can require the switch to stay closed or open for a time, which also rejects bounce.' },
  see: ['debounceInputs', 'edge', 'trackCircuit'],
});

add({
  id: 'trackCircuit', group: 'Inputs', nav: 'trackCircuit()', title: 'robot.trackCircuit()', keys: 'track start match activation readButton(1) held dropout',
  sig: 'int trackCircuit()',
  sum: 'Reads the track activation circuit. Identical to `readButton(1)`.',
  demoHint: 'Close the track, then try a brief dropout',
  demo(box) {
    let track = 0, drop = 0, acc = 0, t = 0, since = 0, last = 0;
    const contact = K.contact(8, 20), N = 3000, raw = K.hist(N, 0), held = K.hist(N, 0);
    const cv = K.canvas(560, 170), sNow = K.stat('trackCircuit()', '0'), sFor = K.stat('Same reading for', '0 ms'), sHeld = K.stat('Closed for 100 ms or more', 'false');
    const trS = K.seg({ label: 'Track', options: [[0, 'open'], [1, 'closed']], value: 0, on: v => { track = v; } });
    box.append(cv.el, K.row(trS.el, K.btn('Brief dropout (15 ms)', () => { if (track) drop = 15; })), K.stats(sNow, sFor, sHeld));
    function draw() {
      const g = cv.ctx; cv.clear();
      K.band(g, 10, 10, 540, 66, 'trackCircuit()  (raw, bounce included)'); K.band(g, 10, 92, 540, 66, 'closed for at least 100 ms');
      K.trace(g, raw.a, { x: 14, y: 28, w: 532, h: 40, min: 0, max: 1, color: C.navy, step: true, lw: 1.6 });
      K.trace(g, held.a, { x: 14, y: 110, w: 532, h: 40, min: 0, max: 1, color: C.good, step: true });
      K.text(g, 'last 3 s', 546, 166, { align: 'right', size: 10.5, color: C.text3 });
    }
    return {
      tick(dt) {
        acc += dt;
        while (acc >= 1) {
          acc--; t++;
          const p = drop > 0 ? 0 : track; if (drop > 0) drop--;
          const r = contact.step(p); if (r !== last) { last = r; since = t; }
          raw.push(r); held.push(r && t - since >= 100 ? 1 : 0);
        }
        sNow.set(String(last)); sFor.set((t - since) + ' ms'); sHeld.set(held.a[N - 1] ? 'true' : 'false', held.a[N - 1] ? 'good' : '');
        draw();
      },
    };
  },
  returns: '1 while the track circuit is closed, 0 while it is open.',
  how: ['The track closes this circuit for the length of a match. Sketches usually wait for it to close before moving and stop when it opens.', 'With [[competitionMode|competition mode]] on, the library also watches this circuit on its own, 1000 times per second, with a fixed 20 ms filter.'],
  watch: [
    'Track contacts bounce when they close and can drop out for a few milliseconds during a match. Require the track to stay closed for a short time, such as 100 ms, before starting, and to stay open for a while, such as 1 s, before resetting.',
  ],
  code: `#include <me2110.h>
me2110 robot(1);

int lastTrack = 0;
unsigned long trackChanged = 0;   // millis() when the reading last changed

void setup() {
  robot.competitionMode(true);   // outputs run only while the track is closed
  Serial.begin(9600);
}

void loop() {
  int track = robot.trackCircuit();
  if (track != lastTrack) {
    lastTrack = track;
    trackChanged = millis();
  }
  unsigned long heldFor = millis() - trackChanged;

  if (track == 1 && heldFor >= 100) {
    robot.moveMotor(1, 1, 200);   // closed for at least 100 ms
  } else {
    robot.moveMotor(1, 1, 0);
  }
}
`,
  builder: { text: 'A **Track** condition reads this circuit. Set "for" to a time to require the track to hold closed or open.' },
  see: ['readButton', 'competitionMode', 'debounce'],
});

add({
  id: 'debounceInputs', group: 'Inputs', nav: 'debounceInputs()', title: 'robot.debounceInputs(ms)', keys: 'debounce bounce filter switch window chatter',
  sig: 'void debounceInputs(unsigned long ms)',
  sum: 'Filters contact bounce for `readButton()`. A new switch state counts only after the switch has held steady for longer than the window.',
  demoHint: 'Hold the button, then change the window',
  demo(box) { return K.bounceDemo(box, { window: 10 }); },
  params: [['ms', 'unsigned long', 'Window in milliseconds, up to 1000. 0 turns filtering off (the default). 15 suits most switches.']],
  how: [
    'Call once in `setup()`. It applies to every `readButton()` and `trackCircuit()` call. It does not affect the [[competitionMode|competition mode]] gate, which has its own fixed 20 ms filter.',
    'With a window set, the library checks every switch once per millisecond in a timer (library v1.3.0). Any change restarts a count. The reported state changes only after the switch has read the same for longer than the window. Because the timer does the checking, the filter works the same however slow `loop()` is.',
    'A press that is accepted and released between two `readButton()` calls is not lost. The next call returns 1, and so does any other read of that switch for one more window. This applies while the sketch is reading that switch regularly (its last read was within 200 ms).',
    'Read each switch once at the top of `loop()` and store it in a variable. Two reads in one pass that are further apart than the window can still return different values.',
  ],
  watch: [
    'Every change is delayed by the window. A 20 ms window adds 20 ms to the response to a press.',
    'Presses shorter than the window are ignored as bounce. With a window of 15, a press must last 16 ms or longer to count.',
    'A press that happens while the sketch is not reading that switch is not reported later. A switch read only in some states never returns a stale press from earlier in the run.',
    'With the window at 0, `readButton()` returns the pin as it reads at that instant, bounce included.',
  ],
  trade: ['Longer windows reject more bounce and noise, but add delay and ignore short taps. Shorter windows react faster and let more bounce through.'],
  code: `#include <me2110.h>
me2110 robot(1);

void setup() {
  robot.competitionMode(true);   // outputs run only while the track is closed
  robot.debounceInputs(15);   // a switch must hold steady 15 ms to count
}

void loop() {
  robot.digital(1, robot.readButton(4));   // DO1 follows switch 4
}
`,
  script: [{ ref: 'match', t: 1, input: 'B4', action: 'on' }, { ref: 'match', t: 3, input: 'B4', action: 'off' }],
  scriptNote: 'Contact bounce is on by default in the sandbox. Compare the timeline with the debounce line removed.',
  builder: { text: 'The **Debounce switches** setting in the diagram menu adds this call with the chosen window.' },
  see: ['debounce', 'readButton', 'edge'],
});

add({
  id: 'readPOT', group: 'Inputs', nav: 'readPOT()', title: 'robot.readPOT()', keys: 'potentiometer knob analog dial a2 analogRead',
  sig: 'int readPOT()',
  sum: 'Reads the potentiometer on A2. Returns 0 to 1023 across the knob travel.',
  demoHint: 'Turn the knob. Compare the reading with the threshold line.',
  demo(box) {
    let ang = 135, noise = true, val = 512, prevAbove = null, flips = 0;
    const hist = K.hist(240, 512), cv = K.canvas(560, 170);
    const sv = K.stat('readPOT()', ''), svolt = K.stat('Voltage', ''), smap = K.stat('map(pot, 0, 1023, 0, 255)', ''), sflip = K.stat('pot > 512 changed', '0 times');
    const angS = K.slider({ label: 'Knob', min: 0, max: 270, value: ang, fmt: v => v + '°', on: v => { ang = v; } , wide: true });
    const nT = K.toggle({ label: 'Reading noise (±2 counts)', value: true, on: v => { noise = v; } });
    box.append(cv.el, K.row(angS.el, nT.el, K.btn('Reset count', () => { flips = 0; })), K.stats(sv, svolt, smap, sflip));
    function draw() {
      const g = cv.ctx; cv.clear();
      const cx = 74, cy = 86, r = 52, a0 = Math.PI * 0.75, a = a0 + ang / 270 * Math.PI * 1.5;
      g.beginPath(); g.arc(cx, cy, r + 8, a0, a0 + Math.PI * 1.5); g.strokeStyle = C.line2; g.lineWidth = 6; g.stroke();
      g.beginPath(); g.arc(cx, cy, r + 8, a0, a); g.strokeStyle = C.navy; g.stroke();
      g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = C.line2; g.lineWidth = 1.5; g.stroke();
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * (r - 8), cy + Math.sin(a) * (r - 8)); g.strokeStyle = C.navy; g.lineWidth = 4; g.lineCap = 'round'; g.stroke(); g.lineCap = 'butt';
      K.text(g, String(val), cx, cy + r + 18, { align: 'center', size: 13, mono: true, weight: 700, color: C.navy });
      K.band(g, 160, 10, 390, 150, 'readPOT() over the last 2.4 s');
      const lo = Math.max(0, Math.min(...hist.a) - 30), hi = Math.min(1023, Math.max(...hist.a) + 30), span = Math.max(80, hi - lo), mn = Math.max(0, (lo + hi) / 2 - span / 2), mx = mn + span;
      const ty = 30 + 120 - (512 - mn) / (mx - mn) * 120;
      if (512 >= mn && 512 <= mx) { g.setLineDash([4, 4]); g.strokeStyle = C.bad; g.lineWidth = 1; g.beginPath(); g.moveTo(164, ty); g.lineTo(546, ty); g.stroke(); g.setLineDash([]); K.text(g, '512', 548, ty - 8, { align: 'right', size: 10.5, color: C.bad }); }
      K.trace(g, hist.a, { x: 164, y: 30, w: 382, h: 120, min: mn, max: mx, color: C.navy, lw: 1.6 });
      K.text(g, Math.round(mx), 168, 36, { size: 10, color: C.text3 }); K.text(g, Math.round(mn), 168, 152, { size: 10, color: C.text3 });
    }
    return {
      tick() {
        val = Math.max(0, Math.min(1023, Math.round(ang / 270 * 1023 + (noise ? Math.round((Math.random() * 2 - 1) * 2) : 0))));
        hist.push(val);
        const above = val > 512; if (prevAbove !== null && above !== prevAbove) flips++; prevAbove = above;
        sv.set(String(val)); svolt.set((val / 1023 * 3.3).toFixed(2) + ' V'); smap.set(String(Math.trunc(val * 255 / 1023))); sflip.set(flips + ' times', flips > 4 ? 'warn' : '');
        draw();
      },
    };
  },
  returns: '0 to 1023. 0 V reads 0 and 3.3 V reads 1023.',
  how: ['The pot divides the 3.3 V supply. The Teensy converts that voltage to a 10-bit number.', 'The read takes a few microseconds and does not slow `loop()`.'],
  watch: [
    'Readings vary by a few counts while the knob is stationary. A comparison such as `pot > 512` changes repeatedly when the reading is near 512. Set the knob to 512 in the model to observe this. See [[hysteresis|Thresholds and hysteresis]].',
    'Use [[map|map()]] to turn the reading into a speed, and [[constrain|constrain()]] to keep the result in range.',
  ],
  code: `#include <me2110.h>
me2110 robot(1);

void setup() {
  robot.competitionMode(true);   // outputs run only while the track is closed
}

void loop() {
  int pot = robot.readPOT();             // 0 to 1023
  int speed = map(pot, 0, 1023, 0, 255); // 0 to 255
  robot.moveMotor(1, 1, speed);          // the knob sets the speed
}
`,
  script: [{ ref: 'match', t: 1, input: 'POT', action: 'ramp', value: 1023, dur: 5000 }],
  scriptNote: 'The input script turns the pot from its start value to 1023 over 5 s.',
  builder: { text: 'A **Pot** condition compares the reading with a number. A Motor action can take its speed from the pot. **Smoothing** in a Pot condition averages recent readings.' },
  see: ['map', 'hysteresis', 'smooth'],
});

// Distance sensor demo shared by ultrasonic and LIDAR
function rangeDemo(box, kind) {
  const us = kind === 'us';
  const miss = () => none || (!us && dist > 1000);  // LIDAR: past about 1000 mm nothing reflects back
  let dist = us ? 80 : 400, none = false, unplug = false, phase = 'out', x = 0, wait = 0, result = null, loops = 0, init = !us;
  const cv = K.canvas(560, 150), call = K.call();
  const sRet = K.stat(us ? 'readUltrasonic()' : 'readLIDAR()', '·'), sT = K.stat(us ? 'Echo time' : 'Read time', '·'), sB = K.stat('One measurement takes', '·'), sR = K.stat('New readings', '·');
  const dS = K.slider({ label: 'Target distance', min: us ? 2 : 30, max: us ? 400 : 1200, step: 1, value: dist, fmt: v => v + (us ? ' cm' : ' mm'), on: v => { dist = v; }, wide: true });
  const nT = K.toggle({ label: us ? 'No target in range' : 'Nothing reflects (no target)', value: false, on: v => { none = v; } });
  const uT = us ? null : K.toggle({ label: 'Sensor unplugged', value: false, on: v => { unplug = v; init = true; } });
  box.append(call.el, cv.el, K.row(dS.el), K.row(nT.el, uT && uT.el), K.stats(sRet, sT, sB, sR));
  call.set(us ? 'int d = robot.readUltrasonic();' : 'int d = robot.readLIDAR();');
  const X0 = 66, XW = 470, px = d => X0 + (us ? d / 400 : d / 1200) * XW;
  function finish() {
    let ret, t, blocked;
    if (us) {
      if (none) { ret = -1; t = 30000; } else { t = Math.floor(dist * 2 / 0.0343); ret = Math.trunc(t * 0.0343 / 2); }
      blocked = t / 1000 + 0.012; sT.set(none ? 'no echo, 30 ms timeout' : t + ' µs');
    } else {
      if (unplug) { ret = -1; blocked = 50; sT.set('I2C timeout'); }
      else { ret = none || dist > 1000 ? 8190 : Math.round(dist + (Math.random() * 2 - 1) * (1 + 0.02 * dist)); blocked = 33 + (init ? 40 : 0); sT.set(init ? '33 ms + 40 ms first-call start' : '33 ms'); }
      init = false;
    }
    sRet.set(String(ret), ret < 0 ? 'bad' : (!us && ret >= 8190 ? 'warn' : 'good'));
    sB.set(blocked.toFixed(blocked < 2 ? 2 : 0) + ' ms');
    sR.set(us ? 'about 16 per second' : 'about 30 per second');   // loop() does not wait: the call returns the latest one
  }
  function draw() {
    const g = cv.ctx; cv.clear();
    g.fillStyle = C.bg; g.fillRect(10, 20, 540, 110);
    g.fillStyle = C.navy; K.rr(g, 14, 50, 46, 50, 6); g.fill();
    K.text(g, us ? 'US' : 'ToF', 37, 75, { align: 'center', size: 12, weight: 700, color: '#fff' });
    if (!none) { const tx = px(dist); g.fillStyle = '#c9cfd8'; g.fillRect(tx, 30, 16, 90); K.text(g, dist + (us ? ' cm' : ' mm'), tx + 8, 140, { align: 'center', size: 11, mono: true, color: C.text2 }); }
    else K.text(g, 'nothing in range', 300, 140, { align: 'center', size: 11, color: C.text3 });
    if (unplug) { K.text(g, 'no sensor on the I2C bus', 300, 75, { align: 'center', size: 12, weight: 600, color: C.bad }); return; }
    if (phase === 'out' || phase === 'back') {
      const col = us ? C.navy : C.bad, a = phase === 'out' ? 1 : -1;
      if (us) for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(x - a * k * 7, 75, 14 + k * 4, -0.45, 0.45, false); if (a < 0) { g.beginPath(); g.arc(x - a * k * 7, 75, 14 + k * 4, Math.PI - 0.45, Math.PI + 0.45); } g.strokeStyle = col; g.globalAlpha = 1 - k * 0.3; g.lineWidth = 2; g.stroke(); g.globalAlpha = 1; }
      else { g.fillStyle = col; g.globalAlpha = .85; g.fillRect(phase === 'out' ? X0 : x, 73, phase === 'out' ? x - X0 : 4, 4); g.beginPath(); g.arc(x, 75, 4, 0, 7); g.fill(); g.globalAlpha = 1; }
    }
    if (phase === 'wait' && miss()) K.text(g, us ? 'waiting for an echo that never comes' : 'nothing reflects back: 8190', 300, 75, { align: 'center', size: 12, color: C.bad });
  }
  return {
    tick(dt) {
      const v = 0.28 * dt;
      if (unplug) { if ((wait -= dt) <= 0) { finish(); wait = 600; } draw(); return; }
      if (phase === 'out') { x += v; const end = miss() ? X0 + XW + 20 : px(dist); if (x >= end) { if (miss()) { phase = 'wait'; wait = 500; } else phase = 'back'; } }
      else if (phase === 'back') { x -= v; if (x <= X0) { finish(); phase = 'wait'; wait = 450; } }
      else if ((wait -= dt) <= 0) { if (miss()) finish(); phase = 'out'; x = X0; }
      draw();
    },
  };
}

add({
  id: 'readUltrasonic', group: 'Inputs', nav: 'readUltrasonic()', title: 'robot.readUltrasonic()', keys: 'ultrasonic distance sonar echo cm rcwl -1 range sensor',
  sig: 'int readUltrasonic()',
  sum: 'Measures distance with the ultrasonic sensor. Returns centimeters, or -1 when no echo returns.',
  demoHint: 'Animation runs slower than real time',
  demo(box) { return rangeDemo(box, 'us'); },
  returns: 'Distance in cm, about 2 to 400. **-1** when no echo arrives within 30 ms.',
  how: [
    'A 10 µs trigger pulse starts a burst of sound. The sensor holds its ECHO pin high until the echo returns. Distance = echo time × 0.0343 cm/µs ÷ 2.',
    'The call does not wait for the echo (library v1.3.0). The library times the echo in the background and the call returns the latest finished measurement. While the sketch keeps calling, a new measurement arrives about every 60 ms.',
    'The first call, and the first call after a pause of more than 200 ms, waits for a fresh echo: about 6 ms at 100 cm, up to 30 ms when nothing echoes. A sketch that reads the sensor once still gets a current value.',
  ],
  watch: [
    '-1 is not a distance. `if (d < 20)` is true for -1, the error value. Check `d >= 0` first, or use a filter that skips -1. See [[smooth|Smoothing sensor readings]].',
    'Soft, angled or narrow targets may not echo. Readings jump when the beam edge clips an object.',
    'Two reads less than 60 ms apart return the same measurement. To average readings or count missed echoes, act once per measurement with [[ultrasonicReady|ultrasonicReady()]]. See [[smooth|Smoothing sensor readings]].',
  ],
  trade: ['Averaging several readings steadies the value but delays the response to a moving target.'],
  code: `#include <me2110.h>
me2110 robot(1);

void setup() {
  robot.competitionMode(true);   // outputs run only while the track is closed
  Serial.begin(9600);
}

void loop() {
  int d = robot.readUltrasonic();
  if (d >= 0 && d < 20) {
    robot.moveMotor(1, 1, 0);       // something within 20 cm: stop
  } else {
    robot.moveMotor(1, 1, 180);     // clear, or no echo
  }
}
`,
  script: [{ ref: 'match', t: 1, input: 'US', action: 'ramp', value: 10, dur: 5000 }, { ref: 'match', t: 8, input: 'US', action: 'notarget' }],
  scriptNote: 'The input script moves a target from 100 cm to 10 cm, then removes it. The reading changes to -1 within about 120 ms, and `loop()` keeps its speed.',
  builder: { text: 'An **Ultrasonic** condition compares the distance with a number. Builder code skips -1 automatically (`ultrasonic >= 0 && ...`). **Smoothing** averages recent readings and skips failed reads.' },
  see: ['ultrasonicReady', 'smooth', 'readLIDAR', 'loop'],
});

add({
  id: 'readLIDAR', group: 'Inputs', nav: 'readLIDAR()', title: 'robot.readLIDAR()', keys: 'lidar tof time of flight vl53l0x distance mm laser i2c range sensor 8190',
  sig: 'int readLIDAR()',
  sum: 'Measures distance with the VL53L0X time-of-flight sensor. Returns millimeters.',
  demoHint: 'Animation runs slower than real time',
  demo(box) { return rangeDemo(box, 'lidar'); },
  returns: 'Distance in mm, about 30 to 1000. **8190** when nothing reflects the light back: no target within about 1000 mm, the LIDAR version of no echo. **-1** when the sensor fails to start or a read times out.',
  how: [
    'The sensor times a pulse of infrared light and measures continuously, about every 33 ms. The call does not wait (library v1.3.0): it returns the latest finished measurement.',
    'The first call starts the sensor over I2C and waits for the first measurement, about 75 ms in total. The first call after a pause of more than 200 ms waits about 33 ms for a fresh measurement.',
    'A sensor that is missing or stops answering returns -1. The library tries to start it again once per second, so a sensor plugged back in recovers without a power cycle.',
  ],
  watch: [
    'Two reads less than 33 ms apart return the same measurement. To average readings or count failed ones, act once per measurement with [[ultrasonicReady|lidarReady()]]. See [[smooth|Smoothing sensor readings]].',
    'Treat both -1 and 8190 as "no reading". A test such as `lidar < 150` is false for 8190 but true for -1, so check for -1 first.',
    'Dark or shiny surfaces and bright light shorten the range.',
  ],
  trade: ['A narrower beam and finer resolution than the ultrasonic sensor, and about twice as many measurements per second. Shorter range: about 1 m, against about 4 m.'],
  code: `#include <me2110.h>
me2110 robot(1);

void setup() {
  robot.competitionMode(true);   // outputs run only while the track is closed
}

void loop() {
  int lidar = robot.readLIDAR();     // the latest measurement, without waiting
  bool close = lidar >= 0 && lidar < 150;
  robot.digital(1, close ? 1 : 0);   // DO1 on when something is within 150 mm
}
`,
  script: [{ ref: 'match', t: 2, input: 'LIDAR', action: 'ramp', value: 100, dur: 5000 }],
  scriptNote: 'The input script moves a target in to 100 mm over 5 s.',
  builder: { text: 'A **LIDAR** condition compares the distance with a number and skips -1 automatically. **Smoothing** averages recent readings and skips failed reads.' },
  see: ['ultrasonicReady', 'smooth', 'readUltrasonic', 'loop'],
});

add({
  id: 'ultrasonicReady', group: 'Inputs', nav: 'ultrasonicReady(), lidarReady()', title: 'robot.ultrasonicReady() and robot.lidarReady()', keys: 'new reading fresh measurement average count missed echoes once per measurement ready',
  sig: 'bool ultrasonicReady()     bool lidarReady()',
  sum: 'Returns true once for each new measurement, so a sketch can average readings or count missed echoes without repeats.',
  demoHint: 'Lose one echo and compare the two counts',
  demo(box) {
    let t = 0, lose = false, everyPass = 0, checked = 0, cur = true;   // time runs 20 times slower than the sensor
    const PING = 60, PASS = 5, W = 480, cols = [];
    const cv = K.canvas(560, 130), msg = K.msg(), sP = K.stat('Misses counted on every pass', '0'), sC = K.stat('Misses counted with the check', '0');
    box.append(cv.el, K.row(K.btn('Lose one echo', () => { lose = true; msg.set(''); }, 'primary'), K.btn('Reset counts', () => { everyPass = 0; checked = 0; msg.set(''); })), K.stats(sP, sC), msg.el);
    return {
      tick(dt) {
        const t0 = t; t += dt / 20;
        for (let k = Math.floor(t0 / PASS) + 1; k * PASS <= t; k++) {
          const fresh = k * PASS % PING === 0;
          if (fresh) { cur = !lose; if (lose) { checked++; msg.set('One missed echo. It counts once with the check, and once per pass of `loop()` without it.'); } lose = false; }
          if (!cur) everyPass++;
          cols.push({ t: k * PASS, fresh, ok: cur }); if (cols.length > 80) cols.shift();
        }
        sP.set(String(everyPass), everyPass > checked ? 'bad' : ''); sC.set(String(checked), checked ? 'good' : '');
        const g = cv.ctx; cv.clear();
        K.band(g, 10, 10, 540, 46, 'PASSES OF loop(): each reads the latest measurement'); K.band(g, 10, 66, 540, 46, 'ultrasonicReady() IS TRUE');
        for (const c of cols) {
          const x = 544 - (t - c.t) / 300 * W; if (x < 16) continue;
          g.fillStyle = c.ok ? C.navy : C.bad; g.fillRect(x, 34, 3, 16);
          if (c.fresh) g.fillRect(x, 88, 5, 18);
        }
        K.text(g, 'red: missed echo (-1)', 14, 122, { size: 10.5, color: C.text3 });
      },
    };
  },
  returns: '**true** once for each new measurement, about every 60 ms (ultrasonic) or 33 ms (LIDAR). **false** on every other pass.',
  how: [
    '`loop()` passes many times between measurements, and [[readUltrasonic|readUltrasonic()]] returns the same value until the next one finishes. The check marks the one pass where the value is new.',
    'A missed echo (-1) is a finished measurement too, so the check is true once for each miss. Four misses in a row means four pings with no echo, about a quarter of a second.',
    'The check keeps the sensor measuring by itself. The first check, and the first after a pause of more than 200 ms, waits for a measurement as a read does.',
  ],
  steps: ['Check once per pass: `if (robot.ultrasonicReady()) {`', 'Inside the braces, read the sensor, then update the average or count the miss.', 'Keep outputs and decisions outside the braces so they run on every pass.'],
  watch: [
    'Check each sensor in one place. The first check in a pass takes the new reading, and a second one returns false. Keep the answer in a `bool` when two places need it.',
    'A plain threshold, such as stopping under 20 cm, does not need the check. Repeated copies of one reading give the same answer.',
    'Needs library v1.3.0. An older library stops the build with "no member named".',
  ],
  code: `#include <me2110.h>
me2110 robot(1);

int d = -1;       // latest good distance in cm
int misses = 0;   // missed echoes in a row

void setup() {
  robot.competitionMode(true);   // outputs run only while the track is closed
}

void loop() {
  if (robot.ultrasonicReady()) {          // true once per new measurement
    int reading = robot.readUltrasonic();
    if (reading < 0) {
      misses = misses + 1;
    } else {
      misses = 0;
      d = reading;                        // keep the last good distance through a miss
    }
  }

  if (misses >= 4 || (d >= 0 && d < 20)) {
    robot.moveMotor(1, 1, 0);             // no echo for 4 pings, or something within 20 cm
  } else {
    robot.moveMotor(1, 1, 180);
  }
}
`,
  script: [{ ref: 'match', t: 1, input: 'US', action: 'ramp', value: 40, dur: 3000 }, { ref: 'match', t: 6, input: 'US', action: 'notarget' }],
  scriptNote: 'The input script moves a target in to 40 cm, then removes it. The motor runs through single missed echoes and stops after four in a row.',
  builder: { text: '**Smoothing** in an Ultrasonic or LIDAR condition adds this check to the generated code.' },
  see: ['smooth', 'readUltrasonic', 'readLIDAR'],
});

// ------------------------------------------------------------------ Encoder
function encSim() {
  // 6 slots: A and B square waves a quarter cycle apart, decoded exactly as doEncoder() does
  return {
    th: 0, count: 0, dir: 0, aL: 0, bL: 0,
    A(th) { return Math.sin(th * 6) > 0 ? 1 : 0; }, B(th) { return Math.sin(th * 6 - Math.PI / 2) > 0 ? 1 : 0; },
    step(dth) {
      const n = Math.max(1, Math.ceil(Math.abs(dth) / 0.02));
      for (let i = 0; i < n; i++) {
        this.th += dth / n;
        const a = this.A(this.th), b = this.B(this.th);
        if (a !== this.aL) { if (b !== a) { this.count++; this.dir = 1; } else { this.count--; this.dir = -1; } }
        if (b !== this.bL) { if (a === b) { this.count++; this.dir = 1; } else { this.count--; this.dir = -1; } }
        this.aL = a; this.bL = b;
      }
    },
  };
}
function drawDisc(g, cx, cy, r, th) {
  for (let k = 0; k < 12; k++) { g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, r, th + k * Math.PI / 6, th + (k + 1) * Math.PI / 6); g.closePath(); g.fillStyle = k % 2 ? '#fff' : C.navy; g.fill(); }
  g.beginPath(); g.arc(cx, cy, r, 0, 7); g.strokeStyle = C.navy; g.lineWidth = 2; g.stroke();
  g.beginPath(); g.arc(cx, cy, 10, 0, 7); g.fillStyle = '#fff'; g.fill(); g.stroke();
}
add({
  id: 'doEncoder', group: 'Encoder', nav: 'doEncoder()', title: 'robot.doEncoder()', keys: 'encoder quadrature interrupt attachInterrupt isr handler count a b channel',
  sig: 'void doEncoder()   // called from an interrupt handler',
  sum: 'Updates the encoder count. Runs from an interrupt on every change of encoder channel A or B.',
  demoHint: 'Each A or B edge changes the count by 1',
  demo(box) {
    const e = encSim(); let spd = 0.6, acc = 0;
    const NA = K.hist(360, 0), NB = K.hist(360, 0), cv = K.canvas(560, 170);
    const sC = K.stat('encoderCount()', '0'), sD = K.stat('encoderDir()', '0'), sE = K.stat('Counts per turn', '24 (6 slots × 4 edges)');
    const sS = K.slider({ label: 'Shaft speed', min: -1.5, max: 1.5, step: 0.05, value: spd, fmt: v => (v > 0 ? '+' : '') + v.toFixed(2) + ' turn/s', on: v => { spd = v; }, wide: true });
    box.append(cv.el, K.row(sS.el, K.btn('Stop', () => { spd = 0; sS.set(0); })), K.stats(sC, sD, sE));
    function draw() {
      const g = cv.ctx; cv.clear();
      drawDisc(g, 76, 82, 62, e.th);
      g.fillStyle = C.buzz; g.beginPath(); g.arc(76 + 70, 82, 5, 0, 7); g.fill(); K.text(g, 'A', 76 + 80, 82, { size: 11, weight: 700, color: C.warn });
      g.fillStyle = C.teal; g.beginPath(); g.arc(76, 82 - 70, 5, 0, 7); g.fill(); K.text(g, 'B', 76 + 10, 82 - 72, { size: 11, weight: 700, color: C.teal });
      K.band(g, 170, 10, 380, 70, 'CHANNEL A  (D2)'); K.band(g, 170, 92, 380, 70, 'CHANNEL B  (D3)');
      K.trace(g, NA.a, { x: 176, y: 30, w: 368, h: 40, min: 0, max: 1, color: C.buzz, step: true });
      K.trace(g, NB.a, { x: 176, y: 112, w: 368, h: 40, min: 0, max: 1, color: C.teal, step: true });
    }
    return {
      tick(dt) {
        e.step(spd * 2 * Math.PI * dt / 1000 * 0.5);
        acc += dt; while (acc >= 6) { acc -= 6; NA.push(e.A(e.th)); NB.push(e.B(e.th)); }
        sC.set(String(e.count)); sD.set(String(e.dir)); draw();
      },
    };
  },
  how: [
    'A quadrature encoder produces two square waves, A and B, a quarter cycle apart. Which one changes first gives the direction.',
    '`doEncoder()` runs on every edge of A and of B, so the count changes by 4 per full cycle of A.',
    'An interrupt runs the moment an edge arrives, even in the middle of `loop()` or a `delay()`, so edges are not lost to a slow loop.',
  ],
  steps: ['Write a handler with no arguments: `void encHandler() { robot.doEncoder(); }`', 'In `setup()`, attach it to both channels: `attachInterrupt(digitalPinToInterrupt(2), encHandler, CHANGE);` and the same for pin 3.', 'Read the result anywhere with [[encoderCount|encoderCount()]] and [[encoderDir|encoderDir()]].'],
  watch: [
    'Without the two `attachInterrupt()` lines, the count never changes.',
    'Keep the handler to that one line. Printing, waiting or reading a range sensor inside an interrupt handler stalls the Teensy.',
    'Once the interrupts are attached, `readButton(2)` and `readButton(3)` no longer work as switches.',
  ],
  code: `#include <me2110.h>
me2110 robot(1);

void encHandler() {
  robot.doEncoder();   // one line only
}

unsigned long lastPrint = 0;

void setup() {
  robot.competitionMode(true);   // outputs run only while the track is closed
  Serial.begin(9600);
  attachInterrupt(digitalPinToInterrupt(2), encHandler, CHANGE);
  attachInterrupt(digitalPinToInterrupt(3), encHandler, CHANGE);
}

void loop() {
  // turn the shaft the encoder measures; switch 4 stops it
  robot.moveMotor(1, 1, robot.readButton(4) == 1 ? 0 : 150);

  if (millis() - lastPrint >= 250) {   // print 4 times per second
    lastPrint = millis();
    Serial.print("count ");
    Serial.println(robot.encoderCount());
  }
}
`,
  script: [{ ref: 'match', t: 1, input: 'ENC', action: 'set', value: 400 }, { ref: 'match', t: 4, input: 'ENC', action: 'set', value: -400 }, { ref: 'match', t: 7, input: 'ENC', action: 'set', value: 0 }],
  scriptNote: 'The input script spins the encoder forward, then backward, then stops it.',
  builder: { text: 'Using an **Encoder** condition adds the handler and both `attachInterrupt()` lines automatically.' },
  see: ['encoderCount', 'encoderDir'],
});

add({
  id: 'encoderCount', group: 'Encoder', nav: 'encoderCount()', title: 'robot.encoderCount()', keys: 'encoder count distance position travel baseline reset zero',
  sig: 'int encoderCount()',
  sum: 'Returns the encoder count since power on. Forward motion counts up and reverse counts down.',
  demoHint: 'Move a set distance from any starting position',
  demo(box) {
    let count = 0, start = null, target = 600, moving = false, ang = 0, pos = 0;
    const cv = K.canvas(560, 120), msg = K.msg();
    const sC = K.stat('encoderCount()', '0'), sS = K.stat('start', '·'), sT = K.stat('count - start', '·');
    const tS = K.slider({ label: 'Move this many counts', min: 100, max: 2000, step: 50, value: target, on: v => { target = v; } });
    box.append(cv.el, K.row(K.btn('Start move', () => { start = count; moving = true; msg.set(`\`start = robot.encoderCount();\` stored ${count}. The motor runs until count - start reaches ${target}.`); }, 'primary'), tS.el, K.btn('Reset Teensy', () => { count = 0; start = null; moving = false; pos = 0; msg.set('Reset: the count starts again at 0.'); })), K.stats(sC, sS, sT), msg.el);
    function draw() {
      const g = cv.ctx; cv.clear();
      g.strokeStyle = C.line2; g.lineWidth = 2; g.beginPath(); g.moveTo(10, 96); g.lineTo(550, 96); g.stroke();
      for (let k = 0; k < 28; k++) { const tx = 10 + ((k * 20 - pos * 0.08) % 560 + 560) % 560; g.beginPath(); g.moveTo(tx, 96); g.lineTo(tx, 102); g.stroke(); }
      const x = 230; g.fillStyle = C.navy; K.rr(g, x, 44, 110, 34, 8); g.fill();
      K.wheel(g, x + 24, 84, 12, ang); K.wheel(g, x + 86, 84, 12, ang);
      K.text(g, moving ? 'driving' : 'stopped', x + 55, 60, { align: 'center', size: 12, weight: 700, color: '#fff' });
      if (start != null) { const p = Math.min(1, (count - start) / target); K.band(g, 10, 10, 540, 22, ''); g.fillStyle = C.good; g.fillRect(11, 11, 538 * p, 20); K.text(g, `${count - start} of ${target}`, 280, 21, { align: 'center', size: 11, weight: 700, color: p > .5 ? '#fff' : C.text }); }
    }
    return {
      tick(dt) {
        if (moving) { const d = Math.round(dt * 0.8); count += d; pos += d; ang += dt * 0.02; if (count - start >= target) { moving = false; msg.set(`Reached ${count - start} counts. The count itself is ${count} and keeps growing with every move.`, 'good'); } }
        sC.set(String(count)); sS.set(start == null ? '·' : String(start)); sT.set(start == null ? '·' : String(count - start)); draw();
      },
    };
  },
  returns: 'Counts since power on, as an `int`. 24 counts per turn for a 6-slot disc; check the counts per turn of the real encoder.',
  how: ['The library has no function to zero the count. To move a set distance, store the count when the move starts and compare the difference.'],
  watch: [
    'Comparing the raw count with a fixed number (`encoderCount() >= 600`) works only for the first move after power on. Use `encoderCount() - start` instead.',
    'The count changes only while the interrupts from [[doEncoder|doEncoder()]] are attached.',
    'A motor coasts after it stops, so the final count overshoots the target. Slow down near the end for accurate stops.',
  ],
  code: `#include <me2110.h>
me2110 robot(1);

void encHandler() { robot.doEncoder(); }

int start = 0;
bool moving = false;

void setup() {
  robot.competitionMode(true);   // outputs run only while the track is closed
  attachInterrupt(digitalPinToInterrupt(2), encHandler, CHANGE);
  attachInterrupt(digitalPinToInterrupt(3), encHandler, CHANGE);
}

void loop() {
  if (!moving && robot.readButton(4) == 1) {
    start = robot.encoderCount();     // where this move begins
    moving = true;
  }
  if (moving && robot.encoderCount() - start >= 600) {
    moving = false;                   // moved 600 counts
  }
  robot.moveMotor(1, 1, moving ? 180 : 0);
}
`,
  script: [{ ref: 'match', t: 1, input: 'ENC', action: 'set', value: 300 }, { ref: 'match', t: 2, input: 'B4', action: 'pulse', dur: 200 }],
  scriptNote: 'The input script spins the encoder at 300 counts/s and presses switch 4 2 s into the match.',
  builder: { text: 'An **Encoder** condition compares the count with a number or a variable. To move a set distance, store the count in a variable on entry (a **Set** action) and compare against that variable plus the distance.' },
  see: ['doEncoder', 'encoderDir'],
});

add({
  id: 'encoderDir', group: 'Encoder', nav: 'encoderDir()', title: 'robot.encoderDir()', keys: 'encoder direction forward reverse last',
  sig: 'int encoderDir()',
  sum: 'Returns the direction of the most recent encoder edge: 1 forward, -1 reverse, 0 before any movement.',
  demo(box) {
    const e = encSim(); let spd = 0.5;
    const cv = K.canvas(560, 110), msg = K.msg(), sD = K.stat('encoderDir()', '0'), sC = K.stat('encoderCount()', '0');
    const sS = K.slider({ label: 'Shaft speed', min: -1, max: 1, step: 0.05, value: spd, fmt: v => (v > 0 ? '+' : '') + v.toFixed(2) + ' turn/s', on: v => { spd = v; }, wide: true });
    box.append(cv.el, K.row(sS.el, K.btn('Stop', () => { spd = 0; sS.set(0); })), K.stats(sD, sC), msg.el);
    return {
      tick(dt) {
        e.step(spd * 2 * Math.PI * dt / 1000 * 0.5);
        const g = cv.ctx; cv.clear(); drawDisc(g, 70, 55, 46, e.th);
        K.text(g, e.dir > 0 ? '→ +1' : e.dir < 0 ? '← -1' : '0', 300, 55, { align: 'center', size: 30, weight: 700, mono: true, color: e.dir ? C.navy : C.text3 });
        sD.set(String(e.dir)); sC.set(String(e.count));
        msg.set(spd === 0 && e.dir !== 0 ? 'The shaft has stopped, but `encoderDir()` still reports the last direction it moved.' : '', spd === 0 && e.dir ? 'warn' : '');
      },
    };
  },
  returns: '1 or -1 for the direction of the last edge. 0 until the first edge.',
  watch: ['The value does not return to 0 when the shaft stops. To tell whether the shaft is moving, compare `encoderCount()` now with a reading from a short time ago.'],
  code: `#include <me2110.h>
me2110 robot(1);

void encHandler() { robot.doEncoder(); }

void setup() {
  robot.competitionMode(true);   // outputs run only while the track is closed
  attachInterrupt(digitalPinToInterrupt(2), encHandler, CHANGE);
  attachInterrupt(digitalPinToInterrupt(3), encHandler, CHANGE);
}

void loop() {
  // DO1 lights while the last movement was in reverse
  robot.digital(1, robot.encoderDir() == -1 ? 1 : 0);
}
`,
  script: [{ ref: 'match', t: 1, input: 'ENC', action: 'set', value: 300 }, { ref: 'match', t: 3, input: 'ENC', action: 'set', value: -300 }, { ref: 'match', t: 5, input: 'ENC', action: 'set', value: 0 }],
  see: ['encoderCount', 'doEncoder'],
});

add({
  id: 'telemetry', group: 'Telemetry', nav: 'telemetry()', title: 'robot.telemetry(enabled)', keys: 'telemetry hardware live usb serial sandbox stream connect teensy',
  sig: 'void telemetry(bool enabled)',
  sum: 'Lets the Logic Sandbox show the running robot live over USB: what the code commanded, the competition gate, the track, the inputs the sketch read, and any [[watch|watched]] variables. Library v1.2.0.',
  params: [['enabled', 'bool', '`true` allows streaming. Off by default.']],
  how: [
    'Call once in `setup()`. Nothing is sent until the sandbox asks for it: on the Analysis page, **Hardware** tab, press **Connect Teensy**.',
    'Data goes out during library calls (`moveMotor`, `readButton`, `trackCircuit`, ...), which every ME2110 sketch makes on each pass through `loop()`. A snapshot goes out every 50 ms, and every change of a commanded output or a watched bool or enum goes out with the time of the call that saw it. A watched number goes out at most every 20 ms.',
    'Outputs commanded from an interrupt handler switch at once. The next library call from `loop()` reports the change.',
    'The sketch\'s own `Serial.print` text still appears, in the sandbox\'s Serial Monitor tab.',
  ],
  watch: [
    'Close the Arduino IDE Serial Monitor while the sandbox is connected. Only one program can hold the port.',
    'A sketch blocked by `delay()` or a long `while` loop makes no library calls, so no data is sent. The sandbox reports the sketch as blocked.',
    'Telemetry reports the value the sketch last read. It never reads a sensor on its own, so it does not change the sketch\'s timing.',
    'Needs Chrome or Edge on a computer. On the competition track there is no USB host, so nothing is ever sent.',
  ],
  trade: ['Streaming costs well under 0.1 % of the Teensy\'s time and never waits on USB: a frame that does not fit is dropped and counted in the sandbox.'],
  code: `#include <me2110.h>
me2110 robot;

enum DriveState { WAIT, FORWARD };
DriveState driveState = WAIT;

void setup() {
  robot.competitionMode(true);   // outputs run only while the track is closed
  robot.telemetry(true);         // let the Logic Sandbox stream this robot
  robot.watch("driveState", driveState);
}

void loop() {
  if (driveState == WAIT && robot.trackCircuit() == 1) driveState = FORWARD;
  robot.moveMotor(1, 1, driveState == FORWARD ? 200 : 0);
}
`,
  builder: { text: 'Every Timeline sketch calls `robot.telemetry(true)` and watches every block. Diagrams do too, unless **Telemetry** is unchecked in the diagram settings (⚙), for example for library v1.1.0.' },
  see: ['watch', 'competitionMode', 'serial'],
});

add({
  id: 'watch', group: 'Telemetry', nav: 'watch()', title: 'robot.watch(name, variable)', keys: 'watch telemetry variable state hardware live name enum',
  sig: 'void watch(const char *name, T &variable)',
  sum: 'Shows a global number, bool or enum in the Logic Sandbox while the robot runs. Up to 16. Library v1.2.0, with [[telemetry|telemetry()]] on.',
  params: [['name', 'text in quotes', 'The label the sandbox shows. Use the variable\'s own name so the sandbox can match it to the sketch.'], ['variable', 'global variable', 'An int, long, float, bool or enum variable. Not a String, array or struct.']],
  how: [
    'Call in `setup()`, once per variable. The library stores the address of the variable. It sends every change of a bool or enum. A number that keeps changing is sent at most every 20 ms, and its latest value always follows.',
    'Enums show by member name, such as `FORWARD`, when the sketch is open in the sandbox. Without the sketch, the Hardware tab can name the states: type a name for each value, or paste the enum line.',
    'An enum variable becomes a state row on the timeline of the Logic Sandbox Hardware view, named from the enum in the sketch on the Code page.',
  ],
  watch: [
    'A value that changes and changes back between two library calls is never seen. In practice every state makes a library call.',
    'Use an enum, not an int, for a state variable. An int state that lasts less than 20 ms can be missing from the record.',
    'The name must match the variable in the sketch for the sandbox to find its enum names. The State Builder writes matching names automatically.',
  ],
  code: `#include <me2110.h>
me2110 robot;

int presses = 0;
bool armed = false;

void setup() {
  robot.debounceInputs(15);      // a switch must hold steady 15 ms to count
  robot.telemetry(true);
  robot.watch("presses", presses);
  robot.watch("armed", armed);
}

void loop() {
  static int last = 0;
  int now = robot.readButton(4);
  if (now == 1 && last == 0) presses = presses + 1;   // count each press once
  last = now;
  armed = presses >= 3;
  robot.digital(1, armed ? 1 : 0);
}
`,
  see: ['telemetry', 'edge'],
});

// ------------------------------------------------------------------ Arduino basics
add({
  id: 'millis', group: 'Arduino basics', nav: 'millis()', title: 'millis()', keys: 'time timer elapsed clock unsigned long non-blocking',
  sig: 'unsigned long millis()',
  sum: 'Returns the milliseconds since power on. Subtracting a stored start time gives elapsed time without stopping the sketch.',
  demoHint: 'Store a start time, then observe the elapsed time',
  demo(box) {
    let now = 0, start = null, limit = 2000;
    const cv = K.canvas(560, 120), sN = K.stat('millis()', '0'), sS = K.stat('start', '·'), sE = K.stat('millis() - start', '·'), sC = K.stat('millis() - start >= 2000', '·');
    box.append(cv.el, K.row(K.btn('start = millis();', () => { start = now; }, 'primary'), K.btn('Clear', () => { start = null; })), K.stats(sN, sS, sE, sC));
    return {
      tick(dt) {
        now += Math.round(dt);
        const g = cv.ctx; cv.clear(); const span = 4000, x0 = 20, w = 520, X = t => x0 + w - (now - t) / span * w;
        K.band(g, 10, 20, 540, 70, 'TIME  (last 4 s)');
        for (let t = Math.max(0, Math.ceil((now - span) / 1000) * 1000); t <= now; t += 1000) { const x = X(t); g.strokeStyle = C.line; g.beginPath(); g.moveTo(x, 24); g.lineTo(x, 86); g.stroke(); K.text(g, t + ' ms', x, 104, { align: 'center', size: 10, color: C.text3, mono: true }); }
        if (start != null) {
          const xs = Math.max(x0, X(start)), done = now - start >= limit;
          g.fillStyle = done ? C.goodbg : C.stbg; g.fillRect(xs, 40, x0 + w - xs, 30);
          g.strokeStyle = C.st; g.lineWidth = 2; g.beginPath(); g.moveTo(xs, 30); g.lineTo(xs, 80); g.stroke();
          const xl = X(start + limit); if (xl >= x0 && xl <= x0 + w) { g.setLineDash([4, 3]); g.strokeStyle = C.good; g.beginPath(); g.moveTo(xl, 30); g.lineTo(xl, 80); g.stroke(); g.setLineDash([]); }
          K.text(g, (now - start) + ' ms', Math.min(x0 + w - 6, Math.max(xs + 6, x0 + 6)), 55, { size: 12, mono: true, weight: 700, color: done ? C.good : C.st, align: 'left' });
        }
        g.strokeStyle = C.navy; g.lineWidth = 2; g.beginPath(); g.moveTo(x0 + w, 24); g.lineTo(x0 + w, 86); g.stroke();
        sN.set(String(now)); sS.set(start == null ? '·' : String(start)); sE.set(start == null ? '·' : String(now - start));
        sC.set(start == null ? '·' : String(now - start >= limit), start != null && now - start >= limit ? 'good' : '');
      },
    };
  },
  returns: 'Milliseconds since power on, as an `unsigned long`.',
  how: ['Store `millis()` when an event starts, then test `millis() - start >= duration` on every pass. The sketch keeps running and reading inputs while it waits.'],
  watch: [
    'Store times in `unsigned long` variables. An `int` overflows after about 32 seconds.',
    'Write the test as `millis() - start >= duration`. This form remains correct when the counter overflows after about 49 days.',
    'Reset `start` each time a new timed step begins, or the timer measures from an older event.',
  ],
  code: `#include <me2110.h>
me2110 robot(1);

unsigned long start = 0;
bool running = false;

void setup() {
  robot.competitionMode(true);   // outputs run only while the track is closed
}

void loop() {
  if (!running && robot.readButton(4) == 1) {
    running = true;
    start = millis();                 // remember when the run began
  }
  if (running && millis() - start >= 2000) {
    running = false;                  // 2 s have passed
  }
  robot.moveMotor(1, 1, running ? 200 : 0);
}
`,
  script: [{ ref: 'match', t: 1, input: 'B4', action: 'pulse', dur: 200 }],
  builder: { text: 'An **After** condition ("after 2 s") uses `millis()` with the time the state was entered. A **for** time on a switch or track condition uses it with the time the input last changed.' },
  see: ['delay', 'timing', 'statemachine'],
});

add({
  id: 'delay', group: 'Arduino basics', nav: 'delay()', title: 'delay(ms)', keys: 'wait pause blocking sleep',
  sig: 'void delay(unsigned long ms)',
  sum: 'Stops the sketch for a number of milliseconds. No other statement in `loop()` executes during the delay, including input reads.',
  demoHint: 'Press the switch while delay() blocks loop()',
  demo(box) {
    let D = 400, t = 0, pressed = false, inPress = false, pressSeen = false, phase = 0, taps = 0, missed = 0;
    const N = 3000, sw = K.hist(N, 0), rd = K.hist(N, null), dl = K.hist(N, 0);
    const cv = K.canvas(560, 150), sT = K.stat('Taps', '0'), sM = K.stat('Missed by loop()', '0');
    const dS = K.slider({ label: 'delay() in each pass', min: 0, max: 1000, step: 50, value: D, fmt: v => v + ' ms', on: v => { D = v; } });
    box.append(K.call('void loop() {  int s = robot.readButton(4);  delay(' + D + ');  }').el, cv.el, K.row(K.hold('Tap the switch', () => { pressed = true; }, () => { pressed = false; }), dS.el, K.btn('Reset', () => { taps = missed = 0; })), K.stats(sT, sM));
    const callEl = box.querySelector('.lcall');
    function draw() {
      const g = cv.ctx; cv.clear();
      K.band(g, 10, 10, 540, 54, 'SWITCH  (actual)'); K.band(g, 10, 76, 540, 64, 'loop(): dots are readButton() calls, shading is delay()');
      K.trace(g, sw.a, { x: 14, y: 26, w: 532, h: 30, min: 0, max: 1, color: C.navy, step: true });
      for (let i = 0; i < N; i++) if (dl.a[i]) { g.fillStyle = C.stbg; g.fillRect(14 + i / (N - 1) * 532, 94, 532 / N + .5, 40); }
      for (let i = 0; i < N; i++) if (rd.a[i] != null) { g.beginPath(); g.arc(14 + i / (N - 1) * 532, 114, 3.5, 0, 7); g.fillStyle = rd.a[i] ? C.good : C.text3; g.fill(); }
    }
    return {
      tick(dt) {
        callEl.textContent = `void loop() {  int s = robot.readButton(4);  delay(${D});  }`;
        for (let k = 0; k < Math.round(dt); k++) {
          t++;
          if (pressed && !inPress) { inPress = true; pressSeen = false; taps++; }
          let read = null;
          if (phase <= 0) { read = pressed ? 1 : 0; if (pressed) pressSeen = true; phase = D + 1; }
          if (!pressed && inPress) { inPress = false; if (!pressSeen) missed++; }
          phase--; sw.push(pressed ? 1 : 0); rd.push(read); dl.push(phase > 0 && D > 0 ? 1 : 0);
        }
        sT.set(String(taps)); sM.set(String(missed), missed ? 'bad' : ''); draw();
      },
    };
  },
  params: [['ms', 'unsigned long', 'Milliseconds to wait.']],
  how: ['`delay()` is acceptable in `setup()` and in single-function test sketches. In a robot sketch it blocks every other task: switches are not read, timers are not checked, and motors keep their last command.'],
  watch: [
    'A switch tap shorter than the delay can be missed completely.',
    'Outputs keep their last command for the whole delay. A motor started before `delay(2000)` runs the full 2 s even if a limit switch closes 100 ms in.',
    'Use [[millis|millis()]] timers and a [[statemachine|state machine]] to wait without stopping the sketch.',
  ],
  trade: ['The code for a single step is short, but the sketch can execute only one task at a time.'],
  code: `#include <me2110.h>
me2110 robot(1);

void setup() {
  robot.competitionMode(true);   // outputs run only while the track is closed
}

// A blocking sketch: the switch is read only once every 2 s
void loop() {
  if (robot.readButton(4) == 1) {
    robot.moveMotor(1, 1, 0);
  } else {
    robot.moveMotor(1, 1, 200);
  }
  delay(2000);
}
`,
  script: [{ ref: 'match', t: 2.3, input: 'B4', action: 'pulse', dur: 300 }],
  scriptNote: 'The input script taps switch 4 for 300 ms, 2.3 s into the match. The sketch misses it, and Findings flags the delay.',
  builder: { text: 'The Builder has no delay action. A state waits with an **After** condition while every other machine keeps running.' },
  see: ['millis', 'loop', 'timing'],
});

add({
  id: 'serial', group: 'Arduino basics', nav: 'Serial.print()', title: 'Serial.begin(), print(), println()', keys: 'serial monitor print debug println output text',
  sig: 'Serial.begin(9600);\nSerial.print(value);\nSerial.println(value);',
  sum: 'Sends text to the Serial Monitor. Use it to inspect variables and program flow.',
  demoHint: 'Compare how many lines each approach prints',
  demo(box) {
    let mode = 'every', sw = 0, last = 0, timer = 0, lines = 0, rateT = 0, rate = 0, t = 0;
    const mon = h('div', { class: 'lmon' }), buf = [];
    const sR = K.stat('Lines per second', '0');
    const mS = K.seg({ label: 'Print', options: [['every', 'every pass'], ['change', 'only on change'], ['timer', 'every 500 ms']], value: mode, on: v => { mode = v; } });
    box.append(mon, K.row(mS.el, K.hold('Hold switch 4', () => { sw = 1; }, () => { sw = 0; })), K.stats(sR));
    const out = s => { buf.push(s); lines++; if (buf.length > 9) buf.shift(); };
    return {
      tick(dt) {
        for (let k = 0; k < Math.round(dt); k++) {
          t++;
          if (mode === 'every') out(`${t}  switch 4: ${sw}`);
          else if (mode === 'change') { if (sw !== last) out(`${t}  switch 4 changed to ${sw}`); }
          else if (t - timer >= 500) { timer = t; out(`${t}  switch 4: ${sw}`); }
          last = sw;
        }
        rateT += dt; if (rateT >= 500) { rate = Math.round(lines * 1000 / rateT); lines = 0; rateT = 0; sR.set(String(rate), rate > 100 ? 'bad' : ''); }
        mon.textContent = buf.join('\n');
      },
    };
  },
  how: ['`Serial.begin(9600)` goes in `setup()`. `print()` writes text or a number, and `println()` does the same and ends the line.', 'Print a label before each value to identify it: `Serial.print("pot "); Serial.println(pot);`'],
  watch: [
    'Printing on every pass sends about a thousand lines per second. The monitor becomes unreadable and each print costs loop time. Print on a change or on a [[millis|millis()]] timer.',
    'Printing inside an interrupt handler blocks the Teensy. See [[doEncoder|doEncoder()]].',
    'Close the Arduino Serial Monitor before uploading if the upload fails to find the port.',
  ],
  code: `#include <me2110.h>
me2110 robot(1);

int lastSwitch = 0;

void setup() {
  robot.competitionMode(true);   // outputs run only while the track is closed
  Serial.begin(9600);
  Serial.println("Started");
}

void loop() {
  int s = robot.readButton(4);
  if (s != lastSwitch) {          // print only when something changes
    lastSwitch = s;
    Serial.print("switch 4 is now ");
    Serial.println(s);
  }
  robot.digital(1, s);            // DO1 follows switch 4
}
`,
  script: [{ ref: 'match', t: 1, input: 'B4', action: 'on' }, { ref: 'match', t: 2, input: 'B4', action: 'off' }],
  builder: { text: 'A **Print** action writes a message when a state is entered. **Print states to Serial** prints every state change automatically.' },
  see: ['millis', 'edge'],
});

function mapDemo(box, which) {
  let x = which === 'map' ? 700 : 300, clampOn = false;
  const cv = K.canvas(560, 130), call = K.call(), msg = K.msg();
  const sl = K.slider({ label: which === 'map' ? 'pot reading' : 'x', min: which === 'map' ? -150 : -100, max: which === 'map' ? 1200 : 400, value: x, on: v => { x = v; draw(); }, wide: true });
  const cT = which === 'map' ? K.toggle({ label: 'Then constrain(result, 0, 255)', value: false, on: v => { clampOn = v; draw(); } }) : null;
  box.append(...[call.el, cv.el, K.row(sl.el), cT && K.row(cT.el), msg.el].filter(Boolean));
  function draw() {
    const g = cv.ctx; cv.clear();
    let y, note = '';
    if (which === 'map') {
      y = Math.trunc((x - 0) * (255 - 0) / (1023 - 0)) + 0; const raw = y; if (clampOn) y = Math.max(0, Math.min(255, y));
      call.set(`map(${x}, 0, 1023, 0, 255)${clampOn ? ' then constrain' : ''}  →  ${y}`);
      note = x < 0 || x > 1023 ? (clampOn ? `map() gave ${raw}; constrain() brought it back to ${y}.` : `Outside 0 to 1023 the result leaves 0 to 255 as well (${raw}). map() does not clamp.`) : 'Fractions are dropped: the result is always a whole number.';
      const A = v => 40 + (v + 150) / 1350 * 490, B = v => 40 + (v + 37.4) / 336.5 * 490;
      for (const [yy, lo, hi, f, lab] of [[30, 0, 1023, A, 'in: 0 to 1023'], [100, 0, 255, B, 'out: 0 to 255']]) {
        g.strokeStyle = C.line2; g.lineWidth = 2; g.beginPath(); g.moveTo(20, yy); g.lineTo(540, yy); g.stroke();
        g.strokeStyle = C.navy; g.lineWidth = 5; g.beginPath(); g.moveTo(f(lo), yy); g.lineTo(f(hi), yy); g.stroke();
        K.text(g, String(lo), f(lo), yy + 14, { align: 'center', size: 10, color: C.text3 }); K.text(g, String(hi), f(hi), yy + 14, { align: 'center', size: 10, color: C.text3 });
        K.text(g, lab, 20, yy - 12, { size: 10.5, color: C.text3 });
      }
      g.strokeStyle = C.st; g.lineWidth = 1.5; g.beginPath(); g.moveTo(A(x), 30); g.lineTo(B(y), 100); g.stroke();
      g.fillStyle = C.st; for (const [px, py] of [[A(x), 30], [B(y), 100]]) { g.beginPath(); g.arc(px, py, 5, 0, 7); g.fill(); }
    } else {
      y = Math.max(0, Math.min(255, x)); call.set(`constrain(${x}, 0, 255)  →  ${y}`);
      note = x < 0 ? 'Below the low limit: returns 0.' : x > 255 ? 'Above the high limit: returns 255.' : 'Inside the limits: returned unchanged.';
      const X = v => 30 + (v + 100) / 500 * 500, Y = v => 110 - (v + 20) / 300 * 100;
      g.strokeStyle = C.line2; g.lineWidth = 1; g.beginPath(); g.moveTo(X(-100), Y(0)); g.lineTo(X(400), Y(0)); g.moveTo(X(0), Y(-20)); g.lineTo(X(0), Y(280)); g.stroke();
      g.strokeStyle = C.navy; g.lineWidth = 3; g.beginPath(); g.moveTo(X(-100), Y(0)); g.lineTo(X(0), Y(0)); g.lineTo(X(255), Y(255)); g.lineTo(X(400), Y(255)); g.stroke();
      g.fillStyle = C.st; g.beginPath(); g.arc(X(x), Y(y), 6, 0, 7); g.fill();
      K.text(g, '255', X(-100) + 4, Y(255), { size: 10, color: C.text3 }); K.text(g, 'x →', X(400), Y(0) + 12, { align: 'right', size: 10, color: C.text3 });
    }
    msg.set(note, /does not clamp/.test(note) ? 'warn' : '');
  }
  draw();
}
add({
  id: 'map', group: 'Arduino basics', nav: 'map()', title: 'map(value, fromLow, fromHigh, toLow, toHigh)', keys: 'scale convert range speed pot',
  sig: 'long map(long value, long fromLow, long fromHigh, long toLow, long toHigh)',
  sum: 'Rescales a number from one range to another, such as a pot reading of 0 to 1023 into a motor speed of 0 to 255.',
  demo(box) { mapDemo(box, 'map'); },
  returns: 'The rescaled value as a whole number. Fractions are dropped.',
  watch: ['`map()` does not clamp. A value outside the input range produces a result outside the output range. Follow it with [[constrain|constrain()]] when the result must stay in range.', 'Reversed ranges work: `map(pot, 0, 1023, 255, 0)` reverses the direction of the knob.'],
  code: `#include <me2110.h>
me2110 robot(1);

void setup() {
  robot.competitionMode(true);   // outputs run only while the track is closed
}

void loop() {
  int pot = robot.readPOT();
  int speed = map(pot, 100, 900, 0, 255);   // use only the middle of the knob travel
  speed = constrain(speed, 0, 255);         // the ends would fall outside 0 to 255
  robot.moveMotor(1, 1, speed);
}
`,
  script: [{ ref: 'match', t: 1, input: 'POT', action: 'ramp', value: 1023, dur: 5000 }],
  see: ['constrain', 'readPOT'],
});
add({
  id: 'constrain', group: 'Arduino basics', nav: 'constrain()', title: 'constrain(x, low, high)', keys: 'clamp limit range',
  sig: 'constrain(x, low, high)',
  sum: 'Limits a number to a range. Values below `low` become `low`, and values above `high` become `high`.',
  demo(box) { mapDemo(box, 'constrain'); },
  returns: '`x` limited to the range from `low` to `high`.',
  watch: ['`moveMotor()` already clamps speed to 0 to 255, but constraining in the sketch keeps variables, printed values and comparisons within the valid range.'],
  code: `#include <me2110.h>
me2110 robot(1);

void setup() {
  robot.competitionMode(true);   // outputs run only while the track is closed
}

void loop() {
  int pot = robot.readPOT();
  int speed = constrain(pot / 2, 60, 220);   // never slower than 60 or faster than 220
  robot.moveMotor(1, 1, speed);
}
`,
  builder: { text: 'A Motor action with its speed from the pot or a variable is wrapped in `constrain()` automatically.' },
  see: ['map', 'moveMotor'],
});
