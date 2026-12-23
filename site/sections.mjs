import { surface, printRelief } from './model.mjs';
import { triangles } from './triangles.mjs';

// Section the accepted mesh in model coordinates. Sample half-open intervals
// to avoid double-counting vertices. These are warnings, not a slicer profile.
const layers=64, rays=80;
const fraction=.493;
const compare=(a,b)=>a-b;
export function sections(model) {
  const [width,height,depth]=model.edges.map(axis=>axis.at(-1));
  const dy=height/layers;
  const slices=Array.from({length:layers},()=>[]);
  let overhang=0;
  for (const {corners,normal} of model.indices ? triangles(model) : surface(model)) {
    const levels=corners.map(p=>p[1]);
    const low=Math.min(...levels), high=Math.max(...levels);
    if (normal[1]<-Math.SQRT1_2 && high>1e-5) {
      let area=0;
      corners.forEach(([x,,z],i)=>{
        const next=corners[(i+1)%corners.length];
        area+=x*next[2]-next[0]*z;
      });
      overhang+=Math.abs(area)*2; // projected mm² at 100%
    }
    if (high===low) continue;
    for(let k=Math.max(0,Math.ceil(low/dy-fraction));k<layers && (k+fraction)*dy<high;k++) {
      const y=(k+fraction)*dy;
      const ends=[];
      corners.forEach((a,i)=>{
        const b=corners[(i+1)%corners.length];
        if ((a[1]>y)===(b[1]>y)) return;
        const t=(y-a[1])/(b[1]-a[1]);
        ends.push([a[0]+(b[0]-a[0])*t,a[2]+(b[2]-a[2])*t]);
      });
      if(ends.length===2) slices[k].push(ends);
    }
  }
  const spans=[];
  const areas=slices.map(segments=>{
    let area=0;
    for(const axis of [0,1]) {
      const step=(axis?depth:width)/rays;
      const lines=Array.from({length:rays},()=>[]);
      for(const [a,b] of segments) {
        const lo=Math.min(a[axis],b[axis]),hi=Math.max(a[axis],b[axis]);
        for(let i=Math.max(0,Math.ceil(lo/step-fraction));i<rays && (i+fraction)*step<hi;i++) {
          const t=((i+fraction)*step-a[axis])/(b[axis]-a[axis]);
          lines[i].push(a[1-axis]+t*(b[1-axis]-a[1-axis]));
        }
      }
      for(const line of lines) {
        line.sort(compare);
        for(let i=1;i<line.length;i+=2) {
          const span=2*(line[i]-line[i-1]);
          if(span<1e-5) continue;
          spans.push(model.indices?span:Math.max(0,span-4*printRelief));
          area+=span*step;
        }
      }
    }
    return area;
  });
  spans.sort(compare);
  // Ignore isolated tangencies. Look for a local constriction with much
  // larger sections both above and below, not a naturally tapering tip.
  const thin=spans[Math.floor(spans.length*.02)];
  let neck=null;
  areas.forEach((area,i)=>{
    if(!area || (neck && neck.area<=area)) return;
    if(area*3<Math.min(Math.max(...areas.slice(0,i)),Math.max(...areas.slice(i+1)))) {
      neck={area,height:2*(i+fraction)*dy};
    }
  });
  return {thin,neck,overhang};
}
