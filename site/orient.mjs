import { bedFit } from './printer.mjs';

// Signed, one-based axes in STL coordinates. Each basis is right handed.
const poses = [
  ['Upright', [1,2,3]], ['Top down', [1,-2,-3]],
  ['Left down', [-3,2,1]], ['Right down', [3,2,-1]],
  ['Front down', [1,-3,2]], ['Back down', [1,3,-2]],
];

export function poseBounds(bounds,index) {
  return poses[index][1].map(n=>bounds[Math.abs(n)-1]);
}

export function triangles(bytes) {
  const view=new DataView(bytes);
  const points=new Float32Array(view.getUint32(80,true)*9);
  for (let i=0,j=96;i<points.length;j+=50) {
    for (let k=0;k<36;k+=4) points[i++]=view.getFloat32(j+k,true);
  }
  return points;
}

export function sectionHeight(pose,layer,step) {
  return ((layer-1)*step+Math.min(layer*step,pose.bounds[2]))/2;
}

export function layerAbove(pose,height,step) {
  const layer=Math.floor(height/step)+1;
  return sectionHeight(pose,layer,step)<=height?layer+1:layer;
}

export function comparePoses(points,profile) {
  const low=[Infinity,Infinity,Infinity],high=low.map(n=>-n);
  for (let i=0;i<points.length;i++) {
    const a=i%3;
    low[a]=Math.min(low[a],points[i]); high[a]=Math.max(high[a],points[i]);
  }
  const spans=high.map((n,i)=>n-low[i]);
  const options=poses.map(([label,axes],index)=>{
    const bounds=poseBounds(spans,index);
    const {fit}=bedFit(bounds,profile);
    const [x,y,z]=axes;
    const basis=fit==='rotate'?[-y,x,z]:axes;
    if (fit==='rotate') [bounds[0],bounds[1]]=[bounds[1],bounds[0]];
    const origin=basis.map(n=>n>0?low[n-1]:-high[-n-1]);
    return {label,basis,bounds,origin,fit,contact:0,overhang:0,layers:Math.ceil(bounds[2]/profile.layer)};
  });
  const undersides=options.map(()=>new Map());
  // Count steep downward projected area above the bed, not all sloped faces.
  for (let i=0;i<points.length;i+=9) {
    const [x,y,z,b,c,d,e,f,g]=points.subarray(i,i+9);
    const normal=[(c-y)*(g-z)-(d-z)*(f-y),(d-z)*(e-x)-(b-x)*(g-z),(b-x)*(f-y)-(c-y)*(e-x)];
    const threshold=Math.hypot(...normal)*Math.SQRT1_2;
    for (let a=0;a<3;a++) {
      if (Math.abs(normal[a])<=threshold) continue;
      const positive=normal[a]>0;
      const index=[2,4,0][a]+Number(positive);
      const pose=options[index];
      const bed=positive?high[a]:low[a];
      const onBed=[0,3,6].every(k=>points[i+a+k]===bed);
      const area=Math.abs(normal[a])/2;
      pose[onBed?'contact':'overhang']+=area;
      // Sample the model, not rib tops. A saved edit can remove every rib
      // under a shelf. A slice just above it still deserves inspection.
      const plane=points[i+a];
      if (onBed || plane!==points[i+a+3] || plane!==points[i+a+6]) continue;
      const height=Math.abs(plane-bed);
      const layer=layerAbove(pose,height,profile.layer);
      if (layer>pose.layers) continue;
      const areas=undersides[index];
      areas.set(layer,(areas.get(layer)??0)+area);
    }
  }
  options.forEach((pose,i)=>{
    const areas=undersides[i];
    pose.undersides=[...areas.keys()].sort((a,b)=>areas.get(b)-areas.get(a)||a-b).slice(0,5).sort((a,b)=>a-b);
  });
  // Prefer a flat contact patch, then low support exposure and a short build.
  const score=p=>p.overhang/(p.bounds[0]*p.bounds[1])+.25*p.bounds[2]/Math.max(...p.bounds)
    +.25/(1+p.contact/(profile.nozzle**2*10));
  const best=options.filter(p=>p.fit!=='oversize').sort((a,b)=>score(a)-score(b))[0];
  return {options,best:options.indexOf(best)};
}

export function orientPoint(point,{basis,origin}) {
  return basis.map((n,i)=>Math.sign(n)*point[Math.abs(n)-1]-origin[i]);
}

// Join intersections by shared mesh edge rather than rounded screen coordinates.
export function section(points,pose,height,contour) {
  const axis=Math.abs(pose.basis[2])-1;
  const plane=(height+pose.origin[2])*Math.sign(pose.basis[2]);
  const links=new Map();
  for (let i=0;i<points.length;i+=9) {
    const a=points[i+axis]>plane,b=points[i+axis+3]>plane,c=points[i+axis+6]>plane;
    if (a===b && b===c) continue;
    const ends=[];
    for (let k=0;k<3;k++) {
      let u=i+3*k,v=i+3*((k+1)%3);
      if ((points[u+axis]>plane)===(points[v+axis]>plane)) continue;
      if (points[u+axis]>points[v+axis]) [u,v]=[v,u];
      const key=points.subarray(u,u+3).join(',')+';'+points.subarray(v,v+3).join(',');
      if (!links.has(key)) {
        const t=(plane-points[u+axis])/(points[v+axis]-points[u+axis]);
        const [x,y]=orientPoint([0,1,2].map(j=>points[u+j]+t*(points[v+j]-points[u+j])),pose);
        links.set(key,{x,y,neighbors:[]});
      }
      ends.push(links.get(key));
    }
    ends[0].neighbors.push(ends[1]); ends[1].neighbors.push(ends[0]);
    if (contour) contour.push([ends[0].x,ends[0].y,ends[1].x,ends[1].y]);
  }
  const path=[];
  for (const start of links.values()) {
    if (start.seen) continue;
    let node=start,prev;
    do {
      if (node.seen || node.neighbors.length!==2) throw Error('Open contour');
      node.seen=true;
      path.push(prev?'L':'M',`${node.x},${pose.bounds[1]-node.y}`);
      [prev,node]=[node,node.neighbors.find(n=>n!==prev)??start];
    } while (node!==start);
    path.push('Z');
  }
  return path.join('');
}
