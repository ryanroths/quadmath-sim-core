// Runs in the browser: the slide disarm on the Playground's ramps
// (tests/lib/ramp-trick.mjs), both slides, both quads, forward and backward,
// each with the core's trace on. Results go on window.__ramp for
// tests/browser/ramp-node-vs-chrome.test.mjs.
//
// This file is part of quadmath-sim-core, GPL-3.0-or-later. See LICENSE.
import { SimCore } from '../../src/js/sim-core.js';
import { TRICK_QUADS, rampTrick, trickQuad } from '../lib/ramp-trick.mjs';

// ramp-harness.html creates window.__ramp before this module loads.
const state = Object.assign(window.__ramp, { started: true, userAgent: navigator.userAgent, ms: 0 });
const out = document.getElementById('log');
const lines = [];
const show = (line) => {
  lines.push(line);
  out.textContent = lines.join('\n');
};
const get = async (path, as = 'text') => {
  const res = await fetch(`../../${path}`);
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return as === 'json' ? res.json() : res.text();
};

try {
  const started = performance.now();
  const wasm = await WebAssembly.compileStreaming(fetch('../../dist/sim-core.wasm'));
  const fx = await get('tests/fixtures/maps/playground.json', 'json');
  state.layoutVersion = fx.layoutVersion;
  const quads = [];
  for (const [name, af, cfg] of TRICK_QUADS) quads.push(trickQuad(name, await get(af, 'json'), await get(cfg)));
  const { SLIDES, trick } = rampTrick({ SimCore, wasm, fx });
  for (const slide of Object.keys(SLIDES)) {
    for (const q of quads) {
      for (const dir of ['forward', 'backward']) {
        const r = await trick(q, slide, dir, { trace: true });
        const name = `${slide}, ${q.name} ${dir}`;
        state.results.push({ name, hash: r.hash || null, ticks: r.ticks ?? null, error: r.error || null, crashed: !!r.crashed });
        show(`${name.padEnd(34)} ${r.hash}  ${r.ticks} ticks${r.error ? `  ${r.error}` : ''}`);
      }
    }
  }
  state.ms = performance.now() - started;
  show(`done in ${state.ms.toFixed(0)} ms`);
} catch (err) {
  state.error = String((err && err.stack) || err);
  show(`ERROR ${state.error}`);
  throw err;
} finally {
  state.done = true;
}
