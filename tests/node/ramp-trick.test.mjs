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
import { CLEAR_MS, DEAD_MIN_MS, DISARM_MS, LEAVE_MS, MOVING, SLIDE_MU, STALL, SWITCH_MS, TILTED, TRICK_QUADS, rampTrick, trickQuad } from '../lib/ramp-trick.mjs';

// The flight itself is tests/lib/ramp-trick.mjs, which Chrome flies too
// (tests/browser/ramp-node-vs-chrome.test.mjs).
const root = new URL('../../', import.meta.url);
const wasm = await WebAssembly.compile(await readFile(new URL('dist/sim-core.wasm', root)));
const fx = JSON.parse(await readFile(new URL('tests/fixtures/maps/playground.json', root), 'utf8'));
const quads = [];
for (const [name, af, cfg] of TRICK_QUADS) {
  quads.push(trickQuad(name, JSON.parse(await readFile(new URL(af, root), 'utf8')), await readFile(new URL(cfg, root), 'utf8')));
}
const { SLIDES, SPOT, trick } = rampTrick({ SimCore, wasm, fx });

let failures = 0;
const check = (ok, what) => {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`);
};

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
