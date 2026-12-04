// Ramp-world replay: two sim-core builds that carry ramps, flown in lockstep
// on the Playground fixture (its boxes and its 33 ramps, the slides' friction
// 0.1 as the owner flew them), their state and Betaflight readout blocks
// (blockBytes) and their event queues compared every tick. The proof that a
// core to ship flies the slides as the one the owner flew (R6: e8d3e264 and
// the head against aa60ac72), as tools/bitident.mjs is for the maps without
// ramps.
//
//   node tools/rampident.mjs <base> <candidate> [--fixture <playground.json>]
//        [--flag4] [--only trick,dead,crest,touchdown,sweep]
//
// <base>, <candidate>: a sim-core worktree (src/js/sim-core.js,
// dist/sim-core.wasm) or a release directory (sim-core.js, sim-core.wasm);
// each flies its own airframes/ and configs/ (both quads on their owner's
// diffs, at quadmath's crash x4). Every flight is a fresh pair of instances.
// The pilot reads the base; both get the same sticks.
//
// --flag4: the candidate may report contactFlags 6 where the base reports 2
// (R6's HULL-FLAG4 fix: a ramp held by the footprint's hull alone now says
// it is a ramp); every other byte and every event must still match. Such
// ticks are counted and printed.
//
// The flights, for each quad:
//   - trick: the slide disarm of tests/node/ramp-trick.test.mjs (a powered
//     entry onto the top bed, the ARM switch off, dead down the slide, the
//     switch on before the end, 55 % throttle out), both slides, forward and
//     backward;
//   - dead: motors off on every bed of both slides (the open slide's five,
//     the tube's floors and tray), high on the bed and halfway down it, on
//     the centre line and 6 cm from each side moving toward it at 0.5 m/s,
//     forward and backward, from rest and at 2 m/s down it; 3 s each;
//   - crest: motors off on the deck 0.4 m before each slide's top, moving
//     toward it at 0.5, 1 and 2 m/s, forward and backward, at three places
//     across; 3 s each;
//   - touchdown: each bed, the quad 2 cm over it along its normal, level to
//     it or 3 degrees off in pitch or roll, into it at 1 and 3 m/s, still or
//     2 m/s down it, motors off and armed at hover; 1.5 s each;
//   - sweep: every ramp's faces (its top, its underside, the two long sides),
//     the quad 0.3 m off a seeded point on the face at a seeded attitude,
//     aimed in at 1, 3 and 6 m/s, motors off and armed at hover; 1.5 s each
//     (a face with no clear spot 0.3 m off it is skipped and counted).
// Coverage: the flights in each group that touched a ramp (contact flag 4 on
// the base).
//
// This file is part of quadmath-sim-core, GPL-3.0-or-later. See LICENSE.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const WITH_VALUE = new Set(['--fixture', '--only']);
const positional = [];
for (let i = 0; i < args.length; i++) {
  if (WITH_VALUE.has(args[i])) i++;
  else if (!args[i].startsWith('--')) positional.push(args[i]);
}
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const [baseDir, candDir] = positional;
if (!baseDir || !candDir) {
  console.error('usage: node tools/rampident.mjs <base> <candidate> [--fixture playground.json] [--flag4] [--only trick,dead,crest,touchdown,sweep]');
  process.exit(2);
}
const FLAG4 = args.includes('--flag4');
const ONLY = (opt('--only') || '').split(',').filter(Boolean);
const want = (g) => !ONLY.length || ONLY.includes(g);
const fixturePath = opt('--fixture') || fileURLToPath(new URL('../tests/fixtures/maps/playground.json', import.meta.url));

const sha = (buf) => createHash('sha256').update(buf).digest('hex');
async function coreAt(dir) {
  dir = resolve(dir);
  const tree = existsSync(join(dir, 'src/js/sim-core.js'));
  const js = join(dir, tree ? 'src/js/sim-core.js' : 'sim-core.js');
  const wasmPath = join(dir, tree ? 'dist/sim-core.wasm' : 'sim-core.wasm');
  const mod = await import(pathToFileURL(js).href);
  const bytes = readFileSync(wasmPath);
  const quads = [];
  for (const [name, af, cfg] of [['Air65', 'air65.json', 'air65-ryfly-2026-10-23.txt'], ['Fractal75', 'fractal75.json', 'fractal75-ryfly-2026-11-03.txt']]) {
    const text = readFileSync(join(dir, 'airframes', af), 'utf8');
    const air = JSON.parse(text);
    air.values.crashScale.value *= 4;   // quadmath's crash x4
    quads.push({ name, air, diff: readFileSync(join(dir, 'configs', cfg), 'utf8'), sha: sha(text) });
  }
  return { dir, SimCore: mod.SimCore, module: await WebAssembly.compile(bytes), wasmSha: sha(bytes), jsSha: sha(readFileSync(js)), quads };
}
const base = await coreAt(baseDir);
const cand = await coreAt(candDir);
console.log(`base      ${base.dir}  wasm ${base.wasmSha.slice(0, 16)}  js ${base.jsSha.slice(0, 16)}`);
console.log(`candidate ${cand.dir}  wasm ${cand.wasmSha.slice(0, 16)}  js ${cand.jsSha.slice(0, 16)}`);
for (let i = 0; i < 2; i++) {
  console.log(`${base.quads[i].name}: airframe ${base.quads[i].sha === cand.quads[i].sha ? 'the same file' : 'DIFFERENT FILES'} in both`);
}

// ---- the world
const fx = JSON.parse(readFileSync(fixturePath, 'utf8'));
const SLIDE_MU = 0.1;                    // the page's slide friction, both slides (the owner's ruling, locked)
const boxes = fx.boxes.map((b) => ({ min: b.um.slice(0, 3).map((x) => x / 1e6), max: b.um.slice(3, 6).map((x) => x / 1e6), id: b.id }));
const ramps = fx.ramps.map((r) => ({ ...r.module, id: r.id, ...(/^(SLIDE|TUBE)\//.test(r.part) ? { friction: SLIDE_MU } : {}) }));
const world = { floorZ: 0, boxes, ramps };
const parts = fx.ramps.map((r) => ({ part: r.part, r: r.module }));
const R = (p) => fx.ramps.find((r) => r.part === p).module;
console.log(`world: the Playground fixture, layout ${fx.layoutVersion}, ${boxes.length} boxes, ${ramps.length} ramps, slide friction ${SLIDE_MU}`);

// ---- geometry (tests/node/ramp-trick.test.mjs)
const D = Math.PI / 180;
const topAt = (r, u) => r.topAtMin + (r.topAtMax - r.topAtMin) * (u - r.min[r.axis]) / (r.max[r.axis] - r.min[r.axis]);
const qMul = (a, b) => [
  a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
  a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
  a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
  a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
];
const rot = (q, v) => qMul(qMul(q, [0, ...v]), [q[0], -q[1], -q[2], -q[3]]).slice(1);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const qAxis = (ax, a) => { const s = Math.sin(a / 2); return [Math.cos(a / 2), ax[0] * s, ax[1] * s, ax[2] * s]; };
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
  return { p, n, down, quat: best.q };
}
const tiltDeg = (q) => Math.acos(Math.max(-1, Math.min(1, 1 - 2 * (q[1] ** 2 + q[2] ** 2)))) / D;
const lowOf = (air) => { const v = (k) => air.values[k].value; return v('hullBelow') + (v('packLength') > 0 && v('packWidth') > 0 ? Math.max(0, v('packDrop')) : 0); };

// Whether a ball of radius m round p is clear of every box, every ramp's slab
// and the floor.
function clearAt(p, m) {
  if (p[2] - m < 0.02) return false;
  for (const b of boxes) {
    if (p[0] + m > b.min[0] && p[0] - m < b.max[0] && p[1] + m > b.min[1] && p[1] - m < b.max[1] && p[2] + m > b.min[2] && p[2] - m < b.max[2]) return false;
  }
  for (const r of ramps) {
    const a = r.axis, u = p[a], x = p[1 - a];
    if (u + m < r.min[a] || u - m > r.max[a] || x + m < r.min[1 - a] || x - m > r.max[1 - a]) continue;
    const uc = Math.max(r.min[a], Math.min(r.max[a], u));
    const top = topAt(r, uc), slope = Math.abs(r.topAtMax - r.topAtMin) / (r.max[a] - r.min[a]);
    const reach = m * Math.sqrt(1 + slope * slope);
    if (p[2] < top + reach && p[2] > top - r.thick - reach) return false;
  }
  return true;
}
function clearSpot() {
  const near = (min, max, x, y, m) => x > min[0] - m && x < max[0] + m && y > min[1] - m && y < max[1] + m;
  for (const [x, y] of [[3, -6], [5, -8], [0, -8], [-5, -6], [12, -15], [-10, -15]]) {
    if (boxes.some((b) => b.min[2] < 2 && near(b.min, b.max, x, y, 1.2))) continue;
    if (ramps.some((r) => near([r.min[0], r.min[1]], [r.max[0], r.max[1]], x, y, 1.2))) continue;
    return [x, y];
  }
  throw new Error('no clear spot');
}
const SPOT = clearSpot();

// ---- seeded randomness (tools/bitident.mjs)
function rngFor(name) {
  let h = 2166136261;
  for (const c of name) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  let s = h >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = (r, lo, hi) => lo + (hi - lo) * r();
function randomQuat(r) {
  const u1 = r(), u2 = r() * 2 * Math.PI, u3 = r() * 2 * Math.PI;
  const a = Math.sqrt(1 - u1), b = Math.sqrt(u1);
  return [a * Math.sin(u2), a * Math.cos(u2), b * Math.sin(u3), b * Math.cos(u3)];
}

// ---- the lockstep pair
const FRAME_US = 4000, AUX1 = 4;
const HOVER = { Air65: 0.371, Fractal75: 0.289 };
const FLAGS_AT = 43 * 8;   // contactFlags, the state block's double 43 (src/js/sim-core.js)
const totals = { flights: 0, ticks: 0, differ: 0, flag4Ticks: 0, flag4Flights: 0 };
class Pair {
  // mut (the controls only): changes the candidate's airframe or world.
  static async make(qi, mut = null) {
    const p = new Pair();
    p.q = base.quads[qi];
    p.b = await base.SimCore.load(base.module, { trace: false });
    p.c = await cand.SimCore.load(cand.module, { trace: false });
    const cAir = mut?.air ? mut.air(structuredClone(cand.quads[qi].air)) : cand.quads[qi].air;
    const cWorld = mut?.world ? mut.world(structuredClone(world)) : world;
    p.b.configure({ diff: base.quads[qi].diff, plant: base.quads[qi].air, world });
    p.c.configure({ diff: cand.quads[qi].diff, plant: cAir, world: cWorld });
    p.ch = [1500, 1500, 1500, 1000, 1000, 1000, 1000, 1000];
    p.ticks = 0; p.diff = null; p.flag4 = 0; p.touched = false; p.crashed = false; p.evs = [];
    p.mask = FLAG4 || !!mut;   // the controls mask flag 4 too: they test mass, friction and a far ramp
    return p;
  }
  tick() {
    for (const x of [this.b, this.c]) {
      if (x.simTimeUs % FRAME_US === 0) x.input(this.ch, x.simTimeUs);
      x.step(1);
    }
    this.ticks++;
    const eb = this.b.events(), ec = this.c.events();
    this.evs = eb;
    for (const ev of eb) if (ev.kind === 'contact' && ev.crashed) this.crashed = true;
    if (this.diff) return;
    if (JSON.stringify(eb) !== JSON.stringify(ec)) { this.diff = `events at tick ${this.ticks}: ${JSON.stringify(eb).slice(0, 160)} vs ${JSON.stringify(ec).slice(0, 160)}`; return; }
    const x = this.b.blockBytes(), y = this.c.blockBytes();
    if (x.length !== y.length) { this.diff = `block length ${x.length} vs ${y.length}`; return; }
    let flagsDiffer = false;
    for (let i = 0; i < x.length; i++) {
      if (x[i] === y[i]) continue;
      if (i >= FLAGS_AT && i < FLAGS_AT + 8) { flagsDiffer = true; continue; }
      this.diff = `tick ${this.ticks}, block byte ${i} (double ${i >> 3})`;
      return;
    }
    const fb = new DataView(x.buffer, x.byteOffset).getFloat64(FLAGS_AT, true);
    if (fb & 4) this.touched = true;
    if (flagsDiffer) {
      const fc = new DataView(y.buffer, y.byteOffset).getFloat64(FLAGS_AT, true);
      if (this.mask && fb === 2 && fc === 6) this.flag4++;
      else this.diff = `tick ${this.ticks}, contactFlags ${fb} vs ${fc}`;
    }
  }
  run(n) { for (let i = 0; i < n; i++) this.tick(); }
  teleport(pose) { this.b.teleport(pose); this.c.teleport(pose); }
  get s() { return this.b.state; }
  async armAtSpot() {
    this.b.step(50); this.c.step(50);
    this.teleport({ pos: [SPOT[0], SPOT[1], lowOf(this.q.air) + 0.002] });
    this.run(300);
    this.ch[AUX1] = 2000;
    this.run(300);
    if (!this.b.fc.armed) throw new Error(`${this.q.name} did not arm at the spot`);
  }
}

const groups = [];
function record(group, p, label) {
  let g = groups.find((x) => x.name === group);
  if (!g) groups.push(g = { name: group, flights: 0, ticks: 0, touched: 0, crashed: 0, flag4Ticks: 0, flag4Flights: 0, diffs: [], skipped: 0 });
  g.flights++; g.ticks += p.ticks;
  if (p.touched) g.touched++;
  if (p.crashed) g.crashed++;
  if (p.flag4) { g.flag4Ticks += p.flag4; g.flag4Flights++; }
  if (p.diff) g.diffs.push(`${label}: ${p.diff}`);
}
const skip = (group) => { let g = groups.find((x) => x.name === group); if (!g) groups.push(g = { name: group, flights: 0, ticks: 0, touched: 0, crashed: 0, flag4Ticks: 0, flag4Flights: 0, diffs: [], skipped: 0 }); g.skipped++; };

// ---- trick (tests/node/ramp-trick.test.mjs, the pilot on the base)
const SLIDES = {
  'the open slide': { top: R('SLIDE/bed1'), entryU: 1.15, cross: 9.0, rearmAt: -3.6, endAt: -5.0 },
  'the tube': { top: R('TUBE/floor1'), entryU: 7.6, cross: 2.5, rearmAt: -0.5, endAt: -2.0 },
};
async function trick(qi, slideName, dir) {
  const sl = SLIDES[slideName], axis = sl.top.axis;
  const p = await Pair.make(qi);
  await p.armAtSpot();
  let ie = 0;
  for (let i = 0; i < 1500; i++) {
    const s = p.s, e = 0.3 - s.pos[2];
    ie += e * 0.001;
    p.ch[3] = Math.round(1000 + 1000 * Math.max(0, Math.min(1, 0.37 + 0.6 * e - 0.25 * s.vel[2] + 0.3 * ie)));
    p.tick();
  }
  p.ch[3] = 1000;
  const e = poseOn(sl.top, sl.entryU, sl.cross, dir), low = lowOf(p.q.air);
  p.teleport({ pos: e.p.map((x, a) => x + e.n[a] * (low + 0.001)), quat: e.quat, vel: e.down.map((x, a) => 1.5 * x - 0.2 * e.n[a]) });
  let k = 0, touchK = null, disarmK = null, disarmedK = null, rearmK = null, armedK = null, throttleK = null, leftK = null, streak = 0;
  while (k < 14000) {
    if (p.b.simTimeUs % FRAME_US === 0) {
      if (touchK !== null && disarmK === null && k - touchK >= 100) { p.ch[AUX1] = 1000; disarmK = k; }
      if (disarmedK !== null && rearmK === null && k - disarmedK >= 1000 && p.s.pos[axis] <= sl.rearmAt) { p.ch[AUX1] = 2000; p.ch[3] = 1000; rearmK = k; }
      if (armedK !== null && throttleK === null && k - armedK >= 50) { p.ch[3] = 1550; throttleK = k; }
    }
    p.tick();
    k++;
    const s = p.s;
    if (touchK === null && (s.contactFlags & 4)) touchK = k;
    if (disarmK !== null && disarmedK === null && !p.b.fc.armed) disarmedK = k;
    if (rearmK !== null && armedK === null && p.b.fc.armed) armedK = k;
    if (throttleK !== null) {
      if (leftK === null) { streak = s.contactFlags === 0 ? streak + 1 : 0; if (streak === 20) leftK = k; if (k - throttleK > 320) break; }
      else if (k - leftK >= 1000) break;
    }
    if (rearmK === null && s.pos[axis] < sl.endAt) break;
  }
  const ok = touchK !== null && disarmedK !== null && armedK !== null && leftK !== null;
  record('trick', p, `${p.q.name} ${slideName} ${dir}${ok ? '' : ' (the script did not complete)'}`);
  return ok;
}

// ---- dead: motors off on every bed
const BEDS = parts.filter((x) => /^SLIDE\/bed|^TUBE\/(floor|tray$)/.test(x.part));
async function dead(qi, bed, uFrac, side, dir, v, mut = null) {
  const r = bed.r, a = r.axis, lo = r.min[1 - a], hi = r.max[1 - a];
  const u = r.min[a] + (r.max[a] - r.min[a]) * uFrac;
  const cross = side === 0 ? (lo + hi) / 2 : side < 0 ? lo + 0.06 : hi - 0.06;
  const p = await Pair.make(qi, mut);
  p.b.step(50); p.c.step(50);
  const e = poseOn(r, u, cross, dir), low = lowOf(p.q.air);
  const lat = [0, 0, 0]; lat[1 - a] = 0.5 * side;
  p.teleport({ pos: e.p.map((x, i) => x + e.n[i] * (low + 0.002)), quat: e.quat, vel: e.down.map((x, i) => v * x + lat[i]) });
  p.run(3000);
  if (mut) return p;
  record('dead', p, `${p.q.name} ${bed.part} at ${uFrac} ${side === 0 ? 'centre' : side < 0 ? 'low side' : 'high side'} ${dir} ${v} m/s`);
}

// ---- crest: from the deck over each slide's top
function deckAt(r, cross) {
  const a = r.axis, hiEnd = r.topAtMax >= r.topAtMin ? r.max[a] : r.min[a], out = r.topAtMax >= r.topAtMin ? 1 : -1;
  const top = Math.max(r.topAtMax, r.topAtMin);
  const pt = [0, 0, 0]; pt[a] = hiEnd + out * 0.4; pt[1 - a] = cross;
  const deck = boxes.find((b) => Math.abs(b.max[2] - top) < 0.01 && pt[0] > b.min[0] && pt[0] < b.max[0] && pt[1] > b.min[1] && pt[1] < b.max[1]);
  return deck ? { pt, z: deck.max[2], out } : null;
}
async function crest(qi, slideName, crossFrac, dir, v) {
  const r = SLIDES[slideName].top, a = r.axis;
  const cross = r.min[1 - a] + (r.max[1 - a] - r.min[1 - a]) * crossFrac;
  const d = deckAt(r, cross);
  if (!d) { skip('crest'); return; }
  const p = await Pair.make(qi);
  p.b.step(50); p.c.step(50);
  // Level, the nose toward the slide (forward) or away from it.
  const toward = -d.out;   // along the axis, toward the slide
  const yaw = a === 0 ? (toward > 0 ? 0 : 180) : (toward > 0 ? 90 : -90);
  const quat = qAxis([0, 0, 1], (yaw + (dir === 'forward' ? 0 : 180)) * D);
  const vel = [0, 0, 0]; vel[a] = toward * v;
  p.teleport({ pos: [d.pt[0], d.pt[1], d.z + lowOf(p.q.air) + 0.002], quat, vel });
  p.run(3000);
  record('crest', p, `${p.q.name} ${slideName} across ${crossFrac} ${dir} ${v} m/s`);
}

// ---- touchdown: near-flat landings on each bed
async function touchdown(qi, bed, off, vin, valong, armed) {
  const r = bed.r, a = r.axis;
  const u = r.min[a] + (r.max[a] - r.min[a]) * 0.6, cross = (r.min[1 - a] + r.max[1 - a]) / 2;
  const p = await Pair.make(qi);
  if (armed) { await p.armAtSpot(); p.ch[3] = Math.round(1000 + 1000 * HOVER[p.q.name]); } else { p.b.step(50); p.c.step(50); }
  const e = poseOn(r, u, cross, 'forward'), low = lowOf(p.q.air);
  const quat = off === 'pitch' ? qMul(e.quat, qAxis([0, 1, 0], 3 * D)) : off === 'roll' ? qMul(e.quat, qAxis([1, 0, 0], 3 * D)) : e.quat;
  p.teleport({ pos: e.p.map((x, i) => x + e.n[i] * (low + 0.02)), quat, vel: e.down.map((x, i) => valong * x - vin * e.n[i]) });
  p.run(1500);
  record('touchdown', p, `${p.q.name} ${bed.part} ${off} in ${vin} along ${valong} ${armed ? 'armed' : 'off'}`);
}

// ---- sweep: every ramp's faces, seeded
async function sweep(qi, part, face, speed, armed) {
  const r = part.r, a = r.axis;
  const rng = rngFor(`${part.part}:${face}:${speed}:${armed}:${qi}`);
  let pos = null, vel = null;
  for (let tries = 0; tries < 40 && !pos; tries++) {
    const u = rand(rng, r.min[a] + 0.02, r.max[a] - 0.02);
    const t = Math.atan((r.topAtMax - r.topAtMin) / (r.max[a] - r.min[a]));
    const n = [0, 0, Math.cos(t)]; n[a] = -Math.sin(t);
    let pt = [0, 0, 0], dirn;
    pt[a] = u;
    if (face === 'top' || face === 'under') {
      pt[1 - a] = rand(rng, r.min[1 - a] + 0.01, r.max[1 - a] - 0.01);
      pt[2] = topAt(r, u) - (face === 'under' ? r.thick : 0);
      dirn = face === 'top' ? n : n.map((x) => -x);
    } else {
      const lowSide = face === 'side-' ;
      pt[1 - a] = lowSide ? r.min[1 - a] : r.max[1 - a];
      pt[2] = rand(rng, topAt(r, u) - r.thick + 0.01, topAt(r, u) - 0.01);
      dirn = [0, 0, 0]; dirn[1 - a] = lowSide ? -1 : 1;
    }
    const cand0 = pt.map((x, i) => x + dirn[i] * 0.3);
    if (clearAt(cand0, 0.1)) { pos = cand0; vel = dirn.map((x) => -x * speed); }
  }
  if (!pos) { skip('sweep'); return; }
  const quat = randomQuat(rng);
  const p = await Pair.make(qi);
  if (armed) { await p.armAtSpot(); p.ch[3] = Math.round(1000 + 1000 * HOVER[p.q.name]); } else { p.b.step(50); p.c.step(50); }
  p.teleport({ pos, quat, vel });
  p.run(1500);
  record('sweep', p, `${p.q.name} ${part.part} ${face} ${speed} m/s ${armed ? 'armed' : 'off'}`);
}

const t0 = Date.now();
// The controls (the Air65 sliding dead from high on the open slide's top bed
// and on the tube's second floor): the harness must see a change in the
// candidate. Run first, so a blind harness stops before the long run.
const nextUp = (x) => { const f = new Float64Array([x]), u = new BigUint64Array(f.buffer); u[0] += 1n; return f[0]; };
let controlsBad = 0;
for (const [name, mut, expect] of [
  ['the candidate mass 1 ulp up (must differ)', { air: (a) => { a.values.mass.value = nextUp(a.values.mass.value); return a; } }, true],
  // The core quantises a ramp's friction to millionths: one quantum up.
  ['the candidate slides\' friction 0.000001 up (must differ)', { world: (w) => { for (const r of w.ramps) if (r.friction !== undefined) r.friction += 1e-6; return w; } }, true],
  ['a ramp added 1 km away (must be identical)', { world: (w) => { w.ramps.push({ min: [1000, 1000], max: [1001, 1001], axis: 0, topAtMin: 0.5, topAtMax: 1, thick: 0.1, id: 9999 }); return w; } }, false],
]) {
  for (const bed of ['SLIDE/bed1', 'TUBE/floor2']) {
    const p = await dead(0, BEDS.find((b) => b.part === bed), 0.85, 0, 'forward', 0, mut);
    const ok = !!p.diff === expect;
    if (!ok) controlsBad++;
    console.log(`control: ${name}, ${bed}: ${p.diff ? `differs (${p.diff})` : 'identical'} -> ${ok ? 'as expected' : 'WRONG'}`);
  }
}
if (controlsBad) { console.log(`${controlsBad} controls WRONG: the harness cannot be trusted`); process.exit(1); }
for (let qi = 0; qi < 2; qi++) {
  if (want('trick')) for (const sl of Object.keys(SLIDES)) for (const dir of ['forward', 'backward']) await trick(qi, sl, dir);
  if (want('dead')) for (const bed of BEDS) for (const uf of [0.85, 0.5]) for (const side of [0, -1, 1]) for (const dir of ['forward', 'backward']) for (const v of [0, 2]) await dead(qi, bed, uf, side, dir, v);
  if (want('crest')) for (const sl of Object.keys(SLIDES)) for (const cf of [0.3, 0.5, 0.7]) for (const dir of ['forward', 'backward']) for (const v of [0.5, 1, 2]) await crest(qi, sl, cf, dir, v);
  if (want('touchdown')) for (const bed of BEDS) for (const off of ['level', 'pitch', 'roll']) for (const vin of [1, 3]) for (const va of [0, 2]) for (const armed of [false, true]) await touchdown(qi, bed, off, vin, va, armed);
  if (want('sweep')) for (const part of parts) for (const face of ['top', 'under', 'side-', 'side+']) for (const sp of [1, 3, 6]) for (const armed of [false, true]) await sweep(qi, part, face, sp, armed);
}

let bad = 0;
for (const g of groups) {
  totals.flights += g.flights; totals.ticks += g.ticks; totals.differ += g.diffs.length; totals.flag4Ticks += g.flag4Ticks; totals.flag4Flights += g.flag4Flights;
  bad += g.diffs.length;
  console.log(`${g.name.padEnd(10)} ${String(g.flights).padStart(4)} flights ${String(g.ticks).padStart(8)} ticks: ${g.flights - g.diffs.length} identical every tick`
    + `; touched a ramp ${g.touched}/${g.flights}; crashes ${g.crashed}${g.skipped ? `; skipped ${g.skipped} (no clear spot)` : ''}`
    + `${FLAG4 ? `; flags 2 -> 6 on ${g.flag4Ticks} ticks in ${g.flag4Flights} flights` : ''}`);
  for (const d of g.diffs.slice(0, 10)) console.log(`   DIFFERS: ${d}`);
}
console.log(`\n${totals.flights - totals.differ} of ${totals.flights} flights identical every tick${FLAG4 ? ' (but contactFlags 2 -> 6 where the base reports a ramp held by the hull alone as a box)' : ''}: ${totals.ticks} ticks, ${((Date.now() - t0) / 60000).toFixed(1)} min`
  + `${FLAG4 ? `; flags 2 -> 6 on ${totals.flag4Ticks} ticks in ${totals.flag4Flights} flights` : ''}`);
process.exit(bad ? 1 : 0);
