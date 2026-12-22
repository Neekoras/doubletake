import {test} from 'node:test';
import assert from 'node:assert/strict';
import Module from 'manifold-3d';
import {smoothSolid} from '../site/smooth.mjs';
import {exportSTL} from '../site/model.mjs';
import {buildSculpture} from '../site/masks.mjs';
import {printScales} from '../site/settings.mjs';
import {examples} from '../site/examples.mjs';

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
    const [a,b,c]=points;
    const [x,y,z]=b.map((n,i)=>n-a[i]),[u,v,w]=c.map((n,i)=>n-a[i]);
    assert.ok(Math.hypot(y*w-z*v,z*u-x*w,x*v-y*u)>0,'zero-area binary STL facet');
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

for (const pair of ['LAMPS/FIR','KITES/LIGHT']) test(`${pair} posts can be added independently in either order`,()=>{
  const {art}=examples[pair];
  const pixel=buildSculpture(settings,art.map(a=>a.mask),art.map(a=>a.aspect));
  assert.ok(!pixel.error && pixel.model.cubes.length && !pixel.conflicts.length);
  const build=posts=>smoothSolid(engine,{...settings,base:false,posts},art);
  const original=build();
  assert.equal(original.floating,2);
  const [left,right]=original.islands;
  const a=build(left.id),b=build(right.id);
  for (const single of [a,b]) {
    assert.equal(single.floating,1);
    assert.deepEqual(exportSTL(build(single.recipe)),exportSTL(single));
  }
  const both=build(`${a.recipe}.${right.id}`);
  assert.equal(both.parts,1);
  assert.equal(both.floating,0);
  assert.deepEqual(exportSTL(build(`${b.recipe}.${left.id}`)),exportSTL(both));
  for(const scale of printScales) checkClosed(exportSTL(both,scale/100));
});

test('selective posts join only one shell, and reject a stacked collision',()=>{
  const build = posts=>smoothSolid(engine,{...settings,message1:'ECHO ECHO',message2:'QUIT QUIT',
    font1:'editorial',font2:'editorial',base:true,posts},[null,null]);
  const before = build();
  assert.equal(before.floating,2);
  for (const island of before.islands) {
    const after = build(island.id);
    assert.deepEqual([after.parts,after.floating],[2,1]);
    assert.deepEqual(after.islands.filter(p=>p.attached).map(p=>p.id),[island.id]);
    assert.deepEqual(after.edges,before.edges);
    for (const factor of [.5,1,2.5]) checkClosed(exportSTL(after,factor));
  }
  const mask = Array.from({length:42},(_,y)=>Array.from({length:36},(_,x)=>
    x<5 || (y>=6&&y<13&&x>=12&&x<19) || (y>=20&&y<27&&x>=11&&x<20)?'#':'.').join(''));
  const stack = posts=>smoothSolid(engine,{...settings,base:true,posts},[{mask},{mask:Array(42).fill('#'.repeat(12))}]);
  const stacked = stack();
  assert.equal(stacked.floating,2);
  const upper = stacked.islands.sort((a,b)=>b.min[1]-a.min[1])[0];
  const rejected = stack(upper.id);
  assert.equal(rejected.invalidPosts,true);
  assert.deepEqual(exportSTL(rejected),exportSTL(stacked));
});

test('accepted positions stay pinned and a narrow foot can take a post',()=>{
  function fixture(width,ink) {
    const mask = Array.from({length:42},(_,y)=>Array.from({length:width},(_,x)=>ink(x,y)?'#':'.').join(''));
    return posts=>smoothSolid(engine,{...settings,base:true,posts},[{mask},{mask:Array(42).fill('#'.repeat(12))}]);
  }
  const pair = fixture(32,(x,y)=>x<4 || ((x===12 || x===14) && y>=6 && y<18));
  const [left,right] = pair().islands;
  const first = pair(right.id);
  const both = pair(`${first.recipe}.${left.id}`);
  assert.equal(both.floating,0);
  assert.ok(both.recipe.split('.').includes(first.recipe));
  assert.deepEqual(exportSTL(pair(both.recipe.split('.').reverse().join('.'))),exportSTL(both));
  const foot = fixture(42,(x,y)=>x<5 || (x>=12 && x<35 && y>=6 && y<20) || (x>=12 && x<15 && y>=19 && y<29));
  const repaired = foot(foot().islands[0].id);
  assert.equal(repaired.floating,0);
  checkClosed(exportSTL(repaired));
});

test('a candidate with a broken STL boundary is skipped, not pinned',()=>{
  const mask=Array.from({length:42},(_,y)=>Array.from({length:52},(_,x)=>
    x<5 || (x===12 && y>=4 && y<=13)?'#':'.').join(''));
  const build=posts=>smoothSolid(engine,{...settings,base:true,posts},[
    {mask,aspect:.965714},{mask:Array(42).fill('#####'),aspect:.119048}]);
  const id=build().islands[0].id;
  const repaired=build(id);
  assert.equal(repaired.floating,0);
  assert.equal(build(`${id}_0`).invalidPosts,true);
  assert.notEqual(repaired.recipe,`${id}_0`);
  for(const scale of printScales) checkClosed(exportSTL(repaired,scale/100));
  assert.deepEqual(exportSTL(build(repaired.recipe)),exportSTL(repaired));
});

test('unplated Editorial type stays closed at every supported float32 scale',()=>{
  for(const [message1,message2] of [['ECHO','QUIET'],['YES','NO'],['GOOD','NIGHT']]) {
    const model=smoothSolid(engine,{...settings,message1,message2,font1:'editorial',font2:'editorial'},[null,null]);
    assert.ok(!model.invalidScales?.length);
    for(const scale of printScales) checkClosed(exportSTL(model,scale/100));
  }
});

test('precision failures at one scale do not suppress valid sizes',()=>{
  const model=smoothSolid(engine,{...settings,message1:'DUSK',message2:'OPEN',spacing:20,font1:'editorial',font2:'editorial'},[null,null]);
  assert.deepEqual(model.invalidScales,[125,250,500]);
  for(const scale of printScales.filter(s=>!model.invalidScales.includes(s))) checkClosed(exportSTL(model,scale/100));
});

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
