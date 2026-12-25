import test from 'node:test';
import assert from 'node:assert/strict';
import {shelves} from '../site/shelves.mjs';
import {supports} from '../site/supports.mjs';

const profile={layer:.2,nozzle:.4};
const pose={basis:[1,2,3],origin:[0,0,0],bounds:[.9,3.2,6],overhang:1};
function quad(low,high,z=5.09,flip=false) {
  const a=[0,low,z],b=[0,high,z],c=[.9,high,z],d=[.9,low,z];
  return (flip?[b,c,d,b,d,a]:[a,b,c,a,c,d]).flat();
}

test('a merged rib can project under two disconnected shelves with its center between them',()=>{
  for (const flip of [true,false]) {
    const faces=[quad(.1,1.5,5.09,flip),quad(1.7,3.1,5.09,flip)];
    const points=new Float32Array((flip?faces.reverse():faces).flat());
    const ribs=supports(points,pose,profile);
    assert.equal(ribs.length,1);
    assert.equal(ribs[0].d,3.2);
    const regions=shelves(points,pose,26,profile,ribs);
    assert.deepEqual(regions.map(s=>s.slots),[[0],[0]]);
    assert.ok(regions.every(s=>s.back<1.6 || s.y>1.6));
  }
});

test('a bounding box, edge touch, distant rib or same preview layer alone is insufficient',()=>{
  const tri=[0,0,5,0,2,5,2,0,5];
  const points=new Float32Array([...tri,...quad(2,3,5.05)]);
  const ribs=[[1.5,1.5,4.8],[1,1,4.8],[.1,.1,4],[.1,.1,4.8],[.1,2.2,4.8]]
    .map(([x,y,h])=>({x,y,h,w:.3,d:.3}));
  const regions=shelves(points,pose,26,profile,ribs);
  assert.deepEqual(regions.map(r=>r.slots),[[3],[4]]);
  assert.equal(shelves(points,pose,25,profile,ribs).length,0);
});
