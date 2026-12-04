// Ramps, R4: the hull. A ramp meets the hull pyramid (its four rims and the
// canopy) as a box does: separated by the axes of both solids, pushed only
// as deep as it went this tick, along the world axis most along the contact
// normal, and a soft contact on a ramp's top is answered along the ramp's
// own normal (a box's top answers up), with the ramp's own friction. The
// budget is the boxes' (HULL_BOXES), ramps after boxes.
//
// Measured on the Playground fixture (its layout printed) and on worlds of
// their own, crash x4:
//   - up the slide's top bed onto the tower deck (the deck's edge level with
//     the bed's top end), from rest on the bed at 2.5 m/s up it, motors off:
//     the largest change of omega in a tick until the CG is 10 mm past the
//     crest no more than 1 rad/s (before R4: 3.3 rad/s at 87 ms, the jolt;
//     the edge, a box's row answering straight up, saw the quad rising off
//     it as separating, so the rear rims lifted off the slope for 20 ms and
//     came down on it);
//   - sliding from rest down the open slide and down the tube, off the end
//     onto the floor: the end's top edge no more than 0.5 mm inside the hull
//     and the Air65 ends upright (before R4: 2.7 mm off the slide, 3.1 mm
//     off the tube, and it landed inverted off both; answered straight up as
//     a box's top, the end's edge held it off and it still landed inverted);
//   - at rest across a 20 mm ramp beam between the rims (level, 4 and 8
//     degrees, under atan mu), motors off, the last 5 s of 7: the CG within
//     1 mm of its height over the beam's top as on its box twin, omega no
//     more than 0.1 rad/s, moved less than 1 mm (before R4 the beam went
//     through the hull and the quad hung 18 mm lower on it);
//   - a ramp's high-end corner (10, 20 and 30 degrees, 80 mm wide) flown into
//     from the side at 2 m/s, level, the hull's base 2 to 10 mm under the
//     corner's top, the CG over the high end and 10 mm either side of it:
//     the corner's edges no more than 0.5 mm inside the hull (before R4: 8.7
//     to 12 mm). The rims are information: an arc of a rim under the sloped
//     top just past the side face goes 2.8 to 3.9 mm into the ramp (0.3 mm
//     into the box twin), the rims' gap at a ramp's sloped side edge (R3),
//     not the hull's.
// The Fractal75's numbers are information (its pack rides the slope and the
// edges below the hull).
//
//   node tests/node/ramp-hull.test.mjs [wasm]
//
// This file is part of quadmath-sim-core, GPL-3.0-or-later. See LICENSE.

import { readFile } from 'node:fs/promises';
import { SimCore } from '../../src/js/sim-core.js';

const root = new URL('../../', import.meta.url);
const wasm = await WebAssembly.compile(await readFile(process.argv[2] || new URL('dist/sim-core.wasm', root)));
const fx = JSON.parse(await readFile(new URL('tests/fixtures/maps/playground.json', root), 'utf8'));
const boxes = fx.boxes.map((b) => ({ min: b.um.slice(0, 3).map((v) => v / 1e6), max: b.um.slice(3, 6).map((v) => v / 1e6), id: b.id }));
const ramps = fx.ramps.map((r) => ({ ...r.module, id: r.id, part: r.part }));
const playground = { floorZ: 0, boxes, ramps: ramps.map(({ part, ...r }) => r) };
const R = (part) => ramps.find((r) => r.part === part);
const D = Math.PI / 180;
console.log(`ramp-hull: the Playground fixture, layout ${fx.layoutVersion}`);

const quads = [];
for (const [name, af, cfg] of [['Air65', 'airframes/air65.json', 'configs/air65-ryfly-2026-10-23.txt'], ['Fractal75', 'airframes/fractal75.json', 'configs/fractal75-ryfly-2026-11-03.txt']]) {
  const air = JSON.parse(await readFile(new URL(af, root), 'utf8'));
  air.values.crashScale.value *= 4;
  const v = (k) => air.values[k].value;
  quads.push({ name, air, v, diff: await readFile(new URL(cfg, root), 'utf8'),
    low: v('hullBelow') + (v('packLength') > 0 && v('packWidth') > 0 ? Math.max(0, v('packDrop')) : 0) });
}
async function coreFor(q, world) {
  const c = await SimCore.load(wasm, { trace: false });
  c.configure({ diff: q.diff, plant: q.air, world });
  c.step(50);
  return c;
}
const topAt = (r, u) => r.topAtMin + (r.topAtMax - r.topAtMin) * (u - r.min[r.axis]) / (r.max[r.axis] - r.min[r.axis]);
const angleOf = (r) => Math.atan(Math.abs(r.topAtMax - r.topAtMin) / (r.max[r.axis] - r.min[r.axis]));
function rotate(q, v) {
  const [w, x, y, z] = q;
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
}
// Resting on ramp r at u along it and cross across it, lift over its top
// along its normal: the pose, the slope's normal and its way up.
function poseOn(r, u, cross, lift) {
  const t = angleOf(r), s = r.topAtMax >= r.topAtMin ? 1 : -1;
  const n = [0, 0, Math.cos(t)];
  n[r.axis] = -s * Math.sin(t);
  const p = [0, 0, topAt(r, u)];
  p[r.axis] = u;
  p[1 - r.axis] = cross;
  const h = r.axis === 0 ? Math.atan2(n[0], n[2]) : Math.atan2(-n[1], n[2]);
  const quat = r.axis === 0 ? [Math.cos(h / 2), 0, Math.sin(h / 2), 0] : [Math.cos(h / 2), Math.sin(h / 2), 0, 0];
  const up = [0, 0, Math.sin(t)];
  up[r.axis] = s * Math.cos(t);
  return { pos: p.map((x, a) => x + n[a] * lift), quat, up, t };
}
// How deep a world point is inside the hull pyramid (below 0: outside).
function hullDepth(q, s, p) {
  const r = (q.v('wheelbase') * 0.5 + q.v('ductOuterRadius')) * Math.SQRT1_2;
  const below = q.v('hullBelow'), above = q.v('hullAbove'), H = above + below;
  const b = rotate([s.quat[0], -s.quat[1], -s.quat[2], -s.quat[3]], [p[0] - s.pos[0], p[1] - s.pos[1], p[2] - s.pos[2]]);
  const side = (x) => (r * above - H * Math.abs(x) - r * b[2]) / Math.hypot(H, r);
  return Math.min(b[2] + below, side(b[0]), side(b[1]));
}
function segDepth(q, s, a, b, n) {
  let worst = -Infinity;
  for (let i = 0; i <= n; i++) worst = Math.max(worst, hullDepth(q, s, a.map((x, k) => x + (b[k] - x) * i / n)));
  return worst;
}
// The rims' points: 4 ducts x 2 rims x 32.
function rimPoints(c, q, state) {
  const arm = c.plantDerived.arm, Rr = q.v('ductOuterRadius'), below = q.v('hullBelow'), h = q.v('ductHeight');
  const out = [];
  for (const [mx, my] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    for (const rim of [0, 1]) {
      for (let k = 0; k < 32; k++) {
        const a = k / 32 * 2 * Math.PI;
        out.push({ rim, p: rotate(state.quat, [mx * arm + Rr * Math.cos(a), my * arm + Rr * Math.sin(a), -below + rim * h]).map((x, i) => x + state.pos[i]) });
      }
    }
  }
  return out;
}

let failures = 0;
const check = (ok, what) => {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`);
};

// ---- 1. up the top bed onto the deck
const bed1 = R('SLIDE/bed1');
console.log(`1. up ${bed1.part} (${(angleOf(bed1) / D).toFixed(0)} deg) onto the tower deck, its edge level with the bed's top end, 2.5 m/s, motors off`);
for (const q of quads) {
  const c = await coreFor(q, playground);
  const p = poseOn(bed1, 1.15, 9.0, q.low + 0.002);
  c.teleport({ pos: p.pos, quat: p.quat, vel: p.up.map((x) => x * 2.5) });
  const crest = bed1.max[1];
  let prevW = c.state.omega, kick = 0, kickAt = 0, lift = 0, over = null, onDeck = null;
  for (let k = 1; k <= 400; k++) {
    c.step(1);
    const s = c.state;
    if (over === null && s.pos[1] >= crest) over = Math.hypot(...s.vel);
    if (onDeck === null && s.pos[1] > crest + 0.06) onDeck = Math.hypot(...s.vel);
    if (k > 2 && s.pos[1] < crest + 0.01) {
      const dw = Math.hypot(s.omega[0] - prevW[0], s.omega[1] - prevW[1], s.omega[2] - prevW[2]);
      if (dw > kick) { kick = dw; kickAt = k; }
    }
    // While only the front rims are past the crest: the rear rims' gap over the slope.
    const bottoms = rimPoints(c, q, s).filter(({ rim }) => rim === 0).map(({ p: x }) => x);
    if (s.pos[1] < crest && bottoms.some((x) => x[1] > crest)) {
      const gap = Math.min(...bottoms.filter((x) => x[1] < crest - 0.01).map((x) => (x[2] - topAt(bed1, x[1])) * Math.cos(p.t)));
      lift = Math.max(lift, gap);
    }
    prevW = s.omega;
  }
  const line = `${q.name}: omega's largest change in a tick until the CG is 10 mm past the crest ${kick.toFixed(2)} rad/s (${kickAt} ms); the rear rims at most ${(lift * 1e3).toFixed(3)} mm off the slope while the front ones are past it; over the crest at ${over.toFixed(3)} m/s, on the deck at ${onDeck.toFixed(3)} m/s`;
  if (q.name === 'Air65') check(kick <= 1, line);
  else console.log(`  info ${line}`);
}

// ---- 2. off the bottom of each slide
console.log('2. from rest down the open slide and down the tube, off the end onto the floor: the end\'s top edge against the hull');
for (const q of quads) {
  const bed5 = R('SLIDE/bed5'), tray = R('TUBE/tray');
  for (const [label, start, a, b, past] of [
    ['the slide', poseOn(bed1, 1.2, 9.0, q.low + 0.002), [8.55, -5, bed5.topAtMin], [9.45, -5, bed5.topAtMin], (x) => x[1] < -5],
    ['the tube', poseOn(R('TUBE/floor1'), 7.3, 2.5, q.low + 0.002), [-2, 2.125, tray.topAtMin], [-2, 2.875, tray.topAtMin], (x) => x[0] < -2],
  ]) {
    const c = await coreFor(q, playground);
    c.teleport({ pos: start.pos, quat: start.quat, vel: [0, 0, 0] });
    let deep = -Infinity, exitK = null, exitV = null;
    for (let k = 1; k <= 15000; k++) {
      c.step(1);
      const s = c.state;
      if (exitK === null && past(s.pos)) { exitK = k; exitV = Math.hypot(...s.vel); }
      if (Math.hypot(s.pos[0] - (a[0] + b[0]) / 2, s.pos[1] - (a[1] + b[1]) / 2) < 0.6) deep = Math.max(deep, segDepth(q, s, a, b, 100));
      if (exitK !== null && k > exitK + 600) break;
    }
    const up = rotate(c.state.quat, [0, 0, 1])[2];
    const line = `${q.name} ${label}: the end's top edge at most ${(deep * 1e3).toFixed(2)} mm inside the hull; off the end at ${exitV.toFixed(3)} m/s; ends ${up > 0.9 ? 'upright' : `up ${up.toFixed(2)}`}`;
    if (q.name === 'Air65') check(deep <= 0.0005 && up > 0.9, line);
    else console.log(`  info ${line}`);
  }
}

// ---- 3. at rest across a beam between the rims
console.log('3. at rest across a 20 mm beam between the rims, motors off (the last 5 s of 7)');
for (const q of quads.filter((x) => x.name === 'Air65')) {
  const runs = [];
  for (const deg of ['box', 0, 4, 8]) {
    const t = deg === 'box' ? 0 : deg * D;
    const beam = { min: [-1, -0.01], max: [1, 0.01], axis: 0, topAtMin: 0.5, topAtMax: 0.5 + 2 * Math.tan(t), thick: 0.3 };
    const world = deg === 'box' ? { floorZ: 0, boxes: [{ min: [-1, -0.01, 0.2], max: [1, 0.01, 0.5], id: 1 }], ramps: [] }
      : { floorZ: 0, boxes: [], ramps: [{ ...beam, id: 1 }] };
    const c = await coreFor(q, world);
    const p = poseOn(beam, 0, 0, q.v('hullBelow') + 5e-4);
    c.teleport({ pos: p.pos, quat: p.quat });
    let from = null, spin = 0, flags = 0, noRamp = 0;
    for (let k = 0; k < 7000; k++) {
      c.step(1);
      if (k === 2000) from = [...c.state.pos];
      if (k >= 2000) {
        spin = Math.max(spin, Math.hypot(...c.state.omega));
        flags |= c.state.contactFlags;
        if (c.state.contactFlags && !(c.state.contactFlags & 4)) noRamp++;
      }
    }
    const creep = Math.hypot(...c.state.pos.map((x, a) => x - from[a]));
    // The CG's height over the beam's top, along the beam's normal.
    const over = (c.state.pos[2] - topAt(beam, c.state.pos[0])) * Math.cos(t);
    runs.push({ deg, spin, creep, over, flags, noRamp });
  }
  const twin = runs[0];
  console.log(`  info ${q.name} its box twin, level: omega at most ${twin.spin.toExponential(2)} rad/s, moved ${(twin.creep * 1e3).toFixed(4)} mm, the CG ${(twin.over * 1e3).toFixed(2)} mm over the top`);
  for (const r of runs.slice(1)) {
    check(r.spin <= 0.1 && r.creep < 0.001 && Math.abs(r.over - twin.over) <= 0.001,
      `${q.name} ${r.deg} deg: omega at most ${r.spin.toExponential(2)} rad/s, moved ${(r.creep * 1e3).toFixed(4)} mm, the CG ${(r.over * 1e3).toFixed(2)} mm over the top (the box twin ${(twin.over * 1e3).toFixed(2)})`);
    // Held by the hull alone (the beam between the rims): the contact flags
    // say a ramp, 4 with 2, every tick (R6 review: the hull's said 2 alone).
    check(r.flags === (2 | 4) && r.noRamp === 0, `${q.name} ${r.deg} deg: the contact flags ${r.flags} (2 and 4, a ramp), ${r.noRamp} ticks touching without 4`);
  }
}

// ---- 4. a ramp's high-end corner into the hull from the side
console.log("4. a ramp's high-end corner (80 mm wide) flown into from the side at 2 m/s, level, the hull's base 2 to 10 mm under its top");
{
  // Depth inside ramp r (the least of its faces' distances; above 0 inside).
  const rampIn = (r, p) => {
    const cr = 1 - r.axis, t = angleOf(r), top = topAt(r, p[r.axis]);
    return Math.min(p[r.axis] - r.min[r.axis], r.max[r.axis] - p[r.axis], p[cr] - r.min[cr], r.max[cr] - p[cr],
      (top - p[2]) * Math.cos(t), (p[2] - top + r.thick) * Math.cos(t));
  };
  for (const q of quads) {
    for (const deg of [0, 10, 20, 30]) {
      const r = { min: [0, -0.04], max: [0.5, 0.04], axis: 0, topAtMin: 0.5 - 0.5 * Math.tan(deg * D), topAtMax: 0.5, thick: 0.4 };
      const world = deg === 0 ? { floorZ: 0, boxes: [{ min: [0, -0.04, 0.1], max: [0.5, 0.04, 0.5], id: 1 }], ramps: [] }
        : { floorZ: 0, boxes: [], ramps: [{ ...r, id: 1 }] };
      let hull = -Infinity, rims = -Infinity;
      for (const zOff of [0.002, 0.006, 0.010]) for (const xOff of [-0.01, 0, 0.01]) {
        const c = await coreFor(q, world);
        c.teleport({ pos: [0.5 + xOff, -0.12, 0.5 - zOff + q.v('hullBelow')], quat: [1, 0, 0, 0], vel: [0, 2, 0] });
        for (let k = 1; k <= 150; k++) {
          c.step(1);
          const s = c.state;
          // The top's end edge, and its side edges' last 0.1 m.
          hull = Math.max(hull, segDepth(q, s, [0.5, -0.04, 0.5], [0.5, 0.04, 0.5], 40),
            segDepth(q, s, [0.4, -0.04, topAt(r, 0.4)], [0.5, -0.04, 0.5], 40), segDepth(q, s, [0.4, 0.04, topAt(r, 0.4)], [0.5, 0.04, 0.5], 40));
          for (const { p } of rimPoints(c, q, s)) rims = Math.max(rims, rampIn(r, p));
        }
      }
      const line = `${q.name} ${deg === 0 ? 'its box twin, level' : `${deg} deg`}: the corner's edges at most ${(hull * 1e3).toFixed(2)} mm inside the hull; the rims at most ${(rims * 1e3).toFixed(2)} mm in`;
      if (q.name === 'Air65' && deg > 0) check(hull <= 0.0005, line);
      else console.log(`  info ${line}`);
    }
  }
}

console.log(failures ? `ramp-hull: ${failures} FAILED` : 'ramp-hull: PASS');
process.exit(failures ? 1 : 0);
