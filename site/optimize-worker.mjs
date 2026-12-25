import Module from 'manifold-3d';
import binary from 'manifold-3d/manifold.wasm?url';
import { smoothSolid } from './smooth.mjs';
import { printSize } from './size.mjs';
import { sections } from './sections.mjs';
import { buildSculpture } from './masks.mjs';

self.onmessage=async({data:{settings,art}})=>{
  const api=await Module({locateFile:()=>new URL(binary,self.location.href).href});
  api.setup();
  const base=settings.product || settings.base ? {} : {base:true};
  const bold={};
  for(const i of [1,2]) if(!art[i-1] && !settings[`weight${i}`]) bold[`weight${i}`]=true;
  const spacing=settings.spacing>0 ? 0 : 2;
  const variants=[{},base,bold,{...base,...bold}];
  if (art.some((a,i)=>!a && settings[`message${i+1}`].length>1)) {
    variants.push({...base,spacing},{...base,...bold,spacing});
  }
  let before,best;
  for(const key of new Set(variants.map(v=>JSON.stringify(v)))) {
    const changes=JSON.parse(key), options={...settings,...changes};
    try {
      const preview=buildSculpture(options,art.map(a=>a?.mask),art.map(a=>a?.aspect),true);
      if (!preview.profilesReady) continue;
      const mesh=smoothSolid(api,options,art);
      const {factor,unsafeScale}=printSize(mesh,options);
      const thin=(sections(mesh).thin??0)*factor;
      const score=[Number(!!unsafeScale),mesh.floating,mesh.parts,-Math.min(80,Math.round(thin*100))];
      const candidate={changes,score,thin,parts:mesh.parts,floating:mesh.floating};
      if(key==='{}') before=best=candidate;
      if(!best || unsafeScale) continue;
      const diff=score.findIndex((v,i)=>v!==best.score[i]);
      if(diff>=0 && score[diff]<best.score[diff]) best=candidate;
    } catch { /* Skip a shape that cannot be built. */ }
  }
  if(!before) throw Error('No reference mesh');
  self.postMessage(best===before?null:{before,best});
};
