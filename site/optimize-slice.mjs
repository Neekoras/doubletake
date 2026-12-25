import {readMoves,aligned} from './slice-contact.mjs';
import {orientPoint,section,sectionHeight} from './orient.mjs';

// Draw the model and the projected gaps in the same print coordinates.
// Flatten in the worker so the UI doesn't retain a second copy of the mesh.
export function gapMap(points,pose,layers) {
  const [w,d]=pose.bounds,scale=600/Math.max(w,d);
  const canvas=new OffscreenCanvas(Math.ceil(w*scale),Math.ceil(d*scale));
  const ctx=canvas.getContext('2d');
  ctx.scale(scale,scale);
  ctx.fillStyle='#dbe3fc';
  for (let i=0;i<points.length;i+=9) {
    ctx.beginPath();
    for (let k=i;k<i+9;k+=3) {
      const [x,y]=orientPoint(points.subarray(k,k+3),pose);
      ctx.lineTo(x,d-y);
    }
    ctx.fill();
  }
  ctx.lineCap='round';ctx.lineWidth=3/scale;
  const gaps=layers.flatMap(r=>r.heat).map(([x,y,a,b])=>({x,y,a,b,length:Math.hypot(a-x,b-y)}));
  for (const {x,y,a,b,length} of gaps.sort((a,b)=>a.length-b.length)) {
    ctx.strokeStyle=length>=10?'#8c4f13':'#ffbb63';
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(a,b);ctx.stroke();
  }
  return canvas.transferToImageBitmap();
}

// Keep the whole-file pass separate from the 1,001-point single-stroke probe.
// Sample at half a nozzle or finer; count a point once across all lower planes.
function touches(p,x,y,radius) {
  const u=p.x-p.a,v=p.y-p.b;
  const t=Math.max(0,Math.min(1,((x-p.a)*u+(y-p.b)*v)/(u*u+v*v)));
  return (x-p.a-u*t)**2+(y-p.b-v*t)**2<=radius**2;
}

export function analyze(text,{profile,pose,points,ribs,selected}) {
  const {planes,first}=readMoves(text,profile,pose);
  const {layer:step,nozzle,width,depth}=profile;
  const dx=(width-pose.bounds[0])/2,dy=(depth-pose.bounds[1])/2;
  let remaining=80000000;
  function budget(n) {
    remaining-=n;
    if (remaining<0) throw Error('Too many paths for a whole-model scan. Compare one shelf instead.');
  }
  const levels=[...planes.keys()].sort((a,b)=>a-b);
  const slots=ribs.map((r,id)=>({...r,id,left:r.x+dx,bottom:r.y+dy,volume:r.w*r.d*r.h}));
  function inside(p,r) {
    return !p.support && Math.min(p.a,p.x)>r.left && Math.max(p.a,p.x)<r.left+r.w &&
      Math.min(p.b,p.y)>r.bottom && Math.max(p.b,p.y)<r.bottom+r.d;
  }
  budget(first.length*slots.length);
  if (slots.some(r=>first.some(p=>inside(p,r))!==selected.has(r.id)))
    throw Error('First-layer ribs differ. Match the selection or clear the ribs for a plain slice.');
  // Check multiple actual model contours, not just the bounding box (opposite
  // orientations can have identical dimensions). Never optimize a mismatch.
  const walls=levels.filter(z=>planes.get(z).some(p=>{
    if (p.type!=='External perimeter') return false;
    budget(slots.length);
    return !slots.some(r=>z<=r.h+.0001 && inside(p,r));
  }));
  const checks=new Set([.1,.3,.5,.7,.9].map(f=>walls[Math.floor(walls.length*f)]));
  for (const z of checks) {
    if (!z) throw Error('No external contours to verify.');
    const contour=[];
    budget(points.length);
    section(points,pose,sectionHeight(pose,Math.round(z/step),step),contour);
    if (!aligned(planes.get(z),contour,ribs,dx,dy,budget))
      throw Error('The model contours differ. Check orientation, centering and scale.');
  }
  const layers=[],gains=new Map(),needed=new Set(),redundant=new Set();
  let total=0,missing=0,longest=0,ends=0,moves=0,heatCount=0;
  for (let j=0;j<levels.length;j++) {
    const z=levels[j],layer=Math.round(z/step);
    const paths=planes.get(z).filter(p=>p.type==='Bridge infill'||p.type==='Overhang perimeter');
    if (!paths.length || layer<=1) continue;
    const below=[];
    for (let k=j-1;k>=0 && levels[k]>=z-3*step-.0001;k--) {
      for (const p of planes.get(levels[k])) below.push(p);
    }
    budget(slots.length);
    const candidates=slots.filter(r=>z-r.h>=2*step-.0001 && z-r.h<=3*step+.0001);
    const row={layer,z,missing:0,longest:0,ends:0,heat:[],moves:paths.length,empty:!below.length};
    moves+=paths.length;
    for (const p of paths) {
      const length=Math.hypot(p.x-p.a,p.y-p.b);
      const n=Math.max(2,Math.ceil(length/Math.min(.2,nozzle/2)));
      budget(below.length+n);
      const near=below.filter(q=>{
        const r=(p.w+q.w)/2;
        return Math.min(q.a,q.x)<=Math.max(p.a,p.x)+r && Math.max(q.a,q.x)>=Math.min(p.a,p.x)-r &&
          Math.min(q.b,q.y)<=Math.max(p.b,p.y)+r && Math.max(q.b,q.y)>=Math.min(p.b,p.y)-r;
      });
      budget((n+1)*(near.length+candidates.length));
      let run=0;
      const xAt=t=>p.a+(p.x-p.a)*t,yAt=t=>p.b+(p.y-p.b)*t;
      for (let i=0;i<=n;i++) {
        const x=xAt(i/n),y=yAt(i/n),end=i===0||i===n,mm=length/n*(end ? .5 : 1);
        const hit=near.some(q=>touches(q,x,y,(p.w+q.w)/2));
        for (const r of candidates) {
          // Planned rectangle plus the stroke radius is an upper bound. A
          // re-slice is required to see where the actual new beads land.
          const distance=Math.hypot(Math.max(r.left-x,0,x-r.left-r.w),Math.max(r.bottom-y,0,y-r.bottom-r.d));
          if (selected.has(r.id)) {
            // Never remove two ribs on the strength of each other. Require
            // independent coverage at every sample within the footprint.
            if (distance>p.w/2+nozzle/2 || needed.has(r.id)) continue;
            budget(near.length);
            if (near.some(q=>{
              if (!touches(q,x,y,(p.w+q.w)/2)) return false;
              if (q.support) return true;
              budget(slots.length);
              return !slots.some(s=>inside(q,s));
            })) redundant.add(r.id);
            else needed.add(r.id);
            continue;
          }
          if (distance>p.w/2) continue;
          if (hit) continue;
          const g=gains.get(r.id)??{id:r.id,mm:0,ends:0,score:0,layer,volume:r.volume};
          g.mm+=mm;g.ends+=Number(end);
          const layerChanges=r.h/step;
          g.score+=(mm*(1+Math.min(length,50)/25)+(end?2*nozzle:0))/Math.sqrt(r.volume+layerChanges*nozzle**3);
          gains.set(r.id,g);
        }
        total+=mm;
        if (!hit) {
          row.missing+=mm;run+=mm;
          if (end) row.ends++;
        }
        if (run && (hit || i===n)) {
          const stop=hit?(i-.5)/n:1,start=Math.max(0,stop-run/length);
          row.longest=Math.max(row.longest,run);
          if (++heatCount>60000) throw Error('Too many gaps to draw. Compare one shelf instead.');
          row.heat.push([xAt(start)-dx,pose.bounds[1]-yAt(start)+dy,xAt(stop)-dx,pose.bounds[1]-yAt(stop)+dy]);
          run=0;
        }
      }
    }
    missing+=row.missing;ends+=row.ends;longest=Math.max(longest,row.longest);
    layers.push(row);
  }
  // Only offer removal where we found a printed top. Keep ribs near strokes
  // outside the sampled window, where the projection cannot assess them.
  const trim=[];
  for (const id of selected) {
    if (!moves) break;
    const r=slots[id];
    if (needed.has(id)) continue;
    budget(levels.length+layers.length);
    const top=planes.get(levels.find(z=>Math.abs(z-r.h)<.0001));
    if (!top) continue;
    budget(top.length);
    if (!top.some(p=>inside(p,r))) continue;
    const close=layers.some(({z})=>{
      const gap=z-r.h;
      if (gap<step-.0001 || gap>3*step+nozzle+.0001 ||
          (redundant.has(id) && gap>=2*step-.0001 && gap<=3*step+.0001)) return false;
      const paths=planes.get(z);
      budget(paths.length);
      return paths.some(p=>(p.type==='Bridge infill'||p.type==='Overhang perimeter') &&
        Math.max(p.x,p.a)>=r.left-p.w && Math.min(p.x,p.a)<=r.left+r.w+p.w &&
        Math.max(p.y,p.b)>=r.bottom-p.w && Math.min(p.y,p.b)<=r.bottom+r.d+p.w);
    });
    if (!close) trim.push({id,volume:r.volume});
  }
  const grams=/^; total filament used \[g\] = ([\d.]+)$/m.exec(text)?.[1];
  const time=/^; estimated printing time \(normal mode\) = ([\ddhms ]+)$/m.exec(text)?.[1];
  return {total,missing,longest,ends,moves,grams,time,planes:levels.length,
    layers:layers.sort((a,b)=>b.longest-a.longest||b.missing-a.missing),
    add:[...gains.values()].sort((a,b)=>b.score-a.score||a.id-b.id),trim};
}
