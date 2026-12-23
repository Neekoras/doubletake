import { closedForPrint } from './closure.mjs';
import { measurePrint } from './print-check.mjs';
import { printRelief } from './model.mjs';

// Match the STL writer's origin and Float32 conversion at both ends of
// each axis. Rounding the overall span instead can misclassify an edge fit.
const extrema=new WeakMap();
export function exportBounds(model,factor) {
  let ranges=extrema.get(model);
  if (!ranges) {
    const {edges,indices,positions,cubes}=model;
    ranges=[0,2,1].map(axis=>{
      let min=Infinity,max=-Infinity;
      if (indices) {
        for (const i of indices) {
          const n=positions[i*3+axis];
          min=Math.min(min,n); max=Math.max(max,n);
        }
        const offset=axis===1?0:edges[axis][1];
        return [2*min-offset,2*max-offset];
      }
      for (const cell of cubes) {
        min=Math.min(min,cell[axis]); max=Math.max(max,cell[axis]);
      }
      const grid=edges[axis],origin=axis===1?printRelief:grid.at(-1)/2;
      return [2*(grid[min]+printRelief-origin),2*(grid[max+1]-printRelief-origin)];
    });
    extrema.set(model,ranges);
  }
  return ranges.map(([a,b])=>Math.fround(b*factor)-Math.fround(a*factor));
}

const cache=new WeakMap();
export function printSize(model,settings) {
  const {target,printScale}=settings;
  if (!target || !(model.indices || model.cubes?.length)) {
    return {factor:printScale/100,unsafeScale:model.invalidScales?.includes(printScale)};
  }
  if (cache.get(model)?.target===target) return cache.get(model);
  const bounds=model.indices ? [0,2,1].map(i=>2*model.edges[i][1]) : measurePrint(model).bounds;
  const result=lockedSize(model,bounds,target);
  cache.set(model,result);
  return result;
}

// Check a proposed lock without evicting the active size from the cache.
export function lockedSize(model,bounds,target) {
  const percent=100*Number(target.slice(2))/bounds[Number(target[0])];
  const unsafeScale=!(percent>0 && Number.isFinite(percent)) || (model.indices && !closedForPrint(
    {vertProperties:model.positions,triVerts:model.indices},model.edges[0][1],model.edges[2][1],percent));
  return {factor:percent/100,unsafeScale,target};
}
