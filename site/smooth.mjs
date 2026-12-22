import outlines from './outlines.json' with { type: 'json' };
import { glyphs } from './alphabet.mjs';
import { anchors } from './anchors.mjs';
import { closedForPrint } from './closure.mjs';
import { printScales } from './settings.mjs';

// Union horizontal spans before filtering, so counters remain independent loops.
function trace(mask, width, section, passes) {
  const spans = [];
  const h = mask.length, w = mask[0].length;
  mask.forEach((line, i) => {
    for (const match of line.matchAll(/#+/g)) {
      const x = match.index, y = h - i - 1, end = x + match[0].length;
      spans.push([[x,y],[end,y],[end,y+1],[x,y+1]]);
    }
  });
  return section(spans, 'NonZero').toPolygons().map(loop => {
    // Resample straight runs too: otherwise a single corner can pull a long
    // stroke halfway across the drawing. Work in sample units, before scaling.
    let points = loop.flatMap(([x,y], i) => {
      const [a,b] = loop[(i+1)%loop.length];
      const n = 2 * Math.max(Math.abs(a-x), Math.abs(b-y));
      return Array.from({length:n}, (_,j) => [x+(a-x)*j/n, y+(b-y)*j/n]);
    });
    for (let pass=0; pass<passes; pass++) {
      points = points.map((p,i) => p.map((v,k) =>
        (points[(i+points.length-1)%points.length][k]+2*v+points[(i+1)%points.length][k])/4));
    }
    return points.map(([x,y]) => [x*width/w, y*7/h]);
  });
}

// Both profiles are in reading coordinates (horizontal, height). The second
// extrusion turns toward -X, preserving left-to-right reading at 90 degrees.
export function smoothSolid({ CrossSection, Manifold }, settings, art) {
  const resources = [];
  const keep = value => { resources.push(value); return value; };
  const section = (paths, rule='EvenOdd') => keep(new CrossSection(paths,rule));
  function profile(item, side) {
    if (item) {
      const width = 7*(item.aspect ?? item.mask[0].length/item.mask.length);
      const paths = trace(item.mask,width,section,6);
      return [{shape:keep(section(paths).simplify(.006)), left:0,width}];
    }
    const font = settings[`font${side}`];
    let cursor = 0;
    const letters = [];
    for (const letter of settings[`message${side}`]) {
      if (cursor) cursor += 1+settings.spacing/2;
      if (letter===' ') { cursor+=3; continue; }
      const paths = font==='classic' ? trace(glyphs[letter],glyphs[letter][0].length,section,2) :
        outlines[font][letter].map(loop => loop.map(([x,y]) => [x*.0007,y*.0007]));
      const width = Math.max(...paths.flat().map(p=>p[0]));
      // A tiny round-over softens sharp outer corners without blurring stems.
      const inset = keep(section(paths).offset(-.018));
      const rounded = keep(keep(inset.offset(.018,'Round',2,12)).simplify(.001));
      // Give curved letters a short, coplanar foot instead of resting on a
      // single point a few microns above their neighbours.
      const {min,max} = rounded.bounds();
      const shape = keep(rounded.warp(p=>{
        p[1]=Math.max(0,Math.min(7,7*(p[1]-min[1]-.005)/(max[1]-min[1]-.01)));
      }));
      letters.push({shape,left:cursor,width});
      cursor += width;
    }
    return letters;
  }
  try {
    const front = profile(art[0],1), side = profile(art[1],2);
    const pieces = [];
    const count = Math.max(front.length,side.length);
    for (let i=0; i<count; i++) {
      const at = list=>list[Math.ceil((i+1)*list.length/count)-1];
      const a = at(front), b = at(side);
      const x = keep(keep(a.shape.extrude(b.width+2)).translate([0,0,-1]));
      const z = keep(keep(keep(b.shape.extrude(a.width+2)).rotate([0,-90,0])).translate([a.width+1,0,0]));
      const body = keep(x.intersect(z));
      // Clip the four outer vertical ridges with a small 45° chamfer.
      const w=a.width, d=b.width, r=Math.min(.045,w/8,d/8);
      const rim=section([[[r,0],[w-r,0],[w,r],[w,d-r],[w-r,d],[r,d],[0,d-r],[0,r]]]);
      const bevel=keep(keep(keep(rim.extrude(9)).rotate([-90,0,0])).translate([0,-1,d]));
      pieces.push(keep(keep(body.intersect(bevel)).translate([a.left,0,b.left])));
    }
    // Each pair is separated from the next along at least one axis.
    let solid=keep(Manifold.compose(pieces));
    if (solid.isEmpty() || solid.status()!=='NoError') throw Error('Empty intersection');
    if (settings.base) {
      const {min,max}=solid.boundingBox();
      const plate=keep(keep(Manifold.cube([max[0]-min[0]+.4,.44,max[2]-min[2]+.4])).translate([min[0]-.2,min[1]-.4,min[2]-.2]));
      solid=keep(solid.add(plate));
    }
    const {min,max}=solid.boundingBox();
    solid=keep(solid.translate(min.map(n=>-n)));
    if (solid.status()!=='NoError' || solid.numTri()>160000) throw Error('Invalid or oversized mesh');
    const {solid:prepared, ...inspection}=anchors(Manifold,solid,settings,art,keep);
    solid=prepared;
    if (solid.numTri()>160000) throw Error('Oversized repair');
    const edges=max.map((n,i)=>[0,n-min[i]]);
    let mesh=solid.getMesh();
    const closed = candidate=>closedForPrint(candidate,edges[0][1],edges[2][1]);
    if (!inspection.recipe && !closed(mesh)) {
      // Float32 rounding can collapse a tiny facet even when the native
      // solid is valid. Only simplify affected meshes, never a pinned post.
      const reset=keep(solid.asOriginal());
      let fixed=false;
      for (const tolerance of [1e-7,1e-6,1e-5]) {
        const next=keep(reset.setTolerance(tolerance));
        if (next.status()!=='NoError' || Math.abs(next.volume()-solid.volume())>solid.volume()*1e-5) continue;
        const shells=next.decompose().map(keep);
        if (shells.length!==inspection.parts || shells.filter(p=>p.boundingBox().min[1]>.00001).length!==inspection.floating) continue;
        const candidate=next.getMesh();
        if (!closed(candidate)) continue;
        solid=next;
        mesh=candidate;
        fixed=true;
        break;
      }
      if (!fixed) inspection.invalidScales=printScales.filter(scale=>!closedForPrint(mesh,edges[0][1],edges[2][1],scale));
    }
    const projections=[keep(solid.project()).toPolygons(),keep(keep(solid.rotate([0,90,0])).project()).toPolygons()];
    return {positions:mesh.vertProperties,indices:mesh.triVerts,edges,projections,...inspection};
  } finally {
    for (const value of resources.reverse()) value.delete();
  }
}
