import test from 'node:test';
import assert from 'node:assert/strict';
import { estimatePrint, measurePrinterGeometry, normalizeProfiles } from '../site/printer.mjs';

// 20 × 10 mm on the bed, 4 mm tall. Internal mesh units are half mm,
// and the middle coordinate is vertical before export.
const box = {
  edges: [[0, 10], [0, 2], [0, 5]],
  positions: new Float32Array([
    0, 0, 0, 10, 0, 0, 10, 2, 0, 0, 2, 0,
    0, 0, 5, 10, 0, 5, 10, 2, 5, 0, 2, 5,
  ]),
  indices: new Uint32Array([
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7,
    0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2,
    0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5,
  ]),
};
const profile = normalizeProfiles().profiles.standard;

const near = (actual, expected, tolerance = 1e-5) => {
  assert.ok(Math.abs(actual - expected) < tolerance, `expected ${actual} ≈ ${expected}`);
};

test('Smooth measures a known solid and scales its filament, cost, and time', () => {
  const geometry = measurePrinterGeometry(box);
  assert.deepEqual(geometry.bounds, [20, 10, 4]);
  near(geometry.volume, 800);
  near(geometry.wallArea, 240);
  near(geometry.skinArea, 400);
  const solid = { ...profile, infill: 100 };
  const native = estimatePrint(geometry, 1, solid);
  near(native.grams, 0.992);
  near(native.cost, 0.0248);
  near(native.seconds, 250);
  const doubled = estimatePrint(geometry, 2, solid);
  assert.deepEqual(doubled.bounds, [40, 20, 8]);
  for (const property of ['grams', 'cost', 'seconds']) near(doubled[property], 8 * native[property]);
  // Two walls + three skin layers on each face + 15% of the rest.
  near(estimatePrint(geometry, 1, profile).grams, (432 + 368 * 0.15) * profile.density / 1000);
});

test('Pixel measures relieved occupied cells rather than bounding-box volume', () => {
  const geometry = measurePrinterGeometry({ edges: [[0, 1, 2], [0, 1], [0, 1, 2]], cubes: [[0, 0, 0], [1, 0, 1]] });
  near(geometry.volume, 2 * 1.84 ** 3);
  geometry.bounds.forEach((span, i) => near(span, [3.84, 3.84, 1.84][i]));
  const native = estimatePrint(geometry, 1, { ...profile, infill: 100 });
  const enlarged = estimatePrint(geometry, 1.5, { ...profile, infill: 100 });
  near(enlarged.grams, native.grams * 1.5 ** 3);
});

test('fit accounts for current orientation, an XY turn, and the height limit', () => {
  const geometry = measurePrinterGeometry(box);
  assert.equal(estimatePrint(geometry, 1, { ...profile, width: 42, depth: 32, height: 4 }).fit, 'fits');
  assert.equal(estimatePrint(geometry, 1, { ...profile, width: 32, depth: 42, height: 4 }).fit, 'rotate');
  assert.equal(estimatePrint(geometry, 2, { ...profile, width: 62, depth: 42, height: 7 }).fit, 'oversize');
});

test('empty geometry, invalid scale, and invalid profiles do not yield estimates', () => {
  assert.throws(() => measurePrinterGeometry({ ...box, indices: new Uint32Array() }), /No measurable solid/);
  assert.throws(() => measurePrinterGeometry({ ...box, indices: undefined, cubes: [] }), /No measurable solid/);
  assert.throws(() => measurePrinterGeometry({ ...box, indices: Uint32Array.of(0, 100, 99) }), /No measurable solid/);
  const geometry = measurePrinterGeometry(box);
  for (const factor of [0, -1, NaN, Infinity]) assert.throws(() => estimatePrint(geometry, factor, profile), /Invalid print scale/);
  assert.throws(() => estimatePrint(geometry, 1, { ...profile, infill: 101 }), /Invalid printer profile/);
});

test('stored profiles keep valid edits and recover malformed or missing fields independently', () => {
  const saved = normalizeProfiles({ active: 'compact', profiles: {
    compact: { nozzle: 0.25, material: 'PETG', price: 0, width: 'bad', depth: 200 },
    standard: { material: 'constructor', density: 1.4, infill: -1 },
  } });
  assert.equal(saved.active, 'compact');
  assert.deepEqual(saved.profiles.compact, { ...profile, nozzle: 0.25, material: 'PETG', density: 1.27, price: 0, width: 180, depth: 200, height: 180 });
  assert.deepEqual(saved.profiles.standard, { ...profile, density: 1.4 });
  assert.equal(normalizeProfiles({ active: '__proto__' }).active, 'standard');
});
