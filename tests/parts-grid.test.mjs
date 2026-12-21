import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectPrint, preparePrint } from '../site/print-check.mjs';

test('an unrepresentable key falls back for the whole grid without losing earlier cells', () => {
  for (const x of [-3, .25, 8]) {
    const cubes = [[0,0,0], [x,0,0]];
    const analysis = inspectPrint({cubes,edges:[[0,1],[0,1],[0,1]]});
    assert.equal(analysis.parts,2);
    assert.equal(analysis.components[0].cells[0],cubes[0]);
    assert.equal(analysis.components[1].cells[0],cubes[1]);
  }
});

test('dense and sparse print traversal retain component order, references and preparation choices', () => {
  const axis = n => Array.from({length:n+1}, (_, i) => i);
  const grid = Array.from({length:12}, (_, i) => [i%3, Math.floor(i/3)%2, Math.floor(i/6)]);
  for (let bits = 1; bits < 4096; bits++) {
    const cubes = grid.filter((_, i) => bits & (1 << i));
    if (bits % 2) cubes.reverse();
    const dense = {cubes, edges:[axis(3),axis(2),axis(2)]};
    const sparse = {cubes, edges:[...dense.edges.slice(0,2),axis(24)]};
    const a = inspectPrint(dense), b = inspectPrint(sparse);
    assert.deepEqual(a,b);
    for (const part of a.components) for (const cell of part.cells) assert.ok(cubes.includes(cell));
    if (a.floatingParts && bits % 13 === 0) {
      const settings = {repair:true,bridge:true,base:true};
      const left = preparePrint(dense,a,settings), right = preparePrint(sparse,b,settings);
      assert.deepEqual(left.model.cubes,right.model.cubes);
      assert.deepEqual(left.highlighted,right.highlighted);
    }
  }
});
