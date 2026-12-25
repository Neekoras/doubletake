import test from 'node:test';
import assert from 'node:assert/strict';
import {planeRows} from '../site/plane-rows.mjs';

test('a skipped layer is not a zero-hit path or an intermediate interface plane',()=>{
  const rows=[{z:66.296,count:8},{z:66,count:0},{z:65.8,count:71}];
  assert.deepEqual(planeRows(332,.2,rows),[rows[0],{z:66.2,missing:true},rows[1],rows[2]]);
});

test('use the selected step and tolerate slicer rounding without adding planes at or below the bed',()=>{
  const row={z:.55999,count:0};
  assert.deepEqual(planeRows(3,.28,[row]),[row,{z:.28,missing:true}]);
  assert.deepEqual(planeRows(1,.2,[]),[]);
});
