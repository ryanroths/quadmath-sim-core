// Ramps, R2: seams. Where a ramp meets another ramp or a box, the face the
// solid continues past is an inner face (a seam), ranked after the surfaces
// and never touched, as a box's is: the Playground's tube walls stand on its
// floor and under its roof, each wall meets the next at a joint, the slide's
// lips stand beside its bed, and its top bed meets the tower's deck.
//
// Asserted on the Playground fixture (its layout version printed), at
// quadmath's crash x4, motors off:
//   - up the slide's top bed onto the 3.1 m deck at 2.5 m/s: on the deck at
//     70 % or more of the slide model's speed at the crest (before R2 the
//     deck's face behind the bed's end was a wall: 0.53 m/s against 1.8);
//   - oblique hits on a tube wall at its joints (3.8 and 1.2 m, both bends;
//     the next wall piece's end face is a seam there) and the same hits 0.75 m
//     up the segment, at 1-3 m/s down it and 0.3-0.6 m/s into the wall: the
//     speed down the tube never reverses, and no hit loses more down it than
//     the wall's Coulomb friction can take (wallFriction (1 + wallRestitution)
//     times the speed into the wall, with 0.3 m/s for the rims' turn, and at
//     a joint the bend's own cost at that speed, measured down the bore's
//     middle with no wall). A ledge would break both. Two bugs it caught: a rim answered by
//     the floor and then the wall in one tick took the wall's normal alone for
//     its row (it missed the floor's friction and kept the world's 0.85 scrub
//     every tick: up to 0.76 m/s over), then the push's (straight up: its
//     speed down the slope taken as an impact on a level floor, 17 rad/s at a
//     joint); the row's normal is now the faces' normals weighted by depth.
//     How much slower a joint hit is than its twin up the segment is
//     reported: the bend under it costs 0.02-0.09 m/s with no wall, and which
//     rim meets the wall first (so whether the quad yaws into the next piece)
//     changes with where the hit lands;
//   - down the whole tube from rest in the trough, centred and with a wall
//     graze: it leaves the tray, never stalls, and the centred exit is within
//     15 % of the slide model's.
//
//   node tests/node/ramp-seams.test.mjs
//
// This file is part of quadmath-sim-core, GPL-3.0-or-later. See LICENSE.
import { readFile } from 'node:fs/promises';
import { SimCore } from '../../src/js/sim-core.js';

const root = new URL('../../', import.meta.url);
const wasm = await WebAssembly.compile(await readFile(new URL('dist/sim-core.wasm', root)));
const fx = JSON.parse(await readFile(new URL('tests/fixtures/maps/playground.json', root), 'utf8'));
const D = Math.PI / 180;
const boxes = fx.boxes.map((b) => ({ min: b.um.slice(0, 3).map((v) => v / 1e6), max: b.um.slice(3, 6).map((v) => v / 1e6), id: b.id }));
const ramps = fx.ramps.map((r) => ({ ...r.module, id: r.id }));
const R = (p) => fx.ramps.find((r) => r.part === p).module;
const world = { floorZ: 0, boxes, ramps };
console.log(`ramp-seams: the Playground fixture, layout ${fx.layoutVersion}`);

const quads = [];
for (const [name, af, cfg] of [['Air65', 'airframes/air65.json', 'configs/air65-ryfly-2026-10-23.txt'], ['Fractal75', 'airframes/fractal75.json', 'configs/fractal75-ryfly-2026-11-03.txt']]) {
  const air = JSON.parse(await readFile(new URL(af, root), 'utf8'));
  air.values.crashScale.value *= 4;
  const v = (k) => air.values[k].value;
  quads.push({ name, air, v, diff: await readFile(new URL(cfg, root), 'utf8'),
    low: v('hullBelow') + (v('packLength') > 0 && v('packWidth') > 0 ? Math.max(0, v('packDrop')) : 0),
    k: 0.5 * v('airDensity') * v('cdAFront') / v('mass') });
}
async function coreFor(q) {
  const c = await SimCore.load(wasm, { trace: false });
  c.configure({ diff: q.diff, plant: q.air, world });
  c.step(50);
  return c;
}
const topAt = (r, u) => r.topAtMin + (r.topAtMax - r.topAtMin) * (u - r.min[r.axis]) / (r.max[r.axis] - r.min[r.axis]);
const angleOf = (r) => Math.atan(Math.abs(r.topAtMax - r.topAtMin) / (r.max[r.axis] - r.min[r.axis]));
// The body's up along a ramp's normal.
function poseOn(r, u, cross, lift) {
  const t = angleOf(r), s = r.topAtMax >= r.topAtMin ? 1 : -1;
  const n = [0, 0, Math.cos(t)];
  n[r.axis] = -s * Math.sin(t);
  const p = [0, 0, topAt(r, u)];
  p[r.axis] = u;
  p[1 - r.axis] = cross;
  const quat = r.axis === 0 ? [Math.cos(Math.atan2(n[0], n[2]) / 2), 0, Math.sin(Math.atan2(n[0], n[2]) / 2), 0]
    : [Math.cos(Math.atan2(-n[1], n[2]) / 2), Math.sin(Math.atan2(-n[1], n[2]) / 2), 0, 0];
  const up = [0, 0, Math.sin(t)];
  up[r.axis] = s * Math.cos(t);
  return { pos: p.map((x, a) => x + n[a] * lift), quat, n, up, t };
}
// The slide model (ramp-slide.test.mjs): along a profile of [h start, h end, deg].
function model(profile, mu, q, v0 = 0, h0 = 0) {
  const g = q.v('gravity');
  let v = v0, h = h0;
  for (const [, he, deg] of profile) {
    const th = deg * D;
    while (h < he) {
      const a = g * (Math.sin(th) - mu * Math.cos(th)) - 0.55 * v * Math.cos(th) ** 2 - q.k * v * v;
      if (v <= 0 && a <= 0) return { stopped: true, v: 0 };
      v = Math.max(0, v + a * 1e-4);
      h += v * Math.cos(th) * 1e-4;
    }
  }
  return { stopped: false, v };
}

let failures = 0;
const check = (ok, what) => {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`);
};

// ---- 1. up the slide's top bed onto the deck (a ramp's end against a box's face)
console.log('1. up the top bed onto the 3.1 m deck');
for (const q of quads) {
  const r = R('SLIDE/bed1');
  const u0 = 1.15, v0 = 2.5;
  const c = await coreFor(q);
  const p = poseOn(r, u0, 9.0, q.low + 0.002);
  c.teleport({ pos: p.pos, quat: p.quat, vel: p.up.map((x) => x * v0) });
  let onDeck = null;
  for (let k = 1; k <= 1000 && onDeck === null; k++) {
    c.step(1);
    if (c.state.pos[1] > 1.36 && c.state.pos[2] > 3.05) onDeck = Math.hypot(...c.state.vel);
  }
  // The model up the bed (decelerating: gravity and friction against the
  // motion, the brake and the drag): the speed at the crest.
  const mu = q.v('floorFriction'), g = q.v('gravity'), t = p.t;
  let v = v0, s = 0;
  const L = (r.max[1] - u0) / Math.cos(t);
  while (s < L && v > 0) {
    v -= (g * (Math.sin(t) + mu * Math.cos(t)) + 0.55 * v * Math.cos(t) ** 2 + q.k * v * v) * 1e-4;
    s += v * 1e-4;
  }
  const line = `${q.name}: on the deck at ${onDeck === null ? 'NEVER' : `${onDeck.toFixed(2)} m/s`}, the model at the crest ${v.toFixed(2)} m/s`;
  if (q.name === 'Air65') check(onDeck !== null && onDeck >= 0.7 * v, line);
  else console.log(`  info ${line}`);
}

// ---- 2. oblique hits on a tube wall at a joint and mid-segment
console.log('2. oblique hits on the tube\'s east wall (its face at y 2.125), at the joints and mid-segment');
async function wallHit(q, jx, dx, vDown, vLat, cross = null) {
  const up = ramps.find((r) => fx.ramps.find((f) => f.id === r.id).part.startsWith('TUBE/floor') && Math.abs(r.min[0] - jx) < 1e-6);
  const c = await coreFor(q);
  const reach = c.plantDerived.arm + q.v('ductOuterRadius') / Math.SQRT2;
  const t = angleOf(up), tHit = 0.03;
  const x0 = jx + dx + vDown * Math.cos(t) * tHit;
  const p = poseOn(up, x0, cross ?? 2.125 + reach + vLat * tHit, q.low + 0.0005);
  c.teleport({ pos: p.pos, quat: p.quat, vel: [-vDown * Math.cos(t), -vLat, -vDown * Math.sin(t)] });
  let v0 = null, vMin = Infinity, rev = false;
  for (let k = 1; k <= 120; k++) {
    c.step(1);
    const s = c.state;
    const along = -(s.vel[0] * Math.cos(t) + s.vel[2] * Math.sin(t));
    if (k === 20) v0 = along;
    if (k > 20 && k < 90) {
      vMin = Math.min(vMin, along);
      if (along < 0) rev = true;
    }
  }
  return { v0, vMin, rev };
}
for (const q of quads) {
  let worstSeam = -Infinity, worstFriction = -Infinity, worstWhere = '', reversed = 0, runs = 0;
  const wf = q.v('wallFriction'), wr = q.v('wallRestitution');
  for (const jx of [3.8, 1.2]) {
    for (const vDown of [1, 2, 3]) {
      // The bend's own cost at this speed: the same crossing down the bore's
      // middle, no wall, against the same run up the segment.
      const bend = Math.max(0, (await wallHit(q, jx, 0.75, vDown, 0, 2.5)).vMin - (await wallHit(q, jx, 0, vDown, 0, 2.5)).vMin);
      for (const vLat of [0.3, 0.6]) {
        const mid = await wallHit(q, jx, 0.75, vDown, vLat);
        for (const dx of [-0.004, 0, 0.004, 0.008]) {
          const at = await wallHit(q, jx, dx, vDown, vLat);
          runs++;
          if (at.rev || mid.rev) reversed++;
          worstSeam = Math.max(worstSeam, mid.vMin - at.vMin);
          for (const [h, where, b] of [[at, `${dx * 1e3} mm past the joint (bend ${bend.toFixed(3)})`, bend], [mid, 'up the segment', 0]]) {
            const over = (h.v0 - h.vMin) - (wf * (1 + wr) * vLat + 0.3 + b);
            if (over > worstFriction) {
              worstFriction = over;
              worstWhere = `joint ${jx}, ${vDown} m/s down, ${vLat} into the wall, ${where}: ${(h.v0 - h.vMin).toFixed(3)} lost`;
            }
          }
        }
      }
    }
  }
  const lines = [
    [reversed === 0, `${q.name}: ${runs} hits at the joints (and their mid-segment twins): the speed down the tube never reverses (${reversed})`],
    [worstFriction <= 0, `${q.name}: no hit loses more down the tube than the wall's friction takes (worst ${worstFriction.toFixed(3)} m/s over it: ${worstWhere})`],
  ];
  for (const [ok, line] of lines) {
    if (q.name === 'Air65') check(ok, line);
    else console.log(`  info ${line}`);
  }
  console.log(`  info ${q.name}: a joint hit at most ${worstSeam.toFixed(3)} m/s slower than its twin up the segment (the bend under the joint, and which rim leads)`);
}

// ---- 3. down the whole tube from rest in the trough
console.log('3. down the tube from rest in the trough');
const tubeBeds = fx.ramps.filter((r) => /^TUBE\/(floor\d|tray)$/.test(r.part)).map((r) => r.module).sort((a, b) => b.max[0] - a.max[0]);
for (const q of quads) {
  const prof = [];
  let h = 0;
  for (const r of tubeBeds) {
    const len = r.max[0] - r.min[0];
    prof.push([h, h + len, angleOf(r) / D]);
    h += len;
  }
  const xStart = 7.3, h0 = tubeBeds[0].max[0] - xStart;
  const m = model(prof, q.v('floorFriction'), q, 0, h0);
  for (const [label, cross, yaw, lat] of [['centred', 2.5, 0, 0], ['grazing the east wall', 2.25, 20 * D, -0.4]]) {
    const c = await coreFor(q);
    const p = poseOn(tubeBeds[0], xStart, cross, q.low + 0.002);
    const qy = [Math.cos(yaw / 2), 0, 0, Math.sin(yaw / 2)];
    const quat = [
      p.quat[0] * qy[0] - p.quat[1] * qy[1] - p.quat[2] * qy[2] - p.quat[3] * qy[3],
      p.quat[0] * qy[1] + p.quat[1] * qy[0] + p.quat[2] * qy[3] - p.quat[3] * qy[2],
      p.quat[0] * qy[2] - p.quat[1] * qy[3] + p.quat[2] * qy[0] + p.quat[3] * qy[1],
      p.quat[0] * qy[3] + p.quat[1] * qy[2] - p.quat[2] * qy[1] + p.quat[3] * qy[0],
    ];
    c.teleport({ pos: p.pos, quat, vel: [0, lat, 0] });
    let exitV = null, exitT = null, minV = Infinity;
    for (let k = 1; k <= 12000 && exitV === null; k++) {
      c.step(1);
      const s = c.state;
      const sp = Math.hypot(...s.vel);
      if (k > 300) minV = Math.min(minV, sp);
      if (s.pos[0] < tubeBeds[tubeBeds.length - 1].min[0]) {
        exitV = sp;
        exitT = k / 1000;
      }
    }
    const line = `${q.name} ${label}: ${exitV === null ? 'did NOT leave the tray' : `leaves the tray at ${exitV.toFixed(2)} m/s, ${exitT.toFixed(2)} s`}; slowest ${minV.toFixed(2)} m/s; the model ${m.v.toFixed(2)} m/s`;
    const ok = exitV !== null && minV > 0.05 && (label !== 'centred' || Math.abs(exitV - m.v) < 0.15 * m.v);
    if (q.name === 'Air65') check(ok, line);
    else console.log(`  info ${line}`);
  }
}

console.log(failures ? `ramp-seams: ${failures} FAILED` : 'ramp-seams: PASS');
process.exit(failures ? 1 : 0);
