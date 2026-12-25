import { layerAbove, orientPoint } from './orient.mjs';
import { projectedArea } from './supports.mjs';

// One shortcut can represent multiple planes and multiple islands per plane.
// Connect facets by entire 3D edges, never by rounded XY bounds or a corner.
export function shelves(points,pose,layer,profile,ribs) {
  const axis=Math.abs(pose.basis[2])-1;
  const edges=new Map(),faces=[];
  for (let i=0;i<points.length;i+=9) {
    const plane=points[i+axis];
    if (plane!==points[i+axis+3] || plane!==points[i+axis+6]) continue;
    const z=Math.sign(pose.basis[2])*plane-pose.origin[2];
    if (z<=0 || layerAbove(pose,z,profile.layer)!==layer) continue;
    const tri=[0,3,6].map(j=>orientPoint(points.subarray(i+j,i+j+3),pose));
    const [[x,y],[a,b],[c,d]]=tri;
    const area=((b-y)*(c-x)-(a-x)*(d-y))/2;
    if (area<=0) continue;
    // Keep detailed overlays bounded independently of section and export.
    if (faces.length>=12000) return null;
    const face={tri,area,neighbors:[]};
    faces.push(face);
    const keys=tri.map(p=>p.join(','));
    keys.forEach((key,j)=>{
      const next=keys[(j+1)%3];
      const edge=key<next?key+':'+next:next+':'+key;
      const other=edges.get(edge);
      if (other) {other.neighbors.push(face);face.neighbors.push(other);}
      else edges.set(edge,face);
    });
  }
  const regions=[];
  let budget=2000000;
  for (const face of faces) {
    if (face.seen) continue;
    const z=face.tri[0][2],stack=[face],tris=[];
    let x=Infinity,y=Infinity,right=-Infinity,back=-Infinity,area=0,path='';
    while (stack.length) {
      const part=stack.pop();
      if (part.seen) continue;
      part.seen=true;
      stack.push(...part.neighbors);
      area+=part.area;
      tris.push(part.tri);
      path+='M'+part.tri.map(([u,v])=>{
        x=Math.min(x,u);y=Math.min(y,v);right=Math.max(right,u);back=Math.max(back,v);
        return `${u},${pose.bounds[1]-v}`;
      }).join('L')+'Z';
    }
    const slots=[];
    // A merged rib can project onto two different shelves. Count only real
    // area, and only within the planner's vertical clearance window.
    if (ribs) for (let i=0;i<ribs.length;i++) {
      if (--budget<0) return null;
      const r=ribs[i],gap=z-r.h;
      if (gap<profile.layer-1e-7 || gap>2*profile.layer+profile.nozzle+1e-7 ||
          r.x>=right || r.x+r.w<=x || r.y>=back || r.y+r.d<=y) continue;
      budget-=tris.length;
      if (budget<0) return null;
      if (tris.some(tri=>projectedArea(tri,r)>1e-9)) slots.push(i);
    }
    regions.push({z,x,y,right,back,area,path,slots,tris});
  }
  return regions.sort((a,b)=>b.area-a.area || a.x-b.x || a.y-b.y);
}
