// STL has no vertex indices: a slicer sees the rounded coordinates. In a
// Manifold mesh a collapsed triangle may be harmless (two equal points),
// but dropping three distinct collinear points can open a boundary.
function flat(p,a,b,c) {
  const x=p[b]-p[a], y=p[b+1]-p[a+1], z=p[b+2]-p[a+2];
  const u=p[c]-p[a], v=p[c+1]-p[a+1], w=p[c+2]-p[a+2];
  return y*w===z*v && z*u===x*w && x*v===y*u;
}

import { printScales } from './settings.mjs';

// Multiplying a normal float by a power of two changes only its exponent.
// Group equivalent presets, but test them all near the range boundaries.
const factors = printScales.map(percent=>percent/100);
const representatives = factors.filter((factor,i)=>!factors.slice(0,i).some(f=>Number.isInteger(Math.log2(factor/f))));

export function closedForPrint({vertProperties:p,triVerts:t},width,depth,onlyScale) {
  const rounded = new Float32Array(p.length);
  const bits = new Uint32Array(rounded.buffer);
  const count = p.length/3, ids = new Uint32Array(count);
  const capacity = 2**Math.ceil(Math.log2(2*count));
  const table = new Uint32Array(capacity);
  let normal = true;
  for (let i=0;i<p.length;i+=3) {
    for (const n of [2*p[i]-width,2*p[i+1],2*p[i+2]-depth]) {
      if (!Number.isFinite(n)) return false;
      if (n!==0 && (Math.abs(n)<1e-35 || Math.abs(n)>1e35)) normal=false;
    }
  }
  let checked = false;
  for (const factor of onlyScale ? [onlyScale/100] : normal ? representatives : factors) {
    let changed = !checked;
    table.fill(0);
    for (let i=0;i<p.length;i+=3) {
      rounded[i] = (2*p[i]-width)*factor;
      rounded[i+1] = 2*p[i+1]*factor;
      rounded[i+2] = (2*p[i+2]-depth)*factor;
      if (!normal) for (let j=i;j<i+3;j++) {
        if (!Number.isFinite(rounded[j])) return false;
        if (!rounded[j]) rounded[j]=0;
      }
      // Linear probing; compare actual coordinates, never just the hash.
      let hash = Math.imul(bits[i],73856093)^Math.imul(bits[i+1],19349663)^Math.imul(bits[i+2],83492791);
      let slot = (hash^(hash>>>16)) & (capacity-1);
      while (table[slot]) {
        const j = table[slot]-1;
        if (rounded[i]===rounded[j] && rounded[i+1]===rounded[j+1] && rounded[i+2]===rounded[j+2]) break;
        slot = (slot+1)&(capacity-1);
      }
      if (!table[slot]) table[slot]=i+1;
      const id = (table[slot]-1)/3;
      if (ids[i/3]!==id) changed=true;
      ids[i/3]=id;
    }
    for (let i=0;i<t.length;i+=3) {
      const a=3*t[i], b=3*t[i+1], c=3*t[i+2];
      if (flat(rounded,a,b,c) && !flat(p,a,b,c)) return false;
    }
    if (changed && !paired(p,t,ids,count)) return false;
    checked=true;
  }
  return checked;
}

function paired(p,t,ids,count) {
  const edges = new Map();
  function add(a,b) {
    const edge = Math.min(a,b)*count+Math.max(a,b);
    const direction = a<b ? 1 : -1;
    const prior = edges.get(edge);
    if (prior!==undefined && prior!==-direction) return false;
    edges.set(edge,prior===undefined ? direction : 0);
    return true;
  }
  for (let i=0;i<t.length;i+=3) {
    const a=t[i], b=t[i+1], c=t[i+2];
    if (flat(p,3*a,3*b,3*c)) continue;
    if (!add(ids[a],ids[b]) || !add(ids[b],ids[c]) || !add(ids[c],ids[a])) return false;
  }
  for (const direction of edges.values()) if (direction) return false;
  return edges.size>0;
}
