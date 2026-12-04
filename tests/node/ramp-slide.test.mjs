// Ramps, R1 (owner's go 2026-12-01): a ramp is solid, a footprint point meets
// it and is pushed out along the face's normal, and the floor's friction (or
// the ramp's own) acts along a slope, so a dead quad slides. What the ramps
// are for: slide disarms (land on a slide, disarm, slide down dead, re-arm,
// fly out).
//
// The expected numbers come from a model, not from constants: a point on the
// slope with Coulomb friction (the ramp's, or the airframe's floorFriction),
// quadmath's ground brake (0.55 m v horizontal, within 15 mm of the surface)
// and the air's drag (0.5 rho cdAFront / m v^2):
//   a = g (sin t - mu cos t) - 0.55 v cos^2 t - k v^2
// as the owner's notes (layout.py slide_run, with the drag) and air65.json's
// 0.66 m level slide.
//
// Asserted, at quadmath's crash x4 (as the page flies), motors off unless said:
//   - a flat ramp is a box: a 2 m/s slide on a 0 degree ramp's top stops
//     within 1 mm of where it stops on an equal box's top, level;
//   - it holds below atan(mu): placed on 8 degrees it creeps under 1 mm in 3 s;
//   - it starts from rest on 18 and 30 degrees: its speed down the slope at
//     0.4 s within 10 % of the model's;
//   - the open slide (the Playground fixture), the Air65 (and the Fractal75)
//     placed dead every 0.1 m down it, bends included, at the airframe's
//     friction and at 0.1 (slides are slick plastic, owner): it accelerates
//     from rest everywhere (faster at 0.4 s than at 0.15 s), never stalls
//     (above 0.05 m/s down the slope from 0.3 s until it leaves the end), and
//     from the top its exit speed is within 15 % of the model's; and placed
//     off the centreline (rims a centimetre from a lip) and yawed 45 degrees,
//     the same; sliding sideways into a lip is reported (seams are R2's, the
//     ducts' side points against ramps R3's);
//   - a powered entry (armed, throttle at idle: "powered" is armed, not
//     thrust) onto the 30 degree bed at 2, 3 and 4 m/s, 0 to 9 degrees into
//     the slope: no crash, and every entry arriving slower than the floor
//     law's cutoff (contactLossSpeed / contactRestitution, 0.76 m/s) into the
//     slope, measured at the touch, stays on it (no hop of 2 mm, no speed off
//     it over 0.1 m/s); a 20 degree one takes the law's bounce (the measure is
//     not blind); arriving level or 12 degrees off the bed's pitch (the rims
//     land one by one, no speculative rows on ramps until R5): armed at the
//     touch, no crash, the hop reported;
//   - on a ramp the contact flags carry 4 with 2, CONTACT events the ramp's
//     id, and the clearance query reads the height over the sloped top.
//
//   node tests/node/ramp-slide.test.mjs
//
// This file is part of quadmath-sim-core, GPL-3.0-or-later. See LICENSE.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SimCore } from '../../src/js/sim-core.js';

const root = new URL('../../', import.meta.url);
const wasm = await WebAssembly.compile(await readFile(new URL('dist/sim-core.wasm', root)));
const fx = JSON.parse(await readFile(new URL('tests/fixtures/maps/playground.json', root), 'utf8'));
const QUADS = [
  ['Air65', 'airframes/air65.json', 'configs/air65-ryfly-2026-10-23.txt'],
  ['Fractal75', 'airframes/fractal75.json', 'configs/fractal75-ryfly-2026-11-03.txt'],
];
const D = Math.PI / 180;
const BRAKE = 0.55;

const quads = [];
for (const [name, af, cfg] of QUADS) {
  const air = JSON.parse(await readFile(new URL(af, root), 'utf8'));
  air.values.crashScale.value *= 4;           // quadmath's crash x4 (sim-whoop.js BOUNCE_MAPS)
  const v = (k) => air.values[k].value;
  const low = v('hullBelow') + (v('packLength') > 0 && v('packWidth') > 0 ? Math.max(0, v('packDrop')) : 0);
  quads.push({ name, air, diff: await readFile(new URL(cfg, root), 'utf8'), v, low, k: 0.5 * v('airDensity') * v('cdAFront') / v('mass') });
}

async function coreFor(q, world) {
  const c = await SimCore.load(wasm, { trace: false });
  c.configure({ diff: q.diff, plant: q.air, world });
  c.step(100);
  return c;
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// ---- a ramp's geometry, module frame: axis a, rising toward +a (sigma 1) or -a
function slopeOf(r) {
  const len = r.max[r.axis] - r.min[r.axis];
  const rise = r.topAtMax - r.topAtMin;
  const t = Math.atan(Math.abs(rise) / len);
  const sigma = rise >= 0 ? 1 : -1;
  const n = [0, 0, Math.cos(t)];
  n[r.axis] = -sigma * Math.sin(t);
  const down = [0, 0, -Math.sin(t)];
  down[r.axis] = -sigma * Math.cos(t);
  return { t, sigma, n, down };
}
const topAt = (r, u) => r.topAtMin + (r.topAtMax - r.topAtMin) * (u - r.min[r.axis]) / (r.max[r.axis] - r.min[r.axis]);
const qMul = (a, b) => [
  a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
  a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
  a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
  a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
];
const qAxis = (ax, a) => [Math.cos(a / 2), ax[0] * Math.sin(a / 2), ax[1] * Math.sin(a / 2), ax[2] * Math.sin(a / 2)];
// The body's up along n (a turn about the horizontal axis across the slope).
function quatUp(n, axis) {
  if (axis === 0) { const p = Math.atan2(n[0], n[2]); return [Math.cos(p / 2), 0, Math.sin(p / 2), 0]; }
  const p = Math.atan2(-n[1], n[2]);
  return [Math.cos(p / 2), Math.sin(p / 2), 0, 0];
}

// The model: from speed v0 at horizontal h0 down a profile [[h start, h end,
// angle]...] (h along the slope axis, downhill), at friction mu.
function model(profile, h0, mu, q, v0 = 0) {
  const g = q.v('gravity');
  let v = v0, h = h0, t = 0;
  const dt = 1e-4;
  for (const [hs, he, deg] of profile) {
    if (he <= h) continue;
    const th = deg * D;
    while (h < he) {
      const a = g * (Math.sin(th) - mu * Math.cos(th)) - BRAKE * v * Math.cos(th) ** 2 - q.k * v * v;
      if (v <= 0 && a <= 0) return { stopped: true, h, v: 0, t };
      v = Math.max(0, v + a * dt);
      h += v * Math.cos(th) * dt;
      t += dt;
      if (t > 30) return { stopped: true, h, v, t };
    }
  }
  return { stopped: false, v, t };
}

let failures = 0;
const check = (ok, what) => {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`);
};

// ---- 1. a flat ramp is a box
console.log('1. a flat ramp is a box (2 m/s slide on its top, motors off)');
for (const q of quads) {
  const slideOn = async (world) => {
    const c = await coreFor(q, world);
    c.teleport({ pos: [0, 0, 0.5 + q.low + 0.0002], vel: [2, 0, 0] });
    c.step(1);
    const x0 = c.state.pos[0];
    let tilt = 0;
    for (let t = 0; t < 3000; t++) {
      c.step(1);
      const s = c.state;
      tilt = Math.max(tilt, Math.acos(Math.min(1, 1 - 2 * (s.quat[1] ** 2 + s.quat[2] ** 2))) / D);
      if (Math.hypot(s.vel[0], s.vel[1]) < 0.005) break;
    }
    return { slid: c.state.pos[0] - x0, tilt };
  };
  const box = await slideOn({ floorZ: 0, boxes: [{ min: [-1, -0.5, 0.4], max: [3, 0.5, 0.5] }] });
  const ramp = await slideOn({ floorZ: 0, ramps: [{ min: [-1, -0.5], max: [3, 0.5], axis: 0, topAtMin: 0.5, topAtMax: 0.5, thick: 0.1 }] });
  check(Math.abs(ramp.slid - box.slid) < 0.001 && ramp.tilt < 0.5,
    `${q.name}: ramp ${ramp.slid.toFixed(4)} m, box ${box.slid.toFixed(4)} m (${((ramp.slid - box.slid) * 1e3).toFixed(2)} mm apart), tilt ${ramp.tilt.toFixed(2)} deg`);
}

// ---- 2. statics and the start from rest on a plain ramp (6 m along x, rising toward +x)
console.log('2. placed at rest on a plain ramp: holds below atan(mu), starts above it');
for (const q of quads) {
  const mu = q.v('floorFriction');
  for (const deg of [8, 18, 30]) {
    const len = 6, rise = Math.tan(deg * D) * len;
    const r = { min: [0, -0.5], max: [len, 0.5], axis: 0, topAtMin: 0.5, topAtMax: 0.5 + rise, thick: 0.1 };
    const c = await coreFor(q, { floorZ: 0, ramps: [r] });
    const { n, down } = slopeOf(r);
    const u = len / 2, s = [u, 0, topAt(r, u)];
    c.teleport({ pos: s.map((x, a) => x + n[a] * (q.low + 0.0002)), quat: quatUp(n, 0) });
    c.step(1);
    const p0 = c.state.pos;
    let v04 = 0;
    for (let t = 1; t <= 3000; t++) {
      c.step(1);
      if (t === 400) v04 = dot(c.state.vel, down);
      if (deg > 10 && t === 400) break;
    }
    if (deg < Math.atan(mu) / D) {
      const moved = Math.hypot(...c.state.pos.map((x, a) => x - p0[a]));
      check(moved < 0.001, `${q.name}: ${deg} deg (atan ${mu} = ${(Math.atan(mu) / D).toFixed(1)}): crept ${(moved * 1e3).toFixed(3)} mm in 3 s`);
    } else {
      // The model's speed at 0.4 s from rest.
      let v = 0;
      for (let t = 0; t < 0.4; t += 1e-4) v = Math.max(0, v + (9.81 * (Math.sin(deg * D) - mu * Math.cos(deg * D)) - BRAKE * v * Math.cos(deg * D) ** 2 - q.k * v * v) * 1e-4);
      check(Math.abs(v04 - v) < 0.1 * v, `${q.name}: ${deg} deg: ${v04.toFixed(3)} m/s down the slope at 0.4 s, the model ${v.toFixed(3)} (${(100 * (v04 / v - 1)).toFixed(1)} %)`);
    }
  }
}

// ---- 3. the open slide: placed dead every 0.1 m, bends included
const beds = fx.ramps.filter((r) => /^SLIDE\/bed\d$/.test(r.part)).map((r) => ({ ...r.module, id: r.id, part: r.part }));
beds.sort((a, b) => Math.max(b.topAtMin, b.topAtMax) - Math.max(a.topAtMin, a.topAtMax));
const SA = beds[0].axis;                         // the slide runs along this module axis
const uTop = beds[0].topAtMax > beds[0].topAtMin ? beds[0].max[SA] : beds[0].min[SA];
const dirU = beds[0].topAtMax > beds[0].topAtMin ? -1 : 1;     // u = uTop + dirU h, h downhill
const hOf = (u) => (u - uTop) * dirU;
const uOf = (h) => uTop + dirU * h;
const profile = beds.map((r) => {
  const a = hOf(r.min[SA]), b = hOf(r.max[SA]);
  return [Math.min(a, b), Math.max(a, b), slopeOf(r).t / D, r];
});
const hEnd = profile[profile.length - 1][1];
const crossMid = (beds[0].min[1 - SA] + beds[0].max[1 - SA]) / 2;
const bends = profile.slice(1).map((p) => p[0]);
const pgBoxes = fx.boxes.map((b) => ({ min: b.um.slice(0, 3).map((x) => x / 1e6), max: b.um.slice(3, 6).map((x) => x / 1e6), id: b.id }));
const pgRamps = (mu) => fx.ramps.map((r) => ({ ...r.module, id: r.id, ...(mu != null && r.part.startsWith('SLIDE/') ? { friction: mu } : {}) }));
console.log(`(the Playground fixture: layout ${fx.layoutVersion})`);
console.log(`3. the open slide: ${beds.length} beds (${profile.map((p) => p[2].toFixed(0)).join(', ')} deg), ${hEnd.toFixed(2)} m along, bends at ${bends.map((b) => b.toFixed(2)).join(', ')} m`);

async function slideFrom(q, h0, mu, { cross = 0, yaw = 0 } = {}) {
  const world = { floorZ: 0, boxes: pgBoxes, ramps: pgRamps(mu) };
  const c = await coreFor(q, world);
  // The bed under the CG; across a bend (within 6 cm), the two beds' mean
  // attitude and the higher top.
  const at = profile.filter((p) => h0 >= p[0] - 0.06 && h0 <= p[1] + 0.06);
  const tops = at.map((p) => topAt(p[3], uOf(h0)));
  const z = Math.max(...tops);
  const t = at.reduce((s, p) => s + p[2], 0) / at.length * D;
  const n = [0, 0, Math.cos(t)];
  n[SA] = dirU * Math.sin(t);                    // tilted toward downhill (the slope falls along dirU)
  const down = [0, 0, -Math.sin(t)];
  down[SA] = dirU * Math.cos(t);
  const surf = [0, 0, z];
  surf[SA] = uOf(h0);
  surf[1 - SA] = crossMid + cross;
  c.teleport({ pos: surf.map((x, a) => x + n[a] * (q.low + 0.002)), quat: qMul(quatUp(n, SA), qAxis([0, 0, 1], yaw)) });
  let v15 = 0, v40 = 0, minV = Infinity, exitV = null, tEnd = null, crashed = false, lips = 0;
  const lipIds = new Set(fx.ramps.filter((r) => /^SLIDE\/lip/.test(r.part)).map((r) => r.id));
  for (let k = 1; k <= 9000; k++) {
    c.step(1);
    const s = c.state;
    for (const e of c.events()) {
      if (e.kind === 'contact' && e.crashed) crashed = true;
      if (e.kind === 'contact' && lipIds.has(e.box)) lips++;
    }
    const h = hOf(s.pos[SA]);
    const along = Math.hypot(s.vel[0], s.vel[1], s.vel[2]);
    if (k === 150) v15 = along;
    if (k === 400) v40 = along;
    if (k > 300 && h < hEnd) minV = Math.min(minV, along);
    if (h >= hEnd) {
      exitV = along;
      tEnd = k / 1000;
      break;
    }
  }
  return { v15, v40, minV, exitV, tEnd, crashed, lips };
}

for (const q of quads) {
  for (const mu of [null, 0.1]) {
    const m = mu ?? q.v('floorFriction');
    const rows = [];
    for (let h = 0.15; h < hEnd - 0.12; h += 0.1) rows.push([h, await slideFrom(q, h, mu)]);
    for (const b of bends) rows.push([b, await slideFrom(q, b, mu)]);     // straddling each bend
    const accel = rows.filter(([, r]) => r.v40 - r.v15 > 0.05);
    const stalls = rows.filter(([, r]) => r.exitV === null || r.minV < 0.05);
    const crashes = rows.filter(([, r]) => r.crashed);
    const top = rows[0][1];
    const mtop = model(profile, rows[0][0], m, q);
    const worst = rows.reduce((w, [h, r]) => (r.v40 - r.v15 < w[1] ? [h, r.v40 - r.v15] : w), [0, Infinity]);
    console.log(`  ${q.name}, friction ${m}${mu == null ? ' (the airframe\'s)' : ' (the slide\'s own)'}: ${rows.length} placements;`
      + ` least gain 0.15->0.4 s ${worst[1].toFixed(3)} m/s at ${worst[0].toFixed(2)} m; from the top: exit ${top.exitV?.toFixed(2)} m/s at ${top.tEnd?.toFixed(2)} s, the model ${mtop.v.toFixed(2)} m/s at ${mtop.t.toFixed(2)} s`);
    if (q.name === 'Air65') {
      check(accel.length === rows.length, `${q.name} friction ${m}: accelerates from rest at all ${rows.length} placements (${rows.length - accel.length} not)`);
      check(stalls.length === 0, `${q.name} friction ${m}: never stalls, every placement leaves the end (${stalls.map(([h]) => h.toFixed(2)).join(' ') || 'none stalled'})`);
      check(crashes.length === 0, `${q.name} friction ${m}: no crash`);
      check(!mtop.stopped && top.exitV !== null && Math.abs(top.exitV - mtop.v) < 0.15 * mtop.v,
        `${q.name} friction ${m}: exit from the top ${top.exitV?.toFixed(3)} m/s against the model's ${mtop.v.toFixed(3)} (${(100 * (top.exitV / mtop.v - 1)).toFixed(1)} %)`);
    }
  }
}

// ---- 3b. placed off the centreline, rims a centimetre from a lip, and yawed
// 45 degrees (the bed is 0.9 m between the lips; the Air65's rims reach about
// 6 cm from its CG). The lips are ramps beside the bed: seams between ramps
// are R2's, so this says what R1 does there.
{
  const half = (beds[0].max[1 - SA] - beds[0].min[1 - SA]) / 2;
  console.log(`3b. the open slide off centre (rims 1 cm from a lip) and yawed 45 deg`);
  for (const q of quads) {
    const reach = q.v('wheelbase') / 2 + q.v('ductOuterRadius');
    const d = half - reach - 0.01;
    for (const mu of [null, 0.1]) {
      const m = mu ?? q.v('floorFriction');
      const rows = [];
      for (const h of [0.15, 0.6, ...bends, 1.6, 2.8, 4.0, 5.4, 6.0]) {
        for (const [cross, yaw] of [[-d, 0], [d, 0], [0, 45 * D], [-d, 45 * D], [d, -45 * D]]) {
          rows.push([h, cross, yaw, await slideFrom(q, h, mu, { cross, yaw })]);
        }
      }
      const bad = rows.filter(([, , , r]) => !(r.v40 - r.v15 > 0.05) || r.exitV === null || r.minV < 0.05 || r.crashed);
      const lipTouches = rows.filter(([, , , r]) => r.lips > 0).length;
      const worst = rows.reduce((w, row) => (row[3].v40 - row[3].v15 < w[3].v40 - w[3].v15 ? row : w));
      const line = `${q.name} friction ${m}: ${rows.length} placements (${d.toFixed(2)} m off centre, yaw 0 and 45 deg): `
        + `${rows.length - bad.length} accelerate, never stall, leave the end, no crash; ${lipTouches} touched a lip; least gain `
        + `${(worst[3].v40 - worst[3].v15).toFixed(3)} m/s (${worst[0].toFixed(2)} m, ${worst[1].toFixed(2)} across, yaw ${(worst[2] / D).toFixed(0)})`
        + (bad.length ? `; NOT: ${bad.map(([h, cr, yw, r]) => `${h.toFixed(2)}/${cr.toFixed(2)}/${(yw / D).toFixed(0)} (gain ${(r.v40 - r.v15).toFixed(2)}, exit ${r.exitV?.toFixed(2)}, min ${r.minV.toFixed(2)}${r.crashed ? ', crash' : ''})`).join(' ')}` : '');
      if (q.name === 'Air65') check(bad.length === 0, line);
      else console.log(`  info ${line}`);
    }
  }
}

// ---- 3c. sliding sideways into a lip (the lip's inner face over the bed's
// edge, a seam between two ramps). Placed 10 cm from a lip on the 30 degree
// bed, moving 0.5 m/s toward it, motors off: it meets the lip, leaves the end,
// and the duct's side stays out of the lip (its side points, R3).
{
  const half = (beds[0].max[1 - SA] - beds[0].min[1 - SA]) / 2;
  console.log('3c. sliding sideways into a lip: the duct stays out of it');
  for (const q of quads) {
    for (const side of [-1, 1]) {
      const world = { floorZ: 0, boxes: pgBoxes, ramps: pgRamps(null) };
      const c = await coreFor(q, world);
      const r = beds[1];
      const { n } = slopeOf(r);
      const hb = profile.find((pp) => pp[3] === r)[0];
      const surf = [0, 0, topAt(r, uOf(hb + 0.1))];
      surf[SA] = uOf(hb + 0.1);
      surf[1 - SA] = crossMid + side * (half - 0.1);
      const vel = [0, 0, 0];
      vel[1 - SA] = side * 0.5;
      c.teleport({ pos: surf.map((x, a) => x + n[a] * (q.low + 0.002)), quat: quatUp(n, SA), vel });
      const lipIds = new Set(fx.ramps.filter((rr) => /^SLIDE\/lip/.test(rr.part)).map((rr) => rr.id));
      let lip = 0, crashed = false, exitV = null, minV = Infinity, closest = Infinity;
      // Along a body axis: the footprint's rim point (on the arm diagonal,
      // R / sqrt 2 out) and the duct's side (R out), past the motor's arm.
      const arm = c.plantDerived.arm, R = q.v('ductOuterRadius');
      for (let k = 1; k <= 8000; k++) {
        c.step(1);
        const st = c.state;
        for (const e of c.events()) {
          if (e.kind === 'contact' && lipIds.has(e.box)) lip++;
          if (e.kind === 'contact' && e.crashed) crashed = true;
        }
        // The CG's closest approach to the lip's inner face (a rim reaches
        // about reach out from the CG, less as the quad turns).
        closest = Math.min(closest, side * ((crossMid + side * half) - st.pos[1 - SA]));
        const h = hOf(st.pos[SA]);
        const along = Math.hypot(...st.vel);
        if (k > 300 && h < hEnd) minV = Math.min(minV, along);
        if (h >= hEnd) { exitV = along; break; }
      }
      const line = `${q.name} toward the ${side < 0 ? 'min' : 'max'}-side lip: ${lip} lip CONTACT events, the CG ${(closest * 1e3).toFixed(1)} mm from the lip face at the closest (the duct's side reaches ${((arm + R) * 1e3).toFixed(1)} mm, the rim point ${((arm + R / Math.SQRT2) * 1e3).toFixed(1)}), `
        + `${exitV === null ? 'did NOT leave the end' : `left the end at ${exitV.toFixed(2)} m/s`}, slowest ${minV.toFixed(2)} m/s${crashed ? ', crash' : ''}`;
      // R3: the duct's side points meet the lip, so no part of the duct goes
      // into it (R1: the rim points held at its face, the side 5.3 mm in).
      if (q.name === 'Air65') check(lip > 0 && exitV !== null && !crashed && closest >= arm + R - 0.0005, line);
      else console.log(`  info ${line}`);
    }
  }
}

// ---- 4. a powered entry onto the 30 degree bed
const bed = beds.find((r) => Math.abs(slopeOf(r).t / D - 30) < 0.5);
console.log(`4. a powered entry onto ${bed.part} (30 deg), armed, throttle at idle: hop and speed off the slope after the touch`);
const cutoff = quads[0].v('contactLossSpeed') / quads[0].v('contactRestitution');
for (const q of quads) {
  for (const s of [2, 3, 4]) {
    for (const into of [0, 3, 6, 9, 20]) {
      const c = await coreFor(q, { floorZ: 0, boxes: pgBoxes, ramps: pgRamps(null) });
      const ch = [1500, 1500, 1500, 1000, 2000, 1000, 1000, 1000];
      for (let k = 0; k < 400; k++) {
        if (c.simTimeUs % 4000 === 0) c.input(ch, c.simTimeUs);
        c.step(1);
      }
      const { n, down } = slopeOf(bed);
      // 5 cm down the bed from its top end (the bend from the 34 degree entry).
      const hb = profile.find((pp) => pp[3] === bed)[0];
      const u = uOf(hb + 0.05);
      const surf = [0, 0, topAt(bed, u)];
      surf[SA] = u;
      surf[1 - SA] = crossMid;
      const a = into * D;
      const vel = down.map((x, k) => s * (Math.cos(a) * x - Math.sin(a) * n[k]));
      c.teleport({ pos: surf.map((x, k) => x + n[k] * (q.low + 0.001)), quat: quatUp(n, SA), vel });
      let touched = null, hop = 0, vOff = 0, crashed = false, rest = null, vIn = 0, prevVel = vel;
      for (let k = 1; k <= 600; k++) {
        if (c.simTimeUs % 4000 === 0) c.input(ch, c.simTimeUs);
        c.step(1);
        const st = c.state;
        for (const e of c.events()) if (e.kind === 'contact' && e.crashed) crashed = true;
        // The CG's height over the bed under it, along that bed's normal.
        const hh = hOf(st.pos[SA]);
        const under = (profile.find((pp) => hh >= pp[0] && hh <= pp[1]) || profile[profile.length - 1])[3];
        const nu = slopeOf(under).n;
        const hgt = (st.pos[2] - topAt(under, st.pos[SA])) * nu[2];
        if (touched === null && (st.contactFlags & 4)) {
          touched = k;
          rest = hgt;
          vIn = -dot(prevVel, nu);
        }
        prevVel = st.vel;
        if (touched !== null && k > touched + 5 && k < touched + 300 && hh < hEnd) {
          hop = Math.max(hop, hgt - rest);
          vOff = Math.max(vOff, dot(st.vel, nu));
        }
      }
      const line = `${q.name} ${s} m/s, ${into} deg in (${vIn.toFixed(2)} m/s into it at the touch): hop ${(hop * 1e3).toFixed(2)} mm, off ${vOff.toFixed(3)} m/s${crashed ? ', CRASH' : ''}`;
      if (into === 20) {
        // Over the cutoff: the floor law's bounce, on a slope as on the floor
        // (e(v)^2 = e^2 - (loss / v)^2), so the hop measure is not blind.
        const e = q.v('contactRestitution'), loss = q.v('contactLossSpeed');
        const want = vIn * Math.sqrt(Math.max(0, e * e - (loss / vIn) ** 2));
        if (s === 4) check(!crashed && hop > 0.002 && Math.abs(vOff - want) < 0.25 * want, `${line}; the law ${want.toFixed(3)} m/s off`);
      } else if (vIn < cutoff * 0.95) {
        check(!crashed && hop < 0.002 && vOff < 0.1, line);
      } else {
        console.log(`  info ${line} (over the law's cutoff, ${cutoff.toFixed(2)} m/s: may bounce by design)`);
      }
    }
  }
}

// ---- 4b. arriving not parallel to the bed: level (30 degrees off it) and
// 12 degrees nose-down or nose-up of it, at 2-4 m/s along it, 3 degrees into
// it, armed at idle. The rims land one by one; ramps have no speculative rows
// until R5, so this is the case most likely to kick. Asserted: no crash, armed
// at the touch; the hop is reported.
console.log(`4b. entries onto ${bed.part} not parallel to it (armed at idle): the hop reported`);
for (const q of quads) {
  for (const s of [2, 3, 4]) {
    for (const [label, off] of [['level', -30 * D], ['12 deg nose-down of it', 12 * D], ['12 deg nose-up of it', -12 * D]]) {
      const c = await coreFor(q, { floorZ: 0, boxes: pgBoxes, ramps: pgRamps(null) });
      const ch = [1500, 1500, 1500, 1000, 2000, 1000, 1000, 1000];
      for (let k = 0; k < 400; k++) {
        if (c.simTimeUs % 4000 === 0) c.input(ch, c.simTimeUs);
        c.step(1);
      }
      const { n, down } = slopeOf(bed);
      const hb = profile.find((pp) => pp[3] === bed)[0];
      const u = uOf(hb + 0.05);
      const surf = [0, 0, topAt(bed, u)];
      surf[SA] = u;
      surf[1 - SA] = crossMid;
      // Turned about the axis across the slope from parallel: off > 0 tips the
      // nose (down the slope) further down.
      const acrossAx = [0, 0, 0];
      acrossAx[1 - SA] = SA === 1 ? -dirU : dirU;
      const quat = qMul(qAxis(acrossAx, off), quatUp(n, SA));
      const reach = q.v('wheelbase') / 2 + q.v('ductOuterRadius');
      const a = 3 * D;
      const vel = down.map((x, k) => s * (Math.cos(a) * x - Math.sin(a) * n[k]));
      c.teleport({ pos: surf.map((x, k) => x + n[k] * (q.low + reach * Math.abs(Math.sin(off)) + 0.002)), quat, vel });
      let touched = null, hop = 0, vOff = 0, crashed = false, rest = null, armedAtTouch = null;
      for (let k = 1; k <= 600; k++) {
        if (c.simTimeUs % 4000 === 0) c.input(ch, c.simTimeUs);
        c.step(1);
        const st = c.state;
        for (const e of c.events()) if (e.kind === 'contact' && e.crashed) crashed = true;
        const hh = hOf(st.pos[SA]);
        const under = (profile.find((pp) => hh >= pp[0] && hh <= pp[1]) || profile[profile.length - 1])[3];
        const nu = slopeOf(under).n;
        const hgt = (st.pos[2] - topAt(under, st.pos[SA])) * nu[2];
        if (touched === null && (st.contactFlags & 4)) {
          touched = k;
          armedAtTouch = c.fc.armed;
          rest = hgt;
        }
        // From the touch on: a hop is a rise above the lowest the CG has been
        // over the bed so far (the quad turning onto the slope only lowers it),
        // the speed off the slope at any tick.
        if (touched !== null && k > touched && k < touched + 300 && hh < hEnd) {
          rest = Math.min(rest, hgt);
          hop = Math.max(hop, hgt - rest);
          vOff = Math.max(vOff, dot(st.vel, nu));
        }
      }
      const line = `${q.name} ${s} m/s, ${label}: ${touched === null ? 'NO TOUCH' : `armed at the touch ${armedAtTouch}`}, hop ${(hop * 1e3).toFixed(1)} mm, off the slope at most ${vOff.toFixed(3)} m/s${crashed ? ', CRASH' : ''}`;
      check(touched !== null && armedAtTouch === true && !crashed, line);
    }
  }
}

// ---- 5. contact flags, ids, clearance
console.log('5. on a ramp: contact flag 4, the ramp\'s id, the clearance over its top');
{
  const q = quads[0];
  const r = { min: [0, -0.5], max: [2, 0.5], axis: 0, topAtMin: 0.3, topAtMax: 0.3 + Math.tan(25 * D) * 2, thick: 0.1, id: 77 };
  const c = await coreFor(q, { floorZ: 0, ramps: [r] });
  const { n } = slopeOf(r);
  const z = topAt(r, 1);
  check(Math.abs(c.clearanceAt([1, 0, z + 0.2]) - 0.2) < 1e-6, `clearanceAt 0.2 m over the 25 deg top: ${c.clearanceAt([1, 0, z + 0.2]).toFixed(6)} m (no floor pad, as over a box top)`);
  c.teleport({ pos: [1, 0, z + 0.05], quat: quatUp(n, 0) });
  let flags = 0;
  const ids = new Set();
  for (let k = 0; k < 300; k++) {
    c.step(1);
    flags |= c.state.contactFlags;
    for (const e of c.events()) if (e.kind === 'contact') ids.add(e.box);
  }
  check((flags & 6) === 6, `contact flags ${flags}: 2 and 4`);
  check(ids.has(77) && ids.size === 1, `CONTACT events name the ramp (${[...ids].join(', ')})`);
}

console.log(failures ? `ramp-slide: ${failures} FAILED` : 'ramp-slide: PASS');
process.exit(failures ? 1 : 0);
