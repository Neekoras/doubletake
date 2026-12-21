import assert from 'node:assert/strict';
import test from 'node:test';
import { exportSTL } from './site/model.mjs';
import { inspectPrint, measurePrint, preparePrint } from './site/print-check.mjs';

function bottomArea(model, factor) {
  const stl = new DataView(exportSTL(model, factor));
  let area = 0;
  for (let p = 84; p < stl.byteLength; p += 50) {
    const read = offset => stl.getFloat32(p + offset, true);
    if (read(20) || read(32) || read(44)) continue;
    area += Math.abs((read(24) - read(12)) * (read(40) - read(16)) -
      (read(36) - read(12)) * (read(28) - read(16))) / 2;
  }
  return area;
}

test('uniform scale respects relief, nonuniform edges, margins and the gap under floating parts', () => {
  const edges = [[0,.2,.6,1.2],[0,1,2],[0,.25,.7,1]];
  for (const cubes of [[[1,1,1]], [[0,0,0],[2,0,2]], [[1,0,1],[2,0,1],[1,1,1]]]) {
    const source = { cubes, edges };
    const {model} = preparePrint(source, inspectPrint(source), {base:true});
    const {bounds,contact} = measurePrint(model);
    for (const factor of [.5,1,1.25,2.5,5]) {
      const data = new DataView(exportSTL(model, factor));
      const low = [Infinity,Infinity,Infinity], high = [-Infinity,-Infinity,-Infinity];
      for (let face=84;face<data.byteLength;face+=50) for (let vertex=0;vertex<3;vertex++) {
        for (let axis=0;axis<3;axis++) {
          const v=data.getFloat32(face+12+vertex*12+axis*4,true);
          low[axis]=Math.min(low[axis],v);high[axis]=Math.max(high[axis],v);
        }
      }
      bounds.forEach((length,i)=>assert.ok(Math.abs(high[i]-low[i]-length*factor)<1e-5));
      assert.equal(low[2], contact ? 0 : 2*factor);
      assert.ok(Math.abs(bottomArea(model,factor)-contact*factor**2)<1e-4);
    }
  }
});

test('bed contact agrees with the STL for every 3×3 footprint, before and after joining', () => {
  const edges = [[0,.2,.6,1.2],[0,1,2],[0,.25,.7,1]];
  for (let bits = 1; bits < 512; bits++) {
    const cubes = [[0,1,0]];
    for (let i = 0; i < 9; i++) if (bits & (1 << i)) cubes.push([i%3,0,Math.floor(i/3)]);
    const original = { edges, cubes };
    for (const model of [original, preparePrint(original, inspectPrint(original), {base:true}).model]) {
      assert.ok(Math.abs(measurePrint(model).contact - bottomArea(model)) < 1e-5, `footprint ${bits}`);
    }
  }
});

test('XY runs merge adjacent cells at physical pitch and never merge separate heights', () => {
  const edges = [[0,.1,.28],[0,1,2],[0,1]];
  const cubes = [[0,1,0],[1,1,0]];
  const m = measurePrint({edges,cubes});
  assert.equal(m.contact, 0);
  assert.ok(Math.abs(m.narrowest - .4) < 1e-9);
  cubes[1][1] = 0;
  assert.ok(Math.abs(measurePrint({edges,cubes}).narrowest - .04) < 1e-9);
});
