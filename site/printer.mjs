import { exportSTL } from './model.mjs';

export const nozzleSizes = [0.2, 0.25, 0.4, 0.6, 0.8, 1];
export const materials = {
  PLA: { density: 1.24, guidance: 'A practical starting point for fine detail. Use the spool’s temperature settings.' },
  PETG: { density: 1.27, guidance: 'Check stringing and small bridges in your slicer. Follow the spool’s cooling guidance.' },
  ABS: { density: 1.04, guidance: 'Allow for warping at the base. Follow the filament and printer guidance for enclosure and ventilation.' },
};

export const profileName = { standard: 'Standard FDM', compact: 'Compact FDM', large: 'Large FDM' };
const standard = { nozzle: 0.4, layer: 0.2, material: 'PLA', density: 1.24, price: 25, infill: 15, width: 220, depth: 220, height: 250, clearance: 11 };
const defaults = {
  standard,
  compact: { ...standard, width: 180, depth: 180, height: 180 },
  large: { ...standard, nozzle: 0.6, layer: 0.28, width: 300, depth: 300, height: 300 },
};

export const profileLimits = {
  nozzle: [0.1, 2], layer: [0.04, 1], density: [0.1, 10], price: [0, 10000],
  infill: [0, 100], width: [1, 2000], depth: [1, 2000], height: [1, 2000], clearance: [0, 100],
};

export function validProfileNumber(key, value) {
  const [min, max] = profileLimits[key];
  return Number.isFinite(value) && value >= min && value <= max;
}

export function normalizeProfiles(saved) {
  const active = Object.hasOwn(defaults, saved?.active) ? saved.active : 'standard';
  const profiles = Object.fromEntries(Object.entries(defaults).map(([name, preset]) => {
    const stored = saved?.profiles?.[name];
    const profile = { ...preset };
    if (Object.hasOwn(materials, stored?.material)) {
      profile.material = stored.material;
      profile.density = materials[stored.material].density;
    }
    for (const key of Object.keys(profileLimits)) {
      if (validProfileNumber(key, stored?.[key])) profile[key] = stored[key];
    }
    return [name, profile];
  }));
  return { active, profiles };
}

// The same geometry exporter handles Pixel relief, Smooth contours, and any
// finished base or posts. Read the mesh in print coordinates (Z up, mm).
export function measurePrinterGeometry(model) {
  const stl = new DataView(exportSTL(model));
  const count = stl.getUint32(80, true);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0];
  let volume = 0, wallArea = 0, skinArea = 0;
  for (let i = 0; i < count; i++) {
    const offset = 84 + i * 50 + 12;
    for (let axis = 0; axis < 3; axis++) {
      a[axis] = stl.getFloat32(offset + axis * 4, true);
      b[axis] = stl.getFloat32(offset + axis * 4 + 12, true);
      c[axis] = stl.getFloat32(offset + axis * 4 + 24, true);
      min[axis] = Math.min(min[axis], a[axis], b[axis], c[axis]);
      max[axis] = Math.max(max[axis], a[axis], b[axis], c[axis]);
    }
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    volume += (a[0] * nx + a[1] * ny + a[2] * nz) / 6;
    wallArea += Math.hypot(nx, ny) / 2;
    skinArea += Math.abs(nz) / 2;
  }
  const bounds = max.map((value, axis) => value - min[axis]);
  if (![Math.abs(volume), wallArea, skinArea, ...bounds].every(value => Number.isFinite(value) && value > 0)) {
    throw new Error('No measurable solid');
  }
  return { volume: Math.abs(volume), wallArea, skinArea, bounds };
}

export const wallLines = 2;
export const skinLayers = 3;
export const printSpeed = 40;

// Dimensions in print order (X, Y, Z), in mm. A quarter-turn only swaps X/Y.
export function bedFit(bounds, {width,depth,height,clearance=0}, measured=bounds, atLock, safe) {
  width-=2*clearance;
  depth-=2*clearance;
  if (width<=0 || depth<=0) return {fit:'oversize',noRoom:true,target:null};
  const [w,d,h]=bounds;
  const straight=Math.min(width/w,depth/d,height/h);
  const turned=Math.min(width/d,depth/w,height/h);
  const orientation=([x,y,z])=>z>height?'oversize':x<=width && y<=depth?'fits':x<=depth && y<=width?'rotate':'oversize';
  const fit=orientation(measured);
  if (fit!=='oversize') return {fit};
  const turn=turned>straight;
  const limits=turn?[depth,width,height]:[width,depth,height];
  const over=measured.map((n,i)=>n-limits[i]);
  // Lock the longest dimension so rounding down costs the least precision.
  const axis=bounds.indexOf(Math.max(...bounds));
  // Float32 can round either way. Check the adjacent larger lock, then
  // nearby smaller locks; mesh closure isn't monotonic with scale.
  const limit=Math.floor(bounds[axis]*Math.max(straight,turned)*100+1e-8);
  for(let i=Math.min(limit+1,200000);i>=Math.max(100,limit-5);i--) {
    const mm=i/100;
    if (mm>=bounds[axis]) continue;
    const after=orientation(atLock ? atLock(axis,mm) : bounds.map(n=>n*(mm/bounds[axis])));
    const target=`${axis}:${mm}`;
    if (after!=='oversize' && (!safe || safe(target))) return {fit,turn,over,axis,mm,rotateAfter:after==='rotate',target};
  }
  return {fit,turn,over,target:null};
}

export function estimatePrint(geometry, factor, profile) {
  if (!Number.isFinite(factor) || factor <= 0) throw new RangeError('Invalid print scale');
  if (!Object.keys(profileLimits).every(key => validProfileNumber(key, profile[key]))) {
    throw new RangeError('Invalid printer profile');
  }
  const { nozzle, layer, density, price, infill } = profile;
  const bounds = geometry.bounds.map(size => size * factor);
  const volume = geometry.volume * factor ** 3;
  // Treat the wall and skin volumes as a first-order shell approximation;
  // cap them where thin sections leave less room than the nominal shell.
  const shell = (geometry.wallArea * wallLines * nozzle + geometry.skinArea * skinLayers * layer) * factor ** 2;
  const wallsAndSkin = Math.min(shell, volume);
  const filament = wallsAndSkin + (volume - wallsAndSkin) * infill / 100;
  const grams = filament / 1000 * density;
  const seconds = filament / (nozzle * layer * printSpeed);
  const cost = grams * price / 1000;
  if (![grams, seconds, cost, ...bounds].every(Number.isFinite) || grams <= 0) {
    throw new Error('Print estimate out of range');
  }
  const {fit}=bedFit(bounds,profile);
  return { bounds, fit, grams, seconds, cost };
}
