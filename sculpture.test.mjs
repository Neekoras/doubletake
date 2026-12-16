import assert from 'node:assert/strict';
import test from 'node:test';
import { front, intersect, side } from './site/sculpture.mjs';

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
