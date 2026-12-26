// ME2110 Logic Sandbox runtime: virtual clock, Arduino/Teensy API, me2110 v1.1.0 model.
'use strict';

class SimError extends Error { constructor(msg, line) { super(msg); this.line = line; } }

const US = 1, MS = 1000, S = 1000000;
const LOOP_MIN_US = 1000;      // simulator resolution: one loop() pass costs at least 1 ms
const SPIN_US = 10;            // cost of one iteration of a while/for/do loop
const BOOT_US = 300 * MS;      // Teensy 4.1 USB startup delay before setup()
const BUTTON_PINS = [null, 37, 2, 3, 27, 26, 1, 0, 14, 15];
const PIN_TO_BUTTON = Object.fromEntries(BUTTON_PINS.map((p, i) => [p, i]).filter(([p]) => p !== null));
const LIB_OUTPUT_PINS = new Set([4, 5, 6, 7, 22, 23, 28, 29, 30, 31, 32, 33]);
const PIN_SIGNAL = { 33: 'M1', 32: 'M1', 28: 'M1', 29: 'M2', 31: 'M2', 30: 'M2', 7: 'D1', 6: 'D2', 5: 'D3', 4: 'D4', 23: 'LED23', 22: 'LED22', 13: 'LED13' };

function mulberry32(a) {
  return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ------------------------------------------------------------------ me2110 v1.3.0
class Me2110 {
  constructor(rt) {
    this.rt = rt;
    this.debounceMs = 0;
    this.stable = new Array(10).fill(0); this.lastReading = new Array(10).fill(0);
    this.lastChange = new Array(10).fill(0); this.lastCall = new Array(10).fill(0); this.everRead = new Array(10).fill(false);
    this.compMode = 0; this.gateOpen = true; this.gateCand = false; this.gateSince = 0; this.gateTimer = false;
    this.reqDigi = [0, 0, 0, 0, 0]; this.reqDir = [1, 1, 1]; this.reqSpd = [0, 0, 0];
    this.blinkOn = [false, false, false]; this.blinkLast = [0, 0, 0];
    this.encCount = 0; this.encDir = 0; this.aLast = 0; this.bLast = 0;
    this.lidarInit = false; this.lidarReady = false;
    // v1.3.0: switches sampled by the 1 kHz tick while a debounce window is set
    this.inStable = new Array(10).fill(0); this.inCount = new Array(10).fill(0); this.inLatch = new Array(10).fill(false);
    this.hold = new Array(10).fill(false); this.holdFrom = new Array(10).fill(0);
    // v1.3.0: range sensors return the latest finished measurement without waiting
    this.us = { ever: false, lastCall: 0, trig: -1e12, pending: null, last: -1, fresh: false };
    this.lidar = { ever: false, lastCall: 0, initAt: 0, poll: 0, next: 0, last: -1, fresh: false, missAt: 0 };
    // constructor drives all outputs low
    for (const p of [33, 32, 28, 29, 31, 30, 23, 22, 7, 6, 5, 4]) rt.pinOut(p, 0, true);
  }
  millis() { return this.rt.millis(); }
  readButton(pin, line) {
    pin = pin | 0;
    if (pin < 1 || pin > 9) { this.rt.note('badbutton', line, `readButton(${pin}) is outside 1..9 and always returns 0.`); return 0; }
    const reading = this.rt.digitalRead(BUTTON_PINS[pin]) ? 0 : 1;
    this.rt.noteInputUse('B' + pin, line);
    if (this.debounceMs === 0) return reading;
    const now = this.millis();
    // v1.3.0: the tick keeps the filtered state current. A closure that was accepted and ended since
    // the last read counts once, but only while the sketch is polling this input (last read within 200 ms).
    if (this.gateTimer) {
      const stable = this.inStable[pin], latched = this.inLatch[pin];
      this.inLatch[pin] = false;
      const polling = this.everRead[pin] && ((now - this.lastCall[pin]) >>> 0) <= 200;
      this.lastCall[pin] = now; this.everRead[pin] = true;
      // it is reported for one window, so a second read in the same pass of loop() does not miss it
      if (latched && polling && !stable) { this.hold[pin] = true; this.holdFrom[pin] = now; }
      else if (this.hold[pin] && ((now - this.holdFrom[pin]) >>> 0) >= this.debounceMs) this.hold[pin] = false;
      return (stable || this.hold[pin]) ? 1 : 0;
    }
    // no timer free: the filter runs inside this call, as in v1.2.0
    if (!this.everRead[pin] || ((now - this.lastCall[pin]) >>> 0) > this.debounceMs) {
      this.stable[pin] = reading; this.lastReading[pin] = reading; this.lastChange[pin] = now; this.everRead[pin] = true;
    }
    this.lastCall[pin] = now;
    if (reading !== this.lastReading[pin]) { this.lastChange[pin] = now; this.lastReading[pin] = reading; }
    if (((now - this.lastChange[pin]) >>> 0) > this.debounceMs) this.stable[pin] = reading;
    return this.stable[pin];
  }
  debounceInputs(ms, line) {
    this.debounceMs = Math.min(1000, ms >>> 0); this.rt.config.debounceMs = this.debounceMs;
    for (let pin = 1; pin <= 9; pin++) { this.inStable[pin] = this.rt.digitalRead(BUTTON_PINS[pin]) ? 0 : 1; this.inCount[pin] = 0; this.inLatch[pin] = false; this.hold[pin] = false; }
    if (this.debounceMs) this.startTick('debounceInputs()', line);
  }
  // once per millisecond: a new state is accepted after more than debounceMs samples in a row
  sampleInputs() {
    const need = this.debounceMs;
    for (let pin = 1; pin <= 9; pin++) {
      const raw = this.rt.digitalRead(BUTTON_PINS[pin]) ? 0 : 1;
      if (raw === this.inStable[pin]) { this.inCount[pin] = 0; continue; }
      if (++this.inCount[pin] > need) { this.inStable[pin] = raw; this.inCount[pin] = 0; if (raw) this.inLatch[pin] = true; }
    }
  }
  tick() { this.updateGate(); if (this.debounceMs) this.sampleInputs(); }
  // the shared 1 kHz IntervalTimer: the competition gate and the switch sampling
  startTick(who, line) {
    if (this.gateTimer) return true;
    this.gateTimer = this.rt.allocTimer(who, line);
    if (this.gateTimer) this.rt.startPeriodic('gate', 1000, () => this.tick());
    return this.gateTimer;
  }
  trackCircuit(line) {
    if (this.compMode && !this.gateTimer) this.updateGate();
    return this.readButton(1, line);
  }
  competitionMode(en, line) {
    if (en) {
      // Library v1.3.0: a repeat call while competition mode is on has no effect. Older versions closed
      // the gate and restarted its 20 ms filter on every call, so calling it in loop() kept every output off.
      if (this.compMode) { this.rt.note('comprepeat', line, 'competitionMode(true) is called again while competition mode is already on. Call it once, in setup(). Library v1.3.0 ignores the repeat, but with an older library a call on every pass of loop() keeps every output off.'); return; }
      this.compMode = 1; this.gateOpen = false; this.gateCand = false; this.gateSince = this.millis();
      this.rt.recGate(false);
      this.applyAll();
      if (!this.startTick('competitionMode()', line)) this.rt.note('gatefallback', line, 'All four IntervalTimers are in use, so competition mode is updating only inside moveMotor(), digital() and trackCircuit() calls.');
      this.rt.config.compMode = true;
    } else {
      if (this.gateTimer && !this.debounceMs) { this.rt.stopPeriodic('gate'); this.rt.freeTimer(); this.gateTimer = false; }   // the debounce filter keeps the tick
      this.compMode = 0; this.gateOpen = true; this.rt.recGate(true); this.applyAll();
      this.rt.config.compMode = false;
    }
  }
  updateGate() {
    if (!this.compMode) return;
    const active = this.rt.digitalRead(37) === 0;
    const now = this.millis();
    if (active !== this.gateCand) { this.gateCand = active; this.gateSince = now; }
    if (this.gateCand !== this.gateOpen && ((now - this.gateSince) >>> 0) >= 20) {
      this.gateOpen = this.gateCand; this.rt.recGate(this.gateOpen);
      this.rt.cause = this.gateOpen ? 'competition mode: track closed' : 'competition mode: track opened';
      this.applyAll();
      this.rt.cause = null;
    }
  }
  applyDigital(pin) {
    const out = [0, 7, 6, 5, 4][pin];
    this.rt.pinOut(out, this.gateOpen && this.reqDigi[pin] === 1 ? 1 : 0, true);
  }
  applyMotor(mot) {
    const [EN, INa, INb, LED] = mot === 1 ? [33, 32, 28, 23] : [29, 31, 30, 22];
    const dir = this.reqDir[mot], spd = this.reqSpd[mot];
    if (!this.gateOpen || spd === 0) {
      this.rt.pinOut(INa, 0, true); this.rt.pinOut(INb, 0, true); this.rt.pwmOut(EN, 0, true); this.rt.pinOut(LED, 0, true);
      this.blinkOn[mot] = false; return;
    }
    if (dir === 2) { this.rt.pinOut(INa, 0, true); this.rt.pinOut(INb, 1, true); this.rt.pwmOut(EN, spd, true); this.rt.pinOut(LED, this.blinkOn[mot] ? 1 : 0, true); }
    else { this.rt.pinOut(INa, 1, true); this.rt.pinOut(INb, 0, true); this.rt.pwmOut(EN, spd, true); this.rt.pinOut(LED, 1, true); }
  }
  applyAll() {
    if (this.gateOpen) for (const m of [1, 2]) if (this.reqDir[m] === 2 && this.reqSpd[m] > 0) this.blinkOn[m] = true;
    this.applyMotor(1); this.applyMotor(2);
    for (let p = 1; p <= 4; p++) this.applyDigital(p);
  }
  digital(pin, io, line) {
    pin = pin | 0;
    if (pin < 1 || pin > 4) { this.rt.note('baddigital', line, `digital(${pin}, ...) is outside 1..4 and has no effect.`); return; }
    if (this.compMode && !this.gateTimer) this.updateGate();
    const v = io === 1 ? 1 : 0;
    if (this.reqDigi[pin] !== v) { this.reqDigi[pin] = v; this.rt.recCmd('D' + pin, v); }
    this.rt.lastWrite['D' + pin] = { t: this.rt.now, line, v };
    this.applyDigital(pin);
  }
  moveMotor(mot, dir, spd, line) {
    mot = mot | 0; dir = dir | 0; spd = spd | 0;
    if (mot !== 1 && mot !== 2) { this.rt.note('badmotor', line, `moveMotor(${mot}, ...) has no effect; motors are 1 and 2.`); return; }
    if (dir !== 1 && dir !== 2) { spd = 0; this.rt.note('baddir', line, `moveMotor direction ${dir} is not 1 or 2, so the motor stops.`); }
    spd = spd < 0 ? 0 : spd > 255 ? 255 : spd;
    if (dir !== 2) dir = 1;
    if (this.compMode && !this.gateTimer) this.updateGate();
    const cmdV = spd === 0 ? 0 : (dir === 2 ? -spd : spd);
    const prevV = this.reqSpd[mot] === 0 ? 0 : (this.reqDir[mot] === 2 ? -this.reqSpd[mot] : this.reqSpd[mot]);
    this.reqDir[mot] = dir; this.reqSpd[mot] = spd;
    if (cmdV !== prevV) this.rt.recCmd('M' + mot, cmdV);
    this.rt.lastWrite['M' + mot] = { t: this.rt.now, line, v: cmdV };
    if (dir === 2 && spd > 0) {
      const now = this.millis();
      if (((now - this.blinkLast[mot]) >>> 0) >= 100) { this.blinkOn[mot] = !this.blinkOn[mot]; this.blinkLast[mot] = now; }
    } else this.blinkOn[mot] = false;
    this.applyMotor(mot);
  }
  readPOT() { this.rt.noteInputUse('POT'); return this.rt.analogRead(16); }
  // v1.3.0: the echo is timed by a pin interrupt. While the sketch keeps calling, the sensor is pinged
  // about every 60 ms and the call returns the latest finished measurement. The first call, and the first
  // after a pause of more than 200 ms, pings and waits for the echo (up to about 30 ms).
  usMeasure() {
    const rt = this.rt, u = rt.inputs.us;
    if (u.unplugged || u.noTarget || u.cm > 450 || (u.noise && rt.rand() < 0.02)) return null;   // noise: ~2% missed echoes
    let cm = u.cm + (u.noise ? (rt.rand() * 2 - 1) * 0.5 : 0);   // noise: ±0.5 cm
    if (cm < 2) cm = 2;
    const dur = Math.floor(cm * 2 / 0.0343);
    return { dur, cm: Math.trunc((dur * 0.0343) / 2) };
  }
  *readUltrasonic(line) {
    const rt = this.rt, U = this.us;
    // read twice in one pass of loop() (an averaging loop, usually): the second read is the same measurement
    if (rt.phase === 'loop' && U.loop === rt.loopCount && rt.now - U.lastCall <= 200000) rt.note('sameread', line, 'readUltrasonic() is called more than once in the same pass of loop(). With library v1.3.0 it returns the latest finished measurement without waiting, and a new one arrives about every 60 ms, so reads this close together return the same value. To average, take one reading each time robot.ultrasonicReady() returns true.');
    U.loop = rt.loopCount;
    yield* this.usService(line, 'readUltrasonic()');
    return U.last;
  }
  // true once for each finished measurement, a missed echo (-1) included. Keeps the sensor going by itself.
  *ultrasonicReady(line) {
    this.readyTwice(this.us, 'ultrasonicReady()', line);
    yield* this.usService(line, 'ultrasonicReady()');
    return this.takeFresh(this.us, line);
  }
  takeFresh(D, line) {
    const fresh = D.fresh; D.fresh = false;
    if (fresh) { D.readyLoop = this.rt.loopCount; D.readyLine = line; }
    return fresh;
  }
  // checked in two places in one pass: the first check takes the new reading and the second one misses it
  readyTwice(D, call, line) {
    const rt = this.rt;
    if (rt.phase === 'loop' && D.readyLoop === rt.loopCount && D.readyLine !== line) rt.note('readytwice', line, `${call} is called in two places in the same pass of loop(). It returns true once for each new measurement, so the first check takes the reading and this one returns false. Check once and keep the answer in a bool variable.`);
  }
  // one step of the sensor, shared by readUltrasonic() and ultrasonicReady()
  *usService(line, call) {
    const rt = this.rt, U = this.us; rt.noteInputUse('US', line);
    const t0 = rt.now;
    const polling = U.ever && (t0 - U.lastCall) <= 200000;
    U.lastCall = t0; U.ever = true;
    if (!polling) {
      yield* rt.advance(12);
      U.trig = rt.now; U.pending = null;
      const m = this.usMeasure();
      if (!m) { yield* rt.advance(32000); U.last = -1; }
      else { yield* rt.advance(450 + m.dur); U.last = m.cm; }
      U.fresh = true;
      rt.recRead('US', U.last, line);
      rt.blocked(line, rt.now - t0, call);
      return;
    }
    if (U.pending && U.pending.m && t0 >= U.pending.at) { U.last = U.pending.m.cm; U.pending = null; U.fresh = true; rt.recRead('US', U.last, line); }
    if (t0 - U.trig >= 60000) {
      if (U.pending) { U.last = -1; U.fresh = true; rt.recRead('US', -1, line); }   // the last ping never came back
      yield* rt.advance(12);
      U.trig = rt.now;
      const m = this.usMeasure();
      U.pending = { m, at: m ? rt.now + 450 + m.dur : Infinity };
    } else yield* rt.advance(2);
  }
  // v1.3.0: the sensor measures continuously, about every 33 ms, and the call returns the latest finished
  // measurement. It asks the sensor whether a new one is ready at most every 5 ms. The first call, and the
  // first after a pause of more than 200 ms, waits for a fresh measurement. A sensor that does not start or
  // stops answering reads -1 and is started again once per second.
  lidarValue() {
    const rt = this.rt, L = rt.inputs.lidar;
    if (L.noTarget || L.mm > 1000) return 8190;  // past about 1000 mm nothing reflects back: 8190, like no echo
    return Math.max(0, Math.round(L.mm + (L.noise ? (rt.rand() * 2 - 1) * (1 + 0.02 * L.mm) : 0)));   // noise: ±(1 mm + 2%)
  }
  *readLIDAR(line) {
    const rt = this.rt, D = this.lidar;
    if (rt.phase === 'loop' && D.loop === rt.loopCount && rt.now - D.lastCall <= 200000) rt.note('sameread', line, 'readLIDAR() is called more than once in the same pass of loop(). With library v1.3.0 it returns the latest finished measurement without waiting, and a new one arrives about every 33 ms, so reads this close together return the same value. To average, take one reading each time robot.lidarReady() returns true.');
    D.loop = rt.loopCount;
    yield* this.lidarService(line, 'readLIDAR()');
    return D.last;
  }
  // true once for each finished measurement, a failed one (-1) included. Keeps the sensor going by itself.
  // While the sensor is not answering, each 33 ms without a measurement counts as one more miss.
  *lidarCheck(line) {
    this.readyTwice(this.lidar, 'lidarReady()', line);
    yield* this.lidarService(line, 'lidarReady()');
    return this.takeFresh(this.lidar, line);
  }
  // one step of the sensor, shared by readLIDAR() and lidarReady()
  *lidarService(line, call) {
    const rt = this.rt, D = this.lidar; rt.noteInputUse('LIDAR', line);
    const t0 = rt.now;
    const L = rt.inputs.lidar;
    let polling = D.ever && (t0 - D.lastCall) <= 200000;
    D.lastCall = t0; D.ever = true;
    const lost = () => { D.last = -1; this.lidarReady = false; D.initAt = rt.now; D.fresh = true; D.missAt = rt.now; rt.recRead('LIDAR', -1, line); };
    const store = () => { D.last = this.lidarValue(); D.fresh = true; D.missAt = rt.now; rt.recRead('LIDAR', D.last, line); };
    if (!this.lidarReady && (!this.lidarInit || t0 - D.initAt >= 1000000)) {
      this.lidarInit = true; D.last = -1;
      if (L.unplugged) { yield* rt.advance(2000); this.lidarReady = false; rt.recRead('LIDAR', -1, line); }
      else { yield* rt.advance(40000); this.lidarReady = true; D.next = rt.now + 33000; polling = false; }
      D.initAt = rt.now;
    }
    if (this.lidarReady) {
      if (!polling) {
        if (L.unplugged) { yield* rt.advance(50000); lost(); }
        else {
          let t = D.next; while (t <= rt.now) t += 33000;   // a measurement left waiting in the sensor is dropped
          yield* rt.advance(t - rt.now + 300);
          store(); D.next = t + 33000; D.poll = rt.now;
        }
      } else if (t0 - D.poll >= 5000) {
        D.poll = t0;
        yield* rt.advance(120);
        if (L.unplugged) lost();
        else if (rt.now >= D.next) { yield* rt.advance(300); store(); while (D.next <= rt.now) D.next += 33000; }
      } else yield* rt.advance(2);
    } else {
      if (!polling || t0 - D.missAt >= 33000) { D.fresh = true; D.missAt = t0; }
      yield* rt.advance(2);
    }
    if (rt.now - t0 >= 1000) rt.blocked(line, rt.now - t0, call);
  }
  doEncoder() {
    const rt = this.rt;
    const a = rt.digitalRead(2);
    if (a !== this.aLast) { if (rt.digitalRead(3) !== a) { this.encCount++; this.encDir = 1; } else { this.encCount--; this.encDir = -1; } }
    const b = rt.digitalRead(3);
    if (b !== this.bLast) { if (rt.digitalRead(2) === b) { this.encCount++; this.encDir = 1; } else { this.encCount--; this.encDir = -1; } }
    this.aLast = a; this.bLast = b;
  }
  encoderCount() { return this.encCount | 0; }
  encoderDir() { return this.encDir; }
}

// ------------------------------------------------------------------ simulator
class Sim {
  constructor(compiled, opts = {}) {
    this.compiled = compiled;
    this.opts = opts;
    this.now = 0;
    this.seq = 0; this.queue = [];
    this.ln = 0; this.fnStack = [];
    this.cov = new Uint8Array(4096);
    this.rand = mulberry32(opts.seed || 2110);
    this.config = { compMode: false, debounceMs: 0 };
    this.notes = new Map();
    this.inputUse = {};
    this.lastWrite = {};
    // pins
    this.pinLevel = new Uint8Array(64).fill(1);   // input levels (pull-ups idle HIGH)
    this.outLevel = new Uint8Array(64);
    this.pwm = new Uint16Array(64);
    this.isOutput = new Uint8Array(64);
    this.pinModes = {};
    this.analogBits = 10;
    this.inputs = {
      pot: opts.pot ?? 512,
      us: { cm: 100, noTarget: false, unplugged: false, noise: false, ...(opts.us || {}) },
      lidar: { mm: 500, noTarget: false, unplugged: false, noise: false, ...(opts.lidar || {}) },
      enc: 0,
    };
    this.buttons = new Array(10).fill(false);
    this.switchBounce = !!opts.switchBounce; this.bounceEv = new Array(10).fill(null);
    this.isr = {}; this.intEnabled = true; this.pendingISR = []; this.inISR = false;
    this.timersUsed = 0; this.periodic = {};
    this.wireAddr = 0;
    // records
    this.tl = { sig: {}, cmd: {}, inp: {}, state: {}, gate: [], serial: [], loops: [], matches: [], reads: {}, vars: {}, varsCapped: {} };
    this.watchVars = new Set(opts.watchVars || []);
    this.serialBuf = ''; this.serialCount = 0;
    this.blockByLine = {};
    this.loopCount = 0;
    this.stateVarNames = new Set(compiled.info.stateVars.map(s => s.name));
    this.stateNow = {};
    this.triggers = [];
    this.encPhase = 0; this.encEvent = null; this.encPos = 0; this.encRecAt = -1;
    this.done = false; this.error = null; this.phase = 'boot'; this.cause = null;
    this.lastT = new Float64Array(4096);   // sim time each line last ran (for the Live-mode active-line highlight)
    this.L = n => { this.ln = n; this.cov[n] = 1; this.lastT[n] = this.now; };
    this.lib = null;
    this.serial = this.makeSerial();
    this.prog = compiled.factory(this);
    this.gen = this.main();
    for (const [k, v] of Object.entries(opts.buttons || {})) this.buttons[k] = v, this.pinLevel[BUTTON_PINS[k]] = v ? 0 : 1;
  }
  // ---------- scheduler
  schedule(t, fn) {
    const ev = { t, seq: this.seq++, fn };
    const q = this.queue;
    let lo = 0, hi = q.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (q[mid].t < t || (q[mid].t === t && q[mid].seq < ev.seq)) lo = mid + 1; else hi = mid; }
    q.splice(lo, 0, ev);
    return ev;
  }
  cancel(ev) { if (!ev) return; ev.dead = true; }
  processUntil(target) {
    const q = this.queue;
    while (q.length && q[0].t <= target) {
      const ev = q.shift();
      if (ev.dead) continue;
      if (ev.t > this.now) this.now = ev.t;
      ev.fn();
    }
  }
  *advance(dt) {
    if (!(dt > 0)) return;
    const target = this.now + dt;
    if (this.inISR) { this.now = target; return; }
    while (this.now < target) {
      const step = Math.min(target, this.now + 5000);
      this.processUntil(step);
      this.now = step;
      yield;
    }
  }
  *spin() { yield* this.advance(SPIN_US); }
  startPeriodic(id, periodUs, fn) {
    this.stopPeriodic(id);
    const st = { period: periodUs, fn, ev: null };
    const tick = () => { st.ev = this.schedule(st.ev.t + st.period, tick); fn(); };
    st.ev = this.schedule(this.now + periodUs, tick);
    this.periodic[id] = st;
  }
  stopPeriodic(id) { const st = this.periodic[id]; if (st) { this.cancel(st.ev); delete this.periodic[id]; } }
  allocTimer(who, line) { if (this.timersUsed >= 4) return false; this.timersUsed++; return true; }
  freeTimer() { this.timersUsed = Math.max(0, this.timersUsed - 1); }

  // ---------- program driver
  *main() {
    this.lib = new Me2110(this);
    this.phase = 'init';
    yield* this.prog.init();
    const g0 = this.prog.globals();
    for (const n of this.stateVarNames) { this.stateNow[n] = g0[n]; const sv = this.compiled.info.globals[n]; this.ln = sv ? sv.line : 0; this.rec(this.tl.state, n, g0[n]); }
    for (const n of this.watchVars) { if (!(n in g0)) continue; const sv = this.compiled.info.globals[n]; this.ln = sv ? sv.line : 0; this.rec(this.tl.vars, n, g0[n]); }
    yield* this.advance(BOOT_US - this.now);
    this.phase = 'setup';
    yield* this.prog.setup();
    this.phase = 'loop';
    for (;;) {
      const t0 = this.now;
      yield* this.prog.loop();
      const el = this.now - t0;
      if (el < LOOP_MIN_US) yield* this.advance(LOOP_MIN_US - el);
      this.loopCount++;
      this.recLoop(t0, this.now);
    }
  }
  runUntil(tUs) {
    if (this.done) return;
    try {
      // process any events scheduled before the program next yields
      while (!this.done && this.now < tUs) {
        const r = this.gen.next();
        if (r.done) { this.done = true; break; }
      }
    } catch (e) {
      this.done = true;
      this.error = e instanceof SimError ? e : new SimError(e.message || String(e), this.ln);
      if (!(e instanceof SimError)) this.error.internal = e;
    }
  }
  // ---------- call stack and lines
  enter(name) { this.fnStack.push(name); }
  leave() { this.fnStack.pop(); }
  get fn() { return this.fnStack[this.fnStack.length - 1] || ''; }
  note(kind, line, msg, extra) {
    const key = kind + ':' + line;
    const n = this.notes.get(key);
    if (n) { n.count++; return; }
    this.notes.set(key, { kind, line, msg, t: this.now, count: 1, ...(extra || {}) });
  }
  noteInputUse(id, line) { const u = this.inputUse[id] || (this.inputUse[id] = { first: this.now, lines: new Set(), phases: new Set() }); if (line) u.lines.add(line); u.phases.add(this.phase); }
  blocked(line, dt, what) {
    const b = this.blockByLine[line] || (this.blockByLine[line] = { total: 0, count: 0, max: 0, what });
    b.total += dt; b.count++; if (dt > b.max) b.max = dt;
    this.curLoopBlock = (this.curLoopBlock || 0) + dt;
  }

  // ---------- recording
  rec(store, id, v, extra) {
    const s = store[id] || (store[id] = []);
    const last = s[s.length - 1];
    if (last && last[1] === v) return false;
    if (last && last[0] === this.now) { s.pop(); const prev = s[s.length - 1]; if (prev && prev[1] === v) return true; }
    if (this.cause) s.push([this.now, v, 0, this.cause, extra]);
    else s.push([this.now, v, this.ln, this.inISR ? this.fn + ' (interrupt)' : this.fn, extra]);
    return true;
  }
  recOut(sig) {
    let v;
    if (sig === 'M1' || sig === 'M2') {
      const [EN, A, B] = sig === 'M1' ? [33, 32, 28] : [29, 31, 30];
      const p = this.pwm[EN];
      v = p === 0 ? 0 : (this.outLevel[A] && !this.outLevel[B] ? p : (!this.outLevel[A] && this.outLevel[B] ? -p : 0));
    } else if (sig[0] === 'D') v = this.outLevel[[0, 7, 6, 5, 4][+sig[1]]];
    else v = this.outLevel[+sig.slice(3)];
    if (this.rec(this.tl.sig, sig, v)) this.fireTriggers(sig, v);
  }
  // every value a sensor read returned to the sketch (what the code actually saw)
  recRead(id, v, line) { const r = this.tl.reads[id] || (this.tl.reads[id] = []); if (r.length < 60000) r.push([this.now, v, line, this.fn]); }
  recCmd(id, v) { this.rec(this.tl.cmd, id, v); }
  recGate(open) { const g = this.tl.gate; if (!g.length || g[g.length - 1][1] !== open) g.push([this.now, open]); }
  recInput(id, v, src) { this.rec(this.tl.inp, id, v, src); }
  st(name, v, line) {
    this.stateNow[name] = v;
    if (this.stateVarNames.has(name)) this.rec(this.tl.state, name, v);
    else if (this.watchVars.has(name)) {
      const h = this.tl.vars[name];
      if (!h || h.length < 60000) this.rec(this.tl.vars, name, v);
      else this.tl.varsCapped[name] = true;
    }
  }
  // start recording a global variable (Live mode can add one mid-run)
  watch(name, on) {
    if (on) { this.watchVars.add(name); const g = this.prog.globals(); this.rec(this.tl.vars, name, name in this.stateNow ? this.stateNow[name] : g[name]); }
    else this.watchVars.delete(name);
  }
  recLoop(t0, t1) {
    const bucket = Math.floor(t0 / 100000);
    const L = this.tl.loops;
    let b = L[L.length - 1];
    if (!b || b.b !== bucket) { b = { b: bucket, n: 0, max: 0 }; L.push(b); }
    b.n++; const d = t1 - t0; if (d > b.max) b.max = d;
    this.curLoopBlock = 0;
  }

  // ---------- pins
  pinOut(p, v, fromLib) {
    this.isOutput[p] = 1;
    if (this.outLevel[p] === v) return;
    this.outLevel[p] = v;
    const sig = PIN_SIGNAL[p]; if (sig) this.recOut(sig);
  }
  pwmOut(p, v, fromLib) {
    this.isOutput[p] = 1;
    if (this.pwm[p] === v) return;
    this.pwm[p] = v; this.outLevel[p] = v > 0 ? 1 : 0;
    const sig = PIN_SIGNAL[p]; if (sig) this.recOut(sig);
  }
  pinMode(p, m, line) {
    this.pinModes[p] = m;
    if (m === 1) this.isOutput[p] = 1;
    if (LIB_OUTPUT_PINS.has(p) && m !== 1) this.note('libpinmode', line, `pinMode(${p}, ...) changes a pin the me2110 library uses as an output.`);
  }
  digitalWrite(p, v, line) {
    p = p | 0;
    if (LIB_OUTPUT_PINS.has(p)) this.note('rawwrite', line, `digitalWrite(${p}, ...) drives a board output directly, bypassing the me2110 library and competition mode.`);
    this.pinOut(p, v ? 1 : 0, false);
  }
  analogWrite(p, v, line) {
    p = p | 0;
    if (LIB_OUTPUT_PINS.has(p)) this.note('rawwrite', line, `analogWrite(${p}, ...) drives a board output directly, bypassing the me2110 library and competition mode.`);
    this.pwmOut(p, Math.max(0, Math.min(255, v | 0)), false);
  }
  digitalRead(p) {
    p = p | 0;
    if (p in PIN_TO_BUTTON || p === 35) return this.pinLevel[p];
    if (this.isOutput[p]) return this.outLevel[p];
    return this.pinModes[p] === 2 ? 1 : 0;
  }
  analogReadResolution(b) { this.analogBits = Math.max(1, Math.min(16, b | 0)); }
  analogRead(p) {
    p = p | 0;
    const max = (1 << this.analogBits) - 1;
    if (p === 16 || p === 2) return Math.round(this.inputs.pot / 1023 * max);
    if (p === 14 || p === 15 || p === 0 || p === 1) return this.pinLevel[p === 0 ? 14 : p === 1 ? 15 : p] ? max : 0;
    return 0;
  }
  millis() { return Math.floor(this.now / 1000) >>> 0; }
  micros() { return Math.floor(this.now) >>> 0; }
  *delay(ms, line) {
    const t0 = this.now;
    if (this.inISR) this.note('isrdelay', line, 'delay() inside an interrupt handler freezes the whole program; on the Teensy, millis() also stops advancing inside interrupts.');
    yield* this.advance((ms >>> 0) * 1000);
    this.blocked(line, this.now - t0, 'delay()');
  }
  *delayUs(us, line) {
    const t0 = this.now;
    yield* this.advance(Math.max(0, us));
    if (us >= 1000) this.blocked(line, this.now - t0, 'delayMicroseconds()');
  }
  *pulseIn(pin, level, timeout, line) {
    const t0 = this.now;
    if ((pin | 0) === 35) {
      const u = this.inputs.us;
      if (u.unplugged || u.noTarget || u.cm > 450) { yield* this.advance(timeout); this.blocked(line, this.now - t0, 'pulseIn()'); return 0; }
      const dur = Math.floor(u.cm * 2 / 0.0343);
      yield* this.advance(dur); this.blocked(line, this.now - t0, 'pulseIn()'); return dur;
    }
    yield* this.advance(timeout); this.blocked(line, this.now - t0, 'pulseIn()');
    return 0;
  }
  wireBegin(a) { this.wireAddr = a | 0; }
  *wireEnd() { yield* this.advance(100); return this.wireAddr === 0x29 && !this.inputs.lidar.unplugged ? 0 : 2; }

  // ---------- interrupts and timers
  attachInterrupt(pin, fn, mode, name, line) { this.isr[pin | 0] = { fn, mode, name, line }; }
  detachInterrupt(pin) { delete this.isr[pin | 0]; }
  noInterrupts() { this.intEnabled = false; }
  interrupts() {
    this.intEnabled = true;
    const pend = this.pendingISR; this.pendingISR = [];
    for (const p of pend) this.runISR(p.fn, p.name);
  }
  runISR(fn, name) {
    if (!this.intEnabled) { if (!this.pendingISR.some(p => p.fn === fn)) this.pendingISR.push({ fn, name }); return; }
    const saveLn = this.ln, saveIn = this.inISR, depth = this.fnStack.length;
    this.inISR = true;
    const g = fn();
    let guard = 0;
    while (!g.next().done) { if (++guard > 200000) throw new SimError(`Interrupt handler '${name}' never finished`, this.ln); }
    this.fnStack.length = depth;
    this.inISR = saveIn; this.ln = saveLn;
  }
  newTimer(name) {
    const sim = this;
    return {
      name, active: false, id: 'timer:' + name,
      begin(fn, periodUs, fnName, line) {
        if (!this.active) { if (!sim.allocTimer(name, line)) { sim.note('notimer', line, `${name}.begin() failed: all four IntervalTimers are in use${sim.config.compMode ? ' (competition mode uses one)' : ''}. It returns false and the function never runs.`); return 0; } }
        let p = Number(periodUs);
        if (!(p > 0)) return 0;
        if (p < 50) { sim.note('fasttimer', line, `${name} period of ${p} µs is faster than the simulator models; it runs every 50 µs here.`); p = 50; }
        this.active = true; this.fn = fn; this.fnName = fnName;
        sim.startPeriodic(this.id, p, () => sim.runISR(fn, fnName));
        return 1;
      },
      update(periodUs) { if (this.active) { const st = sim.periodic[this.id]; if (st) st.period = Math.max(50, Number(periodUs)); } },
      end() { if (this.active) { sim.stopPeriodic(this.id); sim.freeTimer(); this.active = false; } },
    };
  }
  newElapsed(isMicros, init) { const unit = isMicros ? 1 : 1000; return { unit, start: this.now - Number(init) * unit }; }
  elapsed(o) { return Math.floor((this.now - o.start) / o.unit) >>> 0; }
  setElapsed(o, v) { o.start = this.now - Number(v) * o.unit; return v; }

  // ---------- inputs (physical)
  // With switchBounce on, every contact bounces when it changes: the track for 20 ms, switches 2..9 for 3 to 8 ms.
  // Bounce edges are at least 1 ms apart so a 1 kHz loop() sees each one, as a real Teensy would.
  setButton(n, pressed, src) {
    pressed = !!pressed;
    if (this.switchBounce && n >= 1 && src !== 'bounce' && src !== 'init') {
      if (this.bounceEv[n]) { this.cancel(this.bounceEv[n]); this.bounceEv[n] = null; }
      if (this.buttons[n] !== pressed) {
        const end = this.now + (n === 1 ? 20000 : 3000 + this.rand() * 5000);
        this.rawSetButton(n, pressed, src);
        const step = () => {
          if (this.now >= end) { this.bounceEv[n] = null; this.rawSetButton(n, pressed, src); return; }
          this.rawSetButton(n, !this.buttons[n], 'bounce');
          this.bounceEv[n] = this.schedule(this.now + 1000 + this.rand() * 1500, step);
        };
        this.bounceEv[n] = this.schedule(this.now + 1000 + this.rand() * 1500, step);
        return;
      }
    }
    this.rawSetButton(n, pressed, src);
  }
  rawSetButton(n, pressed, src) {
    const p = BUTTON_PINS[n];
    this.buttons[n] = !!pressed;
    this.setPinLevel(p, pressed ? 0 : 1);
    this.recInput(n === 1 ? 'TRACK' : 'B' + n, pressed ? 1 : 0, src);
  }
  setPinLevel(p, lvl) {
    if (this.pinLevel[p] === lvl) return;
    this.pinLevel[p] = lvl;
    const h = this.isr[p];
    if (h) {
      const fire = h.mode === 4 || (h.mode === 3 && lvl === 1) || (h.mode === 2 && lvl === 0) || (h.mode === 0 && lvl === 0) || (h.mode === 1 && lvl === 1);
      if (fire) this.runISR(h.fn, h.name);
    }
  }
  setTrack(active, src) { this.setButton(1, active, src); }
  setAnalog(id, v, src) {
    if (id === 'POT') this.inputs.pot = Math.max(0, Math.min(1023, Math.round(v)));
    else if (id === 'US') this.inputs.us.cm = Math.max(0, v);
    else if (id === 'LIDAR') this.inputs.lidar.mm = Math.max(0, v);
    else if (id === 'ENC') this.setEncoderRate(v);
    this.recInput(id, Math.round(v * 10) / 10, src);
  }
  setFlag(id, flag, val, src) {
    const o = id === 'US' ? this.inputs.us : this.inputs.lidar;
    o[flag] = !!val;
    this.recInput(id + ':' + flag, val ? 1 : 0, src);
  }
  // the shaft position in counts (one count per quadrature edge, as encoderCount() counts),
  // recorded at most every 20 ms so a fast spin does not flood the timeline
  recEncPos(force) {
    if (!force && this.now - this.encRecAt < 20000) return;
    this.encRecAt = this.now; this.recInput('ENCN', this.encPos, 'enc');
  }
  setEncoderRate(r) {
    r = Math.max(-5000, Math.min(5000, Number(r) || 0));
    this.inputs.enc = r;
    if (this.encEvent) { this.cancel(this.encEvent); this.encEvent = null; }
    this.recEncPos(true);
    if (!r) return;
    const step = () => {
      // quadrature: forward A up, B up, A down, B down
      const fwd = this.inputs.enc > 0;
      this.encPhase = (this.encPhase + (fwd ? 1 : 3)) & 3;
      this.encPos += fwd ? 1 : -1; this.recEncPos(false);
      const seq = [[0, 0], [1, 0], [1, 1], [0, 1]];
      const [a, b] = seq[this.encPhase];
      const curA = this.pinLevel[2], curB = this.pinLevel[3];
      if (a !== curA) this.setPinLevel(2, a); else if (b !== curB) this.setPinLevel(3, b);
      this.encEvent = this.schedule(this.now + 1e6 / Math.abs(this.inputs.enc), step);
    };
    // sync phase with current pin levels
    const a = this.pinLevel[2], b = this.pinLevel[3];
    this.encPhase = [[0, 0], [1, 0], [1, 1], [0, 1]].findIndex(([x, y]) => x === a && y === b);
    this.encEvent = this.schedule(this.now + 1e6 / Math.abs(r), step);
  }

  // ---------- input script
  // rows: {ref:'power'|'match'|'trigger', t(s), input, action, value, dur(ms), trigger:{sig, cond}, delay(ms)}
  loadScript(rows, matches) {
    this.triggers = rows.filter(r => r.ref === 'trigger');
    for (const r of rows) {
      if (r.ref === 'power') this.schedule(r.t * S, () => this.applyAction(r, 'script'));
      else if (r.ref === 'match') for (const m of matches) {
        const t = m.start + r.t * S;
        if (r.t <= 40) this.schedule(t, () => this.applyAction(r, 'script'));
      }
    }
  }
  fireTriggers(sig, v) {
    if (!this.triggers.length) return;
    for (const r of this.triggers) {
      if (r.trigger.sig !== sig) continue;
      const c = r.trigger.cond;
      const ok = c === 'on' ? v !== 0 : c === 'off' ? v === 0 : c === 'fwd' ? v > 0 : c === 'rev' ? v < 0 : c === 'stop' ? v === 0 : false;
      if (!ok) continue;
      this.schedule(this.now + (r.delay || 0) * MS, () => this.applyAction(r, 'trigger'));
    }
  }
  applyAction(r, src) {
    const id = r.input;
    const isBtn = /^B[2-9]$/.test(id) || id === 'TRACK';
    const n = id === 'TRACK' ? 1 : +id.slice(1);
    const set = v => (id === 'TRACK' ? this.setTrack(v, src) : this.setButton(n, v, src));
    switch (r.action) {
      case 'on': if (isBtn) set(true); break;
      case 'off': if (isBtn) set(false); break;
      case 'pulse': if (isBtn) { set(true); this.schedule(this.now + (r.dur || 50) * MS, () => set(false)); } break;
      case 'chatter': if (isBtn) {
        const end = this.now + (r.dur || 20) * MS, final = r.value !== 0;
        if (this.bounceEv[n]) { this.cancel(this.bounceEv[n]); this.bounceEv[n] = null; }
        const tog = () => {
          if (this.now >= end) { this.rawSetButton(n, final, src); return; }
          this.rawSetButton(n, !this.buttons[n], this.buttons[n] === final ? 'bounce' : src);
          this.schedule(this.now + (1000 + this.rand() * 1500), tog);
        };
        tog();
      } break;
      case 'set': this.setAnalog(id, r.value, src); break;
      case 'ramp': {
        const from = id === 'POT' ? this.inputs.pot : id === 'US' ? this.inputs.us.cm : id === 'LIDAR' ? this.inputs.lidar.mm : this.inputs.enc;
        const durUs = (r.dur || 1000) * MS, t0 = this.now, to = r.value;
        const stepFn = () => {
          const f = Math.min(1, (this.now - t0) / durUs);
          this.setAnalog(id, from + (to - from) * f, src);
          if (f < 1) this.schedule(this.now + 10 * MS, stepFn);
        };
        stepFn();
      } break;
      case 'notarget': this.setFlag(id, 'noTarget', true, src); break;
      case 'target': this.setFlag(id, 'noTarget', false, src); break;
      case 'unplug': this.setFlag(id, 'unplugged', true, src); break;
      case 'plug': this.setFlag(id, 'unplugged', false, src); break;
    }
  }
  // matches: [{start, end}] in µs. opts.trackChatterMs adds contact bounce on each close.
  scheduleMatches(matches, chatterMs) {
    this.tl.matches = matches.map(m => ({ ...m }));
    for (const m of matches) {
      this.schedule(m.start, () => {
        if (chatterMs) this.applyAction({ input: 'TRACK', action: 'chatter', dur: chatterMs, value: 1 }, 'match');
        else this.setTrack(true, 'match');
      });
      this.schedule(m.end, () => this.setTrack(false, 'match'));
    }
  }

  // ---------- serial and strings
  makeSerial() {
    const sim = this;
    const fmtVal = (v, tag, f) => {
      if (tag === 'f') return Number(v).toFixed(f === undefined ? 2 : f);
      if (tag === 'c') return String.fromCharCode(v & 255);
      if (tag === 's') return String(v);
      if (f !== undefined && f !== 10) { let n = Number(v); if (n < 0) n = n >>> 0; return n.toString(f).toUpperCase(); }
      return String(v);
    };
    return {
      print(ln, v, tag, f, line) {
        sim.serialBuf += fmtVal(v, tag, f);
        if (ln) sim.flushSerial(line);
        return 1;
      },
      write(v, line) { if (typeof v === 'string') sim.serialBuf += v; else if (v === 10) sim.flushSerial(line); else sim.serialBuf += String.fromCharCode(v & 255); return 1; },
      printf(fmt, ...args) {
        let i = 0;
        const s = fmt.replace(/%([-+ 0#]*)(\d*)(?:\.(\d+))?(l{0,2}|h{0,2})([diufFxXscep%])/g, (m, flags, w, prec, len, c) => {
          if (c === '%') return '%';
          const a = args[i++];
          let r;
          if (c === 'd' || c === 'i') r = String(Math.trunc(a));
          else if (c === 'u') r = String(Math.trunc(a) >>> 0);
          else if (c === 'f' || c === 'F') r = Number(a).toFixed(prec === undefined ? 6 : +prec);
          else if (c === 'e') r = Number(a).toExponential(prec === undefined ? 6 : +prec);
          else if (c === 'x') r = (Math.trunc(a) >>> 0).toString(16);
          else if (c === 'X') r = (Math.trunc(a) >>> 0).toString(16).toUpperCase();
          else if (c === 'c') r = String.fromCharCode(a);
          else if (c === 's') r = String(a);
          else r = m;
          if (w) r = flags.includes('-') ? r.padEnd(+w) : r.padStart(+w, flags.includes('0') ? '0' : ' ');
          return r;
        });
        const parts = s.split('\n');
        for (let k = 0; k < parts.length; k++) { sim.serialBuf += parts[k]; if (k < parts.length - 1) sim.flushSerial(sim.ln); }
        return s.length;
      },
    };
  }
  flushSerial(line) {
    this.serialCount++;
    const S_ = this.tl.serial;
    if (S_.length < 20000) S_.push([this.now, this.serialBuf, line || this.ln]);
    this.serialBuf = '';
  }
  toStr(v, tag, f) {
    if (tag === 'f') return Number(v).toFixed(f === undefined ? 2 : f);
    if (tag === 'c') return String.fromCharCode(v & 255);
    if (tag === 's') return String(v);
    if (f !== undefined && f !== 10 && tag === 'i') return (Number(v) < 0 ? Number(v) >>> 0 : Number(v)).toString(f).toUpperCase();
    return String(v);
  }
  str(v, tag) { return this.toStr(v, tag); }
  strAt(s, i) { return i >= 0 && i < s.length ? s.charCodeAt(i) : 0; }
  toInt(s) { const n = parseInt(String(s).trim(), 10); return Number.isNaN(n) ? 0 : n | 0; }
  toFloat(s) { const n = parseFloat(String(s).trim()); return Number.isNaN(n) ? 0 : n; }

  // ---------- math helpers
  div(a, b, line) {
    if (b === 0) { this.note('divzero', line, 'Integer division by zero. The Teensy returns 0 and keeps running, which usually hides the bug.'); return 0; }
    return Math.trunc(a / b);
  }
  mod(a, b, line) {
    if (b === 0) { this.note('divzero', line, 'Integer remainder (%) by zero. The Teensy returns 0 and keeps running.'); return 0; }
    return a % b;
  }
  ix(arr, i, line, name) {
    if (!(i >= 0 && i < arr.length)) throw new SimError(`Array index ${i} is out of range for ${name}[${arr.length}] (valid: 0 to ${arr.length - 1}). On the Teensy this silently overwrites other variables.`, line);
    return i;
  }
  constrain(x, a, b) { return x < a ? a : x > b ? b : x; }
  map(x, inMin, inMax, outMin, outMax, isFloat, line) {
    if (isFloat) return (x - inMin) * (outMax - outMin) / (inMax - inMin) + outMin;
    x |= 0; inMin |= 0; inMax |= 0; outMin |= 0; outMax |= 0;
    // Teensyduino integer map() (rounding variant)
    if ((inMax - inMin) > (outMax - outMin)) {
      const d = inMax - inMin + 1; if (d === 0) return this.div(0, 0, line);
      return (Math.trunc(Math.imul(x - inMin, outMax - outMin + 1) / d) + outMin) | 0;
    }
    const d = inMax - inMin; if (d === 0) return this.div(0, 0, line);
    return (Math.trunc(Math.imul(x - inMin, outMax - outMin) / d) + outMin) | 0;
  }
  round(x) { return x < 0 ? -Math.round(-x) : Math.round(x); }
  random(a, b) { if (b === undefined) { b = a; a = 0; } if (b <= a) return a | 0; return (a + Math.floor(this.rand() * (b - a))) | 0; }
  randomSeed(s) { this.rand = mulberry32((s | 0) || 1); }
}

const api = { Sim, SimError, Me2110, BUTTON_PINS, S, MS, BOOT_US, LOOP_MIN_US };
if (typeof module !== 'undefined') module.exports = api;
if (typeof window !== 'undefined') window.SandboxRuntime = api;
