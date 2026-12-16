import assert from 'node:assert/strict';
import test from 'node:test';
import { front, intersect, side } from './site/sculpture.mjs';
import { glyphs } from './site/alphabet.mjs';
import { createModel, exportSTL, surface } from './site/model.mjs';
import { cleanMessage, readSettings, settingsURL } from './site/settings.mjs';

test('the intersection projects back to the exact H and W masks', () => {
  const cubes = intersect(front, side);
  for (const [axis, expected] of [[0, front], [2, side]]) {
    const rows = expected.map(row => Array(row.length).fill('.'));
    for (const cube of cubes) rows[rows.length - cube[1] - 1][cube[axis]] = '#';
    assert.deepEqual(rows.map(row => row.join('')), expected);
  }
});

test('only cells present in both silhouettes survive', () => {
  assert.deepEqual(intersect(['#.#'], ['.##']), [
    [0, 0, 1], [0, 0, 2], [2, 0, 1], [2, 0, 2],
  ]);
  assert.deepEqual(intersect(['###'], ['...']), []);
});

function expectedMask(message) {
  return front.map((_, row) => [...message].map(letter => letter === ' ' ? '.' : glyphs[letter][row]).join('.'));
}

function assertProjection(model, message, axis) {
  const expected = expectedMask(message);
  const actual = expected.map(row => Array(row.length).fill('.'));
  for (const cell of model.cubes) actual[6 - cell[1]][cell[axis]] = '#';
  assert.deepEqual(actual.map(row => row.join('')), expected, `axis ${axis}: ${message}`);
}

test('every one of the 676 letter pairs has both exact silhouettes', () => {
  assert.equal(Object.keys(glyphs).length, 26);
  for (const a of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    for (const b of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
      const model = createModel(a, b);
      assertProjection(model, a, 0);
      assertProjection(model, b, 2);
    }
  }
});

test('words preserve spaces and both silhouettes at different message lengths', () => {
  for (const [a, b] of [
    ['HELLO', 'WORLD'], ['JOHN', 'SMITH'], ['GOOD MORNING', 'GOOD NIGHT'],
    ['I', 'Z'.repeat(64)], ['A  B C', 'X'], ['WXYZ', 'B  I'], ['M'.repeat(64), 'Q'.repeat(64)],
  ]) {
    for (const [left, right] of [[a, b], [b, a]]) {
      const model = createModel(left, right, 12.34);
      assertProjection(model, left, 0);
      assertProjection(model, right, 2);
      assert.equal(new Set(model.cubes.map(cube => cube.join(','))).size, model.cubes.length);
    }
  }
});

test('spacing changes physical gaps without changing glyphs or adding solid material', () => {
  const close = createModel('A B', 'HI');
  const wide = createModel('A B', 'HI', 20);
  assert.deepEqual(wide.cubes, close.cubes);
  assert.equal(wide.edges[0].at(-1) - close.edges[0].at(-1), 20);
  assert.equal(wide.edges[2].at(-1) - close.edges[2].at(-1), 10);
  assert.deepEqual([...surface(createModel('', 'H'))], []);
  assert.deepEqual([...surface(createModel('H', '   '))], []);
});

test('settings round-trip through URLs, including blanks and false flags', () => {
  assert.equal(cleanMessage('hello 123! wörld'), 'HELLO  WRLD');
  assert.equal(cleanMessage('a'.repeat(100)).length, 64);
  const settings = readSettings('?message1=good+day&message2=&color=%2333AA22&spacing=3.125&isCycling=true');
  assert.deepEqual(settings, { message1: 'GOOD DAY', message2: '', color: '#33aa22', spacing: 3.13, isCycling: true });
  const url = settingsURL('https://example.org/studio?keep=1#preview', settings);
  assert.deepEqual(readSettings(url.search), settings);
  assert.equal(url.searchParams.get('keep'), '1');
  assert.equal(url.hash, '#preview');
  assert.deepEqual(readSettings('?color=red&spacing=Infinity&isCycling=false'), readSettings(''));
  assert.equal(readSettings('?spacing=100').spacing, 20);
  assert.equal(readSettings('?spacing=-1').spacing, 0);
  assert.equal(settingsURL(url, readSettings('')).search, '?keep=1');
});

test('STL is upright, closed, and consistently wound even at narrow contacts', () => {
  for (const [a, b] of [['H', 'W'], ['X', 'V'], ['GOOD MORNING', 'GOOD NIGHT'], ['I', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ']]) {
    const view = new DataView(exportSTL(createModel(a, b, 0.17)));
    const triangles = view.getUint32(80, true);
    assert.ok(triangles > 0);
    assert.equal(view.byteLength, 84 + 50 * triangles);
    const edges = new Map();
    let bottom = Infinity;
    let top = -Infinity;
    for (let offset = 84; offset < view.byteLength; offset += 50) {
      const vectorAt = byte => [0, 4, 8].map(index => view.getFloat32(byte + index, true));
      const normal = vectorAt(offset);
      const points = [12, 24, 36].map(index => vectorAt(offset + index));
      const u = points[1].map((value, axis) => value - points[0][axis]);
      const v = points[2].map((value, axis) => value - points[0][axis]);
      const cross = u.map((_, axis) => u[(axis + 1) % 3] * v[(axis + 2) % 3] - u[(axis + 2) % 3] * v[(axis + 1) % 3]);
      assert.ok(cross.reduce((sum, value, axis) => sum + value * normal[axis], 0) > 0);
      for (const [index, point] of points.entries()) {
        bottom = Math.min(bottom, point[2]);
        top = Math.max(top, point[2]);
        const from = point.join(',');
        const to = points[(index + 1) % 3].join(',');
        const key = from < to ? `${from}/${to}` : `${to}/${from}`;
        const edge = edges.get(key) ?? { count: 0, direction: 0 };
        edge.count++;
        edge.direction += from < to ? 1 : -1;
        edges.set(key, edge);
      }
    }
    assert.equal(bottom, 0);
    assert.ok(Math.abs(top - 13.84) < 0.001);
    for (const { count, direction } of edges.values()) {
      assert.equal(count, 2);
      assert.equal(direction, 0);
    }
  }
});
