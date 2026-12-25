import test from 'node:test';
import assert from 'node:assert/strict';
import {planes,sameStroke,mesh} from '../scripts/compare-planes.mjs';
import {exportSTL} from '../site/model.mjs';
import {threeMF} from '../site/three-mf.mjs';
import {triangles} from '../site/orient.mjs';

test('the report reads the oriented mesh in exported coordinates',()=>{
  const stl=exportSTL({edges:[[0,1],[0,2],[0,3]],cubes:[[0,0,0]]});
  const orient=([x,y,z])=>[y,z,x];
  const source=triangles(stl),expected=[];
  for(let i=0;i<source.length;i+=3) expected.push(...orient(source.subarray(i,i+3)));
  assert.deepEqual([...mesh(new Uint8Array(threeMF(stl,orient)))],expected);
});

test('missing prior planes stay visible alongside support-only heights',()=>{
  assert.deepEqual(planes(332,[{rows:[{z:66},{z:65.8}]}]),[66.2,66,65.8]);
  assert.deepEqual(planes(111,[{rows:[{z:22.096},{z:22}]},{rows:[{z:22}]}]),[22.096,22,21.8,21.6]);
});

test('equal length alone cannot identify the same sliced stroke',()=>{
  const move={a:1,b:4,x:11,y:4,z:22.2,type:'Bridge infill'};
  assert.ok(sameStroke(move,{...move,a:11,x:1}));
  assert.ok(!sameStroke(move,{...move,b:5,y:5}));
  assert.ok(!sameStroke(move,{...move,z:22.4}));
  assert.ok(!sameStroke(move,{...move,type:'Overhang perimeter'}));
});
