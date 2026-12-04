// Ramps, R3: the ducts' sides. A duct is a tube round its motor, from its
// bottom rim to its top rim; the footprint's points sit on the rims' arm
// diagonals, so between them a duct's side meets a wall through its side
// points (one per wall normal and rim, at the rim's point furthest that way)
// and a box's underside through its top rim's highest point. From R3 they
// meet ramps too: a ramp's ends and sides are walls, and a sloped underside
// (the tube's roof) is met at each top rim's point furthest into it (the
// ramp's top normal): under a slope the highest point is the wrong one, and a
// level rim has none.
//
// Measured against the duct's real circles (32 points round each rim), the
// Playground fixture (its layout printed), crash x4, motors off (sections 3
// and 5: worlds of their own; section 3 at a hover's duty):
//   - rising into the tube's 28 degree roof at 0.5, 1 and 2 m/s, the top
//     rims' deepest point 5 mm under it: level, pitched 15 degrees nose-down
//     or up of the roof, and rolled 30 degrees across the tube (level, and
//     parallel to the roof): no rim point more than 0.5 mm into the roof,
//     and each reached it (within 0.5 mm). Level or pitched along the tube a
//     rim's deepest point is its point toward the tube's axis, a wall's side
//     point already; rolled it is neither that nor the highest point, and
//     only the slope's own side point (R3) holds it (without it, 3.2 mm in
//     level and 1.4 mm parallel to the roof);
//   - grazing a tube wall (yawed 20 degrees, 0.4 m/s into it, 1.5 m/s down
//     the tube): no rim point more than 0.5 mm into the wall, and the rims
//     reached it (before R3: 1.7 mm in);
//   - a ramp table against a ramp wall (a T-join), the quad leaned 0.65 and
//     0.8 rad into the wall at a hover's duty, its wall-side ducts resting on
//     the table at the wall for 2 s: flat with the wall in two pieces (the
//     M4 T-join, as ramps), and 10 degrees up along the wall with the table
//     ending at the wall's face (a slide's bed at its lip) or running under
//     the wall (a tube's floor), and the tube's way round (up along x, the
//     wall on -y; a sign slip in the plane's x term fails it alone): no rim
//     point more than 1 mm above the table more than 0.5 mm past the wall's
//     face, each pose pressed on the wall
//     with a rim's wall-ward point under the table's top (where the wall's
//     face is a seam, so nothing answers that point). A rim's point just
//     above the ramp's top, furthest toward the wall, is a side point (R3c,
//     as a box top's level points; without them 1.0 mm flat and 1.9 mm on
//     the slope, the Fractal75 15 to 16 mm; taking the top as level at the
//     quad, 1.7 mm on the slope). The Fractal75's numbers are information:
//     it stays on the wall only 120 to 430 ms there, as its box twin does.
//     A ramp's bottom is a level too (a top rim under a deck at a wall), as
//     a box's; nothing separates it, and at rest nothing can: the mirror of
//     the T-join needs the rim's wall-ward point highest, so the quad leans
//     away from the wall, and with its thrust away from the wall and a
//     deck's push down its underside nothing holds it on the wall (R4,
//     2026-12-02: 24 pressed poses and 972 flights up into the line where a
//     deck's level or sloped bottom meets a wall, 1 to 3 m/s, none missed
//     with the bottoms or without them);
//   - driven diagonally into a ramp's vertical corner at 1 m/s (a lip's low
//     end at mid-height and with the top rims 3 mm under its top, where the
//     top's slope matters; the tube mouth's wall end over the tray), yawed 0
//     to 75 degrees and 0 or 20 mm off the corner's line: no rim point more
//     than 0.5 mm in, the same solid as a box beside it, and every pose the
//     box's corner reaches reaches it (R3d's corner points; without them a
//     duct went 18 mm in). From R4 the hull holds the duct off in 3 of the
//     18 poses, the box's as the ramp's (and from R4b a sloped side edge's
//     points leave a rim by an open corner in reach to the corner's points:
//     taken by both, the two pushes threw a quad straight back off a lip's
//     low end, 3 poses unreached);
//   - driven diagonally under a ramp's high end (20 and 30 degrees), the top
//     rims 1 or 3 mm under its corner's bottom: within the corner's reach the
//     underside is lower than at the corner, and the corner's points take a
//     rim's height against its sloped planes there (R3d's slopes; without
//     them 6.2 mm in at 20 degrees, 9 mm at 30). No rim point more than
//     0.5 mm in, and every pose reached it. At 30 degrees a corner's point
//     leaves by its face alone (R4b): weighed as a level, the sloped bottom's
//     shallower push won at the point and was too deep to answer (3.7 and
//     4.6 mm in);
//   - driven level into a ramp's side where its top slopes along it (15, 25
//     and 34 degrees, rising either way; a wall 1.2 m long, its corners out
//     of reach), the rim's point nearest the side 0.5 to 4 mm over the top,
//     yawed 0 and 30 degrees, 0.5 to 2 m/s, motors off: in the rim's plane
//     the side and the sloped top make a corner, and the arc under the top
//     and past the side is no side point's (R4b's sloped side edges; before,
//     3.3 to 5.3 mm in). Over the first 15 ms from the first touch, no rim
//     point more than 1 mm past the side while nearer it than the top (a
//     box wall met with the rim over its top: 0.9 mm), and each flight
//     touched it (360 points a rim here: the arc under the top can be
//     shorter than 32 points' spacing). The same with the duct 50 mm from
//     either end, the corner in reach but the rim beyond its heights: a rim
//     the corner's points took is theirs, any other this pass's (left to the
//     corner by reach alone, 4.3 mm in);
//
//   node tests/node/ramp-sides.test.mjs [wasm]
//
// This file is part of quadmath-sim-core, GPL-3.0-or-later. See LICENSE.
import { readFile } from 'node:fs/promises';
import { SimCore } from '../../src/js/sim-core.js';

const root = new URL('../../', import.meta.url);
const wasm = await WebAssembly.compile(await readFile(process.argv[2] || new URL('dist/sim-core.wasm', root)));
const fx = JSON.parse(await readFile(new URL('tests/fixtures/maps/playground.json', root), 'utf8'));
const D = Math.PI / 180;
const boxes = fx.boxes.map((b) => ({ min: b.um.slice(0, 3).map((v) => v / 1e6), max: b.um.slice(3, 6).map((v) => v / 1e6), id: b.id }));
const ramps = fx.ramps.map((r) => ({ ...r.module, id: r.id, part: r.part }));
const world = { floorZ: 0, boxes, ramps: ramps.map(({ part, ...r }) => r) };
console.log(`ramp-sides: the Playground fixture, layout ${fx.layoutVersion}`);

const quads = [];
for (const [name, af, cfg] of [['Air65', 'airframes/air65.json', 'configs/air65-ryfly-2026-10-23.txt'], ['Fractal75', 'airframes/fractal75.json', 'configs/fractal75-ryfly-2026-11-03.txt']]) {
  const air = JSON.parse(await readFile(new URL(af, root), 'utf8'));
  air.values.crashScale.value *= 4;
  quads.push({ name, air, v: (k) => air.values[k].value, diff: await readFile(new URL(cfg, root), 'utf8') });
}
const topAt = (r, u) => r.topAtMin + (r.topAtMax - r.topAtMin) * (u - r.min[r.axis]) / (r.max[r.axis] - r.min[r.axis]);
const angleOf = (r) => Math.atan(Math.abs(r.topAtMax - r.topAtMin) / (r.max[r.axis] - r.min[r.axis]));
function rotate(q, v) {
  const [w, x, y, z] = q;
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
}
const qMul = (a, b) => [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
  a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]];
// The rims' points (module frame): 4 ducts x 2 rims x n (32).
function rimPoints(c, q, state, n = 32) {
  const arm = c.plantDerived.arm, R = q.v('ductOuterRadius'), below = q.v('hullBelow'), h = q.v('ductHeight');
  const out = [];
  for (const [mx, my] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    for (const rim of [0, 1]) {
      for (let k = 0; k < n; k++) {
        const a = k / n * 2 * Math.PI;
        const b = [mx * arm + R * Math.cos(a), my * arm + R * Math.sin(a), -below + rim * h];
        const w = rotate(state.quat, b);
        out.push({ rim, p: w.map((x, i) => x + state.pos[i]) });
      }
    }
  }
  return out;
}
// A ramp's depth at p through its sloped bottom (from below), or a side face.
const roofDepth = (r, p) => (p[2] - (topAt(r, p[r.axis]) - r.thick)) * Math.cos(angleOf(r));
const inFoot = (r, p) => p[0] >= r.min[0] && p[0] <= r.max[0] && p[1] >= r.min[1] && p[1] <= r.max[1];

let failures = 0;
const check = (ok, what) => {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`);
};

// ---- 1. rising into the tube's roof
const roof = ramps.find((r) => r.part === 'TUBE/roof2');
const floor = ramps.find((r) => r.part === 'TUBE/floor2');
console.log(`1. rising into ${roof.part} (${(angleOf(roof) / D).toFixed(0)} deg) from the bore's middle`);
for (const q of quads) {
  for (const [label, pitch, roll] of [['level', 0, 0], ['15 deg nose-down of the roof', 15, 0], ['15 deg nose-up of the roof', -15, 0],
    ['level, rolled 30 deg', 0, 30], ['parallel to the roof, rolled 30 deg', 0.001, 30]]) {
    for (const vUp of [0.5, 1, 2]) {
      const c = await SimCore.load(wasm, { trace: false });
      c.configure({ diff: q.diff, plant: q.air, world });
      c.step(50);
      const x = (roof.min[0] + roof.max[0]) / 2, y = 2.5;
      // Level, or turned about the axis across the tube (module y).
      const t = angleOf(roof), s = roof.topAtMax >= roof.topAtMin ? 1 : -1;
      const along = pitch === 0 ? 0 : (s * t + pitch * D);
      const quat = qMul([Math.cos(along / 2), 0, Math.sin(along / 2), 0], [Math.cos(roll * D / 2), Math.sin(roll * D / 2), 0, 0]);
      // The top rims' deepest point 5 mm under the roof.
      const z0 = topAt(floor, x) + 0.2;
      const first = Math.max(...rimPoints(c, q, { pos: [x, y, z0], quat }).filter((r) => r.rim === 1).map((r) => roofDepth(roof, r.p)));
      const z = z0 - (first + 0.005) / Math.cos(t);
      c.teleport({ pos: [x, y, z], quat, vel: [0, 0, vUp] });
      let worst = -Infinity;
      for (let k = 0; k < 400; k++) {
        c.step(1);
        for (const { rim, p } of rimPoints(c, q, c.state)) if (rim === 1 && inFoot(roof, p)) worst = Math.max(worst, roofDepth(roof, p));
      }
      const line = `${q.name} ${label}, ${vUp} m/s up: the top rims at most ${(worst * 1e3).toFixed(2)} mm into the roof`;
      if (q.name === 'Air65') check(worst <= 0.0005 && worst >= -0.0005, line + (worst < -0.0005 ? ' (never reached it)' : ''));
      else console.log(`  info ${line}`);
    }
  }
}

// ---- 2. grazing a tube wall
console.log('2. grazing the tube\'s east wall (its face at y 2.125): the ducts\' rims against it');
for (const q of quads) {
  const c = await SimCore.load(wasm, { trace: false });
  c.configure({ diff: q.diff, plant: q.air, world });
  c.step(50);
  const t = angleOf(floor), x = (floor.min[0] + floor.max[0]) / 2 + 0.6, y = 2.25;
  const n = [-Math.sin(t), 0, Math.cos(t)];
  const qs = [Math.cos(Math.atan2(n[0], n[2]) / 2), 0, Math.sin(Math.atan2(n[0], n[2]) / 2), 0];
  const quat = qMul(qs, [Math.cos(10 * D), 0, 0, Math.sin(10 * D)]);
  const z = topAt(floor, x);
  c.teleport({ pos: [x + n[0] * (q.v('hullBelow') + 0.002), y, z + n[2] * (q.v('hullBelow') + 0.002)], quat, vel: [-1.5 * Math.cos(t), -0.4, -1.5 * Math.sin(t)] });
  let worst = -Infinity;
  for (let k = 0; k < 600; k++) {
    c.step(1);
    for (const { p } of rimPoints(c, q, c.state)) if (p[0] >= floor.min[0] && p[0] <= floor.max[0]) worst = Math.max(worst, 2.125 - p[1]);
  }
  const line = `${q.name}: the rims at most ${(worst * 1e3).toFixed(2)} mm into the wall`;
  if (q.name === 'Air65') check(worst <= 0.0005 && worst >= -0.0005, line + (worst < -0.0005 ? ' (never reached it)' : ''));
  else console.log(`  info ${line}`);
}

// ---- 3. a ramp table against a wall (R3c)
console.log('3. leaned into a wall standing at a ramp table (a T-join; flat, and 10 deg up along the wall): the rims above the table against the wall');
{
  // Each case: the wall's face at c (module axis 0 or 1) = face, the wall on
  // its sgn side; the table's top rising along the other axis a.
  const tjCases = [];
  const flat = (x0, x1, y0, y1, z0, z1) => ({ min: [x0, y0], max: [x1, y1], axis: 0, topAtMin: z1, topAtMax: z1, thick: z1 - z0 });
  // Flat: the M4 T-join (plant-world) as ramps, the wall in two pieces.
  tjCases.push({ label: 'flat, the wall in two pieces', c: 0, sgn: 1, face: 2, slope: 0, along: -0.0128, top: () => 0.5,
    ramps: [flat(1, 2, -1, 1, 0, 0.5), flat(2, 2.2, -1, 0, 0, 2), flat(2, 2.2, 0, 1, 0, 2)] });
  // 10 degrees up along the wall (module y), the wall on +x: a table ending
  // at the wall's face (a slide's bed at its lip), and one running under the
  // wall (a tube's floor).
  const t = Math.tan(10 * D), lo = -5, hi = 5, z0 = 0.5, rise = (u) => z0 + t * (u - lo);
  for (const under of [false, true]) {
    tjCases.push({ label: `10 deg up along the wall, the table ${under ? 'running under the wall' : "ending at the wall's face"}`, c: 0, sgn: 1, face: 2,
      slope: 10, along: 2, top: (p) => rise(p[1]),
      ramps: [{ min: [1, lo], max: [under ? 2.2 : 2, hi], axis: 1, topAtMin: z0, topAtMax: rise(hi), thick: 0.5 },
        { min: [2, lo], max: [2.2, hi], axis: 1, topAtMin: z0 + 1.5, topAtMax: rise(hi) + 1.5, thick: 2 }] });
  }
  // The tube's way: 10 degrees up along module x, the wall on -y, the table running under it.
  tjCases.push({ label: 'the tube\'s way (up along x, the wall on -y), the table running under the wall', c: 1, sgn: -1, face: -2,
    slope: 10, along: 2, top: (p) => rise(p[0]),
    ramps: [{ min: [lo, -2.2], max: [hi, -1], axis: 0, topAtMin: z0, topAtMax: rise(hi), thick: 0.5 },
      { min: [lo, -2.2], max: [hi, -2], axis: 0, topAtMin: z0 + 1.5, topAtMax: rise(hi) + 1.5, thick: 2 }] });
  const qAxis = (ax, ang) => [Math.cos(ang / 2), ax[0] * Math.sin(ang / 2), ax[1] * Math.sin(ang / 2), ax[2] * Math.sin(ang / 2)];
  for (const q of quads) {
    for (const k of tjCases) {
      for (const lean of [0.65, 0.8]) {
        const c = await SimCore.load(wasm, { trace: false });
        c.configure({ diff: q.diff, plant: q.air, world: { floorZ: 0, boxes: [], ramps: k.ramps.map((r, i) => ({ ...r, id: i + 1 })) } });
        c.step(50);
        // On the slope (about the wall's normal axis: e_a x z), then leaned
        // toward the wall about the body's z x d (the wall side down).
        const a = 1 - k.c, d = [0, 0, 0], ea = [0, 0, 0];
        d[k.c] = k.sgn;
        ea[a] = 1;
        const slopeAx = [ea[1], -ea[0], 0], leanAx = [-d[1], d[0], 0];
        const quat = qMul(qAxis(slopeAx, k.slope * D), qAxis(leanAx, lean));
        const above = (p) => p[2] - k.top(p);
        const past = (p) => (p[k.c] - k.face) * k.sgn;
        // The rims' wall-ward point 10 mm off the face, the lowest on the table.
        const pos = [0, 0, 0];
        pos[a] = k.along;
        pos[k.c] = k.face - k.sgn * 0.01 - k.sgn * Math.max(...rimPoints(c, q, { pos, quat }).map(({ p }) => p[k.c] * k.sgn));
        pos[2] = -Math.min(...rimPoints(c, q, { pos, quat }).map(({ p }) => above(p)));
        c.teleport({ pos, quat });
        c.motorOverride(-1, c.plantDerived.dutyHover);
        let far = -Infinity, on = 0, buried = 0;
        for (let n = 0; n < 2000; n++) {
          c.step(1);
          const pts = rimPoints(c, q, c.state).map(({ p }) => p);
          for (const p of pts) if (above(p) > 0.001) far = Math.max(far, past(p));
          if (pts.some((p) => Math.abs(past(p)) < 0.001 && above(p) > 0 && above(p) < 0.02)) on++;
          if (pts.some((p) => past(p) > -0.001 && above(p) < 0)) buried++;
        }
        const line = `${q.name} ${k.label}, leaned ${lean} rad: the rims more than 1 mm above the table at most ${(far * 1e3).toFixed(2)} mm past the wall's face; on the wall ${on} ms, a wall-ward point under the top there ${buried} ms`;
        if (q.name === 'Air65') check(far <= 0.0005 && on >= 1000 && buried >= 1000, line);
        else console.log(`  info ${line}`);
      }
    }
  }
}

// ---- 4. a ramp's vertical corner (R3d)
console.log("4. driven diagonally into a ramp's vertical corner (a lip's end, the tube mouth's wall), against the same solid as a box");
{
  // Depth inside ramp r (the least of its faces' distances; above 0 inside).
  const rampIn = (r, p) => {
    const cr = 1 - r.axis, t = angleOf(r), top = topAt(r, p[r.axis]);
    return Math.min(p[r.axis] - r.min[r.axis], r.max[r.axis] - p[r.axis], p[cr] - r.min[cr], r.max[cr] - p[cr],
      (top - p[2]) * Math.cos(t), (p[2] - top + r.thick) * Math.cos(t));
  };
  const corners = [
    // part, the corner (module x, y), the way in (unit, across the floor), the heights: [label, CG z]
    { part: 'SLIDE/lipN5', at: (r) => [r.max[0], r.min[1]], into: [-Math.SQRT1_2, Math.SQRT1_2],
      heights: (r, q) => [['mid-height', topAt(r, r.min[1]) - r.thick / 2],
        ['top rims 3 mm under its top', topAt(r, r.min[1]) - 0.003 + q.v('hullBelow') - q.v('ductHeight')]] },
    { part: 'TUBE/trayE', at: (r) => [r.min[0], r.max[1]], into: [Math.SQRT1_2, -Math.SQRT1_2],
      heights: (r, q) => [['mid-height over the tray', (topAt(r, r.min[0]) + topAt(ramps.find((x) => x.part === 'TUBE/tray'), r.min[0])) / 2]] },
  ];
  for (const q of quads) {
    for (const k of corners) {
      const r = ramps.find((x) => x.part === k.part);
      const others = ramps.filter((x) => x !== r && Math.max(x.min[0] - r.max[0], r.min[0] - x.max[0], x.min[1] - r.max[1], r.min[1] - x.max[1]) < 0.2);
      const twin = { min: [r.min[0], r.min[1], Math.min(r.topAtMin, r.topAtMax) - r.thick], max: [r.max[0], r.max[1], Math.max(r.topAtMin, r.topAtMax)], id: r.id };
      const boxWorld = { floorZ: 0, boxes: [...world.boxes, twin], ramps: world.ramps.filter((x) => x.id !== r.id) };
      const [cx, cy] = k.at(r);
      for (const [hl, zc] of k.heights(r, q)) {
        const res = { ramp: -Infinity, box: -Infinity };
        // The poses each never reached (from R4 the hull holds a duct off a
        // corner in some, the ramp's as the box's).
        const missed = { ramp: new Set(), box: new Set() };
        let cases = 0;
        for (const yaw of [0, 15, 30, 45, 60, 75]) for (const off of [-0.02, 0, 0.02]) for (const kind of ['ramp', 'box']) {
          const c = await SimCore.load(wasm, { trace: false });
          c.configure({ diff: q.diff, plant: q.air, world: kind === 'ramp' ? world : boxWorld });
          c.step(50);
          const d = c.plantDerived.arm * Math.SQRT2 + q.v('ductOuterRadius') + 0.03;
          // Arrive at the corner's height: thrown up so the top of the arc is there.
          const T = d / 1.0, g = 9.80665;
          const side = [-k.into[1], k.into[0]];
          const pos = [cx - k.into[0] * d + side[0] * off, cy - k.into[1] * d + side[1] * off, zc - g * T * T / 2];
          c.teleport({ pos, quat: [Math.cos(yaw * D / 2), 0, 0, Math.sin(yaw * D / 2)], vel: [k.into[0], k.into[1], g * T] });
          let worst = -Infinity;
          for (let t = 0; t < 150; t++) {
            c.step(1);
            for (const { p } of rimPoints(c, q, c.state)) if (others.every((x) => rampIn(x, p) < -0.0001)) worst = Math.max(worst, rampIn(r, p));
          }
          res[kind] = Math.max(res[kind], worst);
          if (kind === 'ramp') cases++;
          if (worst < -0.0005) missed[kind].add(`${yaw}/${off}`);
        }
        const extra = [...missed.ramp].filter((p) => !missed.box.has(p));
        const line = `${q.name} ${k.part}'s corner, ${hl}, yawed 0-75 deg, 0 and 20 mm off its line, 1 m/s: the rims at most ${(res.ramp * 1e3).toFixed(2)} mm in (as a box: ${(res.box * 1e3).toFixed(2)}); ${cases - missed.ramp.size} of ${cases} reached it (as a box: ${cases - missed.box.size})${extra.length ? `; reached as a box only: ${extra.join(', ')}` : ''}`;
        if (q.name === 'Air65') check(res.ramp <= 0.0005 && extra.length === 0, line);
        else console.log(`  info ${line}`);
      }
    }
  }
}

// ---- 5. a ramp's corner under its sloped underside (R3d's slopes)
console.log("5. driven diagonally under a ramp's high end, the top rims just under its corner's bottom: the corner's slopes");
{
  const rampIn = (r, p) => {
    const cr = 1 - r.axis, t = angleOf(r), top = topAt(r, p[r.axis]);
    return Math.min(p[r.axis] - r.min[r.axis], r.max[r.axis] - p[r.axis], p[cr] - r.min[cr], r.max[cr] - p[cr],
      (top - p[2]) * Math.cos(t), (p[2] - top + r.thick) * Math.cos(t));
  };
  for (const q of quads) {
    for (const [deg, dl, bound] of [[20, 0.001, 0.0005], [30, 0.001, 0.0005], [30, 0.003, 0.0005]]) {
      const k = Math.tan(deg * D);
      // 1 m up along x, 0.4 m wide; the corner at its high end, -y side.
      const r = { min: [0, -0.2], max: [1, 0.2], axis: 0, topAtMin: 0.8, topAtMax: 0.8 + k, thick: 0.2 };
      const into = [-Math.SQRT1_2, Math.SQRT1_2];
      let worst = -Infinity, unreached = 0, cases = 0;
      for (const yaw of [0, 15, 30, 45, 60, 75]) for (const off of [-0.02, 0, 0.02]) {
        const c = await SimCore.load(wasm, { trace: false });
        c.configure({ diff: q.diff, plant: q.air, world: { floorZ: 0, boxes: [], ramps: [{ ...r, id: 1 }] } });
        c.step(50);
        // The top rims dl under the corner's bottom, at the top of the arc:
        // within the corner's reach the underside is lower, so they meet it.
        const zc = r.topAtMax - r.thick - dl + q.v('hullBelow') - q.v('ductHeight');
        const d = c.plantDerived.arm * Math.SQRT2 + q.v('ductOuterRadius') + 0.03, T = d / 1.0, g = 9.80665;
        const side = [-into[1], into[0]];
        const pos = [1 - into[0] * d + side[0] * off, -0.2 - into[1] * d + side[1] * off, zc - g * T * T / 2];
        c.teleport({ pos, quat: [Math.cos(yaw * D / 2), 0, 0, Math.sin(yaw * D / 2)], vel: [into[0], into[1], g * T] });
        let w = -Infinity;
        for (let t = 0; t < 150; t++) {
          c.step(1);
          for (const { p } of rimPoints(c, q, c.state)) w = Math.max(w, rampIn(r, p));
        }
        worst = Math.max(worst, w);
        cases++;
        if (w < -0.0005) unreached++;
      }
      const line = `${q.name} ${deg} deg, the top rims ${dl * 1e3} mm under the corner's bottom, yawed 0-75 deg, 0 and 20 mm off its line, 1 m/s: the rims at most ${(worst * 1e3).toFixed(2)} mm in (bound ${bound * 1e3} mm); ${cases - unreached} of ${cases} reached it`;
      if (q.name === 'Air65') check(worst <= bound && unreached === 0, line);
      else console.log(`  info ${line}`);
    }
  }
}

// ---- 6. a ramp's sloped side edge (R4b)
console.log("6. driven level into a ramp's side where its top slopes along it, the rim's point nearest the side over the top: the sloped side edge");
{
  for (const q of quads) {
    const rows = [];
    // At y 0, its corners out of reach; and the duct 50 mm from either end
    // (the corner in reach, the rim beyond the corner's heights).
    const flights = [];
    for (const deg of [0, 15, 25, 34]) for (const dz of [0.0005, 0.002, 0.004]) for (const yaw of [0, 30]) for (const speed of [0.5, 1, 2]) for (const up of deg ? [-1, 1] : [1]) flights.push({ y0: 0, deg, dz, yaw, speed, up });
    for (const y0 of [-0.55, 0.55]) for (const deg of [15, 25, 34]) for (const dz of [0.0005, 0.002]) for (const yaw of [0, 30]) for (const speed of [0.5, 2]) for (const up of [-1, 1]) flights.push({ y0, deg, dz, yaw, speed, up });
    for (const { y0, deg, dz, yaw, speed, up } of flights) {
      // A wall 80 mm thick, 1.2 m along y, its outer face at x 0.08, met from
      // +x; its top rising along y (up), or level (0 deg: a box, the same flight).
      const k = Math.tan(deg * D) * up;
      const r = { min: [0, -0.6], max: [0.08, 0.6], axis: 1, topAtMin: 0.5 - 0.6 * k, topAtMax: 0.5 + 0.6 * k, thick: 0.5, id: 1 };
      const w = deg ? { floorZ: 0, boxes: [], ramps: [r] } : { floorZ: 0, boxes: [{ min: [0, -0.6, 0], max: [0.08, 0.6, 0.5], id: 1 }], ramps: [] };
      const top = (y) => 0.5 + k * y, cosT = Math.cos(deg * D);
      const c = await SimCore.load(wasm, { trace: false });
      c.configure({ diff: q.diff, plant: q.air, world: w });
      c.step(50);
      const arm = c.plantDerived.arm, R = q.v('ductOuterRadius');
      const quat = [Math.cos(yaw * D / 2), 0, 0, Math.sin(yaw * D / 2)];
      // The bottom rim of the duct nearest the side: its point nearest the
      // side 2 mm off it, that duct at y0, dz over the top there.
      const near = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([mx, my]) => rotate(quat, [mx * arm, my * arm, -q.v('hullBelow')]))
        .reduce((a, b) => (a[0] < b[0] ? a : b));
      c.teleport({ pos: [0.082 - near[0] + R, y0 - near[1], top(y0) + dz - near[2]], quat, vel: [-speed, 0, 0] });
      // The deepest a rim point gets past the side while nearer the side
      // than the top, over the first 15 ms from the first touch (before a
      // duct can settle on the top).
      let first = null, worst = 0;
      for (let t = 1; t <= 60; t++) {
        c.step(1);
        let touch = false;
        for (const { p } of rimPoints(c, q, c.state, 360)) {
          if (p[1] < -0.6 || p[1] > 0.6) continue;
          const past = 0.08 - p[0], under = (top(p[1]) - p[2]) * cosT;
          if (past > -0.0002 && under > 0) touch = true;
          if (first !== null && t - first <= 15 && past > 0 && under >= past) worst = Math.max(worst, past);
        }
        if (touch && first === null) first = t;
      }
      rows.push({ y0, deg, worst, touched: first !== null });
    }
    const box = rows.filter((x) => x.deg === 0), ramp = rows.filter((x) => x.deg > 0 && x.y0 === 0), ends = rows.filter((x) => x.y0 !== 0);
    const worst = Math.max(...ramp.map((x) => x.worst)), touched = ramp.filter((x) => x.touched).length;
    const per = [15, 25, 34].map((d) => `${d} deg ${(Math.max(...ramp.filter((x) => x.deg === d).map((x) => x.worst)) * 1e3).toFixed(2)}`).join(', ');
    const line = `${q.name} 15, 25 and 34 deg, both ways along the side, the near point 0.5 to 4 mm over the top, yawed 0 and 30 deg, 0.5 to 2 m/s: past the side at most ${(worst * 1e3).toFixed(2)} mm (${per}; bound 1 mm), ${touched} of ${ramp.length} touched; a box wall, the rim over its top, ${(Math.max(...box.map((x) => x.worst)) * 1e3).toFixed(2)} mm`;
    if (q.name === 'Air65') check(worst <= 0.001 && touched >= 0.9 * ramp.length, line);
    else console.log(`  info ${line}`);
    const endWorst = Math.max(...ends.map((x) => x.worst)), endTouched = ends.filter((x) => x.touched).length;
    const endLine = `${q.name} the same, the duct 50 mm from either end (its corner in reach): past the side at most ${(endWorst * 1e3).toFixed(2)} mm (bound 1 mm), ${endTouched} of ${ends.length} touched`;
    if (q.name === 'Air65') check(endWorst <= 0.001 && endTouched >= 0.9 * ends.length, endLine);
    else console.log(`  info ${endLine}`);
  }
}

console.log(failures ? `ramp-sides: ${failures} FAILED` : 'ramp-sides: PASS');
process.exit(failures ? 1 : 0);
