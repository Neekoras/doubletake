import { closedForPrint } from './closure.mjs';

// Permanent posts, not slicer supports. Work in the final Y-up model frame.
// Recipes identify the original island and the exact tested post, never the
// position of a shell in Manifold's decomposition order.
function fingerprint(data) {
  let value = 2166136261;
  for (const char of JSON.stringify(data)) value = Math.imul(value ^ char.charCodeAt(0), 16777619);
  return (value >>> 0).toString(36);
}

const samples = [[.5,.5],[.25,.5],[.75,.5],[.5,.25],[.5,.75],[.25,.25],[.75,.75],[.75,.25],[.25,.75]];
// Append only. Sample indices are part of the v1 link format.
for (let i=1;i<=7;i++) for (let j=1;j<=7;j++) {
  if (i%2 || j%2) samples.push([i/8,j/8]);
}
const radius = .2;
const margin = .01;

export function anchors(Manifold, original, settings, art, keep) {
  const shells = original.decompose().map(keep);
  const records = shells.map(body => ({body, ...body.boundingBox()}));
  const floating = records.filter(p => p.min[1] > .00001).sort((a,b) =>
    a.min[0]-b.min[0] || a.min[2]-b.min[2] || a.min[1]-b.min[1]);
  const tokens = settings.posts ? settings.posts.split('.') : [];
  const requested = tokens.map(token=>token.split('_')[0]);
  const invalid = () => ({solid:original, parts:shells.length, floating:floating.length, invalidPosts:true, islands:[]});
  if (requested.length > 12 || new Set(requested).size !== requested.length) return invalid();
  if (!floating.length || records.length > 128) {
    if (requested.length) return invalid();
    return {solid:original, parts:shells.length, floating:floating.length, islands:[], postLimit:records.length>128};
  }
  const key = fingerprint([settings.product || settings.base,settings.spacing, ...art.map((item,i)=>item ?
    [item.mask,item.aspect] : [settings[`message${i+1}`],settings[`font${i+1}`],
      ...[settings[`weight${i+1}`],settings[`offsets${i+1}`]].filter(Boolean)])]);
  for (const p of floating) {
    p.id = 'v1-' + key + '-' + fingerprint([p.min,p.max,p.body.volume(),p.body.numTri()]);
  }
  const ids = new Set(floating.map(p=>p.id));
  if (ids.size !== floating.length || requested.some(id=>!ids.has(id))) return invalid();
  const islands = floating.map(({id,min,max}) => ({id,min,max,attached:requested.includes(id)}));
  let solid = original;
  const position = (part,sample) => {
    const {min,max} = part;
    if (sample===samples.length) {
      // A narrow foot may miss every grid point. Sample the widest occupied
      // span just above the bottom. Rotating Y up to Z makes slice() horizontal.
      const level = min[1]+Math.min(.15,(max[1]-min[1])/2);
      const cut = keep(keep(part.body.rotate([90,0,0])).slice(level));
      const loops = cut.toPolygons();
      const bounds = cut.bounds();
      const y = (bounds.min[1]+bounds.max[1])/2;
      const hits = [];
      for (const loop of loops) for (let i=0;i<loop.length;i++) {
        const [a,b] = loop[i], [c,d] = loop[(i+1)%loop.length];
        if ((b>y)!==(d>y)) hits.push(a+(y-b)*(c-a)/(d-b));
      }
      hits.sort((a,b)=>a-b);
      let width = 0, x;
      for (let i=1;i<hits.length;i+=2) if (hits[i]-hits[i-1]>width) {
        width = hits[i]-hits[i-1];
        x = hits[i-1]+width/2;
      }
      return width ? {x,z:-y} : null;
    }
    const [u,v] = samples[sample];
    return {x:min[0]+u*(max[0]-min[0]),z:min[2]+v*(max[2]-min[2])};
  };
  // Reserve all accepted locations before searching, even if the selected
  // part sorts before them. Always perform unions in canonical shell order.
  const pinned = new Map();
  for (const token of tokens) {
    const [id,sample] = token.split('_');
    if (sample===undefined) continue;
    if (!/^\d+$/.test(sample) || Number(sample)>samples.length) return invalid();
    const point = position(floating.find(p=>p.id===id),Number(sample));
    if (!point) return invalid();
    pinned.set(id,{...point,sample:Number(sample)});
  }
  const placed = [];
  const recipe = [];
  for (const target of floating) {
    if (!requested.includes(target.id)) continue;
    const {min,max} = target;
    // A bounded search stops short of the far side of large islands. For
    // thin pieces let the post run slightly into the body, never above it.
    const top = Math.min(min[1]+.3,max[1]);
    let accepted = false, unions = 0;
    const fixed = pinned.get(target.id);
    for (const sample of fixed ? [fixed.sample] : [...samples.keys(),samples.length]) {
      const point = fixed ?? position(target,sample);
      if (!point) continue;
      const {x,z} = point;
      const [width,,depth] = original.boundingBox().max;
      if (x<radius || z<radius || x+radius>width || z+radius>depth) continue;
      if (placed.some(p=>Math.hypot(p.x-x,p.z-z)<2*radius+margin)) continue;
      if (!fixed && [...pinned.values()].some(p=>Math.hypot(p.x-x,p.z-z)<2*radius+margin)) continue;
      const nearby = records.filter(p => p!==target && p.min[1] < top+margin &&
        [x,z].every((n,i)=>n+radius+margin>=p.min[i*2] && n-radius-margin<=p.max[i*2]));
      if (!nearby.some(p=>p.min[1]<=.00001)) continue;
      const start = settings.base || settings.product ? .2 : 0;
      if (top<=start) continue;
      const post = keep(keep(keep(Manifold.cylinder(top-start,radius,radius,12)).rotate([-90,0,0])).translate([x,start,z]));
      const overlaps = part => keep(part.body.intersect(post)).volume() > .00001;
      if (!overlaps(target)) continue;
      const touches = nearby.filter(p=>p.body.minGap(post,margin*2)<margin);
      if (touches.length!==1 || touches[0].min[1]>.00001 || !overlaps(touches[0])) continue;
      if (++unions>6) break;
      const joined = keep(solid.add(post));
      if (joined.status()!=='NoError') continue;
      const check = joined.decompose().map(keep);
      if (check.length!==shells.length-placed.length-1 ||
          check.filter(p=>p.boundingBox().min[1]>.00001).length!==floating.length-placed.length-1) continue;
      const mesh = joined.getMesh();
      if (!closedForPrint(mesh,width,depth)) continue;
      solid = joined;
      islands.find(part=>part.id===target.id).post = {x,z,start,top,radius};
      placed.push({x,z});
      recipe.push(`${target.id}_${sample}`);
      accepted = true;
      break;
    }
    if (!accepted) return invalid();
  }
  return {solid, recipe:recipe.join('.'), islands, parts:shells.length-placed.length, floating:floating.length-placed.length};
}
