import { closedForPrint } from './closure.mjs';
import { measurePrint } from './print-check.mjs';

const cache=new WeakMap();
export function printSize(model,settings) {
  const {target,printScale}=settings;
  if (!target || !(model.indices || model.cubes?.length)) {
    return {factor:printScale/100,unsafeScale:model.invalidScales?.includes(printScale)};
  }
  if (cache.get(model)?.target===target) return cache.get(model);
  const bounds=model.indices ? [0,2,1].map(i=>2*model.edges[i][1]) : measurePrint(model).bounds;
  const percent=100*Number(target.slice(2))/bounds[Number(target[0])];
  const unsafeScale=!(percent>0 && Number.isFinite(percent)) || (model.indices && !closedForPrint(
    {vertProperties:model.positions,triVerts:model.indices},model.edges[0][1],model.edges[2][1],percent));
  const result={factor:percent/100,unsafeScale,target};
  cache.set(model,result);
  return result;
}
