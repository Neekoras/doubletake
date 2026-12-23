import { exportSTL } from './model.mjs';
import { threeMF } from './three-mf.mjs';
import { comparePoses, orientPoint, section, triangles } from './orient.mjs';
import { supports } from './supports.mjs';

let bytes,points,options,printer,plans;
self.onmessage=async({data})=>{
  const {model,factor,profile,index,height,id}=data;
  try {
    if (model) {
      printer=profile;
      plans=new Map();
      bytes=exportSTL(model,factor);
      points=triangles(bytes);
      const result=comparePoses(points,profile);
      options=result.options;
      // No layer requests are sent until the comparison arrives. Fingerprint
      // the scaled mesh here so artwork never goes into tab storage.
      try {
        const digest=await crypto.subtle.digest('SHA-256',bytes);
        result.mesh=Array.from(new Uint8Array(digest)).join('.');
      } catch { /* Insecure contexts can still preview and export. */ }
      self.postMessage(result);
    } else if (data.save) {
      const ribs=data.supported?data.selected.map(i=>plans.get(index).ribs[i]):[];
      if (data.supported && !ribs.length) throw Error('Missing supports');
      const file=threeMF(bytes,point=>orientPoint(point,options[index]),ribs);
      self.postMessage({file,index,id,supported:data.supported},[file]);
    } else {
      const pose=options[index];
      if (data.supported && !plans.has(index)) {
        const auto=supports(points,pose,printer);
        const extra=auto && supports(points,pose,printer,true);
        const plan={ribs:auto?[...auto,...(extra??[])]:[],automatic:auto?.length??0,limited:!auto};
        plans.set(index,plan);
        self.postMessage({index,plan});
      }
      self.postMessage({id,path:section(points,pose,height)});
    }
  } catch { self.postMessage({error:true}); }
};
