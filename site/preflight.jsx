import { useEffect,useMemo,useState } from 'react';
import { Button } from '@/components/ui/button';
import { bedFit,profileName } from './printer.mjs';
import { exportBounds } from './size.mjs';

const axes=['width','depth','height'];
const format=values=>values.map(n=>Number(n.toFixed(2))).join(' × ');

export function Preflight({printer,bounds,factor,print,update,dimensions,finished,editSize,editPrinter,lock,report}) {
  const {active,profile}=printer;
  const {width,depth,height,clearance}=profile;
  const [w,d,h]=bounds;
  const sizes=useMemo(()=>[w,d,h].map(n=>n*factor),[w,d,h,factor]);
  const request=useMemo(()=>{
    const base=[w,d,h];
    const bed={width,depth,height,clearance};
    const result=bedFit(sizes,bed,exportBounds(finished,factor),
      (i,value)=>exportBounds(finished,(100*value/base[i])/100));
    return {base,bed,factor,result,lock,check:!!finished.indices && !result.noRoom && (result.fit==='oversize' || !!lock),finished};
  },[sizes,width,depth,height,clearance,finished,factor,w,d,h,lock]);
  const [checked,setChecked]=useState(null);
  useEffect(()=>{
    if (!request.check) return;
    const {base,bed,factor,finished:{edges,indices,positions}}=request;
    let worker,done=false;
    const finish=result=>{
      if (done) return;
      done=true;
      clearTimeout(timeout);
      worker?.terminate();
      setChecked({request,result});
    };
    const fail=()=>finish({...request.result,target:null,error:true});
    const timeout=setTimeout(fail,30000);
    try {
      worker=new Worker(new URL('./fit-worker.mjs',import.meta.url),{type:'module'});
      worker.onmessage=({data})=>finish(data);
      worker.onerror=worker.onmessageerror=fail;
      worker.postMessage({base,bed,factor,lock:request.lock,model:{edges,indices,positions}});
    } catch { fail(); }
    return ()=>{done=true;clearTimeout(timeout);worker?.terminate();};
  },[request]);
  const pending=request.check && checked?.request!==request;
  const {fit,turn,over,target,axis,mm,rotateAfter,error,correction,noRoom}=checked?.request===request?checked.result:request.result;
  const oversize=fit==='oversize';
  const thin=dimensions && dimensions.narrowest*factor<profile.nozzle-1e-8;
  return <section id="preflight" aria-label="Size and printer fit" className="grid min-w-0 gap-1 text-sm tabular-nums">
    <div className="flex flex-wrap items-center justify-between gap-1">
      <h3 className="font-semibold">{sizes.map(n=>n.toFixed(2)).join(' × ')} mm</h3>
      <Button variant="link" size="sm" className="px-0" onClick={editSize}>Edit size</Button>
    </div>
    <p className="text-xs text-muted-foreground">Width × depth × height · STL, 3MF and AR</p>
    <p><Button variant="link" size="sm" className="px-0" onClick={editPrinter} aria-label={`Edit printer · ${profileName[active]}`}>{profileName[active]}</Button> · {format([width,depth,height])} mm</p>
    <div aria-live="polite" className="grid gap-1">
      <p className="text-xs text-muted-foreground">{clearance ? `${clearance} mm per edge reserved for supports and brims.` : 'No space reserved for supports or brims.'}</p>
      <p className={fit==='fits'?'':'text-[var(--floating)]'}>{noRoom ? 'No usable bed area. Reduce edge clearance in printer settings.' : oversize
        ? `Too large${clearance?' for the reserved clearance':''}${turn?' even turned':''} · ${over.map((n,i)=>n>0?`${axes[i]} over by ${n<0.01?'<0.01':n.toFixed(2)} mm`:null).filter(Boolean).join(', ')}`
        : fit==='rotate'?'Rotate 90° on the bed in your slicer to fit.':'Fits the build volume as shown.'}</p>
      {print.unsafeScale && <p role={lock?'alert':undefined} className="text-[var(--floating)]">STL and 3MF unavailable · Mesh loses detail at this size. {correction?'Try the nearby size below.':'Change the size or shape.'}</p>}
      {correction && <Button variant="outline" onClick={()=>update('target',correction.target)}>Use {correction.mm.toFixed(2)} mm {axes[correction.axis]}{correction.turn?' · turn 90°':''}</Button>}
      {oversize && !noRoom && (pending ? <p>Checking nearby sizes…</p> : error ? <p>Size check unavailable. Set a smaller size manually.</p> : target ? <>
        <Button variant="outline" className="w-full" onClick={()=>update('target',target)}>Shrink to {mm} mm {axes[axis]}</Button>
        <p className="text-xs">Scales all axes proportionally.{rotateAfter?' Rotate 90° in the slicer after resizing.':''}</p>
      </> : <p>No validated size near the bed limit. Try a smaller size or a larger printer.</p>)}
      {!!print.floating && <p className="text-[var(--floating)]">{print.floating} floating · Add supports or review repairs in Print Check.</p>}
      {!print.floating && print.parts>1 && <p>{print.parts} separate parts · Add a base to join them.</p>}
      {thin && <p>Detail below the {profile.nozzle} mm nozzle size. Thicken strokes or enlarge the model.</p>}
      {report?.thin!=null && report.thin*factor<2*profile.nozzle && <p>Sampled detail · {(report.thin*factor).toFixed(2)} mm, below two nozzle lines. Try thicker strokes.</p>}
      {report?.neck && <p>Possible weak join · Inspect the layer at {(report.neck.height*factor).toFixed(1)} mm.</p>}
      {report?.overhang*factor**2>0.1 && <p>Steep overhangs · Check for supports in your slicer.</p>}
      {report?.error && <p>Layer sampling unavailable. Check the layer preview in your slicer.</p>}
      {profile.layer>0.8*profile.nozzle && <p>Layer height exceeds 80% of nozzle diameter. Review printer settings.</p>}
    </div>
    <p className="text-xs text-muted-foreground">Check supports and brim clearance in your slicer. Import STL in mm; GLB uses metres.</p>
  </section>;
}
