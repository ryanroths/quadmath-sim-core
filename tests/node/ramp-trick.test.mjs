// Ramps, R6 (owner, 2026-12-01 and 2026-12-03): the slide disarm, flown as a
// test. What the ramps are for: fly onto a slide, disarm on it, slide down
// dead, re-arm before the end while moving and tilted, fly out.
//
// Both slides of the Playground fixture (the open slide, 34 to 15 degrees down
// -y; the tube, from its open trough at the 4.6 m deck through the roofed bore
// to the open tray, down -x), both quads on their owner's diffs (ARM on AUX1,
// acro: ANGLE's AUX2 low; small_angle 180, so Betaflight arms tilted), forward
// (nose down the slide) and backward (nose up it), at quadmath's crash x4 and
// the page's slide friction (0.1, the value the owner flew). Scripted on sim
// time, the radio's frame every 4 ms:
//   1. armed, a hover at 0.3 m away from the slides until air mode latches
//      (as a pilot arrives), then a powered entry: the quad put 1 mm over the
//      slide's top bed, parallel to it, 1.5 m/s down it and 0.2 m/s into it,
//      the throttle cut;
//   2. 100 ms after its first touch of the slide, the ARM switch off;
//   3. dead down the slide, motors stopped, for at least 1 s;
//   4. the ARM switch on, the throttle low, before the slide ends: 1.4 m
//      before the open slide's end (on its 15 degree run-out), and in the
//      tube's tray 1.5 m before its end (past the bore's roof);
//   5. 50 ms after it arms, the throttle to 55 %, sticks centred (the quad
//      holds the slope's attitude and lifts off along its normal).
// Asserted for every run: no crash at any point; disarmed within 17 ms of the
// switch's frame (Betaflight disarms on the fourth frame in a row with the
// switch off, rc_controls.c:182-185: three frames of 4 ms after the first, and
// the 5 ms the arm takes too); at least 1 s dead, the motors' DShot command
// 0 from the tick after the disarm (the disarm's own tick still reports the
// last throttle command), never under 0.05 m/s from 0.3 s after the disarm to the re-arm; the
// re-arm made moving (over 0.5 m/s) and tilted (over 10 degrees), armed within
// 5 ms of the switch's frame (the frame and Betaflight's loop); off the slide under power
// within 0.3 s of the throttle; then 1 s with no contact of any kind, still
// armed at the end (Betaflight's runaway-takeoff prevention, on in both diffs,
// did not cut it), and higher than where it left the slide.
//
//   node tests/node/ramp-trick.test.mjs
//
// This file is part of quadmath-sim-core, GPL-3.0-or-later. See LICENSE.
import { readFile } from 'node:fs/promises';
import { SimCore } from '../../src/js/sim-core.js';

const root = new URL('../../', import.meta.url);
const wasm = await WebAssembly.compile(await readFile(new URL('dist/sim-core.wasm', root)));
const fx = JSON.parse(await readFile(new URL('tests/fixtures/maps/playground.json', root), 'utf8'));
const D = Math.PI / 180;

const SLIDE_MU = 0.1;                 // the page's slide friction (one constant, both slides), as flown
const AUX1 = 4;                       // ARM; AUX2 (5) low: acro
const FRAME_US = 4000;                // the radio's frame
const ENTRY_V = 1.5, ENTRY_IN = 0.2;  // m/s down the top bed, and into it
const DISARM_AFTER_MS = 100;          // from the first touch of the slide
const DEAD_MIN_MS = 1000;
const THROTTLE_AFTER_MS = 50;         // from the re-arm
const THROTTLE_OUT = 1550;            // 55 %
const SWITCH_MS = 5;                  // a radio frame (4 ms) and a Betaflight loop
const DISARM_MS = SWITCH_MS + 3 * 4;  // and three more frames with the switch off
const LEAVE_MS = 300, CLEAR_MS = 1000, STALL = 0.05;
const MOVING = 0.5, TILTED = 10;      // m/s, degrees at the re-arm

const boxes = fx.boxes.map((b) => ({ min: b.um.slice(0, 3).map((x) => x / 1e6), max: b.um.slice(3, 6).map((x) => x / 1e6), id: b.id }));
const ramps = fx.ramps.map((r) => ({ ...r.module, id: r.id, ...(/^(SLIDE|TUBE)\//.test(r.part) ? { friction: SLIDE_MU } : {}) }));
const world = { floorZ: 0, boxes, ramps };
const R = (p) => fx.ramps.find((r) => r.part === p).module;

const quads = [];
for (const [name, af, cfg] of [['Air65', 'airframes/air65.json', 'configs/air65-ryfly-2026-10-23.txt'], ['Fractal75', 'airframes/fractal75.json', 'configs/fractal75-ryfly-2026-11-03.txt']]) {
  const air = JSON.parse(await readFile(new URL(af, root), 'utf8'));
  air.values.crashScale.value *= 4;   // quadmath's crash x4
  const v = (k) => air.values[k].value;
  quads.push({ name, air, diff: await readFile(new URL(cfg, root), 'utf8'),
    low: v('hullBelow') + (v('packLength') > 0 && v('packWidth') > 0 ? Math.max(0, v('packDrop')) : 0) });
}

// ---- geometry
const topAt = (r, u) => r.topAtMin + (r.topAtMax - r.topAtMin) * (u - r.min[r.axis]) / (r.max[r.axis] - r.min[r.axis]);
const qMul = (a, b) => [
  a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
  a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
  a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
  a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
];
const rot = (q, v) => qMul(qMul(q, [0, ...v]), [q[0], -q[1], -q[2], -q[3]]).slice(1);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// On ramp r at u along its axis, cross across it: the surface point, the
// top's normal, the way down it, and the body's attitude with up along the
// normal and the nose down the slope (forward) or up it (backward).
function poseOn(r, u, cross, dir) {
  const t = Math.atan(Math.abs(r.topAtMax - r.topAtMin) / (r.max[r.axis] - r.min[r.axis]));
  const s = r.topAtMax >= r.topAtMin ? 1 : -1;
  const n = [0, 0, Math.cos(t)];
  n[r.axis] = -s * Math.sin(t);
  const down = [0, 0, -Math.sin(t)];
  down[r.axis] = -s * Math.cos(t);
  const p = [0, 0, topAt(r, u)];
  p[r.axis] = u;
  p[1 - r.axis] = cross;
  const tilt = r.axis === 0 ? [Math.cos(Math.atan2(n[0], n[2]) / 2), 0, Math.sin(Math.atan2(n[0], n[2]) / 2), 0]
    : [Math.cos(Math.atan2(-n[1], n[2]) / 2), Math.sin(Math.atan2(-n[1], n[2]) / 2), 0, 0];
  let best = null;
  for (let k = 0; k < 4; k++) {
    const yaw = k * 90 * D;
    const q = qMul(tilt, [Math.cos(yaw / 2), 0, 0, Math.sin(yaw / 2)]);
    const along = dot(rot(q, [1, 0, 0]), down) * (dir === 'forward' ? 1 : -1);
    if (!best || along > best.along) best = { q, along };
  }
  return { p, n, down, quat: best.q, deg: t / D };
}
const tiltDeg = (q) => Math.acos(Math.max(-1, Math.min(1, 1 - 2 * (q[1] ** 2 + q[2] ** 2)))) / D;

// A spot clear of every solid for the hover before the entry.
function clearSpot() {
  const near = (min, max, x, y, m) => x > min[0] - m && x < max[0] + m && y > min[1] - m && y < max[1] + m;
  for (const [x, y] of [[3, -6], [5, -8], [0, -8], [-5, -6], [12, -15], [-10, -15]]) {
    if (boxes.some((b) => b.min[2] < 2 && near(b.min, b.max, x, y, 1.2))) continue;
    if (ramps.some((r) => near([r.min[0], r.min[1]], [r.max[0], r.max[1]], x, y, 1.2))) continue;
    return [x, y];
  }
  throw new Error('no clear spot for the hover');
}
const SPOT = clearSpot();

// The two slides: the top bed and where the entry lands on it, where the
// re-arm comes, and where the slide ends, along the slide's own axis.
const SLIDES = {
  'the open slide': { axis: 1, top: R('SLIDE/bed1'), entryU: 1.15, cross: 9.0, rearmAt: -3.6, endAt: -5.0 },
  'the tube': { axis: 0, top: R('TUBE/floor1'), entryU: 7.6, cross: 2.5, rearmAt: -0.5, endAt: -2.0 },
};

let failures = 0;
const check = (ok, what) => {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`);
};

async function trick(q, slideName, dir, { trace = false } = {}) {
  const sl = SLIDES[slideName];
  const c = await SimCore.load(wasm, { trace });
  c.configure({ diff: q.diff, plant: q.air, world });
  const ch = [1500, 1500, 1500, 1000, 1000, 1000, 1000, 1000];
  let frame = false;
  const tick = () => {
    frame = c.simTimeUs % FRAME_US === 0;
    if (frame) c.input(ch, c.simTimeUs);
    c.step(1);
  };
  c.step(50);
  c.teleport({ pos: [SPOT[0], SPOT[1], q.low + 0.002] });
  for (let i = 0; i < 300; i++) tick();
  ch[AUX1] = 2000;
  for (let i = 0; i < 300; i++) tick();
  if (!c.fc.armed) return { error: `did not arm at the spot (flags ${c.fc.armingDisableFlags})` };
  // The hover (landing.test.mjs's altitude hold), until air mode latches.
  let ie = 0;
  for (let i = 0; i < 1500; i++) {
    const s = c.state, e = 0.3 - s.pos[2];
    ie += e * 0.001;
    ch[3] = Math.round(1000 + 1000 * Math.max(0, Math.min(1, 0.37 + 0.6 * e - 0.25 * s.vel[2] + 0.3 * ie)));
    tick();
  }
  const airmode = c.fc.airmode;
  // 1. The powered entry.
  ch[3] = 1000;
  const e = poseOn(sl.top, sl.entryU, sl.cross, dir);
  c.teleport({ pos: e.p.map((x, a) => x + e.n[a] * (q.low + 0.001)), quat: e.quat,
    vel: e.down.map((x, a) => ENTRY_V * x - ENTRY_IN * e.n[a]) });
  c.events();
  const along = (s) => s.pos[sl.axis];
  const r = { airmode, crashed: false, touchMs: null, disarmLag: null, deadMs: null, deadMotor: 0, minDead: Infinity,
    rearm: null, armLag: null, leftMs: null, touchAfter: null, cutInFlight: null, armedEnd: null, climb: null, reached: null };
  let k = 0, touchK = null, disarmK = null, disarmedK = null, rearmK = null, armedK = null, throttleK = null, leftK = null, leftZ = null, streak = 0;
  while (k < 14000) {
    // The pilot, at the radio's frame.
    if (c.simTimeUs % FRAME_US === 0) {
      if (touchK !== null && disarmK === null && k - touchK >= DISARM_AFTER_MS) { ch[AUX1] = 1000; disarmK = k; }
      if (disarmedK !== null && rearmK === null && k - disarmedK >= DEAD_MIN_MS && along(c.state) <= sl.rearmAt) {
        ch[AUX1] = 2000;
        ch[3] = 1000;
        rearmK = k;
        r.rearm = { speed: Math.hypot(...c.state.vel), tilt: tiltDeg(c.state.quat), at: along(c.state) };
      }
      if (armedK !== null && throttleK === null && k - armedK >= THROTTLE_AFTER_MS) { ch[3] = THROTTLE_OUT; throttleK = k; }
    }
    tick();
    k++;
    const s = c.state;
    for (const ev of c.events()) if (ev.kind === 'contact' && ev.crashed) r.crashed = true;
    if (touchK === null && (s.contactFlags & 4)) { touchK = k; r.touchMs = k; }
    if (disarmK !== null && disarmedK === null && !c.fc.armed) { disarmedK = k; r.disarmLag = k - disarmK; }
    if (disarmedK !== null && rearmK === null) {
      // From the tick after the disarm: the disarm's own tick still reports
      // the last throttle command (sent before Betaflight disarmed in it).
      if (k > disarmedK) r.deadMotor = Math.max(r.deadMotor, ...s.motorDshot);
      if (k - disarmedK >= 300) r.minDead = Math.min(r.minDead, Math.hypot(...s.vel));
    }
    if (rearmK !== null && armedK === null && c.fc.armed) { armedK = k; r.armLag = k - rearmK; r.deadMs = rearmK - disarmedK; }
    if (throttleK !== null) {
      if (!c.fc.armed && r.cutInFlight === null) r.cutInFlight = { ms: k - throttleK, flags: c.fc.armingDisableFlags };
      if (leftK === null) {
        streak = s.contactFlags === 0 ? streak + 1 : 0;
        if (streak === 20) { leftK = k - 19; leftZ = s.pos[2]; r.leftMs = leftK - throttleK; }
        if (k - throttleK > LEAVE_MS + 20) break;
      } else {
        if (s.contactFlags !== 0 && r.touchAfter === null) r.touchAfter = { ms: k - leftK, flags: s.contactFlags, pos: s.pos.map((x) => +x.toFixed(2)) };
        if (k - leftK >= CLEAR_MS) {
          r.armedEnd = c.fc.armed;
          r.climb = s.pos[2] - leftZ;
          r.reached = s.pos.map((x) => +x.toFixed(2));
          break;
        }
      }
    }
    if (rearmK === null && along(s) < sl.endAt) { r.error = `reached the end disarmed (dead ${disarmedK === null ? 'never' : `${k - disarmedK} ms`})`; break; }
  }
  if (trace) r.hash = c.traceHash();
  return r;
}

console.log(`ramp-trick: the Playground fixture, layout ${fx.layoutVersion}; slide friction ${SLIDE_MU}; hover spot ${SPOT.join(', ')}`);
for (const slideName of Object.keys(SLIDES)) {
  console.log(`${slideName}:`);
  for (const q of quads) {
    for (const dir of ['forward', 'backward']) {
      const r = await trick(q, slideName, dir);
      const name = `${q.name} ${dir}`;
      if (r.error && r.touchMs === undefined) { check(false, `${name}: ${r.error}`); continue; }
      const f = (x, d = 0) => (x === null || x === undefined ? '-' : x.toFixed(d));
      console.log(`  ${name}: air mode ${r.airmode ? 'latched' : 'NOT latched'}; touched at ${f(r.touchMs)} ms; disarmed ${f(r.disarmLag)} ms after the switch; dead ${f(r.deadMs)} ms`
        + ` (DShot at most ${r.deadMotor}, slowest ${f(r.minDead, 2)} m/s); re-armed at ${r.rearm ? `${r.rearm.at.toFixed(2)} m, ${r.rearm.speed.toFixed(2)} m/s, tilted ${r.rearm.tilt.toFixed(1)} deg` : '-'},`
        + ` armed ${f(r.armLag)} ms after the switch; off the slide ${f(r.leftMs)} ms after the throttle; ${r.touchAfter ? `TOUCHED ${r.touchAfter.ms} ms later (flags ${r.touchAfter.flags} at ${r.touchAfter.pos.join(', ')})` : 'no touch'}`
        + ` in the next ${CLEAR_MS} ms, climbed ${f(r.climb, 2)} m to ${r.reached ? r.reached.join(', ') : '-'}${r.cutInFlight ? `; DISARMED in flight ${r.cutInFlight.ms} ms after the throttle (flags ${r.cutInFlight.flags})` : ''}${r.crashed ? '; CRASH' : ''}${r.error ? `; ${r.error}` : ''}`);
      check(!r.error && r.airmode && !r.crashed && r.touchMs !== null && r.touchMs <= 50, `${name}: the entry touches the slide within 50 ms, air mode latched, no crash at any point`);
      check(r.disarmLag !== null && r.disarmLag <= DISARM_MS, `${name}: disarmed within ${DISARM_MS} ms of the switch (${f(r.disarmLag)})`);
      check(r.deadMs !== null && r.deadMs >= DEAD_MIN_MS && r.deadMotor === 0 && r.minDead > STALL,
        `${name}: dead ${f(r.deadMs)} ms (at least ${DEAD_MIN_MS}), the motors' DShot command 0, never under ${STALL} m/s`);
      check(r.rearm !== null && r.rearm.speed > MOVING && r.rearm.tilt > TILTED && r.armLag !== null && r.armLag <= SWITCH_MS,
        `${name}: re-armed moving and tilted, within ${SWITCH_MS} ms of the switch (${f(r.armLag)})`);
      check(r.leftMs !== null && r.leftMs <= LEAVE_MS && !r.touchAfter && r.armedEnd === true && r.climb > 0 && !r.cutInFlight,
        `${name}: off the slide under power within ${LEAVE_MS} ms, no touch in ${CLEAR_MS} ms, still armed, climbing`);
    }
  }
}

// D1 on the ramp world: each slide's disarm, run twice on fresh instances
// with the trace on (SHA-256 over the state block and Betaflight's readouts
// at the end of every tick), gives the same trace.
console.log('D1 on the ramp world: each run twice on fresh instances, the trace hashes');
for (const slideName of Object.keys(SLIDES)) {
  for (const q of quads) {
    const dir = q.name === 'Air65' ? 'forward' : 'backward';
    const a = await trick(q, slideName, dir, { trace: true }), b = await trick(q, slideName, dir, { trace: true });
    check(a.hash === b.hash && !a.error, `${slideName}, ${q.name} ${dir}: ${a.hash.slice(0, 16)} ${b.hash.slice(0, 16)}`);
  }
}

console.log(failures ? `ramp-trick: ${failures} FAILED` : 'ramp-trick: PASS');
process.exit(failures ? 1 : 0);
