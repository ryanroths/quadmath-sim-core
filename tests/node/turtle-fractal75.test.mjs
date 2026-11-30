// Turtle on a flat floor, the Fractal75 (owner, 2026-11-30): Betaflight's
// crash flip (FLIP OVER AFTER CRASH) on the owner's Fractal75 diff,
// configs/fractal75-ryfly-2026-11-03.txt, which puts it on AUX3 (aux 3 35),
// with the airframe as shipped: the pack's underside as contact points
// (packDrop 11 mm below the duct bottoms, 61.73 x 15 mm, centred; owner's
// calipers, 2026-11-30). Inverted the pack faces up and never touches; the
// quad rests on the canopy and a rim. For each full stick (roll right, roll
// left, pitch forward, pitch back), from that rest: AUX3 high and an arm put
// Betaflight in crash flip; the stick has it upright (up Z over 0.9) within
// 500 ms, and is let go there, as a pilot does; with AUX3 low and the sticks
// centred it comes to rest upright on its pack (the CG hullBelow + packDrop
// up, the pack flat on the floor), motors off.
// Held on for the whole 500 ms instead, the turtle throws the quad into a
// free spin of about two turns (reverseScale 0.85, unmeasured), and where it
// lands is the spin's phase (PROGRESS 2026-11-23, the duct-top rims): that
// rest is printed, not asserted.
// The Air65's turtle is tests/node/crash-flip.test.mjs.
//
//   node tests/node/turtle-fractal75.test.mjs
//
// This file is part of quadmath-sim-core, GPL-3.0-or-later. See LICENSE.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SimCore } from '../../src/js/sim-core.js';

const root = new URL('../../', import.meta.url);
const wasm = await readFile(new URL('dist/sim-core.wasm', root));
const diff = await readFile(new URL('configs/fractal75-ryfly-2026-11-03.txt', root), 'utf8');
const f75 = JSON.parse(await readFile(new URL('airframes/fractal75.json', root), 'utf8'));
const V = (k) => f75.values[k].value;
assert.ok(V('packDrop') > 0 && V('packLength') > 0 && V('packWidth') > 0, 'the Fractal75 ships with its pack as contact points');
const restZ = V('hullBelow') + V('packDrop');

const AUX1 = 4, AUX3 = 6;
// The same flip with the stick held the whole 500 ms: the up Z it rests at.
async function heldFor500(axis, value) {
  const core = await SimCore.load(wasm, { trace: false });
  core.configure({ diff, plant: f75, world: { floorZ: 0 } });
  const ch = [1500, 1500, 1500, 1000, 1000, 1000, 1000, 1000];
  const run = (ms) => { for (let k = 0; k < ms; k++) { if (k % 4 === 0) core.input(ch, core.simTimeUs); core.step(1); } };
  core.teleport({ pos: [0, 0, 0.05], quat: [0, 1, 0, 0] });
  run(1500);
  ch[AUX3] = 2000; run(100); ch[AUX1] = 2000; run(300);
  ch[axis] = value; run(500);
  ch[axis] = 1500; ch[AUX3] = 1000; run(2000);
  const [, x, y] = core.state.quat;
  return 1 - 2 * (x * x + y * y);
}
const STICKS = [['roll right', 0, 2000], ['roll left', 0, 1000], ['pitch forward', 1, 2000], ['pitch back', 1, 1000]];
const rows = [];
for (const [name, axis, value] of STICKS) {
  const core = await SimCore.load(wasm, { trace: false });
  const r = core.configure({ diff, plant: f75, world: { floorZ: 0 } });
  const aux = r.lines.filter((l) => /^aux\s/.test(l.text));
  assert.equal(aux.length, 4);
  assert.ok(aux.every((l) => l.status === 'applied'), aux.map((l) => `${l.text}: ${l.status}`).join('; '));
  assert.deepEqual(r.added, []);
  const upZ = () => { const [, x, y] = core.state.quat; return 1 - 2 * (x * x + y * y); };
  const omega = () => Math.hypot(...core.state.omega);
  const ch = [1500, 1500, 1500, 1000, 1000, 1000, 1000, 1000];
  const run = (ms, each) => {
    for (let k = 0; k < ms; k++) {
      if (k % 4 === 0) core.input(ch, core.simTimeUs);
      core.step(1);
      if (each) each(k + 1);
    }
  };
  // Inverted (180 degrees about body X), dropped from 5 cm onto the floor.
  core.teleport({ pos: [0, 0, 0.05], quat: [0, 1, 0, 0] });
  run(1500);
  const inverted = upZ();
  assert.ok(inverted < -0.85, `${name}: rests inverted (up Z ${inverted.toFixed(3)})`);
  assert.ok(omega() < 0.01, `${name}: at rest inverted (|omega| ${omega().toFixed(4)})`);
  // AUX3 high, then arm with the throttle low.
  ch[AUX3] = 2000;
  run(100);
  ch[AUX1] = 2000;
  run(300);
  assert.equal(core.fc.armed, true, `${name}: armed (flags ${core.fc.armingDisableFlags})`);
  assert.equal(core.fc.crashFlip, true, `${name}: armed into crash flip`);
  // Full stick until upright, within 500 ms, then let go (stick centred,
  // AUX3 low), on the 4 ms input cadence.
  ch[axis] = value;
  let uprightMs = null;
  run(500, (ms) => {
    if (uprightMs === null && upZ() > 0.9) {
      uprightMs = ms;
      ch[axis] = 1500;
      ch[AUX3] = 1000;
    }
  });
  assert.ok(uprightMs !== null, `${name}: upright within 500 ms of full stick (up Z ${upZ().toFixed(3)})`);
  // At rest upright on the pack.
  let minUp = 1;
  run(2000, (ms) => {
    if (ms > 1000) minUp = Math.min(minUp, upZ());
  });
  const s = core.state;
  assert.ok(minUp > 0.95, `${name}: rests upright over the last second (lowest up Z ${minUp.toFixed(3)})`);
  assert.ok(omega() < 0.01, `${name}: at rest (|omega| ${omega().toFixed(4)} rad/s)`);
  assert.ok(Math.abs(s.pos[2] - restZ) < 1e-3, `${name}: on its pack (CG ${(s.pos[2] * 1000).toFixed(2)} mm, hullBelow + packDrop ${(restZ * 1000).toFixed(2)})`);
  assert.ok(s.motorOut.every((m) => Math.abs(m) < 0.01), `${name}: motors off (${s.motorOut.map((m) => m.toFixed(3))})`);
  rows.push({ name, inverted, uprightMs, up: upZ(), z: s.pos[2], held: await heldFor500(axis, value) });
}
for (const r of rows) {
  console.log(`${r.name.padEnd(13)} inverted up Z ${r.inverted.toFixed(3)}; upright (up Z > 0.9) at ${r.uprightMs} ms; at rest up Z ${r.up.toFixed(4)}, CG ${(r.z * 1000).toFixed(2)} mm; held 500 ms instead: rests at up Z ${r.held.toFixed(3)} (reported)`);
}
console.log('turtle-fractal75: inverted rest, crash flip upright within 500 ms each way, at rest on the pack: ok');
