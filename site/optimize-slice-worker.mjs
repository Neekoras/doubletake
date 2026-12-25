import {analyze,gapMap} from './optimize-slice.mjs';
import {exportSTL} from './model.mjs';
import {triangles} from './orient.mjs';
import {fileLimit} from './slice-contact.mjs';

self.onmessage=async({data})=>{
  try {
    const {file,model,factor}=data;
    if (file.size>fileLimit) throw Error('Choose a text G-code file up to 24 MiB.');
    const points=triangles(exportSTL(model,factor));
    const report=analyze(await file.text(),{...data,points});
    if (typeof OffscreenCanvas!=='undefined' && OffscreenCanvas.prototype.transferToImageBitmap) {
      report.map=gapMap(points,data.pose,report.layers);
    }
    self.postMessage(report,report.map?[report.map]:[]);
  } catch (error) { self.postMessage({error:error.message}); }
};
