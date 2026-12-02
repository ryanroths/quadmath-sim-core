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
// Playground fixture (its layout printed), crash x4, motors off:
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
//   - the layout has no T-join a level point would be needed at: no wall (a
//     ramp or a box) stands above a ramp's top and runs past that ramp's
//     end. Box tops get level points (a rim's point just above a table's
//     top, against the wall the table stands at); ramp tops do not (R3c, not
//     built: where the wall and the floor span the same length, a duct
//     resting on the floor cannot bury its wall-ward point in the floor, and
//     the Playground's tube and slide joins all do). A layout that breaks
//     this needs them;
//   - driven diagonally into a ramp's vertical corner at 1 m/s (a lip's low
//     end at mid-height and with the top rims 3 mm under its top, where the
//     top's slope matters; the tube mouth's wall end over the tray), yawed 0
//     to 75 degrees and 0 or 20 mm off the corner's line: every pose reaches
//     it, no rim point more than 0.5 mm in, the same solid as a box beside it
//     (R3d's corner points; without them a duct went 18 mm in).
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
// The rims' points (module frame): 4 ducts x 2 rims x 32.
function rimPoints(c, q, state) {
  const arm = c.plantDerived.arm, R = q.v('ductOuterRadius'), below = q.v('hullBelow'), h = q.v('ductHeight');
  const out = [];
  for (const [mx, my] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    for (const rim of [0, 1]) {
      for (let k = 0; k < 32; k++) {
        const a = k / 32 * 2 * Math.PI;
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

// ---- 3. no T-join of a wall past a ramp top's end
console.log("3. the layout: walls standing above a ramp's top stop at its ends");
{
  const E = 1e-6, joins = [];
  // Each solid's top and bottom heights at u along a floor's slope axis.
  const solids = [...ramps.map((r) => ({ part: r.part, min: r.min, max: r.max,
    hiAt: (u, ax) => (ax === r.axis ? topAt(r, u) : Math.max(r.topAtMin, r.topAtMax)),
    loAt: (u, ax) => (ax === r.axis ? topAt(r, u) : Math.min(r.topAtMin, r.topAtMax)) - r.thick })),
  ...boxes.map((b, i) => ({ part: fx.boxes[i].part, min: b.min, max: b.max, hiAt: () => b.max[2], loAt: () => b.min[2] }))];
  let bad = 0;
  for (const f of ramps) {
    const ax = f.axis, cr = 1 - ax;
    for (const w of solids) {
      if (w.part === f.part) continue;
      // Footprints overlapping along the floor's slope, and overlapping or
      // touching across it (a tube's wall stands on its floor's edge; a lip
      // beside its bed).
      if (!(w.min[ax] < f.max[ax] - E && w.max[ax] > f.min[ax] + E && w.min[cr] <= f.max[cr] + E && w.max[cr] >= f.min[cr] - E)) continue;
      // Above the floor's top over the overlap, and reaching down to it.
      const u0 = Math.max(w.min[ax], f.min[ax]), u1 = Math.min(w.max[ax], f.max[ax]);
      if (![u0, u1].some((u) => w.hiAt(u, ax) > topAt(f, u) + E && w.loAt(u, ax) < topAt(f, u) + E)) continue;
      joins.push(`${w.part} on ${f.part}`);
      if (w.min[ax] < f.min[ax] - E || w.max[ax] > f.max[ax] + E) {
        bad++;
        console.log(`  ${w.part} stands above ${f.part}'s top and runs past its end (${w.min[ax].toFixed(3)}..${w.max[ax].toFixed(3)} against ${f.min[ax].toFixed(3)}..${f.max[ax].toFixed(3)})`);
      }
    }
  }
  if (process.env.SIDES_JOINS) console.log(joins.map((j) => `    ${j}`).join('\n'));
  check(bad === 0 && joins.length > 0, `${joins.length} walls stand on a ramp's top (the tube's walls and troughs, the slide's lips), none past its ends`);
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
        let unreached = 0, cases = 0;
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
          if (kind === 'ramp') {
            cases++;
            if (worst < -0.0005) unreached++;
          }
        }
        const line = `${q.name} ${k.part}'s corner, ${hl}, yawed 0-75 deg, 0 and 20 mm off its line, 1 m/s: the rims at most ${(res.ramp * 1e3).toFixed(2)} mm in (as a box: ${(res.box * 1e3).toFixed(2)}); ${cases - unreached} of ${cases} reached it`;
        if (q.name === 'Air65') check(res.ramp <= 0.0005 && unreached === 0, line);
        else console.log(`  info ${line}`);
      }
    }
  }
}

console.log(failures ? `ramp-sides: ${failures} FAILED` : 'ramp-sides: PASS');
process.exit(failures ? 1 : 0);
