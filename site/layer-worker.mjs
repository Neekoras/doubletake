import { exportSTL } from './model.mjs';
import { threeMF } from './three-mf.mjs';
import { comparePoses, orientPoint, section, triangles } from './orient.mjs';
import { supports, supportPath } from './supports.mjs';

let bytes,points,options,printer,plans;
self.onmessage=({data})=>{
  const {model,factor,profile,index,height,id}=data;
  try {
    if (model) {
      printer=profile;
      plans=new Map();
      bytes=exportSTL(model,factor);
      points=triangles(bytes);
      const result=comparePoses(points,profile);
      options=result.options;
      self.postMessage(result);
    } else if (data.save) {
      const ribs=data.supported?plans.get(index):[];
      if (!ribs || (data.supported && !ribs.length)) throw Error('Missing supports');
      const file=threeMF(bytes,point=>orientPoint(point,options[index]),ribs);
      self.postMessage({file,index,id,supported:data.supported},[file]);
    } else {
      const pose=options[index];
      if (data.supported && !plans.has(index)) plans.set(index,supports(points,pose,printer));
      const ribs=data.supported?plans.get(index):[];
      self.postMessage({id,path:section(points,pose,height),count:ribs?.length,visible:ribs?.filter(r=>height<r.h).length,limited:!ribs,
        overlay:ribs?supportPath(ribs,pose.bounds[1],height):''});
    }
  } catch { self.postMessage({error:true}); }
};
