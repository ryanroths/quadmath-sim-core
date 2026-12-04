// Ramps (v0.10.0, the ramp plan's R0 and R1, owner's go 2026-12-01): the
// world takes them, checks them and stores them; from R1 they are solid.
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
//   - JS refuses a world where a ramp's id is a box's or another ramp's
//     (given or default); the Playground fixture has each id once;
//   - R1: ramps are solid: dropped onto the open slide's entry the quad lands
//     on it and slides; with no ramps it falls through (the contact itself:
//     tests/node/ramp-slide.test.mjs).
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
// The owner's rule: name the layout version a test ran on (the fixture's
// layoutVersion, layout.json's geometry stamp; regenerate the fixture from
// layout.json with scripts/export-playground.mjs before testing).
assert.match(fx.layoutVersion || '', /^[0-9a-f]{12}$/, 'the fixture names its layout version');
console.log(`world-ramp: the Playground fixture, layout ${fx.layoutVersion}`);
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

// ---- ids (owner, 2026-12-04): a CONTACT event names what it hit by id
// alone, so a ramp whose id is a box's or another ramp's refuses the world.
{
  const core = await SimCore.load(wasm, { trace: false });
  const box = (id) => ({ min: [5, 5, 0], max: [6, 6, 1], ...(id === undefined ? {} : { id }) });
  const all = [...boxes.map((b) => b.id), ...ramps.map((r) => r.id)];
  assert.equal(new Set(all).size, all.length, 'the Playground fixture: no id twice among its boxes and ramps');
  // Taken: the defaults (boxes their index, ramps past the boxes'); box ids
  // twice among themselves, as v0.9.0 took them; a trigger's id (its own event).
  for (const world of [
    { boxes: [box(), box()], ramps: [good, good] },
    { boxes: [box(4), box(4)], ramps: [{ ...good, id: 9 }] },
    { triggers: [{ min: [5, 5, 0], max: [6, 6, 1], id: 9 }], ramps: [{ ...good, id: 9 }] },
  ]) core.configure({ diff, plant: air, world: { floorZ: 0, ...world } });
  const clash = [
    [{ boxes: [box(7)], ramps: [{ ...good, id: 7 }] }, /world ramp 0: id 7 is also world box 0's/, 'a given id, a given box id'],
    [{ boxes: [box(), box()], ramps: [{ ...good, id: 1 }] }, /world ramp 0: id 1 is also world box 1's/, 'a given id, a box\'s default'],
    [{ boxes: [box(), box(2)], ramps: [good] }, /world ramp 0: id 2 is also world box 1's/, 'the default (past the boxes\'), a given box id'],
    [{ ramps: [{ ...good, id: 3 }, { ...good, id: 3 }] }, /world ramp 1: id 3 is also world ramp 0's/, 'two ramps, one id'],
    [{ ramps: [good, { ...good, id: 0 }] }, /world ramp 1: id 0 is also world ramp 0's/, 'a given id, another ramp\'s default'],
    [{ boxes, ramps: ramps.map((r, i) => (i === 5 ? { ...r, id: boxes[17].id } : r)) }, /world ramp 5: id \d+ is also world box 17's/, 'the Playground, one ramp on a box\'s id'],
  ];
  for (const [world, why, what] of clash) {
    assert.throws(() => core.configure({ diff, plant: air, world: { floorZ: 0, ...world } }), why, what);
  }
  console.log(`world-ramp: ids: the Playground's ${all.length} each once; ${clash.length} worlds with a ramp on a box's or a ramp's id refused`);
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

// ---- R1: ramps are solid. Dropped onto the open slide's entry, motors off,
// the quad lands on it (contact flag 4, the ramp's id) and slides down; with
// the same boxes and no ramps it falls through the slide.
{
  const SLIDE = fx.ramps.find((r) => r.part === 'SLIDE/bed1');
  const m = SLIDE.module;
  const c0 = [(m.min[0] + m.max[0]) / 2, (m.min[1] + m.max[1]) / 2];
  const zTop = (m.topAtMin + m.topAtMax) / 2;
  const drop = async (world) => {
    const core = await SimCore.load(wasm, { trace: false });
    core.configure({ diff, plant: air, world });
    core.step(300);
    core.teleport({ pos: [c0[0], c0[1], zTop + 0.3] });
    let flags = 0, zMin = Infinity;
    const ids = new Set();
    for (let k = 0; k < 600; k++) {
      core.step(1);
      flags |= core.state.contactFlags;
      zMin = Math.min(zMin, core.state.pos[2]);
      for (const e of core.events()) if (e.kind === 'contact') ids.add(e.box);
    }
    return { flags, zMin, ids, speed: Math.hypot(...core.state.vel) };
  };
  const on = await drop({ floorZ: 0, boxes, ramps });
  const off = await drop({ floorZ: 0, boxes });
  assert.ok((on.flags & 6) === 6 && on.ids.has(SLIDE.id), `lands on the slide (flags ${on.flags}, ids ${[...on.ids]})`);
  assert.ok(on.zMin > zTop - 0.6 && on.speed > 0.3, `stays on it and slides (lowest ${on.zMin.toFixed(3)} m, ${on.speed.toFixed(2)} m/s at 0.6 s)`);
  assert.ok(off.zMin < zTop - 0.5, `with no ramps it falls through the slide (lowest ${off.zMin.toFixed(3)} m, the bed's top ${zTop.toFixed(3)})`);
  console.log(`world-ramp: R1, dropped on the open slide's entry it lands on ramp ${SLIDE.id} and slides (${on.speed.toFixed(2)} m/s at 0.6 s); with no ramps it falls through to ${off.zMin.toFixed(3)} m (what is under the slide)`);
}
console.log('world-ramp: PASS');
