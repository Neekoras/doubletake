import {mkdir,writeFile,copyFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import Module from 'manifold-3d';
import {smoothSolid} from '../site/smooth.mjs';
import {exportSTL} from '../site/model.mjs';
import {sections} from '../site/sections.mjs';

// Verify serialized Float32 facets, not the engine's pre-export vertices.
function measure(buffer) {
  const view=new DataView(buffer), n=view.getUint32(80,true);
  assert.equal(84+n*50,buffer.byteLength);
  const low=[Infinity,Infinity,Infinity], high=low.map(v=>-v);
  const edges=new Map();
  const neighbors=Array.from({length:n},()=>[]);
  for(let i=0;i<n;i++) {
    const [normal,a,b,c]=Array.from({length:4},(_,j)=>[0,1,2].map(k=>{
      const v=view.getFloat32(84+50*i+12*j+4*k,true);
      assert(Number.isFinite(v));
      if(j) {low[k]=Math.min(low[k],v);high[k]=Math.max(high[k],v);}
      return v;
    }));
    const u=b.map((v,k)=>v-a[k]),v=c.map((p,k)=>p-a[k]);
    const dot=normal.reduce((sum,w,k)=>sum+w*(u[(k+1)%3]*v[(k+2)%3]-u[(k+2)%3]*v[(k+1)%3]),0);
    assert(dot>0,'collapsed or reversed facet');
    for(const [x,y] of [[a,b],[b,c],[c,a]]) {
      const forward=`${x}:${y}`,reverse=`${y}:${x}`;
      assert(!edges.has(forward),'edge occurs twice in same direction');
      if(edges.has(reverse)) {
        const other=edges.get(reverse);
        neighbors[i].push(other);neighbors[other].push(i);
      }
      edges.set(forward,i);
    }
  }
  assert(neighbors.every(row=>row.length===3),'open shell');
  const seen=new Set([0]);
  for(const i of seen) for(const j of neighbors[i]) seen.add(j);
  assert.equal(seen.size,n,'multiple shells');
  assert(Math.abs(low[2])<.001,'bed alignment');
  return high.map((v,i)=>(v-low[i]).toFixed(2));
}

const out=process.argv[2];
if (!out) throw new Error('Supply a new output directory');
await mkdir(out);
const api=await Module();api.setup();
const items=[
  ['control',{edges:[[0,6],[0,7],[0,4]],cubes:[[0,0,0]]}],
  ['thin-wall',{edges:[[0,.35],[0,7],[0,5]],cubes:[[0,0,0]]}],
  ['neck',{edges:[[0,2.25,2.75,5],[0,2,5,7],[0,2]],cubes:[[0,0,0],[1,0,0],[2,0,0],[1,1,0],[0,2,0],[1,2,0],[2,2,0]]}],
  ['shelf',{edges:[[0,2,7],[0,5,7],[0,3]],cubes:[[0,0,0],[0,1,0],[1,1,0]]}],
  ['bridge',{edges:[[0,2,7,9],[0,5,7],[0,3]],cubes:[[0,0,0],[0,1,0],[1,1,0],[2,1,0],[2,0,0]]}],
  ['sculpture',smoothSolid(api,{message1:'YES',message2:'NO',font1:'grotesk',font2:'grotesk',base:true,spacing:0},[null,null])],
];
const rows=['file,width_mm,depth_mm,height_mm,measured_width,measured_depth,measured_height,notes'];
for (const [name,model] of items) {
  const report=sections(model);
  if(name==='thin-wall') assert(report.thin<.8 && report.thin*2>.8);
  if(name==='neck') assert(report.neck);
  if(name==='shelf' || name==='bridge') assert(report.overhang>50);
  if(name==='control') assert(!report.overhang && !report.neck && report.thin>.8);
  const factor=name==='sculpture'?2:1;
  const stl=exportSTL(model,factor);
  const dimensions=measure(stl);
  const expected=[0,2,1].map(i=>(model.edges[i].at(-1)*2-(model.indices?0:.16))*factor);
  dimensions.forEach((v,i)=>assert(Math.abs(Number(v)-expected[i])<.01));
  await writeFile(join(out,`${name}.stl`),new Uint8Array(stl));
  rows.push(`${name}.stl,${dimensions},,,,`);
}
await writeFile(join(out,'measurements.csv'),rows.join('\n')+'\n');
await copyFile(new URL('../PRINT-KIT.md',import.meta.url),join(out,'PRINT-KIT.md'));
console.log(rows.join('\n'));
