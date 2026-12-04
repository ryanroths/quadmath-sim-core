// Ramps, R6 (the plan's D, "a powered climb up the bore"): flown up the tube
// from its mouth to the 4.6 m deck, scripted on sim time.
//
// Both quads on their owner's diffs (ARM on AUX1, ANGLE on AUX2: this climb
// is flown in angle mode), crash x4, the page's slide friction (0.1). Armed
// and hovering away from the slides, then put level in the air over the
// tube's open tray (its mouth, 15 degrees), 0.4 m over its bed, still. The
// pilot, at the radio's frame (4 ms), holds the bore's middle (half way from
// the floor to the roof, measured straight up; over the open tray and trough,
// 0.4 m over the bed), the tube's centre line across it, the heading, and
// 1 m/s up the tube, slowing to a stop over the deck's south edge (x 8.1):
// throttle on height (the slope's climb rate fed forward: at the speed
// asked, or under the roof at the speed made, since a quad held on the roof
// asked to climb at 0.36 m/s pressed itself up there), pitch on speed,
// roll on the centre line, yaw on the heading. The floor bends four times on
// the way (15, 20, 24, 28, 30 degrees) and the roof's segments meet in steps
// of 1.7 to 2.6 cm. Four ways up: the bore's middle (touching nothing), and
// three that touch it on purpose, the pilot's radar on the rims (and the
// canopy, for the roof): riding the floor, touching the roof again and again,
// and pressed into the east wall.
//
// Asserted for both quads, each way: over the deck (past x 7.85, above z
// 4.6) within 40 s, still armed, no crash; at every tick, no duct rim point
// (32 round each rim, top and bottom) more than 1 mm into the tube's roof
// (through its sloped underside) or walls (through the bore's faces), and
// none more than 1 mm into its floor (through its top) past the footprint's
// own allowance, R (1 - cos 45 deg) sin a for a rim tilted a to the floor
// (the footprint meets a floor, box top or ramp top with the rims on the arm
// diagonals: the Air65 level on the 28 degree floor goes 2.49 mm in, as it
// does pitched 28 degrees on the level floor); each way that touches, a ramp
// contact with that surface the nearest.
//
//   node tests/node/ramp-climb.test.mjs
//
// This file is part of quadmath-sim-core, GPL-3.0-or-later. See LICENSE.
import { readFile } from 'node:fs/promises';
import { SimCore } from '../../src/js/sim-core.js';

const root = new URL('../../', import.meta.url);
const wasm = await WebAssembly.compile(await readFile(new URL('dist/sim-core.wasm', root)));
const fx = JSON.parse(await readFile(new URL('tests/fixtures/maps/playground.json', root), 'utf8'));

const SLIDE_MU = 0.1;
const AUX1 = 4, AUX2 = 5;             // ARM, ANGLE
const FRAME_US = 4000;
const START_X = -1.6, HOLD_OVER = 0.4, CROSS = 2.5;
const V_UP = 1.0, STOP_X = 8.1;
const DECK_X = 7.85, DECK_Z = 4.6;
const LIMIT_MS = 40000, MAX_IN = 0.001;

const boxes = fx.boxes.map((b) => ({ min: b.um.slice(0, 3).map((x) => x / 1e6), max: b.um.slice(3, 6).map((x) => x / 1e6), id: b.id }));
const ramps = fx.ramps.map((r) => ({ ...r.module, id: r.id, ...(/^(SLIDE|TUBE)\//.test(r.part) ? { friction: SLIDE_MU } : {}) }));
const world = { floorZ: 0, boxes, ramps };
const tube = fx.ramps.filter((r) => /^TUBE\//.test(r.part)).map((r) => ({ ...r.module, part: r.part }));

const quads = [];
for (const [name, af, cfg] of [['Air65', 'airframes/air65.json', 'configs/air65-ryfly-2026-10-23.txt'], ['Fractal75', 'airframes/fractal75.json', 'configs/fractal75-ryfly-2026-11-03.txt']]) {
  const air = JSON.parse(await readFile(new URL(af, root), 'utf8'));
  air.values.crashScale.value *= 4;
  quads.push({ name, air, v: (k) => air.values[k].value, diff: await readFile(new URL(cfg, root), 'utf8') });
}

// ---- geometry
const topAt = (r, u) => r.topAtMin + (r.topAtMax - r.topAtMin) * (u - r.min[r.axis]) / (r.max[r.axis] - r.min[r.axis]);
const cosOf = (r) => Math.cos(Math.atan(Math.abs(r.topAtMax - r.topAtMin) / (r.max[r.axis] - r.min[r.axis])));
const inX = (r, p) => p[0] >= r.min[0] && p[0] <= r.max[0];
const inFoot = (r, p) => inX(r, p) && p[1] >= r.min[1] && p[1] <= r.max[1];
function rotate(q, v) {
  const [w, x, y, z] = q;
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
}
// The rims' points: 4 ducts x 2 rims x 32 (as ramp-sides.test.mjs).
function rimPoints(c, q, s, n = 32) {
  const arm = c.plantDerived.arm, R = q.v('ductOuterRadius'), below = q.v('hullBelow'), h = q.v('ductHeight');
  const out = [];
  for (const [mx, my] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    for (const rim of [0, 1]) {
      for (let k = 0; k < n; k++) {
        const a = k / n * 2 * Math.PI;
        const w = rotate(s.quat, [mx * arm + R * Math.cos(a), my * arm + R * Math.sin(a), -below + rim * h]);
        out.push({ rim, p: w.map((x, i) => x + s.pos[i]) });
      }
    }
  }
  return out;
}
// How far p is into a tube part through the face the bore shows: a floor's
// (or the tray's) top, a roof's underside, a wall's face toward the axis.
// Negative or null: not in it.
function depthIn(r, p) {
  const top = topAt(r, p[0]), bottom = top - r.thick;
  if (/\/(floor\d|tray)$/.test(r.part)) return inFoot(r, p) && p[2] > bottom ? (top - p[2]) * cosOf(r) : null;
  if (/\/roof\d$/.test(r.part)) return inFoot(r, p) && p[2] < top ? (p[2] - bottom) * cosOf(r) : null;
  if (!inX(r, p) || p[2] < bottom || p[2] > top) return null;
  if (/\/(wallE\d|troughE\d|trayE)$/.test(r.part)) return p[1] >= r.min[1] ? r.max[1] - p[1] : null;
  if (/\/(wallW\d|troughW\d|trayW)$/.test(r.part)) return p[1] <= r.max[1] ? p[1] - r.min[1] : null;
  throw new Error(`unknown tube part ${r.part}`);
}
// The bore's floor and middle at x (straight up from the floor; 0.4 m over
// it where there is no roof), and the floor's slope there.
const floors = tube.filter((r) => /\/(floor\d|tray)$/.test(r.part));
const roofs = tube.filter((r) => /\/roof\d$/.test(r.part));
function bore(x) {
  const f = floors.find((r) => x >= r.min[0] && x <= r.max[0]);
  if (!f) return { floor: DECK_Z, mid: DECK_Z + HOLD_OVER, slope: 0 };
  const floor = topAt(f, x), slope = (f.topAtMax - f.topAtMin) / (f.max[0] - f.min[0]);
  const roof = roofs.find((r) => x >= r.min[0] && x <= r.max[0]);
  return { floor, mid: roof ? (floor + topAt(roof, x) - roof.thick) / 2 : floor + HOLD_OVER, slope };
}
const heading = (q) => Math.atan2(2 * (q[0] * q[3] + q[1] * q[2]), 1 - 2 * (q[2] ** 2 + q[3] ** 2));
const clamp = (x, a) => Math.max(-a, Math.min(a, x));

const kindOf = (part) => (/\/(floor\d|tray)$/.test(part) ? 'floor' : /\/roof\d$/.test(part) ? 'roof' : 'wall');
const EAST_FACE = 2.125;                // the east walls' face toward the axis
const ROOFED = [-0.4, 6.4];             // where the bore has a roof and full walls
const PRESS = 0.003;                    // how far the pilot asks to be into the surface it rides

// The pilot's radar, from the rims (and the canopy's top, the footprint's
// hullAbove over the CG: on the Air65 13.5 mm over the top rims, so a pilot
// dropping the rims 20 mm under the roof still touched it with the canopy,
// and that touch held the drop on): the lowest point's height
// over the floor under it, the highest's room under the roof over it (null
// where none is under a roof), the nearest's room from the east walls' face.
function radar(pts) {
  let floor = Infinity, roof = null, wall = Infinity;
  for (const { p } of pts) {
    floor = Math.min(floor, p[2] - bore(p[0]).floor);
    const rf = roofs.find((r) => p[0] >= r.min[0] && p[0] <= r.max[0]);
    if (rf) roof = Math.min(roof ?? Infinity, topAt(rf, p[0]) - rf.thick - p[2]);
    wall = Math.min(wall, p[1] - EAST_FACE);
  }
  return { floor, roof, wall };
}

let failures = 0;
const check = (ok, what) => {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`);
};

// The ways up: the bore's middle; riding the floor (the rims asked 3 mm
// into it, so the quad drives up it); pressed up into the roof where there
// is one (3 mm, touch and drop); pressed into the east
// wall where the walls are full (3 mm, rolled into it), at the middle height.
const WAYS = { middle: null, 'riding the floor': 'floor', 'pressed up into the roof': 'roof', 'pressed into the east wall': 'wall' };

async function climb(q, way, { trace = false } = {}) {
  const c = await SimCore.load(wasm, { trace });
  c.configure({ diff: q.diff, plant: q.air, world });
  const ch = [1500, 1500, 1500, 1000, 1000, 2000, 1000, 1000];
  const tick = () => {
    if (c.simTimeUs % FRAME_US === 0) c.input(ch, c.simTimeUs);
    c.step(1);
  };
  c.step(50);
  // Armed on the ground at (3, -6), clear of everything, then a hover there
  // (landing.test.mjs's altitude hold) until air mode latches.
  c.teleport({ pos: [3, -6, q.v('hullBelow') + 0.01] });
  for (let i = 0; i < 300; i++) tick();
  ch[AUX1] = 2000;
  for (let i = 0; i < 300; i++) tick();
  if (!c.fc.armed) return { error: `did not arm (flags ${c.fc.armingDisableFlags})` };
  let ie = 0, base = 0;
  for (let i = 0; i < 1500; i++) {
    const s = c.state, e = 0.3 - s.pos[2];
    ie += e * 0.001;
    ch[3] = Math.round(1000 + 1000 * Math.max(0, Math.min(1, 0.37 + 0.6 * e - 0.25 * s.vel[2] + 0.3 * ie)));
    if (i >= 1200) base += (ch[3] - 1000) / 1000 / 300;   // the hover's throttle: the climb's base
    tick();
  }
  ie = 0;
  // Over the tray, level, still.
  c.teleport({ pos: [START_X, CROSS, bore(START_X).mid], quat: [1, 0, 0, 0], vel: [0, 0, 0] });
  c.events();
  let iv = 0, awayK = -1;
  const r = { airmode: c.fc.airmode, crashed: false, contacts: 0, worst: { floor: { d: -Infinity }, roof: { d: -Infinity }, wall: { d: -Infinity } },
    overDeckMs: null, armed: true, maxOff: 0, past: { d: -Infinity }, touched: { floor: false, roof: false, wall: false }, base };
  const R = q.v('ductOuterRadius'), MISS = R * (1 - Math.SQRT1_2);
  for (let k = 0; k < LIMIT_MS; k++) {
    const s = c.state;
    if (c.simTimeUs % FRAME_US === 0) {
      const canopy = rotate(s.quat, [0, 0, q.v('hullAbove')]).map((v, i) => v + s.pos[i]);
      const x = s.pos[0], b = bore(x), see = radar([...rimPoints(c, q, s), { rim: 2, p: canopy }]);
      const roofed = x > ROOFED[0] + 0.1 && x < ROOFED[1] - 0.1;
      const vt = Math.max(0, Math.min(V_UP, 1.5 * (STOP_X - x)));
      // Riding a surface: toward it until a ramp contact, then easing off
      // for the frame (a light touch, the height's integral never winding).
      const touching = (s.contactFlags & 4) !== 0;
      let e = b.mid - s.pos[2];
      if (way === 'floor') e = touching ? 0.001 : -PRESS - see.floor;
      // Under the roof, touch and drop: after a touch the pilot holds the
      // top rims 20 mm under it for 200 ms, then rises into it again.
      // Pressed up against an underside, a quad cannot pitch forward off it
      // (pitching lifts the rear top rim into it): under a level box ceiling
      // at the hover's throttle and 3 % it went 0.01 m in 2 s with the pitch
      // stick at 1650, under the tube's roof 0.04 m (at the hover's throttle
      // alone, 0.92 and 0.85 m). The same on boxes as on ramps: not the
      // ramps' (PROGRESS, R6).
      if (way === 'roof' && see.roof !== null && touching) awayK = k + 200;
      const away = way === 'roof' && see.roof !== null && k < awayK;
      if (way === 'roof' && see.roof !== null) e = away ? see.roof - 0.02 : see.roof + PRESS;
      const ey = way === 'wall' && roofed ? -(see.wall + PRESS) : CROSS - s.pos[1];
      ie = Math.max(-0.2, Math.min(0.2, ie + e * 0.004));
      ch[3] = Math.round(1000 + 1000 * Math.max(0, Math.min(1, base + 0.8 * e + 0.3 * ((way === 'roof' ? Math.max(0, s.vel[0]) : vt) * b.slope - s.vel[2]) + 0.3 * ie)));
      iv = clamp(iv + (vt - s.vel[0]) * 0.004, 1);
      ch[1] = Math.round(1500 + 500 * clamp(0.25 * (vt - s.vel[0]) + 0.15 * iv, 0.3));
      ch[0] = Math.round(1500 - 500 * clamp(0.8 * ey - 0.4 * s.vel[1], 0.3));
      ch[2] = Math.round(1500 + 500 * clamp(0.8 * heading(s.quat), 0.3));
    }
    tick();
    const t = c.state;
    for (const ev of c.events()) if (ev.kind === 'contact') { r.contacts++; if (ev.crashed) r.crashed = true; }
    if (!c.fc.armed) r.armed = false;
    r.maxOff = Math.max(r.maxOff, Math.abs(t.pos[1] - CROSS));
    const pts = rimPoints(c, q, t);
    // The floor's allowance: the footprint meets a floor, a box top and a
    // ramp's top with the rims on the arm diagonals (plant.c), so a rim
    // tilted against the surface by a goes R (1 - cos 45 deg) sin a past it
    // at most, on the level floor as on a ramp (2.49 mm for the Air65 level
    // on the 28 degree floor, and pitched 28 degrees on the level floor).
    const up = rotate(t.quat, [0, 0, 1]);
    for (const { p } of pts) {
      for (const part of tube) {
        const d = depthIn(part, p), kind = kindOf(part.part), w = r.worst[kind];
        if (d === null) continue;
        if (d > w.d) Object.assign(w, { d, part: part.part, at: p.map((x) => +x.toFixed(3)), ms: k + 1 });
        if (kind === 'floor') {
          const sl = (part.topAtMax - part.topAtMin) / (part.max[0] - part.min[0]), n = [-sl, 0, 1].map((x) => x / Math.hypot(sl, 1));
          const tilt = Math.acos(Math.max(-1, Math.min(1, up[0] * n[0] + up[1] * n[1] + up[2] * n[2])));
          const past = d - MISS * Math.sin(tilt);
          if (past > r.past.d) r.past = { d: past, depth: d, tilt: tilt * 180 / Math.PI, part: part.part, ms: k + 1 };
        }
      }
    }
    if (t.contactFlags & 4) {
      const see = radar(pts), near = Object.entries({ floor: see.floor, roof: see.roof ?? Infinity, wall: see.wall }).sort((a, b) => a[1] - b[1])[0];
      if (near[1] < 0.05) r.touched[near[0]] = true;
    }
    if (r.overDeckMs === null && t.pos[0] > DECK_X && t.pos[2] - q.v('hullBelow') > DECK_Z) r.overDeckMs = k + 1;
    if (r.overDeckMs !== null && k + 1 - r.overDeckMs >= 500) { r.end = t.pos.map((x) => +x.toFixed(2)); break; }
    if (!r.armed || r.crashed) { r.end = t.pos.map((x) => +x.toFixed(2)); break; }
  }
  if (!r.end) r.end = c.state.pos.map((x) => +x.toFixed(2));
  if (trace) r.hash = c.traceHash();
  return r;
}

console.log(`ramp-climb: the Playground fixture, layout ${fx.layoutVersion}; slide friction ${SLIDE_MU}; up the tube from x ${START_X} to the deck at ${DECK_Z} m`);
const mm = (d) => (d === -Infinity ? '-' : (d * 1e3).toFixed(2));
for (const [label, way] of Object.entries(WAYS)) {
  console.log(`${label}:`);
  for (const q of quads) {
    const r = await climb(q, way);
    if (r.error) { check(false, `${q.name}: ${r.error}`); continue; }
    const into = Object.entries(r.worst).map(([k, w]) => `${k} ${mm(w.d)} mm${w.part && w.d > -0.002 ? ` (${w.part}, ${(w.ms / 1000).toFixed(2)} s)` : ''}`).join(', ');
    console.log(`  ${q.name}: air mode ${r.airmode ? 'latched' : 'NOT latched'}; hover throttle ${(r.base * 100).toFixed(0)} %; over the deck ${r.overDeckMs === null ? 'NEVER' : `at ${(r.overDeckMs / 1000).toFixed(2)} s`}; ${r.contacts} contact events; off the centre line at most ${(r.maxOff * 1e3).toFixed(0)} mm; the rims at most into the ${into}; ended at ${r.end.join(', ')}`);
    check(r.overDeckMs !== null && r.armed && !r.crashed, `${q.name}: over the deck (past x ${DECK_X}, above z ${DECK_Z}) within ${LIMIT_MS / 1000} s, armed, no crash`);
    const worst = Math.max(r.worst.roof.d, r.worst.wall.d);
    check(worst <= MAX_IN, `${q.name}: no rim point more than ${MAX_IN * 1e3} mm into the tube's roof or walls (${mm(worst)} mm)`);
    check(r.past.d <= MAX_IN, `${q.name}: no rim point more than ${MAX_IN * 1e3} mm into the floor past the footprint's own allowance (${mm(r.past.d)} mm`
      + `${r.past.part ? `: ${mm(r.past.depth)} mm in, tilted ${r.past.tilt.toFixed(1)} deg to ${r.past.part}` : ''})`);
    if (way) check(r.touched[way], `${q.name}: it touched the ${way} (a ramp contact with the ${way} the nearest surface)`);
  }
}

// D1 on the ramp world: the roof's touch-and-drop climb (the most contacts:
// 25 and more on floor, roof and walls), run twice on fresh instances with
// the trace on, gives the same trace.
console.log('D1 on the ramp world: touching the roof, twice on fresh instances, the trace hashes');
for (const q of quads) {
  const a = await climb(q, 'roof', { trace: true }), b = await climb(q, 'roof', { trace: true });
  check(a.hash === b.hash && a.overDeckMs !== null, `${q.name}: ${a.hash.slice(0, 16)} ${b.hash.slice(0, 16)} (${a.contacts} contact events)`);
}

console.log(failures ? `ramp-climb: ${failures} FAILED` : 'ramp-climb: PASS');
process.exit(failures ? 1 : 0);
