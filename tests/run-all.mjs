// The Phase 1 test list in one command (npm test). Each test runs in its own
// Node process, in order; the run stops at the end and fails if any failed.
//
//   node tests/run-all.mjs            # everything, including two clean builds (B1, B2)
//   node tests/run-all.mjs --quick    # skip the builds (no emcc needed)
//
// The builds need emsdk 3.1.61 (WSL on Windows) and compare against the
// committed dist/sim-core.wasm.sha256, so run the full list on a committed tree.
// config-count, diff-passthrough, blackbox-webfpv and gate-plant read WebFPV's
// module and diffs from a WebFPV clone (tests/lib/webfpv.mjs: its path from
// WEBFPV_DIR, or webfpvDir in the gitignored local-settings.json). node-vs-chrome,
// ramp-node-vs-chrome and the fly harness test need Chrome. gate-plant fails on an X3 band miss the owner has not signed
// off or put under investigation in tests/x3-signoff.json, and gate-fractal75
// on a row miss alike ("Fractal75 <row>"); plant-world fails on an open check
// unless it is under investigation there.
// A test that runs past its time limit is stopped and counts as failed. A
// test marked skip names its issue and is not run; SC_RUN_KNOWN_FAILING=1
// runs it with the rest.
//
// This file is part of quadmath-sim-core, GPL-3.0-or-later. See LICENSE.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const quick = process.argv.includes('--quick');

const TESTS = [
  [quick ? 'B2 vendor untouched; F5 arm, motors (builds skipped)' : 'B1 B2 byte-exact build, vendor untouched; F5 arm, motors',
    'tests/gate-arm-motor.mjs', quick ? [] : ['--build']],
  ['B3 B4 B5 ABI surface, PG coverage, boot asserts', 'tests/node/abi-surface.test.mjs'],
  ['F5 arm and motor answer the sticks', 'tests/node/arm-and-motor.test.mjs'],
  ['C2 F5 config policy, map, link loss, bad input', 'tests/node/config-policy.test.mjs'],
  ['C1 C2 C3 config count and readback', 'tests/node/config-count.test.mjs'],
  ['C1 diff passthrough (rates ratio, rpm telemetry, P)', 'tests/node/diff-passthrough.test.mjs'],
  ['D1 determinism repeat', 'tests/node/determinism-repeat.test.mjs'],
  ['D3 frame independence 30/60/144/240 Hz', 'tests/node/frame-independence.test.mjs'],
  ['D4 reset vs fresh load', 'tests/node/reset-vs-fresh.test.mjs'],
  ['X1 black box vs WebFPV (F1 F2 F4)', 'tests/node/blackbox-webfpv.test.mjs'],
  ['M4 plant and world API: contact, triggers, pose, pack, argument checks', 'tests/node/plant-world.test.mjs'],
  ['v0.10.0 ramps: the world takes and checks them, WORLD_KEYS, unknown keys refused; solid (R1)', 'tests/node/world-ramp.test.mjs'],
  ['v0.10.0 ramps (R1, owner 2026-12-01, slide disarms): a flat ramp is a box; holds below atan(mu), starts above it as the slide model; placed dead every 0.1 m down the open slide (bends included) it accelerates, never stalls, exits within 15 % of the model; shallow powered entries 2-4 m/s do not bounce, the law bounces a steep one; contact flag 4 and the ramp id', 'tests/node/ramp-slide.test.mjs'],
  ['v0.10.0 ramps (R2): seams; up the slide onto the deck at 70 % of the model or more; oblique tube wall hits at the joints never reverse and lose no more than the wall friction (and the bend) can take; down the tube centred and grazing a wall, within 15 % of the model', 'tests/node/ramp-seams.test.mjs'],
  ["v0.10.0 ramps (R3): the ducts' sides; rising into the tube's roof level, pitched and rolled, no rim point more than 0.5 mm into it; grazing a tube wall, none more than 0.5 mm into it; leaned into a wall at a ramp table (a T-join, flat and sloped), none above the table more than 0.5 mm past the face (R3c); driven into a ramp's vertical corner, none more than 0.5 mm in, every pose its box twin reaches (R3d); under a ramp's high end at 20 and 30 degrees, none more than 0.5 mm in (R3d's slopes, R4b); driven level into a ramp's side where its top slopes along it (15 to 34 degrees), none more than 1 mm past the side, mid-side and 50 mm from either end (R4b's sloped side edges)", 'tests/node/ramp-sides.test.mjs'],
  ["v0.10.0 ramps (R4): the hull; up the slide onto the deck no jolt (omega's change in a tick 1 rad/s at most to the crest); off the bottom of each slide the end's edge 0.5 mm inside the hull at most, upright; at rest across a ramp beam between the rims as on its box twin; a ramp's corner into the hull from the side at 2 m/s held off", 'tests/node/ramp-hull.test.mjs'],
  ["v0.10.0 ramps (R5, owner 2026-12-03, a slide disarm's touchdown): the speculative rows on a ramp's top, along its normal; a flat ramp lands as its box twin, pose for pose; touchdowns sliding down the open slide at 2-3 m/s no more than 8 rad/s above a level box top's in a tick, no more rocking; grazing down it at 3 m/s with the high rims just above, nothing kicked", 'tests/node/ramp-spec.test.mjs'],
  ["v0.10.0 ramps (R6, owner 2026-12-03, the slide disarm flown as a test): both slides, both quads on their owner's diffs, forward and backward; touch, disarm on the switch's fourth frame, at least 1 s dead (DShot 0) and still sliding, re-arm moving and tilted before the end, off the slide under power within 0.3 s, then 1 s with no contact, still armed, climbing; D1 on the ramp world (each slide twice, the same trace)", 'tests/node/ramp-trick.test.mjs'],
  ["v0.10.0 ramps (R6, the plan's powered climb up the bore): both quads in angle mode from the tube's mouth to the 4.6 m deck, by the middle, riding the floor, touching the roof and pressed into the east wall; over the deck in 40 s, no crash; no rim point more than 1 mm into the roof or walls, nor into the floor past the footprint's own allowance (as on the level floor); D1 on the ramp world (the roof's climb twice, the same trace)", 'tests/node/ramp-climb.test.mjs'],
  ['M4 world: quad wedged in a slot comes to rest (round 3 high)', 'tests/node/world-slot-wedge.test.mjs', [],
    { skip: 'known failing, issue #5 https://github.com/ryanroths/quadmath-sim-core/issues/5' }],
  ['M4 bench hover and turtle flips from a blackbox log (tools/hover-from-log.mjs, synthetic frames)', 'tests/node/hover-from-log.test.mjs'],
  ['M4 plant: P1-P8, F6, F9, X2/F3, X3 feel bands (log, bench, WebFPV), X4 turtle vs log (reported)', 'tests/gate-plant.mjs'],
  ['Fractal75 airframe: sources and flags, HV curve, values from its log, punch-inflow (synthetic frames; the owner\'s logs with QUADMATH_DIR)', 'tests/node/fractal75.test.mjs'],
  ['Fractal75 plant against its own log (owner, 2026-11-03): props out, hover stick, P6 thrust law, P7 current, P8, punches flown by the log\'s duty', 'tests/gate-fractal75.mjs'],
  ['D2 Node vs headless Chrome, console clean', 'tests/browser/node-vs-chrome.test.mjs'],
  ['D2 on the ramp world (R6): the slide disarm, both slides, both quads, forward and backward, the same trace in Node and headless Chrome, console clean', 'tests/browser/ramp-node-vs-chrome.test.mjs'],
  ['P2 fly harness: radio map, calibration port, input clock, Air65 arms on AUX1', 'tests/node/fly-radio.test.mjs'],
  ['P2 turtle: crash flip on AUX3 (owner diff), inverted to upright within 500 ms of full roll, rests upright', 'tests/node/crash-flip.test.mjs'],
  ['P2 turtle, the Fractal75 (owner, 2026-11-30): crash flip on AUX3 (owner diff) with its pack as contact points, upright within 500 ms of each full stick, rests upright on the pack', 'tests/node/turtle-fractal75.test.mjs'],
  ['P2 beeper (owner diff): Betaflight\'s beeper state as fc.beeper; arming and disarming beeps, BEEPER on AUX3, no DShot beacon', 'tests/node/beeper.test.mjs'],
  ['P2 pack to empty (owner diff): OCV at capacity is Betaflight\'s min cell, LAND NOW before 340 mAh, no hover by 380, SoC bounded', 'tests/node/pack-empty.test.mjs'],
  ['P2 wall hits (owner, 2026-10-28; 2026-11-23): 2, 4, 8 m/s at 15, 30, 60, 90 deg and 4 m/s off-centre, flown and motors off; every hit comes to rest, glances take the wall\'s friction', 'tests/node/wall-hit.test.mjs'],
  ['P2 wall hits, the owner\'s starting targets (2026-11-23, tuned in the A/B): T2 glances scrub along the wall, T3 an off-centre hit tumbles, a square one stays catchable', 'tests/node/wall-hit.test.mjs', ['--target'],
    { skip: 'starting targets, tuned in the A/B (owner, 2026-11-23); T2 at 15 deg not met at wallFriction 0.5 (0.81 / 0.77 kept)' }],
  ["P2 landing at zero throttle, armed (owner, 2026-11-13, log 143354; v0.10.0 law 2026-11-30): both whoops, a drop, a 3 deg touch and the log's 1.1 m/s in acro, a drop and 22 drifting cuts in angle mode; the log's speed one hop of 5 to 15 mm, the Air65 from the cut the law's bounce (at most two hops, the first 40 to 80 mm), touches and crashes at most one hop of 15 mm; at rest by 0.5 s", 'tests/node/landing.test.mjs'],
  ['P2 the pack under the frame (owner, 2026-11-23; an example pack until the owner\'s measurements): nine points, sits on the pack, a skid slides as on the ducts, a pack-first landing takes the impact pulse', 'tests/node/pack-contact.test.mjs'],
  ['P2 the floor\'s friction (owner, 2026-11-23): Coulomb, a level 2 m/s slide with the motors off goes 0.5 to 1 m, both whoops', 'tests/node/floor-slide.test.mjs'],
  ['P2 yaw-spin recovery (owner, 2026-11-23, patches/0004): Betaflight\'s AUTO threshold off the pilot\'s yaw rate, on and off as Betaflight times it, at two yaw rates', 'tests/node/yaw-spin.test.mjs'],
  ['P2 fly harness in headless Chrome: a TX16S arms, climbs, disarms, calibrates, keeps the link guard; console clean', 'tests/browser/fly.test.mjs'],
];

// Two clean builds take about 2.5 minutes; everything else well under one.
const LIMIT_MS = { build: 15 * 60_000, other: 5 * 60_000 };

function run(file, args, limitMs) {
  return new Promise((resolve) => {
    const started = performance.now();
    const child = spawn(process.execPath, [file, ...args], { cwd: root, stdio: 'inherit' });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, limitMs);
    child.on('exit', (code) => {
      clearTimeout(timer);
      resolve({ code: timedOut ? 'timeout' : code, ms: performance.now() - started });
    });
  });
}

const results = [];
const runKnownFailing = process.env.SC_RUN_KNOWN_FAILING === '1';
for (const [name, file, args = [], { skip } = {}] of TESTS) {
  if (skip && !runKnownFailing) {
    console.log(`\n######## ${name}  (node ${file}): SKIP, ${skip}`);
    results.push({ name, file, code: 'skip', ms: 0, skip });
    continue;
  }
  console.log(`\n######## ${name}  (node ${file}${args.length ? ` ${args.join(' ')}` : ''})`);
  results.push({ name, file, ...(await run(file, args, args.includes('--build') ? LIMIT_MS.build : LIMIT_MS.other)) });
}

console.log('\n######## summary');
for (const r of results) {
  const verdict = r.code === 0 ? 'PASS' : r.code === 'skip' ? 'SKIP' : r.code === 'timeout' ? 'FAIL (time limit)' : 'FAIL';
  console.log(`${verdict}  ${(r.ms / 1000).toFixed(1).padStart(6)} s  ${r.name}${r.skip ? ` (${r.skip})` : ''}`);
}
const skipped = results.filter((r) => r.code === 'skip');
const ran = results.length - skipped.length;
const failed = results.filter((r) => r.code !== 0 && r.code !== 'skip');
const skipNote = skipped.length ? `, ${skipped.length} skipped` : '';
console.log(failed.length ? `${failed.length} of ${ran} failed${skipNote}` : `all ${ran} passed${skipNote}${quick ? ' (builds skipped: --quick)' : ''}`);
process.exitCode = failed.length ? 1 : 0;
