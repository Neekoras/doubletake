import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildSculpture} from './site/masks.mjs';
import {inspectPrint, measurePrint, preparePrint} from './site/print-check.mjs';

test('a hanging tip on a single grounded body differs from a connected overhang',()=>{
  for (const [row, expected] of [['#.#',1],['###',0]]) {
    const mask=[...Array(39).fill('#..'),'###',row,'#..'];
    const {model,conflicts}=buildSculpture({message2:'I',font1:'classic',font2:'classic',spacing:0},[mask,null]);
    assert.deepEqual(conflicts,[]);
    const check=inspectPrint(model);
    assert.equal(check.parts,1);assert.equal(check.floatingParts,0);
    const prepared=preparePrint(model,check,{base:true,bridge:true,repair:true});
    assert.equal(measurePrint(prepared.model).starts,expected);
  }
});

test('diagonal contact does not support a patch; one supported cell can anchor multiple arms',()=>{
  const edges=[[0,1,2,3],[0,1,2,3],[0,1,2,3]];
  const cubes=[[1,0,1],[1,1,1],[0,1,0],[2,1,2],[2,2,2]];
  assert.equal(measurePrint({cubes,edges}).starts,2);
  cubes.push([0,1,1],[2,1,1]);
  assert.equal(measurePrint({cubes,edges}).starts,0);
});
