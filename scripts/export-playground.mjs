// Exports the Playground's colliders (QuadMath's new outdoor whoop map, the
// first with ramps) as the shared fixture both repos pin: every box and
// ramp of layout.json's core list in its layout form (metres; x east, y up,
// z south) and as sim-core's world takes it (module-frame metres and
// micrometres). quadmath's rampToModule test asserts its output equals the
// fixture's micrometres, so the page and the core read a ramp the same way.
//
//   node scripts/export-playground.mjs <layout.json>
//
// Module frame from the layout (sim-core-adapter.js boxToModule, in metres):
// module x = -z, module y = -x, module z = y. A ramp's slope axis maps x -> 1
// and z -> 0, and as the axis flips sign its ends swap: the top at the
// module footprint's min end (topAtMin) is layout's top1 (at a1), the top at
// its max end (topAtMax) is layout's top0 (at a0). The thickness is
// layout's thick, vertical (tperp / cos of the slope). A ramp's friction is
// the page's to set (omitted here: the airframe's floorFriction). Ids are
// the core list's indices, unique across boxes and ramps.
//
// The owner's rule (2026-12-01): the layout file is the single source; any
// session building from it regenerates before testing and names the layout
// version it used. layout.json's layout_version (12 hex of a sha256 over its
// geometry only, so colour-only edits leave it) is recorded as layoutVersion,
// beside the file's sha256 (which moves on palette edits too).
//
// This file is part of quadmath-sim-core, GPL-3.0-or-later. See LICENSE.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const src = process.argv[2];
if (!src) {
  console.error('usage: node scripts/export-playground.mjs <layout.json>');
  process.exit(2);
}
const text = readFileSync(src, 'utf8');
const layout = JSON.parse(text);
const um = (m) => {
  const v = Math.round(m * 1e6);
  return v === 0 ? 0 : v;
};
const neg = (v) => (v === 0 ? 0 : -v);
const boxes = [];
const ramps = [];
layout.core.forEach((c, id) => {
  const part = `${c.f}/${c.part}`;
  if (c.kind === 'box') {
    const min = [neg(c.max[2]), neg(c.max[0]), c.min[1]];
    const max = [neg(c.min[2]), neg(c.min[0]), c.max[1]];
    boxes.push({ id, part, layout: { min: c.min, max: c.max }, um: [...min, ...max].map(um) });
  } else if (c.kind === 'ramp') {
    const across = c.axis === 'x' ? 2 : 0;          // the layout axis across the slope
    const along = c.axis === 'x' ? [neg(c.a1), neg(c.a0)] : [neg(c.a1), neg(c.a0)];
    const cross = [neg(c.max[across]), neg(c.min[across])];
    // Module axis 1 (y) for a slope along layout x, 0 (x) along layout z;
    // the other module axis is the cross range.
    const axis = c.axis === 'x' ? 1 : 0;
    const min = axis === 1 ? [cross[0], along[0]] : [along[0], cross[0]];
    const max = axis === 1 ? [cross[1], along[1]] : [along[1], cross[1]];
    const module = { min, max, axis, topAtMin: c.top1, topAtMax: c.top0, thick: c.thick };
    ramps.push({
      id, part,
      layout: { axis: c.axis, a0: c.a0, a1: c.a1, top0: c.top0, top1: c.top1, thick: c.thick, tperp: c.tperp, deg: c.deg, min: c.min, max: c.max },
      module,
      um: [...min, ...max, c.top1, c.top0, c.thick].map(um),
    });
  }
});
if (!/^[0-9a-f]{12}$/.test(layout.layout_version || '')) {
  console.error('layout.json has no layout_version (12 hex)');
  process.exit(1);
}
const out = {
  map: 'playground',
  layoutVersion: layout.layout_version,
  source: `QuadMath Playground layout.json (sha256 ${createHash('sha256').update(text).digest('hex')}), its core list`,
  count: boxes.length,
  boxes,
  rampCount: ramps.length,
  ramps,
};
const file = new URL('../tests/fixtures/maps/playground.json', import.meta.url);
writeFileSync(file, `${JSON.stringify(out)}\n`);
console.log(`playground: layout ${layout.layout_version}, ${boxes.length} boxes, ${ramps.length} ramps`);
