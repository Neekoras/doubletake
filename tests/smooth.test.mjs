import {test} from 'node:test';
import assert from 'node:assert/strict';
import Module from 'manifold-3d';
import {smoothSolid} from '../site/smooth.mjs';
import {exportSTL} from '../site/model.mjs';
import {buildSculpture} from '../site/masks.mjs';

const engine=await Module();
engine.setup();
const settings={message1:'YES',message2:'NO',font1:'grotesk',font2:'grotesk',spacing:0};

test('Smooth skips the Pixel grid but retains gap previews and complexity limits',()=>{
  const filled = Array(42).fill('#'.repeat(42));
  const valid = buildSculpture(settings,[filled,filled],[],true);
  assert.equal(valid.profilesReady,true);
  assert.equal(valid.model.cubes.length,0);
  const gap = filled.slice();
  gap[12] = '.'.repeat(42);
  const partial = buildSculpture(settings,[gap,filled],[],true);
  assert.ok(!partial.profilesReady);
  assert.deepEqual(partial.conflicts,[{row:12,empty:0}]);
  assert.equal(partial.model.cubes.length,41*42*42);
  const dense = Array(42).fill('#'.repeat(64));
  assert.match(buildSculpture(settings,[dense,dense],[],true).error,/Too much solid/);
});

function checkClosed(bytes) {
  const data=new DataView(bytes), edges=new Map();
  assert.equal(data.getUint32(80,true)*50+84,bytes.byteLength);
  for(let offset=96;offset<bytes.byteLength;offset+=50){
    const points=[0,1,2].map(j=>[0,1,2].map(k=>data.getFloat32(offset+12*j+4*k,true)));
    for(const [i,p] of points.entries()){
      assert.ok(p.every(Number.isFinite) && p[2]>=0);
      const a=p.join(),b=points[(i+1)%3].join();
      assert.notEqual(a,b);
      const key=a<b?`${a}:${b}`:`${b}:${a}`;
      const record=edges.get(key)??[0,0];
      record[0]++;record[1]+=a<b?1:-1;
      edges.set(key,record);
    }
  }
  assert.ok(edges.size>0);
  for(const [count,balance] of edges.values())assert.ok(count===2 && balance===0);
}

test('smooth profiles read left to right, preserve counters and meet the bed',()=>{
  const model=smoothSolid(engine,settings,[null,null]);
  assert.equal(model.floating,0);
  for(const [index,loops] of model.projections.entries()){
    const x=loops.flat().map(p=>p[0]);
    assert.ok(Math.abs(Math.min(...x))<.001);
    assert.ok(Math.abs(Math.max(...x)-model.edges[index*2][1])<.001);
  }
  checkClosed(exportSTL(model));
  const joined=smoothSolid(engine,{...settings,base:true},[null,null]);
  assert.equal(joined.parts,1);
  checkClosed(exportSTL(joined,2.5));
});

test('traced contours preserve a hole and make diagonal, closed STL faces',()=>{
  const mask=Array.from({length:42},(_,y)=>Array.from({length:42},(_,x)=>{
    const r=Math.hypot(x-20.5,y-20.5);
    return r<21 && r>11?'#':'.';
  }).join(''));
  const model=smoothSolid(engine,settings,[{mask},{mask}]);
  assert.ok(model.projections.every(loops=>loops.length>=2));
  assert.ok(model.projections[0].some(loop=>loop.some(([x,y],i)=>{
    const [a,b]=loop[(i+1)%loop.length];return Math.abs(x-a)>.03 && Math.abs(y-b)>.03;
  })));
  checkClosed(exportSTL(model));
});
