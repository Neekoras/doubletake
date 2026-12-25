import { orientPoint } from './orient.mjs';

// Clip a facet against a vertical prism. Checking only its centre ray could
// miss a wall, or even a thin shelf crossing the side of the support.
function clip(poly,axis,edge,sign) {
  const out=[];
  let a=poly.at(-1);
  for (const b of poly) {
    const da=sign*(a[axis]-edge),db=sign*(b[axis]-edge);
    if ((da<0)!==(db<0)) out.push(a.map((v,i)=>v+(b[i]-v)*da/(da-db)));
    if (db>=0) out.push(b);
    a=b;
  }
  return out;
}

function footprint(face,x,y,w,d,pad) {
  let poly=clip(face,0,x-pad,1);
  poly=clip(poly,0,x+w+pad,-1);
  poly=clip(poly,1,y-pad,1);
  return clip(poly,1,y+d+pad,-1);
}

export function projectedArea(face,{x,y,w,d}) {
  const poly=footprint(face,x,y,w,d,0);
  let area=0;
  for (let i=2;i<poly.length;i++) {
    const [a,b]=poly[0],[c,e]=poly[i-1],[f,g]=poly[i];
    area+=Math.abs((c-a)*(g-b)-(e-b)*(f-a))/2;
  }
  return area;
}

function lowest(face,x,y,w,d,pad) {
  const poly=footprint(face,x,y,w,d,pad);
  let z=Infinity;
  for (const p of poly) z=Math.min(z,p[2]);
  return z;
}

// Bed-only breakaway ribs. The lowest surface inside the padded footprint
// limits the entire rib; never start one on the sculpture or inside a void.
export function supports(points,pose,{nozzle,layer},between=false) {
  const [width,depth]=pose.bounds;
  const w=2.25*nozzle,d=4*nozzle,pitch=10*nozzle;
  // Additional manual slots sit midway between the automatic rib columns.
  // Both passes use identical collision, air-gap and clearance checks.
  const nx=1+Math.floor((width-w)/pitch)-Number(between),ny=Math.floor(depth/d);
  if (width<w || nx<1 || !ny || !pose.overhang) return [];
  if (nx*ny>150000) return null;
  const x0=(width-w-(nx-1)*pitch)/2,y0=(depth-ny*d)/2;
  const ceiling=new Float64Array(nx*ny).fill(Infinity);
  const target=ceiling.slice();
  let budget=2000000;
  for (let i=0;i<points.length;i+=9) {
    const face=[0,3,6].map(j=>orientPoint(points.subarray(i+j,i+j+3),pose));
    const [[x,y,z],[a,b,c],[e,f,g]]=face;
    const normal=[(b-y)*(g-z)-(c-z)*(f-y),(c-z)*(e-x)-(a-x)*(g-z),(a-x)*(f-y)-(b-y)*(e-x)];
    const steep=normal[2]<-Math.hypot(...normal)*Math.SQRT1_2;
    const left=Math.max(0,Math.ceil((Math.min(x,a,e)-x0-w-nozzle)/pitch));
    const right=Math.min(nx-1,Math.floor((Math.max(x,a,e)-x0+nozzle)/pitch));
    const bottom=Math.max(0,Math.ceil((Math.min(y,b,f)-y0-d-nozzle)/d));
    const top=Math.min(ny-1,Math.floor((Math.max(y,b,f)-y0+nozzle)/d));
    for (let u=left;u<=right;u++) for (let v=bottom;v<=top;v++) {
      if (--budget<0) return null;
      const k=u*ny+v,px=x0+u*pitch,py=y0+v*d;
      if (ceiling[k]===0) continue;
      ceiling[k]=Math.min(ceiling[k],lowest(face,px,py,w,d,nozzle));
      if (steep) target[k]=Math.min(target[k],lowest(face,px,py,w,d,-w/4));
    }
  }
  const ribs=[];
  for (let u=0;u<nx;u++) {
    let last=null;
    for (let v=0;v<ny;v++) {
      const k=u*ny+v;
      const h=(Math.floor(ceiling[k]/layer+1e-8)-1)*layer;
      if (!Number.isFinite(target[k]) || h<layer || target[k]-h>2*layer+nozzle) {last=null;continue;}
      if (last && last.h===h) last.d+=d;
      else {
        // Leave an air slot between adjacent steps of different heights.
        if (last) last.d-=nozzle;
        last={x:x0+u*pitch,y:y0+v*d,w,d,h};
        ribs.push(last);
      }
    }
  }
  return ribs;
}

export function supportPath(ribs,depth,height) {
  return ribs.filter(r=>height<r.h).map(({x,y,w,d})=>`M${x},${depth-y}h${w}v${-d}h${-w}Z`).join('');
}
