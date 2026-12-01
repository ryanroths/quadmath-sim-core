// Ramps (v0.10.0, the ramp plan's R0, owner's go 2026-12-01): the world
// takes them and stores them, and so far nothing reads them.
//
// Asserted:
//   - WORLD_KEYS names 'ramps', and configure() refuses any other world key
//     (v0.9.0 dropped an unknown key unsaid: a host sending ramps to it got
//     solid-less slides);
//   - the Playground's ramps (tests/fixtures/maps/playground.json, the
//     fixture quadmath's rampToModule test pins) are taken, with and without
//     a friction of their own;
//   - JS refuses a bad axis, an empty footprint, no thickness, a slope over
//     60 degrees, a friction outside 0..2, a footprint that is not 2 numbers;
//     world.c refuses the same on the integers (the 60 degree edge exactly
//     where JS puts it) and a ramp past SC_WORLD_RAMP_CAP;
//   - R0: ramps act on nothing. The Playground's boxes, with and without its
//     ramps, fly the same every tick: a drop onto the open slide's entry and
//     onto the tube's trough, motors off, and an armed hop. (From R1 ramps
//     are solid and this section is replaced by their contact tests.)
//
//   node tests/node/world-ramp.test.mjs
//
// This file is part of quadmath-sim-core, GPL-3.0-or-later. See LICENSE.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SimCore, WORLD_KEYS } from '../../src/js/sim-core.js';

const root = new URL('../../', import.meta.url);
const wasm = await WebAssembly.compile(await readFile(new URL('dist/sim-core.wasm', root)));
const air = JSON.parse(await readFile(new URL('airframes/air65.json', root), 'utf8'));
const diff = await readFile(new URL('configs/air65-ryfly-2026-10-23.txt', root), 'utf8');
const fx = JSON.parse(await readFile(new URL('tests/fixtures/maps/playground.json', root), 'utf8'));
const boxes = fx.boxes.map((b) => ({ min: b.um.slice(0, 3).map((v) => v / 1e6), max: b.um.slice(3, 6).map((v) => v / 1e6), id: b.id }));
const ramps = fx.ramps.map((r) => ({ ...r.module, id: r.id }));
const SC_ERR_BAD_ARG = -1, SC_ERR_FULL = -3;

// ---- the key and the fixture
assert.deepEqual([...WORLD_KEYS], ['floorZ', 'boxes', 'triggers', 'ramps'], 'WORLD_KEYS');
assert.ok(ramps.length >= 30, `the Playground fixture has its ramps (${ramps.length})`);
for (const r of fx.ramps) {
  const m = r.module;
  assert.deepEqual(r.um, [...m.min, ...m.max, m.topAtMin, m.topAtMax, m.thick].map((v) => Math.round(v * 1e6) || 0), `${r.part}: um is the module form`);
}
{
  const core = await SimCore.load(wasm, { trace: false });
  core.configure({ diff, plant: air, world: { floorZ: 0, boxes, ramps } });
  core.configure({ diff, plant: air, world: { floorZ: 0, boxes, ramps: ramps.map((r) => ({ ...r, friction: 0.08 })) } });
  assert.throws(() => core.configure({ diff, plant: air, world: { floorZ: 0, boxes, slopes: [] } }), /world key 'slopes'/, 'an unknown world key is refused');
  assert.throws(() => core.configure({ diff, plant: air, world: { ramps: {} } }), /ramps must be an array/);
  console.log(`world-ramp: the Playground's ${boxes.length} boxes and ${ramps.length} ramps taken; an unknown key refused`);
}

// ---- refusals, JS
const good = { min: [0, 0], max: [1, 0.5], axis: 0, topAtMin: 0.2, topAtMax: 0.6, thick: 0.08 };
const refused = [
  [{ ...good, axis: 2 }, /axis/],
  [{ ...good, axis: 'x' }, /axis/],
  [{ ...good, min: [1, 0] }, /below max/],
  [{ ...good, max: [1, 0] }, /below max/],
  [{ ...good, thick: 0 }, /thick/],
  [{ ...good, thick: -0.01 }, /thick/],
  [{ ...good, topAtMax: 0.2 + 1.7321 }, /60 degrees/],     // over 60 degrees along a 1 m run
  [{ ...good, axis: 1, topAtMax: 0.2 + 0.8661 }, /60 degrees/],   // along y the run is 0.5 m
  [{ ...good, friction: -0.1 }, /friction/],
  [{ ...good, friction: 2.5 }, /friction/],
  [{ ...good, friction: '0.1' }, /friction/],
  [{ ...good, min: [0, 0, 0] }, /2 numbers/],
  [{ ...good, topAtMin: NaN }, /world coordinate/],
];
{
  const core = await SimCore.load(wasm, { trace: false });
  core.configure({ diff, plant: air, world: { floorZ: 0, ramps: [good, { ...good, friction: 0 }, { ...good, topAtMax: 0.2 + 1.732 }] } });
  for (const [r, why] of refused) {
    assert.throws(() => core.configure({ diff, plant: air, world: { floorZ: 0, ramps: [r] } }), why, JSON.stringify(r));
  }
  console.log(`world-ramp: JS refuses ${refused.length} bad ramps; 60 degrees less 0.1 mm is taken`);
}

// ---- refusals, world.c (the integers JS would send)
{
  const core = await SimCore.load(wasm, { trace: false });
  core.configure({ diff, plant: air, world: { floorZ: 0 } });
  const e = core.flight;
  const p = e.sc_scratch_ptr();
  const send = (v, axis = 0) => {
    new Int32Array(e.memory.buffer, p, 8).set(v);
    return e.sc_world_ramp(p, axis, 0, 0);
  };
  const ok = [0, 0, 1000000, 500000, 200000, 600000, 80000, -1];
  assert.ok(send(ok) >= 0, 'a good ramp');
  assert.ok(send([...ok.slice(0, 7), 0]) >= 0, 'friction 0');
  assert.ok(send([...ok.slice(0, 7), 2000000]) >= 0, 'friction 2');
  // 60 degrees: |dz| <= sqrt(3) x run, the same doubles JS tests.
  const run = 1000000, edge = Math.floor(Math.sqrt(3) * run);
  assert.ok(send([0, 0, run, 500000, 0, edge, 80000, -1]) >= 0, `rise ${edge} um over ${run} um (60 degrees less a hair) is taken`);
  assert.equal(send([0, 0, run, 500000, 0, edge + 1, 80000, -1]), SC_ERR_BAD_ARG, 'one um steeper is refused');
  for (const [v, axis, what] of [
    [ok, 2, 'axis 2'], [ok, -1, 'axis -1'],
    [[1000000, 0, 1000000, 500000, 200000, 600000, 80000, -1], 0, 'zero length'],
    [[0, 500000, 1000000, 500000, 200000, 600000, 80000, -1], 0, 'zero width'],
    [[0, 0, 1000000, 500000, 200000, 600000, 0, -1], 0, 'no thickness'],
    [[0, 0, 1000000, 500000, 200000, 600000, 80000, -2], 0, 'friction -2'],
    [[0, 0, 1000000, 500000, 200000, 600000, 80000, 2000001], 0, 'friction over 2'],
    [[0, 0, 1000000, 500000, 0, 900000, 80000, -1], 1, 'over 60 degrees along y (0.5 m run)'],
  ]) {
    assert.equal(send(v, axis), SC_ERR_BAD_ARG, what);
  }
  let n = 4;            // the good ones above
  while (send(ok) >= 0) n++;
  assert.equal(n, 1024, 'SC_WORLD_RAMP_CAP');
  assert.equal(send(ok), SC_ERR_FULL, 'past the cap: full');
  e.sc_world_clear();
  assert.ok(send(ok) >= 0, 'sc_world_clear empties the ramps');
  console.log('world-ramp: world.c refuses the same, the 60 degree edge where JS puts it, and past 1024 ramps');
}

// ---- R0: ramps act on nothing
{
  const SLIDE = fx.ramps.find((r) => r.part === 'SLIDE/bed1').module;
  const TROUGH = fx.ramps.find((r) => r.part === 'TUBE/floor1').module;
  const over = (m, up) => {
    const c = [(m.min[0] + m.max[0]) / 2, (m.min[1] + m.max[1]) / 2];
    return [c[0], c[1], Math.max(m.topAtMin, m.topAtMax) + up];
  };
  const fly = async (world) => {
    const core = await SimCore.load(wasm, { trace: false });
    core.configure({ diff, plant: air, world });
    const ch = [1500, 1500, 1500, 1000, 1000, 1000, 1000, 1000];
    const out = [];
    const run = (n) => {
      for (let k = 0; k < n; k++) {
        if (core.simTimeUs % 4000 === 0) core.input(ch, core.simTimeUs);
        core.step(1);
        out.push(core.blockBytes());
        out.push(new TextEncoder().encode(JSON.stringify(core.events())));
      }
    };
    run(300);
    core.teleport({ pos: over(SLIDE, 0.5) });
    run(1500);
    core.teleport({ pos: over(TROUGH, 0.5), vel: [0.5, 0, 0] });
    run(1500);
    ch[4] = 2000;
    run(400);
    ch[3] = 1600;
    run(600);
    ch[3] = 1000;
    run(1500);
    return out;
  };
  const a = await fly({ floorZ: 0, boxes });
  const b = await fly({ floorZ: 0, boxes, ramps });
  assert.equal(a.length, b.length);
  for (let i = 0; i < a.length; i++) {
    assert.ok(a[i].length === b[i].length && a[i].every((v, k) => v === b[i][k]), `R0: tick ${Math.floor(i / 2)} the same with the ramps`);
  }
  console.log(`world-ramp: R0, the Playground with and without its ramps: ${a.length / 2} ticks identical (ramps act on nothing yet)`);
}
console.log('world-ramp: PASS');
