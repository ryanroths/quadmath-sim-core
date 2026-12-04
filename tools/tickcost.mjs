// What a candidate build adds to a tick on maps with no ramps: base against
// candidate, the same world in both, the Air65 at rest on the floor, in open
// air, and at rest on a box top (where the seams' tests run), the median of
// alternating rounds. The budget (owner, 2026-12-02): no more than 2 us a
// tick added on any existing map.
//
//   node tools/tickcost.mjs <base> <candidate> --maps <dir> [--maps <dir>...]
//        [--only a,b] [--rounds 8] [--budget 2] [--aa]
//
// <base>, <candidate>: as tools/bitident.mjs (a worktree or a release
// directory). --aa: the base against itself, for the noise. Run it on a quiet
// machine: other sessions' tests double a tick.
//
// This file is part of quadmath-sim-core, GPL-3.0-or-later. See LICENSE.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const opt = (name) => { const out = []; for (let i = 0; i < args.length; i++) if (args[i] === name) out.push(args[i + 1]); return out; };
const WITH_VALUE = new Set(['--maps', '--only', '--rounds', '--budget']);
const positional = [];
for (let i = 0; i < args.length; i++) {
  if (WITH_VALUE.has(args[i])) i++;
  else if (!args[i].startsWith('--')) positional.push(args[i]);
}
const [baseDir, candArg] = positional;
const AA = args.includes('--aa');
const candDir = AA ? baseDir : candArg;
if (!baseDir || !candDir) {
  console.error('usage: node tools/tickcost.mjs <base> <candidate> --maps <dir> [--only a,b] [--rounds 8] [--budget 2] [--aa]');
  process.exit(2);
}
const ONLY = opt('--only').flatMap((s) => s.split(','));
const ROUNDS = Number(opt('--rounds')[0] || 8);
const BUDGET = Number(opt('--budget')[0] || 2);

async function coreAt(dir) {
  dir = resolve(dir);
  const tree = existsSync(join(dir, 'src/js/sim-core.js'));
  const mod = await import(pathToFileURL(join(dir, tree ? 'src/js/sim-core.js' : 'sim-core.js')).href);
  return { dir, SimCore: mod.SimCore, module: await WebAssembly.compile(readFileSync(join(dir, tree ? 'dist/sim-core.wasm' : 'sim-core.wasm'))) };
}
const base = await coreAt(baseDir), cand = await coreAt(candDir);

const maps = opt('--maps').flatMap((dir) => readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => {
  const fx = JSON.parse(readFileSync(join(dir, f), 'utf8'));
  if (!Array.isArray(fx.boxes)) return null;
  const rev = /quadmath (\w+)/.exec(fx.source || '');
  const name = `${rev ? `quadmath-${rev[1]}` : basename(resolve(dir))}/${fx.map || f.replace(/\.json$/, '')}`;
  return { name, boxes: fx.boxes.map((b) => ({ min: b.um.slice(0, 3).map((v) => v / 1e6), max: b.um.slice(3, 6).map((v) => v / 1e6) })) };
}).filter(Boolean)).filter((m) => !ONLY.length || ONLY.some((o) => m.name.endsWith('/' + o)));

function clearSpot(boxes) {
  for (let r = 0; r < 200; r++) for (let i = -r; i <= r; i++) for (const [x, y] of [[i, -r], [i, r], [-r, i], [r, i]]) {
    const p = [x * 0.5, y * 0.5];
    if (!boxes.some((b) => p[0] + 0.6 > b.min[0] && p[0] - 0.6 < b.max[0] && p[1] + 0.6 > b.min[1] && p[1] - 0.6 < b.max[1] && b.min[2] < 2.5)) return p;
  }
  throw new Error('no clear spot');
}
function boxTop(boxes) {
  let best = null, area = 0;
  for (const b of boxes) {
    const a = (b.max[0] - b.min[0]) * (b.max[1] - b.min[1]);
    if (b.max[2] > 0.3 && b.max[2] < 3 && a > area && Math.min(b.max[0] - b.min[0], b.max[1] - b.min[1]) > 0.3) { area = a; best = b; }
  }
  return best;
}
const med = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];

let over = 0;
const air = (dir) => JSON.parse(readFileSync(join(dir, 'airframes/air65.json'), 'utf8'));
const diff = (dir) => readFileSync(join(dir, 'configs/air65-ryfly-2026-10-23.txt'), 'utf8');
console.log(`${AA ? 'A/A' : 'base vs candidate'}: ${base.dir} | ${cand.dir}; ${ROUNDS} rounds; budget ${BUDGET} us a tick`);
for (const m of maps) {
  const mk = async (core) => {
    const c = await core.SimCore.load(core.module, { trace: false });
    c.configure({ diff: diff(core.dir), plant: air(core.dir), world: { floorZ: 0, boxes: m.boxes } });
    return c;
  };
  const cores = { base: await mk(base), cand: await mk(cand) };
  const sp = clearSpot(m.boxes), top = boxTop(m.boxes);
  const res = { base: { floor: [], air: [], top: [] }, cand: { floor: [], air: [], top: [] } };
  const time = (c, n) => { const t = performance.now(); c.step(n); return (performance.now() - t) / n * 1000; };
  for (let r = 0; r < ROUNDS; r++) {
    for (const k of r % 2 ? ['cand', 'base'] : ['base', 'cand']) {
      const c = cores[k];
      c.teleport({ pos: [sp[0], sp[1], 0.012] });
      c.step(200);
      res[k].floor.push(time(c, 4000));
      c.teleport({ pos: [sp[0], sp[1], 60] });
      res[k].air.push(time(c, 2000));
      if (top) {
        c.teleport({ pos: [(top.min[0] + top.max[0]) / 2, (top.min[1] + top.max[1]) / 2, top.max[2] + 0.012] });
        c.step(200);
        res[k].top.push(time(c, 3000));
      }
    }
  }
  const cells = ['floor', 'air', 'top'].filter((s) => res.base[s].length).map((s) => {
    const b = med(res.base[s]), c = med(res.cand[s]), d = c - b;
    if (d > BUDGET) over++;
    return `${s === 'floor' ? 'at rest on the floor' : s === 'air' ? 'open air' : 'on a box top'} ${b.toFixed(2)} -> ${c.toFixed(2)} us (${d >= 0 ? '+' : ''}${d.toFixed(2)})`;
  });
  console.log(`${m.name.padEnd(28)} ${String(m.boxes.length).padStart(5)} boxes: ${cells.join('; ')}`);
}
console.log(over ? `${over} over the ${BUDGET} us budget` : `all within ${BUDGET} us a tick`);
process.exit(over ? 1 : 0);
