import test from 'node:test';
import assert from 'node:assert/strict';
import { supports,supportPath } from '../site/supports.mjs';

const pose={basis:[1,2,3],origin:[0,0,0],bounds:[12,16,12],overhang:192};
const profile={nozzle:.4,layer:.2};
function roof(z) {
  return new Float32Array([0,0,z,0,16,z,12,16,z,0,0,z,12,16,z,12,0,z]);
}

test('a flat ceiling leaves one empty layer and the ribs stop in the preview',()=>{
  const ribs=supports(roof(10),pose,profile);
  assert.equal(ribs.length,3);
  assert.ok(ribs.every(r=>r.h===9.8 && r.y===0 && Math.abs(r.d-16)<1e-8));
  assert.ok(supportPath(ribs,16,9.7));
  assert.equal(supportPath(ribs,16,9.9),'');
  assert.deepEqual(supports(roof(0),pose,profile),[]);
  assert.deepEqual(supports(roof(.2),pose,profile),[]);
});

test('a narrow wall beside the centre ray prevents a colliding rib',()=>{
  const wall=[2.4,0,0,2.4,16,0,2.4,16,11,2.4,0,0,2.4,16,11,2.4,0,11];
  const ribs=supports(new Float32Array([...roof(10),...wall]),pose,profile);
  assert.equal(ribs.length,2);
  assert.ok(ribs.every(r=>r.x>2.8));
  assert.equal(supports(roof(10),{...pose,bounds:[2000,2000,10]},profile),null);
});
