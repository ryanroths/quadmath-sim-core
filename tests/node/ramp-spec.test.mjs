// Ramps, R5: the speculative rows on a ramp's top. While a footprint point
// stands on something, a rim within SPEC_REACH above the floor or a box top
// gets a row of its own (v0.9.0), so a near-level landing meets every rim in
// the same tick. A ramp's top now gives the same row along its normal: the
// gap and the rim's speed into it measured along it (before R5 a ramp's top
// gave none, and a rim taken vertically over a slope reads the slope's sink
// rate as a landing).
//
// Measured on the Playground fixture (its layout printed) and on worlds of
// their own, both quads, crash x4, motors off:
//   1. a flat ramp lands as the box it matches: 48 near-level landings (tilt
//      1, 2, 4 and 8 deg about either axis, 0.3, 0.6 and 1 m/s straight in):
//      omega's largest change in a tick and its largest size in the 200 ms
//      after the touch within 0.5 rad/s of the box's, pose by pose, and the
//      tilt rate's reversals within 5 of the box's over the set (before R5: a
//      1 m/s touch at 1 deg slapped as the box does at 2: 44.0 rad/s in a
//      tick against 7.9, and 128 reversals against 78);
//   2. a slide disarm's touchdown: moving down the open slide's bed1 (34
//      deg) at 2 and 3 m/s along it, 1 to 4 deg off it, 0.3 to 1 m/s into
//      it, 72 touchdowns, against the same on a level box top: omega's
//      largest change in a tick no more than 8 rad/s above the box's in any
//      pose, and no more reversals than the box's over the set (before R5:
//      21.1 rad/s above, 180 reversals against 111). The slope's own
//      difference (gravity and friction along it) moves a pose by up to about
//      5 rad/s either way, with or without the rows;
//   3. grazing: sliding down bed1 at 3 m/s with nothing into it, 1 and 2
//      deg off it, so the low rims touch and the high rims glide 1 to 3 mm
//      above the slope: the CG's speed away from the bed and |omega| over the
//      200 ms after the touch no more than the level box's plus 0.1 m/s and
//      1 rad/s. A row taken vertically (the mutation) reads each high rim's
//      sink, 1.7 m/s at 3 m/s on 34 deg, as a landing and bounces it.
//
//   node tests/node/ramp-spec.test.mjs [wasm]
//
// This file is part of quadmath-sim-core, GPL-3.0-or-later. See LICENSE.

import { readFile } from 'node:fs/promises';
import { SimCore } from '../../src/js/sim-core.js';

const root = new URL('../../', import.meta.url);
const wasm = await WebAssembly.compile(await readFile(process.argv[2] || new URL('dist/sim-core.wasm', root)));
const fx = JSON.parse(await readFile(new URL('tests/fixtures/maps/playground.json', root), 'utf8'));
const D = Math.PI / 180;
console.log(`ramp-spec: the Playground fixture, layout ${fx.layoutVersion}`);

const quads = [];
for (const [name, af, cfg] of [['Air65', 'airframes/air65.json', 'configs/air65-ryfly-2026-10-23.txt'], ['Fractal75', 'airframes/fractal75.json', 'configs/fractal75-ryfly-2026-11-03.txt']]) {
  const air = JSON.parse(await readFile(new URL(af, root), 'utf8'));
  air.values.crashScale.value *= 4;
  const v = (k) => air.values[k].value;
  quads.push({ name, air, diff: await readFile(new URL(cfg, root), 'utf8'),
    low: v('hullBelow') + (v('packLength') > 0 && v('packWidth') > 0 ? Math.max(0, v('packDrop')) : 0) });
}
const qmul = (a, b) => [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
  a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]];
const axq = (ax, t) => { const q = [Math.cos(t / 2), 0, 0, 0]; q[1 + ax] = Math.sin(t / 2); return q; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// A small block and its flat-ramp twin (section 1); a big block to slide on (2, 3).
const worlds = {
  box: { floorZ: 0, boxes: [{ min: [-0.5, -0.5, 0], max: [0.5, 0.5, 0.3], id: 1 }] },
  ramp0: { floorZ: 0, boxes: [], ramps: [{ min: [-0.5, -0.5], max: [0.5, 0.5], axis: 0, topAtMin: 0.3, topAtMax: 0.3, thick: 0.3, id: 1 }] },
  big: { floorZ: 0, boxes: [{ min: [-3, -3, 0], max: [3, 3, 0.3], id: 1 }] },
  pg: { floorZ: 0, boxes: fx.boxes.map((b) => ({ min: b.um.slice(0, 3).map((v) => v / 1e6), max: b.um.slice(3, 6).map((v) => v / 1e6), id: b.id })),
    ramps: fx.ramps.map((r) => ({ ...r.module, id: r.id })) },
};

// bed1: its normal, the turn that lays the quad on it, its downhill direction, a start 0.15 m below its top end.
const bed1 = fx.ramps.find((r) => r.part === 'SLIDE/bed1').module;
const ax1 = bed1.axis, len1 = bed1.max[ax1] - bed1.min[ax1];
const t1 = Math.atan(Math.abs(bed1.topAtMax - bed1.topAtMin) / len1);
const s1 = bed1.topAtMax >= bed1.topAtMin ? 1 : -1;
const nBed = [0, 0, Math.cos(t1)]; nBed[ax1] = -s1 * Math.sin(t1);
const hb = ax1 === 0 ? Math.atan2(nBed[0], nBed[2]) : Math.atan2(-nBed[1], nBed[2]);
const baseBed = ax1 === 0 ? [Math.cos(hb / 2), 0, Math.sin(hb / 2), 0] : [Math.cos(hb / 2), Math.sin(hb / 2), 0, 0];
const downBed = [0, 0, -Math.sin(t1)]; downBed[ax1] = -s1 * Math.cos(t1);
const uStart = (s1 > 0 ? bed1.max[ax1] : bed1.min[ax1]) - s1 * 0.15;
const cBed = [0, 0, bed1.topAtMin + (bed1.topAtMax - bed1.topAtMin) * (uStart - bed1.min[ax1]) / len1];
cBed[ax1] = uStart; cBed[1 - ax1] = (bed1.min[1 - ax1] + bed1.max[1 - ax1]) / 2;
const downBox = [0, 0, 0]; downBox[ax1] = -s1;
console.log(`bed1 ${(t1 / D).toFixed(1)} deg, ${len1.toFixed(2)} m long`);

// One touchdown, motors off: the quad lift above the surface (its lowest point
// when level to it), tilted, moving speedIn into it and along at alongMs.
// Over the 200 ms after its first touch: omega's largest change in a tick and
// largest size, the reversals of the tilt axis's rate (a change of over 1
// rad/s against the last such change), and the CG's largest speed away from
// the surface.
async function touch(q, world, base, n, centre, tiltAx, tilt, speedIn, along, alongMs, lift) {
  const c = await SimCore.load(wasm, { trace: false });
  c.configure({ diff: q.diff, plant: q.air, world });
  c.step(50);
  const quat = qmul(axq(tiltAx, tilt), base);
  const h = q.low + lift;
  c.teleport({ pos: centre.map((x, a) => x + n[a] * h), quat, vel: n.map((x, a) => -x * speedIn + along[a] * alongMs) });
  let touched = -1, maxD = 0, maxW = 0, away = 0, rev = 0, prev = null, lastBig = 0;
  for (let k = 0; k < 400; k++) {
    c.step(1);
    const s = c.state, w = [...s.omega];
    if (touched < 0 && s.contactFlags) touched = k;
    if (touched >= 0 && k - touched <= 200 && prev) {
      maxD = Math.max(maxD, Math.hypot(w[0] - prev[0], w[1] - prev[1], w[2] - prev[2]));
      maxW = Math.max(maxW, Math.hypot(...w));
      away = Math.max(away, dot(s.vel, n));
      const d = w[tiltAx] - prev[tiltAx];
      if (Math.abs(d) > 1) {
        if (lastBig && Math.sign(d) !== Math.sign(lastBig)) rev++;
        lastBig = d;
      }
    }
    prev = w;
  }
  return { touched, maxD, maxW, away, rev };
}

let fails = 0;
const fail = (msg) => { fails++; console.log(`  FAIL ${msg}`); };
const f1 = (x) => x.toFixed(1), f2 = (x) => x.toFixed(2);

// 1. A flat ramp lands as the box.
console.log('\n1. a flat ramp lands as the box: 48 near-level landings');
{
  let revBox = 0, revRamp = 0, worstD = 0, worstW = 0;
  for (const q of quads) for (const tilt of [1, 2, 4, 8]) for (const speed of [0.3, 0.6, 1.0]) for (const ax of [0, 1]) {
    const b = await touch(q, worlds.box, [1, 0, 0, 0], [0, 0, 1], [0, 0, 0.3], ax, tilt * D, speed, [0, 0, 0], 0, 0.012);
    const r = await touch(q, worlds.ramp0, [1, 0, 0, 0], [0, 0, 1], [0, 0, 0.3], ax, tilt * D, speed, [0, 0, 0], 0, 0.012);
    if (b.touched < 0 || r.touched < 0) fail(`${q.name} tilt ${tilt} ax ${ax} ${speed} m/s: no touch (box ${b.touched}, ramp ${r.touched})`);
    revBox += b.rev; revRamp += r.rev;
    const dD = Math.abs(r.maxD - b.maxD), dW = Math.abs(r.maxW - b.maxW);
    worstD = Math.max(worstD, dD); worstW = Math.max(worstW, dW);
    if (dD > 0.5 || dW > 0.5) fail(`${q.name} tilt ${tilt} deg ax ${ax} ${speed} m/s: ramp dW ${f1(r.maxD)} |w| ${f1(r.maxW)}, box ${f1(b.maxD)} / ${f1(b.maxW)}`);
  }
  console.log(`  pose by pose, the ramp's from the box's: dW within ${f2(worstD)} rad/s, |w| within ${f2(worstW)}; reversals ${revRamp} (box ${revBox})`);
  if (Math.abs(revRamp - revBox) > 5) fail(`reversals ${revRamp} against the box's ${revBox}`);
}

// 2. A slide disarm's touchdown on bed1, against the same on a level box top.
console.log('\n2. touchdowns sliding down bed1 (34 deg) against a level box top: 72 each');
{
  let revBox = 0, revBed = 0, worst = -Infinity, at = '';
  for (const q of quads) for (const alongMs of [2, 3]) for (const tilt of [1, 2, 4]) for (const speed of [0.3, 0.6, 1.0]) for (const ax of [0, 1]) {
    const b = await touch(q, worlds.big, [1, 0, 0, 0], [0, 0, 1], [0, 0, 0.3], ax, tilt * D, speed, downBox, alongMs, 0.012);
    const r = await touch(q, worlds.pg, baseBed, nBed, cBed, ax, tilt * D, speed, downBed, alongMs, 0.012);
    if (b.touched < 0 || r.touched < 0) fail(`${q.name} ${alongMs} m/s along, tilt ${tilt} ax ${ax} ${speed} in: no touch (box ${b.touched}, bed ${r.touched})`);
    revBox += b.rev; revBed += r.rev;
    const over = r.maxD - b.maxD;
    if (over > worst) { worst = over; at = `${q.name} ${alongMs} m/s along, tilt ${tilt} deg ax ${ax}, ${speed} m/s in (bed ${f1(r.maxD)}, box ${f1(b.maxD)})`; }
    if (over > 8) fail(`${q.name} ${alongMs} m/s along, tilt ${tilt} deg ax ${ax}, ${speed} m/s in: bed dW ${f1(r.maxD)}, box ${f1(b.maxD)}`);
  }
  console.log(`  the bed's largest dW above the box's: ${f1(worst)} rad/s (${at}); reversals ${revBed} (box ${revBox})`);
  if (revBed > revBox) fail(`reversals ${revBed} against the box's ${revBox}`);
}

// 3. Grazing: sliding down bed1 with the high rims just above it.
console.log('\n3. grazing: sliding down bed1 at 3 m/s, 1 and 2 deg off it, nothing into it');
for (const q of quads) for (const tilt of [1, 2]) for (const ax of [0, 1]) for (const sign of [1, -1]) {
  const b = await touch(q, worlds.big, [1, 0, 0, 0], [0, 0, 1], [0, 0, 0.3], ax, sign * tilt * D, 0, downBox, 3, 0.002);
  const r = await touch(q, worlds.pg, baseBed, nBed, cBed, ax, sign * tilt * D, 0, downBed, 3, 0.002);
  const line = `${q.name} tilt ${sign * tilt} deg ax ${ax}: away ${f2(r.away)} m/s, |w| ${f2(r.maxW)} rad/s (box ${f2(b.away)}, ${f2(b.maxW)})`;
  console.log(`  ${line}`);
  if (r.touched < 0) fail(`${line}: no touch`);
  if (r.away > b.away + 0.1 || r.maxW > b.maxW + 1) fail(line);
}

console.log(fails ? `\nramp-spec: ${fails} failed` : '\nramp-spec: all passed');
process.exit(fails ? 1 : 0);
