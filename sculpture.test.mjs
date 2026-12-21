import assert from 'node:assert/strict';
import test from 'node:test';
import { front, intersect, side } from './site/sculpture.mjs';
import { fontGrid, fonts, glyphs } from './site/alphabet.mjs';
import { createModel, exportSTL, previewSurface, surface } from './site/model.mjs';
import { inspectPrint, preparePrint } from './site/print-check.mjs';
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

function expectedMask(message, height, font) {
  const grid = fontGrid(font);
  return Array.from({ length: height }, (_, row) => [...message]
    .map(letter => letter === ' ' ? '.' : grid.masks[letter][Math.floor(row * grid.height / height)]).join('.'));
}

function assertProjection(model, message, axis, font = 'classic') {
  const height = model.edges?.[1].length - 1 || 7;
  const expected = expectedMask(message, height, font);
  const actual = expected.map(row => Array(row.length).fill('.'));
  for (const cell of model.cubes) actual[height - 1 - cell[1]][cell[axis]] = '#';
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
  assert.deepEqual(settings, { message1: 'GOOD DAY', message2: '', color: '#33aa22', spacing: 3.13,
    smooth: false, isCycling: true, repair: false, base: false, bridge: false, printScale: 100, font1: 'classic', font2: 'classic' });
  assert.equal(readSettings(settingsURL('https://example.org/', {...settings,smooth:true}).search).smooth,true);
  const url = settingsURL('https://example.org/studio?keep=1#preview', settings);
  assert.deepEqual(readSettings(url.search), settings);
  assert.equal(url.searchParams.get('keep'), '1');
  assert.equal(url.hash, '#preview');
  assert.deepEqual(readSettings('?color=red&spacing=Infinity&isCycling=false'), readSettings(''));
  assert.equal(readSettings('?spacing=100').spacing, 20);
  assert.equal(readSettings('?spacing=-1').spacing, 0);
  assert.equal(settingsURL(url, readSettings('')).search, '?keep=1&font1=classic&font2=classic');
  assert.equal(readSettings('?font1=__proto__').font1, 'classic');
  for (const invalid of ['', '0', '-50', 'NaN', '750', '250px', 'Infinity']) {
    assert.equal(readSettings(`?printScale=${invalid}`).printScale, 100);
  }
  const withPrintOptions = { ...settings, repair: true, base: true, bridge: true, printScale: 250, font1: 'grotesk', font2: 'editorial' };
  assert.deepEqual(readSettings(settingsURL(url, withPrintOptions).search), withPrintOptions);
});

test('each font projects independently at the shared cap height', () => {
  for (const font1 of Object.keys(fonts)) {
    for (const font2 of Object.keys(fonts)) {
      const front = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
      const side = 'Q W';
      const model = createModel(front, side, 1.25, { font1, font2 });
      assert.equal(model.edges[1].at(-1), 7);
      assertProjection(model, front, 0, font1);
      assertProjection(model, side, 2, font2);
    }
  }
});

test('bridges ground floating parts without changing either silhouette', () => {
  const fonts = { font1: 'grotesk', font2: 'grotesk' };
  const source = createModel('DOUBLE', 'TAKE', 0, fonts);
  const analysis = inspectPrint(source);
  assert.equal(analysis.floatingParts, 4);
  const result = preparePrint(source, analysis, { bridge: true });
  assert.ok(result.bridges > 0);
  assert.equal(result.floating, 0);
  assert.equal(inspectPrint(result.model).floatingParts, 0);
  assertProjection(result.model, 'DOUBLE', 0, fonts.font1);
  assertProjection(result.model, 'TAKE', 2, fonts.font2);

  const locked = createModel('M', 'W');
  const unbridgeable = preparePrint(locked, inspectPrint(locked), { bridge: true });
  assert.equal(unbridgeable.bridges, 0);
  assert.equal(unbridgeable.floating, 1);
  assert.deepEqual(unbridgeable.model, locked);
});

test('merged preview quads cover the same oriented faces and highlighted cells', () => {
  const model = createModel('I', 'WORLD', 0.17, { font1: 'classic', font2: 'editorial' });
  const highlights = inspectPrint(model).floatingCells;
  const unitFaces = [...surface(model, highlights)];
  const mergedFaces = [...previewSurface(model, highlights)];
  function tiles(faces) {
    const keys = [];
    for (const face of faces) {
      const axis = face.normal.findIndex(Boolean);
      const across = (axis + 1) % 3;
      const up = (axis + 2) % 3;
      const indices = index => face.corners.map(point => model.edges[index].indexOf(point[index]));
      const u = indices(across);
      const v = indices(up);
      for (let row = Math.min(...v); row < Math.max(...v); row++) {
        for (let column = Math.min(...u); column < Math.max(...u); column++) {
          keys.push([face.normal.join(','), indices(axis)[0], column, row, Boolean(face.highlighted)].join('/'));
        }
      }
    }
    return keys.sort();
  }
  assert.ok(mergedFaces.length < unitFaces.length / 2);
  assert.deepEqual(tiles(mergedFaces), tiles(unitFaces));
});

test('repair removes redundant floating parts without losing either silhouette', () => {
  for (const front of Object.keys(glyphs)) {
    for (const side of Object.keys(glyphs)) {
      const source = createModel(front, side);
      const result = preparePrint(source, inspectPrint(source), { repair: true });
      assertProjection(result.model, front, 0);
      assertProjection(result.model, side, 2);
      if (['G/M', 'M/G', 'M/W', 'W/M'].includes(`${front}/${side}`)) {
        assert.equal(result.removed, 1);
        assert.equal(result.floating, 0);
      }
    }
  }
});

test('repair keeps a floating part if removing it would lose any target pixel', () => {
  // Each of the two islands can be removed alone, but they share the last ray in one view.
  const source = { cubes: [[0, 0, 1], [0, 1, 1], [2, 0, 3], [2, 1, 3], [0, 1, 5], [2, 1, 5]],
    edges: [[0, 1, 2, 3], [0, 1, 2], [0, 1, 2, 3, 4, 5, 6]] };
  const result = preparePrint(source, inspectPrint(source), { repair: true, base: true });
  assert.equal(result.removed, 1);
  assert.equal(result.floating, 1);
  assert.equal(result.parts, 2);
  assert.equal(inspectPrint(result.model).parts, 2);
  assert.equal(result.model.cubes.filter(([,,z]) => z === 5).length, 1);
});

test('the base joins all grounded parts below the original silhouettes', () => {
  const source = createModel('HELLO', 'WORLD', 12.34);
  const analysis = inspectPrint(source);
  assert.equal(analysis.groundedParts, 5);
  const result = preparePrint(source, analysis, { base: true });
  assert.equal(result.parts, 1);
  assert.equal(inspectPrint(result.model).groundedParts, 1);
  assert.equal(inspectPrint(result.model).floatingParts, 0);
  const letters = { cubes: result.model.cubes.filter(([,y]) => y > 0).map(([x,y,z]) => [x,y - 1,z]) };
  assertProjection(letters, 'HELLO', 0);
  assertProjection(letters, 'WORLD', 2);
  assert.equal(preparePrint(createModel('', ''), inspectPrint(createModel('', '')), { base: true, repair: true }).parts, 0);
});

test('STL is upright, closed, and consistently wound even at narrow contacts', () => {
  for (const [a, b, options] of [['H', 'W'], ['X', 'V'], ['GOOD MORNING', 'GOOD NIGHT'], ['I', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'],
    ['M', 'W', { repair: true }], ['HELLO', 'WORLD', { base: true }],
    ['ABC', 'A', { font1: 'editorial', font2: 'grotesk', bridge: true, base: true }]]) {
    const source = createModel(a, b, 0.17, options);
    const model = options ? preparePrint(source, inspectPrint(source), options).model : source;
    const view = new DataView(exportSTL(model));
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
    assert.ok(Math.abs(top - (options?.base ? 15.84 : 13.84)) < 0.001);
    for (const { count, direction } of edges.values()) {
      assert.equal(count, 2);
      assert.equal(direction, 0);
    }
  }
});
