import test from 'node:test';
import assert from 'node:assert/strict';
import {comparePoses} from '../site/orient.mjs';

const profile={width:220,depth:220,height:250,nozzle:.4,layer:1};
const down=(z,w=1)=>[0,0,z,0,2,z,w,0,z];
const up=z=>[0,0,z,1,0,z,0,2,z];

test('inspection uses signed bed distance and skips contact, slopes and unsampled heights',()=>{
  const points=new Float32Array([...down(-1),...down(.5),...up(2),...up(3.25),
    ...down(3.2),0,0,2,0,2,2,1,0,2.1]);
  const [upright,top]=comparePoses(points,profile).options;
  // First upright shelf is exactly on sample 2; last is above the clipped last midpoint.
  assert.deepEqual(upright.undersides,[3]);
  assert.deepEqual(top.undersides,[2]);
});

test('flat faces sharing a preview layer count together before selecting the five largest areas',()=>{
  const points=new Float32Array([...down(0),...down(1),...down(2),...down(3),...down(4),
    ...down(5,.8),...down(6,.5),...down(6.1,.5),...up(8)]);
  assert.deepEqual(comparePoses(points,profile).options[0].undersides,[2,3,4,5,7]);
});
