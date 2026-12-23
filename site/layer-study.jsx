import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { ProfileSelect } from './printer.jsx';
import { ChevronLeft, ChevronRight, Download, Maximize2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

export function LayerStudy(props) {
  const [open,setOpen]=useState(false);
  return <details id="layer-study" onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary>Orientation &amp; layer preview</summary>
    {open && <Study {...props}/>}
  </details>;
}

function LayerView({pose,layer,setLayer,height,current,supported,expanded=false}) {
  const [w,d]=pose.bounds;
  const {path,overlay}=current??{};
  return <div className="layer-view">
    <div className="layer-heading">
      <strong>Layer {layer} of {pose.layers}</strong>
      <span>{height.toFixed(2)} mm up</span>
      {!expanded && <Dialog>
        <DialogTrigger render={<Button variant="ghost" size="icon" aria-label="Expand layer preview"/>}><Maximize2/></DialogTrigger>
        <DialogContent className="layer-dialog">
          <DialogTitle>Layer preview</DialogTitle>
          <DialogDescription>{pose.label} · {pose.bounds.map(n=>n.toFixed(2)).join(' × ')} mm</DialogDescription>
          <LayerView {...{pose,layer,setLayer,height,current,supported}} expanded/>
        </DialogContent>
      </Dialog>}
    </div>
    <div className="layer-paper">
      {path || overlay ? <svg viewBox={`0 0 ${w} ${d}`} role="img" aria-label={`Layer ${layer} from above${overlay?', with removable supports':''}`}>
        {path && <path d={path} fill="currentColor" fillRule="evenodd"/>}
        {overlay && <path data-supports="" d={overlay} fill="var(--rib)"/>}
      </svg> : <span>{!current?'Slicing…':'Empty cross-section'}</span>}
    </div>
    <div className="layer-key" role="status">
      <span>Model</span>
      {supported && <span>{!current?'Planning supports…':current.limited?'Too complex · use slicer supports':current.count?`${current.visible} of ${current.count} ribs on this layer`:pose.overhang?'No reachable ribs · check slicer supports':'No steep overhangs found'}</span>}
    </div>
    {pose.layers>1 && <div className="layer-scrub">
      <Button variant="ghost" size="icon" aria-label="Previous layer" disabled={layer===1} onClick={()=>setLayer(layer-1)}><ChevronLeft/></Button>
      <Slider min={1} max={pose.layers} step={1} value={layer} onValueChange={setLayer} thumbProps={{'aria-label':'Preview layer'}}/>
      <Button variant="ghost" size="icon" aria-label="Next layer" disabled={layer===pose.layers} onClick={()=>setLayer(layer+1)}><ChevronRight/></Button>
    </div>}
  </div>;
}

function Study({model,factor,profile,mediaCurrent}) {
  const job=useMemo(()=>({model,factor,profile}),[model,factor,profile]);
  const [result,setResult]=useState(null);
  const [slice,setSlice]=useState(null);
  const [saving,setSaving]=useState(false);
  const [supported,setSupported]=useState(false);
  const [index,choose]=useState(0);
  const [layer,setLayer]=useState(1);
  const connection=useRef(null);
  useLayoutEffect(()=>{
    const session={id:0,exportId:0};
    connection.current=session;
    choose(0);setLayer(1);setSaving(false);
    const fail=()=>{
      if (connection.current!==session) return;
      session.worker?.terminate();
      setResult({job,error:true});
    };
    try {
      const worker=new Worker(new URL('./layer-worker.mjs',import.meta.url),{type:'module'});
      session.worker=worker;
      worker.onerror=worker.onmessageerror=fail;
      worker.onmessage=({data})=>{
        if (connection.current!==session) return;
        if (data.error) return fail();
        if (data.options) setResult({job,...data});
        else if (data.file) {
          if (data.id!==session.exportId) return;
          setSaving(false);
          if (!session.current()) return;
          const a=document.createElement('a');
          a.href=URL.createObjectURL(new Blob([data.file],{type:'model/3mf'}));
          a.download=`doubletake-${session.options[data.index].label.toLowerCase().replace(' ','-')}${data.supported?'-supported':''}.3mf`;
          a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
        } else if (data.id===session.id) setSlice({request:session.request,...data});
      };
      const {indices,positions,cubes,edges}=model;
      worker.postMessage({model:indices?{indices,positions,edges}:{edges,cubes},factor,profile});
    } catch { fail(); }
    return ()=>{ connection.current=null;session.worker?.terminate(); };
  },[job]);
  const pose=result?.job===job && result.options?.[index];
  const height=pose && ((layer-1)*profile.layer+Math.min(layer*profile.layer,pose.bounds[2]))/2;
  const request=useMemo(()=>({pose,index,height,supported}),[pose,index,height,supported]);
  useLayoutEffect(()=>{
    if (!pose) return;
    const session=connection.current;
    session.request=request;
    session.options=result.options;
    session.worker.postMessage({index,height,supported,id:++session.id});
  },[request]);
  if (result?.job!==job) return <p role="status">Comparing six orientations…</p>;
  if (result.error) return <p role="alert">Preview unavailable. Reopen this panel to retry.</p>;
  const {options,best}=result;
  const current=slice?.request===request?slice:null;
  const hasRibs=supported && slice?.request.pose===pose && slice.request.supported && !!slice.count;
  function cancel() { connection.current.exportId++;setSaving(false); }
  function select(value) { cancel();choose(Number(value));setLayer(1); }
  return <div className="grid min-w-0 gap-2 pb-3 text-sm tabular-nums">
    <ProfileSelect name="orientation" label="Print orientation" value={String(index)} onChange={select}
      items={options.map((p,i)=>({value:String(i),label:p.label+(i===best?' · suggested':'')}))}/>
    {best<0 ? <p className="text-[var(--floating)]">No orientation fits. Reduce the size first.</p>
      : best!==index && <Button variant="outline" size="sm" onClick={()=>select(best)}>Preview {options[best].label.toLowerCase()} · suggested</Button>}
    {pose.fit==='rotate' && <FieldDescription>Turned 90° to fit the bed.</FieldDescription>}
    {pose.fit==='oversize' && best>=0 && <p className="text-[var(--floating)]">This orientation is too large for the bed.</p>}
    <Field orientation="horizontal">
      <FieldLabel className="min-h-10 grow" htmlFor="auto-supports">Removable supports</FieldLabel>
      <Checkbox id="auto-supports" aria-label="Automatic removable supports" checked={supported} onCheckedChange={value=>{cancel();setSupported(value);}}/>
    </Field>
    <LayerView {...{pose,layer,setLayer,height,current,supported}}/>
    <FieldDescription className="flex flex-wrap justify-between gap-x-2 text-xs">
      <span>{profile.layer} mm per layer</span><span>{pose.bounds.map(n=>n.toFixed(2)).join(' × ')} mm</span>
    </FieldDescription>
    {saving ? <Button variant="outline" onClick={cancel}>Cancel oriented 3MF</Button> :
      <Button disabled={pose.fit==='oversize' || (supported && (!current || current.limited))} onClick={()=>{
        if (!mediaCurrent()) return;
        const session=connection.current;
        session.current=mediaCurrent;
        setSaving(true);session.worker.postMessage({save:true,index,supported:supported && !!current?.count,id:++session.exportId});
      }}><Download data-icon="inline-start"/>{hasRibs?'Download supported 3MF':'Download oriented 3MF'}</Button>}
    <FieldDescription>{hasRibs?'Bed-only supports. Check bridges and fragile ribs in your slicer.':'Standard downloads stay upright and omit ribs.'}</FieldDescription>
    <details className="layer-notes">
      <summary>Orientation &amp; print notes</summary>
      <dl className="print-stats">
        <div><dt>Bed contact</dt><dd>{pose.contact.toFixed(1)} mm²</dd></div>
        <div><dt>Overhang</dt><dd>{pose.overhang.toFixed(1)} mm²</dd></div>
      </dl>
      <FieldDescription>Suggestions compare bed fit, contact, overhang and build height. The preview shows cross-sections, not toolpaths.</FieldDescription>
      {supported && <FieldDescription>Amber ribs stop at least one layer below the model. Keep parts together and match the layer height in your slicer. Enclosed spans may need extra support.</FieldDescription>}
    </details>
  </div>;
}
