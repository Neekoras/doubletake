import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSculpture, maskHeight } from './site/masks.mjs';
import { createModel, exportSTL } from './site/model.mjs';
import { readSettings } from './site/settings.mjs';

const settings = readSettings('');
const repeat = line => Array(maskHeight).fill(line);
function projection(model, axis) {
  const lines = Array.from({ length: maskHeight }, () => Array(model.edges[axis].length - 1).fill('.'));
  for (const cube of model.cubes) lines[maskHeight - 1 - cube[1]][cube[axis]] = '#';
  return lines.map(line => line.join(''));
}

test('both arbitrary silhouettes survive holes, unequal widths and gaps in both views', () => {
  const a = repeat('#.#'), b = repeat('##..#');
  a[6] = '...'; b[6] = '.....'; a[10] = '..#';
  for (const masks of [[a, b], [b, a]]) {
    const { model, conflicts } = buildSculpture(settings, masks);
    assert.deepEqual(conflicts, []);
    assert.deepEqual(projection(model, 0), masks[0]);
    assert.deepEqual(projection(model, 2), masks[1]);
    assert.equal(new Set(model.cubes.map(String)).size, 41 * 6 - 3);
  }
});

test('unmatched rows are reported on the missing side, not silently filled', () => {
  const a = repeat('#'), b = repeat('#');
  a[0] = '.'; b[41] = '.';
  const { conflicts, model } = buildSculpture(settings, [a,b]);
  assert.deepEqual(conflicts, [{ row: 0, empty: 0 }, { row: 41, empty: 1 }]);
  assert.equal(model.cubes.length, 40);
});

test('mixed H and mask in both orientations export upright nonempty binary STL', () => {
  const stamp = repeat('##.');
  for (const masks of [[null, stamp], [stamp, null]]) {
    const { model, conflicts } = buildSculpture({ ...settings, message2: 'H' }, masks);
    assert.deepEqual(conflicts, []);
    assert.deepEqual(projection(model, masks[0] ? 0 : 2), stamp);
    const text = projection(model, masks[0] ? 2 : 0);
    assert.deepEqual(text, Array.from({ length: 42 }, (_, i) => i >= 18 && i < 24 ? '#######' : '##...##'));
    const mesh = new DataView(exportSTL(model));
    assert.ok(mesh.byteLength > 84);
    assert.equal(mesh.byteLength, 84 + mesh.getUint32(80, true) * 50);
    let minZ = Infinity;
    for (let i = 84; i < mesh.byteLength; i += 50) for (const offset of [20,32,44]) {
      minZ = Math.min(minZ, mesh.getFloat32(i + offset, true));
    }
    assert.equal(minZ, 0);
  }
});

test('legacy model unchanged; malformed or excessive grids cannot allocate unbounded solids', () => {
  assert.deepEqual(buildSculpture(settings, [null,null]).model, createModel('H','W'));
  assert.throws(() => buildSculpture(settings, [['#'], null]), RangeError);
  const solid = repeat('#'.repeat(64));
  assert.ok(buildSculpture(settings, [solid,solid]).error);
});

test('preflight rejects fragmented surfaces before allocating cubes but keeps larger simple solids', () => {
  const checker = Array.from({ length: 42 }, (_, i) => (i % 2 ? '#.' : '.#').repeat(32));
  const result = buildSculpture(settings, [checker, checker]);
  assert.match(result.error, /fine edges/);
  assert.equal(result.model.cubes.length, 0);
  const block = repeat('#'.repeat(46));
  assert.equal(buildSculpture(settings, [block, block]).model.cubes.length, 88872);
});
