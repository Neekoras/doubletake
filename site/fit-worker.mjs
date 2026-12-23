import { bedFit } from './printer.mjs';
import { exportBounds,lockedSize } from './size.mjs';

self.onmessage=({data:{model,base,factor,bed,lock}})=>{
  const result=bedFit(base.map(n=>n*factor),bed,exportBounds(model,factor),
    (i,value)=>exportBounds(model,(100*value/base[i])/100),
    lock=>!lockedSize(model,base,lock).unsafeScale);
  // A bed fit can still collapse a Smooth facet. Preserve the selected
  // axis and prefer the smaller correction at equal distance.
  if (lock && result.fit!=='oversize') {
    const axis=Number(lock[0]),hundredths=Math.round(Number(lock.slice(2))*100);
    for (const delta of [-1,1,-2,2,-3,3]) {
      const mm=(hundredths+delta)/100;
      if (mm<1 || mm>2000) continue;
      const target=`${axis}:${mm}`;
      const size=lockedSize(model,base,target);
      if (size.unsafeScale) continue;
      const {fit}=bedFit(exportBounds(model,size.factor),bed);
      if (fit==='oversize') continue;
      result.correction={target,axis,mm,turn:fit==='rotate'};
      break;
    }
  }
  self.postMessage(result);
};
