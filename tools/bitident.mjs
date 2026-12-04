// Zero-change replay: two sim-core builds, a base and a candidate, flown in
// lockstep on the same worlds, their state and Betaflight readout blocks
// (blockBytes) and their event queues compared every tick. The proof behind
// "nothing moved" claims (the ramp plan's condition 1; caf90de's six slots
// were proven the same way against v0.9.0).
//
//   node tools/bitident.mjs <base> <candidate> --maps <dir> [--maps <dir> ...]
//        [--only <map,...>] [--quick] [--controls <playground.json>]
//
// <base>, <candidate>: a sim-core worktree (src/js/sim-core.js,
// dist/sim-core.wasm) or a release directory (sim-core.js, sim-core.wasm);
// each flies its own airframes/ and configs/. --maps: directories of map
// fixtures ({ map, boxes: [{ um: [x0 y0 z0 x1 y1 z1] }] }, module-frame
// micrometres: tests/fixtures/maps, or an export of quadmath's maps as its
// page sends them, tools/coach_rig_pilot.mjs mapWorld).
//
// Per world and quad, one session (configured once, flights one after
// another, so a difference anywhere carries to the end):
//   - at quadmath's crash x4 (as the page flies): the open flights at a spot
//     clear of every box (take-off, flips and a landing armed; motors off: a
//     level drop, a 10 degree roll drop from 1 m, an on-edge drop at 3.3 m/s,
//     a 3 m/s skid, an inverted slide), then a seeded sweep of 32 boxes (in
//     turn a top, a wall, an underside, a vertical edge), the quad posed
//     0.3 m off the face at a random attitude and aimed in at 1, 3 and 6 m/s,
//     armed at hover and with motors off, and a slide off a box top's edge
//     at 2 m/s;
//   - at the raw airframe: the open flights and the sweep at 3 m/s.
// Coverage: the sweep's flights that touched a box (a CONTACT event on a
// box), by the face they were aimed at, and the crashes.
// --controls: the harness must see a change: a 1-ulp mass, and a box moved
// 1 um, must each differ; ramps 1 km away, and the Playground's ramps added
// to its boxes, are checked too (identical while ramps act on nothing, the
// ramp plan's R0; from R1 the Playground's ramps differ by design).
//
// This file is part of quadmath-sim-core, GPL-3.0-or-later. See LICENSE.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const opt = (name) => { const out = []; for (let i = 0; i < args.length; i++) if (args[i] === name) out.push(args[i + 1]); return out; };
const WITH_VALUE = new Set(['--maps', '--only', '--controls']);
const positional = [];
for (let i = 0; i < args.length; i++) {
  if (WITH_VALUE.has(args[i])) i++;
  else if (!args[i].startsWith('--')) positional.push(args[i]);
}
const [baseDir, candDir] = positional;
if (!baseDir || !candDir) {
  console.error('usage: node tools/bitident.mjs <base> <candidate> --maps <dir> [--only a,b] [--quick] [--controls playground.json]');
  process.exit(2);
}
const ONLY = opt('--only').flatMap((s) => s.split(','));
const QUICK = args.includes('--quick');
const CONTROLS = opt('--controls')[0];

const sha = (buf) => createHash('sha256').update(buf).digest('hex');
async function coreAt(dir) {
  dir = resolve(dir);
  const tree = existsSync(join(dir, 'src/js/sim-core.js'));
  const js = join(dir, tree ? 'src/js/sim-core.js' : 'sim-core.js');
  const wasmPath = join(dir, tree ? 'dist/sim-core.wasm' : 'sim-core.wasm');
  const mod = await import(pathToFileURL(js).href);
  const bytes = readFileSync(wasmPath);
  return { dir, SimCore: mod.SimCore, worldKeys: mod.WORLD_KEYS || null, module: await WebAssembly.compile(bytes),
    wasmSha: sha(bytes), jsSha: sha(readFileSync(js)) };
}
const base = await coreAt(baseDir);
const cand = await coreAt(candDir);
console.log(`base      ${base.dir}  wasm ${base.wasmSha.slice(0, 16)}  js ${base.jsSha.slice(0, 16)}`);
console.log(`candidate ${cand.dir}  wasm ${cand.wasmSha.slice(0, 16)}  js ${cand.jsSha.slice(0, 16)}`);

// The quads: airframe, diff, hover throttle (bitident in notes/physics-v010).
const QUADS = [
  ['Air65', 'air65.json', 'air65-ryfly-2026-10-23.txt', 0.371],
  ['Fractal75', 'fractal75.json', 'fractal75-ryfly-2026-11-03.txt', 0.289],
];

// ---- worlds
function loadMaps(dir) {
  return readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => {
    const fx = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    if (!Array.isArray(fx.boxes)) return null;
    const boxes = fx.boxes.map((b) => ({ min: b.um.slice(0, 3).map((v) => v / 1e6), max: b.um.slice(3, 6).map((v) => v / 1e6) }));
    // Labelled by the fixture's source revision where it names one (an export
    // of quadmath's maps), else by its directory.
    const rev = /quadmath (\w+)/.exec(fx.source || '');
    const where = rev ? `quadmath-${rev[1]}` : basename(resolve(dir));
    const map = fx.map || f.replace(/\.json$/, '');
    // The sweep's seed: the map and its box count, not where the file is.
    return { name: `${where}/${map}`, seed: `${map}:${boxes.length}`, world: { floorZ: 0, boxes }, ramps: fx.ramps || null };
  }).filter(Boolean);
}
const maps = opt('--maps').flatMap(loadMaps).filter((m) => !ONLY.length || ONLY.some((o) => m.name.endsWith('/' + o)));
if (!maps.length) { console.error('no maps (--maps <dir>)'); process.exit(2); }

// ---- seeded randomness (mulberry32), seeded by the map and its box count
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
  // Shoemake: uniform on the 3-sphere.
  const u1 = r(), u2 = r() * 2 * Math.PI, u3 = r() * 2 * Math.PI;
  const a = Math.sqrt(1 - u1), b = Math.sqrt(u1);
  return [a * Math.sin(u2), a * Math.cos(u2), b * Math.sin(u3), b * Math.cos(u3)];
}
const qAxis = (ax, a) => { const s = Math.sin(a / 2); return [Math.cos(a / 2), ax[0] * s, ax[1] * s, ax[2] * s]; };
const D = Math.PI / 180;

// Whether the cube of half-size h round p (module m) is clear of every box
// and above the floor.
function clear(boxes, p, h) {
  if (p[2] - h < 0.005) return false;
  for (const b of boxes) {
    if (p[0] + h > b.min[0] && p[0] - h < b.max[0] && p[1] + h > b.min[1] && p[1] - h < b.max[1]
        && p[2] + h > b.min[2] && p[2] - h < b.max[2]) return false;
  }
  return true;
}

// A spot on the floor near the origin with 1.2 x 1.2 x 2.5 m clear above it.
function clearSpot(boxes) {
  for (let ring = 0; ring <= 160; ring++) {
    for (let i = -ring; i <= ring; i++) {
      for (const [x, y] of [[i, -ring], [i, ring], [-ring, i], [ring, i]]) {
        const p = [x * 0.5, y * 0.5];
        let ok = true;
        for (const b of boxes) {
          if (p[0] + 0.6 > b.min[0] && p[0] - 0.6 < b.max[0] && p[1] + 0.6 > b.min[1] && p[1] - 0.6 < b.max[1] && b.min[2] < 2.5) { ok = false; break; }
        }
        if (ok) return p;
      }
    }
  }
  throw new Error('no clear spot within 80 m');
}

const CLASSES = ['top', 'wall', 'under', 'edge'];
// 32 sweep targets: in turn a top, a wall, an underside, a vertical edge; the
// pose 0.3 m off the face (its 0.12 m cube clear of every box), the unit
// direction in, and an attitude.
function sweepTargets(name, boxes) {
  const r = rngFor(name);
  const out = [];
  for (let i = 0; i < 32; i++) {
    const cls = CLASSES[i % 4];
    let t = null;
    for (let tries = 0; tries < 400 && !t; tries++) {
      const k = Math.floor(r() * boxes.length);
      const b = boxes[k];
      let at, n;
      if (cls === 'top') {
        at = [rand(r, b.min[0], b.max[0]), rand(r, b.min[1], b.max[1]), b.max[2]];
        n = [0, 0, 1];
      } else if (cls === 'under') {
        if (b.min[2] < 0.45) continue;
        at = [rand(r, b.min[0], b.max[0]), rand(r, b.min[1], b.max[1]), b.min[2]];
        n = [0, 0, -1];
      } else if (cls === 'wall') {
        const ax = r() < 0.5 ? 0 : 1, side = r() < 0.5 ? -1 : 1;
        at = [rand(r, b.min[0], b.max[0]), rand(r, b.min[1], b.max[1]), rand(r, Math.max(b.min[2], 0.06), Math.max(b.max[2], 0.06))];
        at[ax] = side > 0 ? b.max[ax] : b.min[ax];
        n = [0, 0, 0];
        n[ax] = side;
      } else {
        const sx = r() < 0.5 ? -1 : 1, sy = r() < 0.5 ? -1 : 1;
        at = [sx > 0 ? b.max[0] : b.min[0], sy > 0 ? b.max[1] : b.min[1], rand(r, Math.max(b.min[2], 0.06), Math.max(b.max[2], 0.06))];
        n = [sx * Math.SQRT1_2, sy * Math.SQRT1_2, 0];
      }
      const pose = at.map((v, a) => v + 0.3 * n[a]);
      if (!clear(boxes, pose, 0.12)) continue;
      // Across the face: up to about 0.2 of the speed in, either way.
      const raw = [rand(r, -0.2, 0.2), rand(r, -0.2, 0.2), rand(r, -0.2, 0.2)];
      const along = raw[0] * n[0] + raw[1] * n[1] + raw[2] * n[2];
      const tan = raw.map((v, a) => v - along * n[a]);
      t = { cls, box: k, pose, n, tan, quat: randomQuat(r) };
    }
    if (t) out.push(t);
  }
  return out;
}

// A box top to rest on and slide off: the largest top between 0.3 and 3 m
// with room above it.
function restTop(boxes) {
  let best = null, area = 0;
  for (const b of boxes) {
    const a = (b.max[0] - b.min[0]) * (b.max[1] - b.min[1]);
    const c = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, b.max[2] + 0.15];
    if (b.max[2] >= 0.3 && b.max[2] <= 3 && a > area && Math.min(b.max[0] - b.min[0], b.max[1] - b.min[1]) > 0.25 && clear(boxes, c, 0.12)) {
      best = b;
      area = a;
    }
  }
  if (!best) return null;
  const c = [(best.min[0] + best.max[0]) / 2, (best.min[1] + best.max[1]) / 2];
  const d = [c[0] - best.min[0], best.max[0] - c[0], c[1] - best.min[1], best.max[1] - c[1]];
  const k = d.indexOf(Math.min(...d));
  const dir = [[-1, 0], [1, 0], [0, -1], [0, 1]][k];
  return { pose: [c[0], c[1], best.max[2] + 0.03], vel: [dir[0] * 2, dir[1] * 2, 0] };
}

// ---- lockstep
function sameBytes(x, y) {
  if (x.length !== y.length) return false;
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
}

class Pair {
  constructor(a, b, label) {
    this.a = a;
    this.b = b;
    this.label = label;
    this.tick = 0;
    this.first = null;
    this.flight = 'setup';
    this.boxTouch = false;
    this.firstBox = null;           // the first box a CONTACT event names (the world's ids: the box's index by default)
    this.flights = 0;               // flights flown (each from its own pose or script)
    this.crashes = 0;
    this.ch = [1500, 1500, 1500, 1000, 1000, 1000, 1000, 1000];
    this.faulted = false;
  }
  run(ticks) {
    for (let k = 0; k < ticks && !this.faulted; k++) {
      const err = [];
      for (const c of [this.a, this.b]) {
        try {
          if (c.simTimeUs % 4000 === 0) c.input(this.ch, c.simTimeUs);
          c.step(1);
          err.push(null);
        } catch (e) {
          err.push(String(e.message));
        }
      }
      this.tick++;
      if (err[0] || err[1]) {
        if (err[0] !== err[1]) this.mark('fault differs');
        this.faulted = true;
        return;
      }
      if (this.first === null && !sameBytes(this.a.blockBytes(), this.b.blockBytes())) this.mark('blocks');
      const ea = this.a.events(), eb = this.b.events();
      if (ea.length || eb.length) {
        if (this.first === null && JSON.stringify(ea) !== JSON.stringify(eb)) this.mark('events');
        for (const e of ea) {
          if (e.kind === 'contact') {
            if (e.box >= 0) {
              this.boxTouch = true;
              if (this.firstBox === null) this.firstBox = { box: e.box, flight: this.flight, tick: this.tick };
            }
            if (e.crashed) this.crashes++;
          }
        }
      }
    }
  }
  mark(what) {
    this.first = { tick: this.tick, flight: this.flight, what };
  }
  pose(p) {
    for (const c of [this.a, this.b]) c.teleport(p);
  }
}

async function session({ label, world, worldB = world, quad, crash4, targets, spot, rest, full, mutateB }) {
  const [, af, cfg, hover] = quad;
  const mk = async (core, w, mutate) => {
    const air = JSON.parse(readFileSync(join(core.dir, 'airframes', af), 'utf8'));
    if (crash4) air.values.crashScale.value *= 4;
    if (mutate) mutate(air);
    const c = await core.SimCore.load(core.module, { trace: false });
    c.configure({ diff: readFileSync(join(core.dir, 'configs', cfg), 'utf8'), plant: air, world: w });
    return c;
  };
  const p = new Pair(await mk(base, world), await mk(cand, worldB, mutateB), label);
  const cov = Object.fromEntries(CLASSES.map((k) => [k, { flown: 0, touched: 0 }]));
  const armedSweep = { flown: 0, armed: 0 };          // the armed sweep's flights still armed at their end
  const thrHover = Math.round(1000 + 1000 * hover);
  const speeds = full ? [1, 3, 6] : [3];
  const flyTargets = () => {
    for (const t of targets) {
      for (const s of speeds) {
        p.flight = `${t.cls} box ${t.box} ${s} m/s ${p.ch[4] > 1500 ? 'armed' : 'off'}`;
        p.flights++;
        const vel = t.n.map((v, a) => (-v + t.tan[a]) * s);
        p.boxTouch = false;
        p.pose({ pos: t.pose, quat: t.quat, vel });
        p.run(1500);
        if (p.ch[4] > 1500) {
          armedSweep.flown++;
          if (p.a.fc.armed) armedSweep.armed++;
        }
        cov[t.cls].flown++;
        if (p.boxTouch) cov[t.cls].touched++;
      }
    }
  };
  // Settle, then to the clear spot, then arm there.
  p.run(300);
  p.flight = 'to the clear spot';
  p.pose({ pos: [spot[0], spot[1], 0.03] });
  p.run(500);
  p.flight = 'arm';
  p.ch[4] = 2000;
  p.run(400);
  const armed = p.a.fc.armed;
  // Armed: take-off, flips, a landing (bitident's flight).
  p.flight = 'take-off flips land';
  p.flights++;
  for (const [ms, r, pi, y, t] of [[800, 1500, 1500, 1500, 1600], [300, 2000, 1500, 1500, 1500], [300, 1500, 2000, 1500, 1500],
    [300, 1500, 1500, 2000, 1500], [1500, 1500, 1600, 1500, 1350], [2500, 1500, 1500, 1500, 1000]]) {
    p.ch[0] = r; p.ch[1] = pi; p.ch[2] = y; p.ch[3] = t;
    p.run(ms);
  }
  p.ch[0] = p.ch[1] = p.ch[2] = 1500;
  p.ch[3] = thrHover;
  flyTargets();
  // Motors off.
  p.flight = 'disarm';
  p.ch[3] = 1000;
  p.ch[4] = 1000;
  p.run(200);
  const sx = spot[0], sy = spot[1];
  for (const [name, pose, ms] of [
    ['drop level 0.45 m', { pos: [sx, sy, 0.47] }, 1500],
    ['drop 10 deg roll 1 m', { pos: [sx, sy, 1.02], quat: qAxis([1, 0, 0], 10 * D) }, 1800],
    ['drop on edge 3.3 m/s', { pos: [sx, sy, 0.05], quat: qAxis([1, 0, 0], 90 * D), vel: [0, 0, -3.3] }, 1500],
    ['skid 3 m/s', { pos: [sx, sy, 0.3], vel: [3, 0, 0] }, 2000],
    ['inverted slide 2 m/s', { pos: [sx, sy, 0.06], quat: qAxis([1, 0, 0], 180 * D), vel: [2, 0, 0] }, 2000],
  ]) {
    p.flight = name;
    p.flights++;
    p.pose(pose);
    p.run(ms);
  }
  flyTargets();
  let restTouched = null;
  if (rest && full) {
    p.flight = 'slide off a box top';
    p.flights++;
    p.boxTouch = false;
    p.pose({ pos: rest.pose, vel: rest.vel });
    p.run(2000);
    restTouched = p.boxTouch;
  }
  return { first: p.first, ticks: p.tick, flights: p.flights, armed, armedSweep, cov, crashes: p.crashes, faulted: p.faulted, restTouched, firstBox: p.firstBox };
}

// ---- the replay
let bad = 0, runs = 0, flights = 0, sweepFlights = 0;
const coverage = [];
const t0 = Date.now();
for (const m of maps) {
  const boxes = m.world.boxes;
  const spot = clearSpot(boxes);
  const targets = sweepTargets(m.seed, boxes);
  const rest = restTop(boxes);
  for (const quad of QUADS) {
    for (const crash4 of QUICK ? [true] : [true, false]) {
      const full = crash4;
      const label = `${m.name} ${quad[0]} ${crash4 ? 'crash x4' : 'raw'}`;
      const r = await session({ label, world: m.world, quad, crash4, targets: full ? targets : targets.slice(0, 16), spot, rest, full });
      runs++;
      flights += r.flights;
      sweepFlights += CLASSES.reduce((n, k) => n + r.cov[k].flown, 0);
      if (r.first) bad++;
      const touched = CLASSES.map((k) => `${k} ${r.cov[k].touched}/${r.cov[k].flown}`).join(', ');
      console.log(`${label.padEnd(36)} ${String(r.ticks).padStart(7)} ticks ${r.first ? `DIFFERS at tick ${r.first.tick} (${r.first.what}, ${r.first.flight})` : 'identical'}`
        + `  armed ${r.armed ? 'yes' : 'NO'} (armed sweep: ${r.armedSweep.armed}/${r.armedSweep.flown} still armed at their end)${r.faulted ? ' FAULT' : ''}; box touched: ${touched}; crashes ${r.crashes}${r.restTouched === null ? '' : `; slide off a top ${r.restTouched ? 'touched' : 'no touch'}`}`);
      if (full) coverage.push({ map: m.name, quad: quad[0], ...r.cov, crashes: r.crashes });
    }
  }
}
console.log(`\n${runs - bad} of ${runs} sessions identical every tick: ${flights} flights, ${sweepFlights} of them the seeded box sweep, on ${maps.length} worlds (${((Date.now() - t0) / 60000).toFixed(1)} min)`);

// ---- the controls
let controlsBad = 0;
if (CONTROLS) {
  const fx = JSON.parse(readFileSync(CONTROLS, 'utf8'));
  const m = maps[0];
  const boxes = m.world.boxes;
  const spot = clearSpot(boxes);
  const targets = sweepTargets(m.seed, boxes).slice(0, 8);
  const quad = QUADS[0];
  const check = async (name, opts, expectDiffer) => {
    const r = await session({ label: name, world: m.world, quad, crash4: true, targets, spot, rest: null, full: false, ...opts });
    const ok = expectDiffer ? !!r.first : !r.first;
    if (!ok) controlsBad++;
    console.log(`control: ${name.padEnd(46)} ${r.first ? `differs at tick ${r.first.tick} (${r.first.flight})` : 'identical'} -> ${ok ? 'as expected' : 'WRONG'}`);
  };
  console.log(`\ncontrols on ${m.name}, ${quad[0]} crash x4`);
  await check('mass moved 1 ulp (must differ)', { mutateB: (air) => { air.values.mass.value *= 1 + Number.EPSILON; } }, true);
  // The box raised is the first one these flights touch (a box no flight
  // reaches would prove nothing): found by a run of the same flights.
  const seen = await session({ label: 'find a touched box', world: m.world, quad, crash4: true, targets, spot, rest: null, full: false });
  if (seen.firstBox === null) throw new Error('controls: no flight touched a box');
  const k = seen.firstBox.box;
  // Moved 1 um along all three axes, so whichever face was met moves.
  const um1 = (v) => v.map((x) => x + 1e-6);
  const moved = { ...m.world, boxes: boxes.map((b, i) => (i === k ? { min: um1(b.min), max: um1(b.max) } : b)) };
  await check(`box ${k} moved 1 um (first touched: ${seen.firstBox.flight}, tick ${seen.firstBox.tick}; must differ)`, { worldB: moved }, true);
  if (cand.worldKeys && cand.worldKeys.includes('ramps')) {
    const far = { ...m.world, ramps: [{ min: [1000, 1000], max: [1001, 1001.5], axis: 1, topAtMin: 0.5, topAtMax: 0.9, thick: 0.05 }] };
    await check('a ramp 1 km away (must be identical)', { worldB: far }, false);
    const pgBoxes = fx.boxes.map((b) => ({ min: b.um.slice(0, 3).map((v) => v / 1e6), max: b.um.slice(3, 6).map((v) => v / 1e6), id: b.id }));
    const pgRamps = fx.ramps.map((r) => ({ ...r.module, id: r.id }));
    const pg = { floorZ: 0, boxes: pgBoxes };
    const pgSpot = clearSpot(pgBoxes);
    const pgTargets = sweepTargets(`playground:${pgBoxes.length}`, pgBoxes).slice(0, 8);
    const r = await session({ label: 'playground', world: pg, worldB: { ...pg, ramps: pgRamps }, quad, crash4: true, targets: pgTargets, spot: pgSpot, rest: null, full: false });
    console.log(`control: ${`the Playground with its ${pgRamps.length} ramps vs without`.padEnd(46)} ${r.first ? `differs at tick ${r.first.tick} (${r.first.flight})` : 'identical'} (R0: identical, ramps acted on nothing; from R1 it differs only where a flight meets a ramp: information, not a check)`);
  } else {
    console.log('control: ramp controls skipped (the candidate takes no ramps)');
  }
}
process.exit(bad || controlsBad ? 1 : 0);
