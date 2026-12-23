import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { FieldDescription } from '@/components/ui/field';
import { ProfileSelect } from './printer.jsx';

export function LayerStudy(props) {
  const [open,setOpen]=useState(false);
  return <details id="layer-study" onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary>Orientation &amp; layer preview</summary>
    {open && <Study {...props}/>}
  </details>;
}

function Study({model,factor,profile,mediaCurrent}) {
  const job=useMemo(()=>({model,factor,profile}),[model,factor,profile]);
  const [result,setResult]=useState(null);
  const [slice,setSlice]=useState(null);
  const [saving,setSaving]=useState(false);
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
          a.download=`doubletake-${session.options[data.index].label.toLowerCase().replace(' ','-')}.3mf`;
          a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
        } else if (data.id===session.id) setSlice({request:session.request,path:data.path});
      };
      const {indices,positions,cubes,edges}=model;
      worker.postMessage({model:indices?{indices,positions,edges}:{edges,cubes},factor,profile});
    } catch { fail(); }
    return ()=>{ connection.current=null;session.worker?.terminate(); };
  },[job]);
  const pose=result?.job===job && result.options?.[index];
  const height=pose && ((layer-1)*profile.layer+Math.min(layer*profile.layer,pose.bounds[2]))/2;
  const request=useMemo(()=>({pose,index,height}),[pose,index,height]);
  useLayoutEffect(()=>{
    if (!pose) return;
    const session=connection.current;
    session.request=request;
    session.options=result.options;
    session.worker.postMessage({index,height,id:++session.id});
  },[request]);
  if (result?.job!==job) return <p role="status">Comparing six orientations…</p>;
  if (result.error) return <p role="alert">Preview unavailable. Reopen this panel to retry.</p>;
  const {options,best}=result;
  const [w,d]=pose.bounds;
  const path=slice?.request===request?slice.path:null;
  function cancel() { connection.current.exportId++;setSaving(false); }
  function select(value) { cancel();choose(Number(value));setLayer(1); }
  return <div className="grid min-w-0 gap-2 pb-3 text-sm tabular-nums">
    <ProfileSelect name="orientation" label="Print orientation" value={String(index)} onChange={select}
      items={options.map((p,i)=>({value:String(i),label:p.label+(i===best?' · suggested':'')}))}/>
    {best<0 ? <p className="text-[var(--floating)]">No orientation fits. Reduce the size first.</p>
      : best!==index && <Button variant="outline" size="sm" onClick={()=>select(best)}>Preview {options[best].label.toLowerCase()} · suggested</Button>}
    <FieldDescription>Compares bed fit, contact, steep overhangs and build height. Check supports in your slicer.</FieldDescription>
    <div>{pose.bounds.map(n=>n.toFixed(2)).join(' × ')} mm{pose.fit==='rotate'?' · turned 90° to fit':pose.fit==='oversize'?' · too large':''}</div>
    <div className="text-xs">Contact {pose.contact.toFixed(1)} mm² · Overhang {pose.overhang.toFixed(1)} mm²</div>
    <div className="flex h-40 items-center justify-center rounded-lg border border-[var(--line)] bg-background p-2 text-[var(--accent)]">
      {path ? <svg className="size-full min-h-0" viewBox={`0 0 ${w} ${d}`} role="img" aria-label={`Layer ${layer} from above`}>
        <path d={path} fill="currentColor" fillRule="evenodd"/>
      </svg> : <span>{path===null?'Slicing…':'Empty cross-section'}</span>}
    </div>
    <div className="flex flex-wrap justify-between gap-1"><strong>Layer {layer} of {pose.layers}</strong><span>{height.toFixed(2)} mm up</span></div>
    {pose.layers>1 && <Slider min={1} max={pose.layers} step={1} value={layer} onValueChange={setLayer} thumbProps={{'aria-label':'Preview layer'}}/>}
    <FieldDescription>Top view at {profile.layer} mm per layer. Model only, without supports or toolpaths.</FieldDescription>
    {saving ? <Button variant="outline" onClick={cancel}>Cancel oriented 3MF</Button> :
      <Button variant="outline" disabled={pose.fit==='oversize'} onClick={()=>{
        if (!mediaCurrent()) return;
        const session=connection.current;
        session.current=mediaCurrent;
        setSaving(true);session.worker.postMessage({save:true,index,id:++session.exportId});
      }}>Download oriented 3MF</Button>}
    <FieldDescription>Only this 3MF uses the selected orientation. Standard downloads stay upright.</FieldDescription>
  </div>;
}
