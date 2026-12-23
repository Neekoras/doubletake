import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { ProfileSelect } from './printer.jsx';
import { ChevronLeft, ChevronRight, Download, Maximize2, Undo2, ZoomIn, ZoomOut } from 'lucide-react';
import { supportPath } from './supports.mjs';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

// Bump when pose or candidate ordering changes. Store only indices into a
// freshly validated plan, never coordinates from browser storage.
const layoutKey='doubletake.supports.v1';
function loadLayouts() {
  try {
    const list=JSON.parse(sessionStorage.getItem(layoutKey));
    if (Array.isArray(list)) return list.filter(item=>typeof item?.key==='string');
  } catch { /* Storage may be disabled. */ }
  return [];
}
function saveLayout(layout) {
  if (!layout.key) return false;
  try {
    const others=loadLayouts().filter(item=>item.key!==layout.key);
    sessionStorage.setItem(layoutKey,JSON.stringify([layout,...others.slice(0,5)]));
    return true;
  } catch { return false; }
}

export function LayerStudy(props) {
  const [open,setOpen]=useState(false);
  return <details id="layer-study" onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary>Orientation &amp; layer preview</summary>
    {open && <Study {...props}/>}
  </details>;
}

function LayerView({pose,layer,setLayer,height,current,supported,editor,expanded=false}) {
  const [w,d]=pose.bounds;
  const {path}=current??{};
  const {mode,setMode,selected,ribs,change,undo,canUndo,automatic}=editor;
  const [focus,setFocus]=useState(0);
  const [zoom,setZoom]=useState(null);
  const clipId=useId();
  const zooming=zoom==='pick';
  const crop=zoom && !zooming?zoom:[0,0,w,d];
  useLayoutEffect(()=>{setZoom(null);setFocus(0);},[pose,supported]);
  const visible=ribs.filter((r,i)=>selected.has(i) && height<r.h);
  const overlay=supportPath(visible,d,height);
  const editing=supported && !!ribs.length;
  const adding=mode==='add';
  const targets=[];
  if (editing && mode) ribs.forEach((r,i)=>{
    const [x,y,width,depth]=crop;
    if (selected.has(i)!==adding && height<r.h && r.x<x+width && r.x+r.w>x && d-r.y-r.d<y+depth && d-r.y>y) targets.push(i);
  });
  const cursor=targets[focus%targets.length];
  function toggle(i) {
    const next=new Set(selected);
    if (adding) next.add(i);else next.delete(i);
    change(next);
  }
  function magnify(x,y) {
    const left=Math.max(0,Math.min(w*.8,x-w*.1));
    const top=Math.max(0,Math.min(d*.8,y-d*.1));
    setZoom([left,top,w/5,d/5]);setFocus(0);
  }
  function pick(event) {
    const matrix=event.currentTarget.getScreenCTM();
    if (!matrix) return;
    const point=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse());
    if (zooming) return magnify(point.x,point.y);
    const x=point.x,y=d-point.y;
    if (x<crop[0] || x>crop[0]+crop[2] || point.y<crop[1] || point.y>crop[1]+crop[3]) return;
    let nearest,dist=10/matrix.a;
    for (const i of targets) {
      const r=ribs[i];
      const delta=Math.hypot(Math.max(0,r.x-x,x-r.x-r.w),Math.max(0,r.y-y,y-r.y-r.d));
      if (delta<dist) {dist=delta;nearest=i;}
    }
    if (nearest!==undefined) toggle(nearest);
  }
  function key(event) {
    if (zooming) {
      if (event.key==='Enter' || event.key===' ') {event.preventDefault();magnify(w/2,d/2);}
      return;
    }
    if (cursor===undefined) return;
    if (event.key==='Enter' || event.key===' ') toggle(cursor);
    else if (['ArrowLeft','ArrowRight','ArrowDown','ArrowUp'].includes(event.key)) {
      const direction=['ArrowLeft','ArrowUp'].includes(event.key)?-1:1;
      setFocus((focus+direction+targets.length)%targets.length);
    } else return;
    event.preventDefault();
  }
  return <div className="layer-view">
    <div className="layer-heading">
      <strong>Layer {layer} of {pose.layers}</strong>
      <span>{height.toFixed(2)} mm up</span>
      {editing && <Button variant="ghost" size="icon" aria-label={zooming?'Cancel zoom':zoom?'Show whole layer':'Zoom into supports'} aria-pressed={!!zoom}
        onClick={()=>setZoom(zoom?null:'pick')}>{zoom?<ZoomOut/>:<ZoomIn/>}</Button>}
      {!expanded && <Dialog>
        <DialogTrigger render={<Button variant="ghost" size="icon" aria-label="Expand layer preview"/>}><Maximize2/></DialogTrigger>
        <DialogContent className="layer-dialog">
          <DialogTitle>Layer preview</DialogTitle>
          <DialogDescription>{pose.label} · {pose.bounds.map(n=>n.toFixed(2)).join(' × ')} mm</DialogDescription>
          <LayerView {...{pose,layer,setLayer,height,current,supported,editor}} expanded/>
        </DialogContent>
      </Dialog>}
    </div>
    {editing && <div className="rib-tools" role="group" aria-label="Edit supports">
      {['add','remove'].map(tool=><Button key={tool} size="sm" variant={mode===tool?'default':'outline'} aria-pressed={mode===tool} onClick={()=>{setFocus(0);setMode(mode===tool?null:tool);}}>{tool==='add'?'Add':'Remove'}</Button>)}
      <Button size="icon" variant="ghost" aria-label="Undo support edit" disabled={!canUndo} onClick={undo}><Undo2/></Button>
      <Button size="sm" variant="ghost" disabled={!selected.size} onClick={()=>{change(new Set());setMode('add');}}>Clear</Button>
    </div>}
    <div className="layer-paper">
      {path || overlay || targets.length || zooming ? <svg viewBox={crop.join(' ')} role={zooming || targets.length?'button':'img'} aria-label={zooming?'Choose zoom center':targets.length?`${adding?'Add':'Remove'} rib ${targets.indexOf(cursor)+1} of ${targets.length}. Use arrows to select and Enter to apply.`:`Layer ${layer} from above${overlay?', with removable supports':''}`}
        tabIndex={zooming || targets.length?0:undefined} onClick={zooming || targets.length?pick:undefined} onKeyDown={zooming || targets.length?key:undefined}>
        <defs><clipPath id={clipId}><rect x={crop[0]} y={crop[1]} width={crop[2]} height={crop[3]}/></clipPath></defs>
        <g clipPath={`url(#${clipId})`}>
          {path && <path d={path} fill="currentColor" fillRule="evenodd"/>}
          {overlay && <path data-supports="" d={overlay} fill="var(--rib)"/>}
          {adding && targets.length>0 && <path className="rib-guides" d={supportPath(targets.map(i=>ribs[i]),d,height)}/>}
          {cursor!==undefined && <path className="rib-cursor" d={supportPath([ribs[cursor]],d,height)}/>}
        </g>
      </svg> : <span>{!current?'Slicing…':'Empty cross-section'}</span>}
    </div>
    <div className="layer-key" role="status">
      <span>Model</span>
      {supported && <span>{!current?'Planning supports…':current.limited?'Too complex · use slicer supports':editing?`${visible.length} of ${selected.size} ribs on this layer`:pose.overhang?'No reachable ribs · check slicer supports':'No steep overhangs found'}</span>}
    </div>
    {editing && selected.size>0 && <p className="rib-hint">Solid ribs · {editor.grams.toFixed(2)} g · ${editor.cost.toFixed(2)}</p>}
    {pose.layers>1 && <div className="layer-scrub">
      <Button variant="ghost" size="icon" aria-label="Previous layer" disabled={layer===1} onClick={()=>setLayer(layer-1)}><ChevronLeft/></Button>
      <Slider min={1} max={pose.layers} step={1} value={layer} onValueChange={setLayer} thumbProps={{'aria-label':'Preview layer'}}/>
      <Button variant="ghost" size="icon" aria-label="Next layer" disabled={layer===pose.layers} onClick={()=>setLayer(layer+1)}><ChevronRight/></Button>
    </div>}
    {editing && (mode || zooming) && <p className="rib-hint">{zooming?'Tap an area to zoom in 5×.':targets.length ? adding?'Tap a dashed slot to add a whole rib.':'Tap an amber rib to remove it on every layer.':`No ribs to ${mode} here. ${zoom?'Zoom out to see more.':'Try a lower layer.'}`}</p>}
    {editing && selected!==automatic && <Button size="sm" variant="link" className="rib-reset" onClick={()=>{change(automatic);setMode(null);}}>Restore automatic supports</Button>}
  </div>;
}

function Study({model,factor,profile,mediaCurrent}) {
  const job=useMemo(()=>({model,factor,profile}),[model,factor,profile]);
  const [result,setResult]=useState(null);
  const [slice,setSlice]=useState(null);
  const [saving,setSaving]=useState(false);
  const [supported,setSupported]=useState(false);
  const [plans,setPlans]=useState({});
  const [stored,setStored]=useState(true);
  const [mode,setMode]=useState(null);
  const [index,choose]=useState(0);
  const [layer,setLayer]=useState(1);
  const connection=useRef(null);
  useLayoutEffect(()=>{
    const session={id:0,exportId:0};
    connection.current=session;
    setPlans({});setMode(null);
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
        if (data.options) {
          const key=data.mesh && JSON.stringify([data.mesh,profile]);
          const saved=key && loadLayouts().find(item=>item.key===key);
          session.layout={key,poses:{...saved?.poses}};
          if (Number.isInteger(saved?.index) && data.options[saved.index]) {
            choose(saved.index);
            setSupported(saved.enabled===true);
          }
          setStored(true);
          setResult({job,...data});
        }
        else if (data.plan) {
          const automatic=new Set(Array.from({length:data.plan.automatic},(_,i)=>i));
          const ids=session.layout.poses[data.index];
          const history=[automatic];
          if (Array.isArray(ids) && ids.length<=data.plan.ribs.length && ids.every(i=>Number.isInteger(i) && i>=0 && i<data.plan.ribs.length) && new Set(ids).size===ids.length) history.push(new Set(ids));
          setPlans(prev=>({...prev,[data.index]:{...data.plan,automatic,history}}));
        } else if (data.file) {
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
  const plan=supported?plans[index]:null;
  const current=slice?.request===request?{...slice,limited:plan?.limited}:null;
  const selected=plan?.history.at(-1)??new Set();
  const hasRibs=selected.size>0;
  function cancel() { connection.current.exportId++;setSaving(false); }
  function remember(index,enabled) {
    const layout=connection.current.layout;
    layout.index=index;layout.enabled=enabled;
    setStored(saveLayout(layout));
  }
  function select(value) { cancel();choose(Number(value));remember(Number(value),supported);setLayer(1);setMode(null); }
  function change(next) {
    cancel();
    const history=next?[...plan.history.slice(-19),next]:plan.history.slice(0,-1);
    const poses=connection.current.layout.poses;
    if (history.at(-1)===plan.automatic) delete poses[index];
    else poses[index]=[...history.at(-1)];
    remember(index,supported);
    setPlans(prev=>({...prev,[index]:{...plan,history}}));
  }
  let grams=0;
  for (const i of selected) {
    const {w,d,h}=plan.ribs[i];
    grams+=w*d*h*profile.density/1000;
  }
  const editor={mode,setMode,selected,ribs:plan?.ribs??[],change,undo:()=>change(),canUndo:plan?.history.length>1,automatic:plan?.automatic,grams,cost:grams*profile.price/1000};
  return <div className="grid min-w-0 gap-2 pb-3 text-sm tabular-nums">
    <ProfileSelect name="orientation" label="Print orientation" value={String(index)} onChange={select}
      items={options.map((p,i)=>({value:String(i),label:p.label+(i===best?' · suggested':'')}))}/>
    {best<0 ? <p className="text-[var(--floating)]">No orientation fits. Reduce the size first.</p>
      : best!==index && <Button variant="outline" size="sm" onClick={()=>select(best)}>Preview {options[best].label.toLowerCase()} · suggested</Button>}
    {pose.fit==='rotate' && <FieldDescription>Turned 90° to fit the bed.</FieldDescription>}
    {pose.fit==='oversize' && best>=0 && <p className="text-[var(--floating)]">This orientation is too large for the bed.</p>}
    <Field orientation="horizontal">
      <FieldLabel className="min-h-10 grow" htmlFor="auto-supports">Removable supports</FieldLabel>
      <Checkbox id="auto-supports" aria-label="Automatic removable supports" checked={supported} onCheckedChange={value=>{cancel();setMode(null);setSupported(value);remember(index,value);}}/>
    </Field>
    <LayerView {...{pose,layer,setLayer,height,current,supported,editor}}/>
    <FieldDescription className="flex flex-wrap justify-between gap-x-2 text-xs">
      <span>{profile.layer} mm per layer</span><span>{pose.bounds.map(n=>n.toFixed(2)).join(' × ')} mm</span>
    </FieldDescription>
    {saving ? <Button variant="outline" onClick={cancel}>Cancel oriented 3MF</Button> :
      <Button disabled={pose.fit==='oversize' || (supported && (!current || current.limited))} onClick={()=>{
        if (!mediaCurrent()) return;
        const session=connection.current;
        session.current=mediaCurrent;
        setSaving(true);session.worker.postMessage({save:true,index,supported:hasRibs,selected:[...selected],id:++session.exportId});
      }}><Download data-icon="inline-start"/>{hasRibs?'Download supported 3MF':'Download oriented 3MF'}</Button>}
    <FieldDescription>{hasRibs?'Bed-only supports. Check bridges and fragile ribs in your slicer.':'Standard downloads stay upright and omit ribs.'}</FieldDescription>
    {!stored ? <FieldDescription role="alert">Can’t save this layout in the tab. Export before closing the preview.</FieldDescription> : plan && selected!==plan.automatic && <FieldDescription>Layout saved in this tab for this model, size and printer.</FieldDescription>}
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
