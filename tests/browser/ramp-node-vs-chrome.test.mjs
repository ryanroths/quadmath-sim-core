// Ramps, R6: Node vs Chrome on the ramp world. The slide disarm
// (tests/lib/ramp-trick.mjs: the Playground fixture's boxes and 33 ramps, the
// slides at friction 0.1), both slides, both quads, forward and backward,
// gives the same trace hash (SHA-256 over the state block and Betaflight's
// readouts at the end of every tick) in Node and in headless Chrome, and the
// harness page logs zero console errors. The D2 matrix
// (node-vs-chrome.test.mjs) has no world; this one is ramps, boxes and every
// contact the slides make.
//
//   node tests/browser/ramp-node-vs-chrome.test.mjs
//
// This file is part of quadmath-sim-core, GPL-3.0-or-later. See LICENSE.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { SimCore } from '../../src/js/sim-core.js';
import { TRICK_QUADS, rampTrick, trickQuad } from '../lib/ramp-trick.mjs';
import { launch, serve } from './chrome.mjs';

const rootUrl = new URL('../../', import.meta.url);
const wasm = await WebAssembly.compile(await readFile(new URL('dist/sim-core.wasm', rootUrl)));
const fx = JSON.parse(await readFile(new URL('tests/fixtures/maps/playground.json', rootUrl), 'utf8'));
const quads = [];
for (const [name, af, cfg] of TRICK_QUADS) {
  quads.push(trickQuad(name, JSON.parse(await readFile(new URL(af, rootUrl), 'utf8')), await readFile(new URL(cfg, rootUrl), 'utf8')));
}
const { SLIDES, trick } = rampTrick({ SimCore, wasm, fx });
console.log(`ramp-node-vs-chrome: the Playground fixture, layout ${fx.layoutVersion}`);

const node = {};
for (const slide of Object.keys(SLIDES)) {
  for (const q of quads) {
    for (const dir of ['forward', 'backward']) {
      const r = await trick(q, slide, dir, { trace: true });
      node[`${slide}, ${q.name} ${dir}`] = r;
    }
  }
}

const SELF_CHECK = 'sim-core ramp harness console self-check';
const server = await serve(fileURLToPath(rootUrl));
const chrome = await launch();
let harness;
try {
  await chrome.goto(`${server.url}tests/browser/ramp-harness.html`);
  const deadline = Date.now() + 300_000;
  while (!(await chrome.evaluate('!!(window.__ramp && window.__ramp.done)'))) {
    if (Date.now() > deadline) throw new Error('ramp harness did not finish in 300 s');
    await new Promise((r) => setTimeout(r, 250));
  }
  harness = await chrome.evaluate('JSON.parse(JSON.stringify(window.__ramp))');
  await chrome.evaluate(`console.error('${SELF_CHECK}')`);
  await new Promise((r) => setTimeout(r, 250));   // let late console events arrive
} catch (err) {
  for (const m of chrome.console) console.log(`   [${m.source} ${m.level}] ${m.text}`);
  throw err;
} finally {
  await chrome.close();
  await server.close();
}

if (harness.error) {
  for (const m of chrome.console) console.log(`   [${m.source} ${m.level}] ${m.text}`);
  assert.fail(`ramp harness error: ${harness.error}`);
}
console.log(`Node ${process.version} vs ${chrome.version} (${harness.ms.toFixed(0)} ms in the page)`);
for (const r of harness.results) {
  const n = node[r.name];
  console.log(`${r.name.padEnd(34)} node ${(n.hash || '-').slice(0, 16)}  chrome ${(r.hash || '-').slice(0, 16)}  ${n.ticks} / ${r.ticks} ticks  ${n.hash === r.hash ? 'same' : 'DIFFERENT'}`);
}
const selfCheck = chrome.console.filter((m) => m.text === SELF_CHECK);
const page = chrome.console.filter((m) => m.text !== SELF_CHECK);
const errors = page.filter((m) => m.level === 'error');
console.log(`console self-check: injected console.error ${selfCheck.length === 1 && selfCheck[0].level === 'error' ? 'captured' : 'NOT captured'}`);
console.log(`console from the harness: ${page.length} messages, ${errors.length} errors`);
for (const m of page) console.log(`   [${m.source} ${m.level}] ${m.text}`);
assert.equal(selfCheck.length, 1, 'the console capture works');
assert.equal(harness.layoutVersion, fx.layoutVersion, 'the page flew the same fixture');
assert.equal(harness.results.length, Object.keys(node).length, 'every flight ran in Chrome');
for (const r of harness.results) {
  const n = node[r.name];
  assert.ok(n && !n.error && !r.error && n.hash, `${r.name}: flown in both (${n && n.error} / ${r.error})`);
  assert.equal(r.hash, n.hash, `${r.name}: Node and Chrome traces`);
}
assert.equal(errors.length, 0, 'zero console errors');
console.log(`ramp-node-vs-chrome: ${harness.results.length} slide disarms identical, 0 console errors: PASS`);
