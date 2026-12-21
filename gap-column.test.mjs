import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gapColumn } from './site/gap-column.mjs';
import { buildSculpture } from './site/masks.mjs';
import { inspectPrint, measurePrint } from './site/print-check.mjs';

test('suggested cells keep an off-center strip connected on either view', () => {
  for (const empty of [0, 1]) {
    const masks = [Array(42).fill('###'), Array(42).fill('###')];
    const mask = masks[empty] = Array(42).fill('.#......');
    mask[18] = mask[19] = '........';
    const { conflicts } = buildSculpture({}, masks);
    for (const [step, {row}] of conflicts.entries()) {
      const x = gapColumn(masks.map(mask => ({mask})), conflicts, step);
      mask[row] = '.'.repeat(x) + '#' + '.'.repeat(7 - x);
    }
    const { model } = buildSculpture({}, masks);
    assert.equal(inspectPrint(model).parts, 1);
    assert.equal(measurePrint(model).starts, 0);
  }
});

test('suggestions prioritize both ends, then support, without crossing a blank separator', () => {
  const gap = [{ row: 1, empty: 0 }, { row: 2, empty: 0 }];
  const mask = ['.#.#.', '.....', '.....', '.##..'];
  const choose = (lines, gaps) => gapColumn([{mask:lines}, {mask:lines.map(() => '#')}], gaps, 0);
  assert.equal(choose(mask, gap), 1);
  mask[0] = '....#';
  assert.equal(choose(mask, gap), 2);
  assert.equal(choose(mask, gap.slice(0, 1)), 4);
  assert.equal(choose(['.'], [{row:0,empty:0}]), 0);
  assert.equal(choose(['....'], [{row:0,empty:0}]), 2);
});

test('do not suggest a lower neighbor that cannot touch in the opposite view', () => {
  const front = [...Array(38).fill('.....'), '..#..','.....','.#...','.#...'];
  const side = [...Array(38).fill('.....'), '##...','##...','..#..','..#..'];
  const { conflicts } = buildSculpture({}, [front,side]);
  assert.equal(gapColumn([{mask:front},{mask:side}], conflicts, 0), 2);
  front[39] = '..#..';
  const { model } = buildSculpture({}, [front,side]);
  assert.equal(inspectPrint(model).floatingParts, 1);
  assert.equal(measurePrint(model).starts, 1);
  front[38] = '.#...'; front[39] = '.....'; front[40] = '..#..';
  assert.equal(gapColumn([{mask:front},{mask:side}], conflicts, 0), 1);
});

test('do not detach a center branch to reach a wider cluster', () => {
  const front = [...Array(38).fill('.....'), '#....','#.#..','.....','#....'];
  const side = [...Array(38).fill('.....'), '#####','#.#.#','#####','#....'];
  const { conflicts } = buildSculpture({}, [front,side]);
  const x = gapColumn([{mask:front},{mask:side}], conflicts, 0);
  assert.equal(x, 2);
  front[40] = '..#..';
  assert.equal(inspectPrint(buildSculpture({}, [front,side]).model).parts, 3);
});
