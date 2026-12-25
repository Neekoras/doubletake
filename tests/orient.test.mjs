import test from 'node:test';
import assert from 'node:assert/strict';
import { comparePoses, orientPoint } from '../site/orient.mjs';
import { normalizeProfiles } from '../site/printer.mjs';

test('all six transforms preserve handedness and ground the mesh, including bed turns',()=>{
  const points=new Float32Array([-30,-5,0,30,15,0,30,-5,40]);
  const profile={...normalizeProfiles().profiles.standard,width:62,depth:82,height:50};
  const {options,best}=comparePoses(points,profile);
  assert.equal(options[0].fit,'rotate');
  assert.equal(options[2].fit,'oversize');
  assert.notEqual(options[best].fit,'oversize');
  assert.equal(new Set(options.map(p=>p.basis[2])).size,6);
  for (const pose of options) {
    const [a,b,c]=pose.basis.map(n=>[1,2,3].map(i=>Math.abs(n)===i?Math.sign(n):0));
    assert.equal(a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]),1);
    const vertices=[0,3,6].map(i=>orientPoint(points.subarray(i,i+3),pose));
    for (let i=0;i<3;i++) {
      assert.equal(Math.min(...vertices.map(p=>p[i])),0);
      assert.equal(Math.max(...vertices.map(p=>p[i])),pose.bounds[i]);
    }
  }
});
