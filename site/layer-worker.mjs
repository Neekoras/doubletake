import { exportSTL } from './model.mjs';
import { threeMF } from './three-mf.mjs';
import { comparePoses, orientPoint, section, triangles } from './orient.mjs';

let bytes,points,options;
self.onmessage=({data})=>{
  const {model,factor,profile,index,height,id}=data;
  try {
    if (model) {
      bytes=exportSTL(model,factor);
      points=triangles(bytes);
      const result=comparePoses(points,profile);
      options=result.options;
      self.postMessage(result);
    } else if (data.save) {
      const file=threeMF(bytes,point=>orientPoint(point,options[index]));
      self.postMessage({file,index,id},[file]);
    } else self.postMessage({id,path:section(points,options[index],height)});
  } catch { self.postMessage({error:true}); }
};
