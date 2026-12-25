import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { ProfileSelect } from './printer.jsx';
import { ChevronLeft, ChevronRight, Download, Maximize2, Undo2, ZoomIn, ZoomOut } from 'lucide-react';
import { supportPath } from './supports.mjs';
import { sectionHeight } from './orient.mjs';
import { SliceContact } from './slice-contact.jsx';
import { SliceOptimizer } from './optimize-slice.jsx';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

import { editPose, hasEdits, layoutKey, layoutLimit, matchLayout, planningInputs, recoverLayouts, samePose, updatePreview, validSelection } from './support-layouts.mjs';
const noSelection=new Set();
function layoutStatus(layout,layouts,pose) {
  if (!layout.key) return false;
  const edits=layouts.filter(hasEdits);
  const [,mesh,profile]=JSON.parse(layout.key);
  if (edits.length>=layoutLimit && !edits.some(item=>{
    const [,digest,previous]=JSON.parse(item.key);
    return digest===mesh && samePose(pose,profile,previous);
  })) return 'full';
  return hasEdits(layout)?'edited':'preview';
}

export function LayerStudy(props) {
  const [open,setOpen]=useState(false);
  return <details id="layer-study" onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary>Orientation &amp; layer preview</summary>
    {open && <Study {...props}/>}
  </details>;
}

function ShelfCheck({regions,index,select,editor,slot,setSlot,profile,pose,supported,zoomShelf,layer,contour}) {
  const shelf=regions[index];
  const {slots,x,y,right,back,z}=shelf;
  const {ribs,selected,change,limited,stale}=editor;
  const id=slots[slot],rib=ribs[id],included=selected.has(id);
  const shared=rib && regions.some(other=>other!==shelf && other.slots.includes(id));
  const fits=pose.fit!=='oversize';
  const dx=fits?(profile.width-pose.bounds[0])/2:0,dy=fits?(profile.depth-pose.bounds[1])/2:0;
  const range=(a,b)=>`${a.toFixed(2)}–${b.toFixed(2)}`;
  return <div className="shelf-check" role="group" aria-label="Shelf inspection">
    <div className="shelf-row">
      <strong>Shelf {index+1} of {regions.length}</strong>
      <Button size="sm" variant="outline" onClick={zoomShelf}>Focus shelf</Button>
      {regions.length>1 && <Button size="icon" variant="ghost" aria-label="Next shelf" onClick={()=>select((index+1)%regions.length)}><ChevronRight/></Button>}
    </div>
    <div aria-live="polite">
      <p>Striped underside · Z {z.toFixed(3)} mm</p>
      <p>{fits?'If centered on bed':'From model origin'} (mm)<br/>X {range(x+dx,right+dx)} · Y {range(y+dy,back+dy)}</p>
      {!supported ? <p>Turn on removable supports to check rib positions.</p>
        : stale ? <p>Confirm the saved layout warning before editing here.</p>
        : limited ? <p>Check support placement in your slicer.</p>
        : !rib ? <p>No bed rib reaches this shelf in this plan. Compare a local support starting on the model in your slicer.</p>
        : <>
          <p>{slots.filter(i=>selected.has(i)).length} of {slots.length} positions used under this shelf.</p>
          <p>{included?'Selected':'Proposed'} rib {slot+1} (circled) · top layer {Math.round(rib.h/profile.layer)} at {rib.h.toFixed(2)} mm · gap {(z-rib.h).toFixed(3)} mm</p>
          <p>Rib X {range(rib.x+dx,rib.x+rib.w+dx)} · Y {range(rib.y+dy,rib.y+rib.d+dy)}</p>
          {shared && <p>This whole rib also runs under another shelf on this layer.</p>}
        </>}
    </div>
    {rib && !stale && <div className="shelf-row">
      <Button size="sm" variant="outline" onClick={()=>{
        const next=new Set(selected);
        if (included) next.delete(id);else next.add(id);
        change(next);
      }}>{included?'Remove this rib':'Add this rib'}</Button>
      {slots.length>1 && <>
        <Button size="icon" variant="ghost" aria-label="Previous rib position" onClick={()=>setSlot((slot+slots.length-1)%slots.length)}><ChevronLeft/></Button>
        <Button size="icon" variant="ghost" aria-label="Next rib position" onClick={()=>setSlot((slot+1)%slots.length)}><ChevronRight/></Button>
      </>}
    </div>}
    <p>Projected positions only. Check bridge ends and actual paths in your slicer.</p>
    {fits && !stale && <SliceContact {...{shelf,pose,editor,layer,contour,slot}}/>}
  </div>;
}

function LayerView({pose,layer,setLayer,height,current,supported,editor,expanded=false}) {
  const [w,d]=pose.bounds;
  const {path}=current??{};
  const heat=current && editor.scan?.row.layer===layer?editor.scan:null;
  const {mode,setMode,selected,ribs,change,undo,canUndo,automatic}=editor;
  const [focus,setFocus]=useState(0);
  const [zoom,setZoom]=useState(null);
  const {region,setRegion,position,setPosition}=editor;
  const regions=current?.regions;
  const shelf=regions?.[region];
  const slot=position??Math.max(0,shelf?.slots.findIndex(i=>!selected.has(i))??0);
  const proposal=!editor.stale && ribs[shelf?.slots[slot]];
  const inspecting=shelf && !mode && (!zoom || zoom==='shelf');
  const clipId=useId();
  const zooming=zoom==='pick';
  const crop=zoom==='shelf' && shelf?shelfCrop():zoom?.crop??[0,0,w,d];
  useLayoutEffect(()=>{setZoom(null);setFocus(0);},[pose,supported,region]);
  useLayoutEffect(()=>{if (zoom==='shelf') setZoom(null);},[layer]);
  function shelfCrop() {
    let {x,y,right,back}=shelf;
    if (proposal) {
      x=Math.min(x,proposal.x);right=Math.max(right,proposal.x+proposal.w);
      y=Math.min(y,proposal.y);back=Math.max(back,proposal.y+proposal.d);
    }
    const pad=Math.max(right-x,back-y)*.1;
    return [x-pad,d-back-pad,right-x+2*pad,back-y+2*pad];
  }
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
    setZoom({crop:[left,top,w/5,d/5]});setFocus(0);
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
      {(editing || zoom) && <Button variant="ghost" size="icon" aria-label={zooming?'Cancel zoom':zoom?'Show whole layer':'Zoom into supports'} aria-pressed={!!zoom}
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
    {editing && editor.stored==='full' && <p className="rib-hint" role="status">This project holds {layoutLimit} edited setups. Editing here will replace the oldest one.</p>}
    {editing && editor.stored==='replaced' && <p className="rib-hint" role="status">The oldest of {layoutLimit} edited setups was replaced.</p>}
    {editing && <div className="rib-tools" role="group" aria-label="Edit supports">
      {['add','remove'].map(tool=><Button key={tool} size="sm" variant={mode===tool?'default':'outline'} aria-pressed={mode===tool} onClick={()=>{setFocus(0);setMode(mode===tool?null:tool);}}>{tool==='add'?'Add':'Remove'}</Button>)}
      <Button size="icon" variant="ghost" aria-label="Undo support edit" disabled={!canUndo} onClick={undo}><Undo2/></Button>
      <Button size="sm" variant="ghost" disabled={!selected.size} onClick={()=>{change(new Set());setMode('add');}}>Clear</Button>
    </div>}
    <div className="layer-paper">
      {path || overlay || heat || targets.length || zooming || inspecting ? <svg viewBox={crop.join(' ')} role={zooming || targets.length?'button':'img'} aria-label={zooming?'Choose zoom center':targets.length?`${adding?'Add':'Remove'} rib ${targets.indexOf(cursor)+1} of ${targets.length}. Use arrows to select and Enter to apply.`:`Layer ${layer} from above${overlay?', with removable supports':''}`}
        tabIndex={zooming || targets.length?0:undefined} onClick={zooming || targets.length?pick:undefined} onKeyDown={zooming || targets.length?key:undefined}>
        <defs><clipPath id={clipId}><rect x={crop[0]} y={crop[1]} width={crop[2]} height={crop[3]}/></clipPath>
          <pattern id={clipId+'-stripe'} patternUnits="userSpaceOnUse" width={crop[2]/40} height={crop[2]/40} patternTransform="rotate(45)">
            <rect width={crop[2]/40} height={crop[2]/40} fill="var(--accent)"/>
            <rect width={crop[2]/90} height={crop[2]/40} fill="var(--paper)"/>
          </pattern>
        </defs>
        <g clipPath={`url(#${clipId})`}>
          {path && <path d={path} fill="currentColor" fillRule="evenodd"/>}
          {overlay && <path data-supports="" d={overlay} fill="var(--rib)"/>}
          {inspecting && <path data-shelf="" d={shelf.path} fill={`url(#${clipId}-stripe)`}/>}
          {inspecting && proposal && <g data-projection="">
            <path d={supportPath(shelf.slots.filter(i=>selected.has(i)).map(i=>ribs[i]),d,0)} fill="var(--rib)"/>
            <rect x={proposal.x} y={d-proposal.y-proposal.d} width={proposal.w} height={proposal.d}
              fill="var(--rib)" stroke="var(--rib)" strokeWidth="1.5" vectorEffect="non-scaling-stroke"/>
            <g transform={`translate(${proposal.x+proposal.w/2},${d-proposal.y-proposal.d/2})`} fill="none">
              <circle r={Math.max(crop[2],crop[3])/28} stroke="var(--paper)" strokeWidth="4" vectorEffect="non-scaling-stroke"/>
              <circle r={Math.max(crop[2],crop[3])/28} stroke="var(--ink)" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
            </g>
          </g>}
          {heat && !mode && <g fill="none" strokeWidth="2">
            <path data-gaps="" stroke="var(--rib)" vectorEffect="non-scaling-stroke" d={heat.row.heat.map(([x,y,a,b])=>`M${x},${y}L${a},${b}`).join('')}/>
            {ribs[heat.id] && <path data-suggestion="" stroke="var(--ink)" strokeDasharray="3 2" vectorEffect="non-scaling-stroke" d={supportPath([ribs[heat.id]],d,0)}/>}
          </g>}
          {adding && targets.length>0 && <path className="rib-guides" d={supportPath(targets.map(i=>ribs[i]),d,height)}/>}
          {cursor!==undefined && <path className="rib-cursor" d={supportPath([ribs[cursor]],d,height)}/>}
        </g>
      </svg> : <span>{!current?'Slicing…':'Empty cross-section'}</span>}
    </div>
    <div className="layer-key" role="status">
      <span>Model</span>
      {heat && !mode && <div>Amber lines: projected gaps</div>}
      {inspecting && <div>Stripes: shelf{proposal?' · circle: projected rib':''}</div>}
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
    {!expanded && pose.undersides.length>0 && <div className="grid gap-1 px-3 pb-3" role="group" aria-label="Inspect flat undersides">
      <FieldDescription>Jump near a flat underside. Compare with the previous layer if available. Thin features can fall between slices. Check your slicer.</FieldDescription>
      <div className="flex flex-wrap gap-1">
        {pose.undersides.map(n=><Button key={n} size="sm" variant={n===layer?'default':'outline'} aria-current={n===layer?'step':undefined}
          onClick={()=>{setMode(null);setZoom(null);setLayer(n);}}>{n}</Button>)}
      </div>
    </div>}
    {current?.regions===null && <p className="rib-hint">Too many faces to highlight. Inspect the layer in your slicer.</p>}
    {inspecting && <ShelfCheck {...{regions,slot,pose,supported,layer}} contour={current.contour} zoomShelf={()=>setZoom('shelf')} profile={editor.profile} index={region}
      select={n=>{setRegion(n);setPosition(null);setZoom(null);}} setSlot={setPosition}
      editor={{...editor,change:next=>{setPosition(slot);change(next);}}}/>}
  </div>;
}

function restorePlan(plan,ids) {
  const automatic=plan.automatic instanceof Set?plan.automatic:new Set(Array.from({length:plan.automatic},(_,i)=>i));
  const history=[automatic];
  if (ids && validSelection(ids,plan.ribs.length)) history.push(new Set(ids));
  return {...plan,automatic,history,stale:!!ids && history.length===1};
}

function Study({model,factor,profile,mediaCurrent,setup,saveLayouts,exampleName}) {
  // Estimate-only changes update the price and mass below without restarting
  // the mesh worker or discarding the layer, selection and undo stack.
  const {nozzle,layer:step,width,depth,height:buildHeight,clearance}=profile;
  const job=useMemo(()=>({model,factor,profile:planningInputs(profile)}),
    [model,factor,nozzle,step,width,depth,buildHeight,clearance,setup]);
  const [result,setResult]=useState(null);
  const [slice,setSlice]=useState(null);
  const [saving,setSaving]=useState(false);
  const [supported,setSupported]=useState(false);
  const [plans,setPlans]=useState({});
  const [stored,setStored]=useState('preview');
  const [cached,setCached]=useState(true);
  const [mode,setMode]=useState(null);
  const [index,choose]=useState(0);
  const [layer,setLayer]=useState(1);
  const [region,setRegion]=useState(0);
  const [position,setPosition]=useState(null);
  const [scan,setScan]=useState(null);
  useLayoutEffect(()=>{setRegion(0);setPosition(null);},[job,index,layer]);
  const connection=useRef(null);
  const activeSetup=useRef(setup);
  useLayoutEffect(()=>{
    const session={id:0,exportId:0,evictions:new WeakMap()};
    if (activeSetup.current!==setup) setSupported(false);
    activeSetup.current=setup;
    setCached(true);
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
          const key=data.mesh && layoutKey(data.mesh,job.profile);
          session.mesh=data.mesh;
          const layouts=key?setup.layouts:[];
          const {saved,required,mismatches}=matchLayout(layouts,data.mesh,job.profile,data.options);
          session.layout={key,poses:{...saved?.poses}};
          if (Number.isInteger(saved?.index) && data.options[saved.index]) {
            choose(saved.index);
            setSupported(saved.enabled===true);
          }
          setStored(layoutStatus(session.layout,layouts,data.options[saved?.index??0]));
          const legacy=setup.legacy?.filter(item=>JSON.parse(item.key)[1]===data.mesh);
          setResult({job,...data,required,mismatches,legacy,unmatched:!(saved && hasEdits(saved)) && layouts.some(hasEdits)});
        }
        else if (data.plan) {
          const ids=session.layout.poses[data.index];
          const restored=restorePlan(data.plan,ids);
          if (exampleName && ids && !restored.stale) {
            // Reconfirm recovered example selections without autosaving a preview.
            const options=session.options.map(({label,bounds,fit})=>({label,bounds,fit}));
            saveLayouts(setup,setup.layouts,undefined,{mesh:session.mesh,options,confirmedIds:ids},true);
          }
          setPlans(prev=>({...prev,[data.index]:restored}));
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
      worker.postMessage({model:indices?{indices,positions,edges}:{edges,cubes},factor,profile:job.profile});
    } catch { fail(); }
    return ()=>{ connection.current=null;session.worker?.terminate(); };
  },[job]);
  const pose=result?.job===job && result.options?.[index];
  const height=pose && sectionHeight(pose,layer,profile.layer);
  const request=useMemo(()=>({pose,index,height,supported}),[pose,index,height,supported]);
  useLayoutEffect(()=>{
    if (!pose) return;
    const session=connection.current;
    session.request=request;
    session.options=result.options;
    session.worker.postMessage({index,layer,height,supported,id:++session.id});
  },[request]);
  if (result?.job!==job) return <p role="status">Comparing six orientations…</p>;
  if (result.error) return <p role="alert">Preview unavailable. Reopen this panel to retry.</p>;
  const {options,best}=result;
  const plan=supported?plans[index]:null;
  const current=slice?.request===request?{...slice,limited:plan?.limited}:null;
  const selected=plan?.history.at(-1)??noSelection;
  const hasRibs=selected.size>0;
  function cancel() { connection.current.exportId++;setSaving(false); }
  function remember(index,enabled,edit) {
    const session=connection.current,layout=session.layout;
    layout.index=index;layout.enabled=enabled;
    if (!layout.key) return setStored(false);
    const before=setup.layouts;
    let {layouts,replaced}=edit ? editPose(before,layout,options):{layouts:updatePreview(before,layout)};
    if (edit) {
      if (replaced && edit.selection) session.evictions.set(edit.selection,before.filter(hasEdits).at(-1));
      // Another pose can keep the new setup alive after Undo. Wait for an
      // edited slot instead of evicting a different setup to make room.
      if (session.pendingRestore && layouts.filter(hasEdits).length<layoutLimit) {
        // The displaced setup was oldest; existing edits keep their order.
        layouts=[...layouts,session.pendingRestore];
        session.pendingRestore=null;
      }
      // Eviction or restoration can change which setup supplies a pose.
      // Keep both future worker replies and already visited poses in sync.
      const {saved,mismatches}=matchLayout(layouts,result.mesh,job.profile,options);
      const previous=layout.poses,poses=saved?.poses??{};
      layout.poses=poses;
      setResult(prev=>({...prev,mismatches,unmatched:!hasEdits(layout) && layouts.some(hasEdits)}));
      setPlans(prev=>{
        const next={...prev};
        for (const [i,plan] of Object.entries(prev)) {
          if (previous[i]!==poses[i]) next[i]=restorePlan(plan,poses[i]);
        }
        return next;
      });
    }
    setStored(replaced?'replaced':layoutStatus(layout,layouts,options[index]));
    const poses=options.map(({label,bounds,fit})=>({label,bounds,fit}));
    setCached(saveLayouts(setup,layouts,undefined,{
      mesh:result.mesh,options:poses,confirmedIds:edit?layout.poses[index]:undefined,
    }));
  }
  function select(value) { cancel();choose(Number(value));remember(Number(value),supported);setLayer(1);setMode(null); }
  function change(next) {
    cancel();
    const session=connection.current;
    if (!next) session.pendingRestore??=session.evictions.get(plan.history.at(-1));
    const history=plan.stale && next===plan.automatic?[next]:next?[...plan.history.slice(-19),next]:plan.history.slice(0,-1);
    const poses=session.layout.poses;
    if (history.at(-1)===plan.automatic) delete poses[index];
    else poses[index]=[...history.at(-1)];
    setPlans(prev=>({...prev,[index]:{...plan,history,stale:false}}));
    remember(index,supported,{selection:next});
  }
  let grams=0,tallest;
  const tops=new Set();
  for (const i of selected) {
    const {w,d,h}=plan.ribs[i];
    tops.add(h);
    grams+=w*d*h*profile.density/1000;
    if (!tallest || h>tallest.h) tallest=plan.ribs[i];
  }
  const editor={mode,setMode,selected,ribs:plan?.ribs??[],change,undo:()=>change(),canUndo:plan?.history.length>1,automatic:plan?.automatic,grams,cost:grams*profile.price/1000,stored,profile,limited:plan?.limited,stale:plan?.stale,region,setRegion,position,setPosition};
  const missing=[index,...Object.keys(result.mismatches)].find(i=>result.mismatches[i] && !connection.current.layout.poses[i]);
  const required=result.mismatches[missing];
  const planning=supported && !plan;
  const fallback=missing===index && selected===plan?.automatic;
  const exportLabel=planning?'Planning supports…':!hasRibs?'Download oriented 3MF':
    fallback?'Download with automatic ribs':'Download supported 3MF';
  const heights=[...tops].sort((a,b)=>a-b);
  const inspect=heights.length<=5?heights:[0,1,2,3,4].map(i=>heights[Math.round(i*(heights.length-1)/4)]);
  const recovery=setup.legacy?.includes(result.legacy?.[0]) && recoverLayouts(setup.layouts,result.legacy,options);
  return <div className="grid min-w-0 gap-2 pb-3 text-sm tabular-nums">
    {recovery && <div className="grid gap-1">
      <FieldDescription>This tab has earlier support edits for this shape and size. Newer edits take priority.</FieldDescription>
      {recovery.overflow.length>0 && <FieldDescription>Only {layoutLimit} edited setups fit. Extra edits stay in this tab. To free a slot, restore automatic supports for all edited orientations in one setup, then return here.</FieldDescription>}
      <Button size="sm" variant="outline" disabled={recovery.overflow.length>0 && recovery.layouts===setup.layouts} onClick={()=>{
        saveLayouts(setup,recovery.layouts,{mesh:result.mesh,overflow:recovery.overflow});
      }}>Recover earlier supports</Button>
    </div>}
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
    {required && <FieldDescription>Saved ribs aren’t applied for {options[missing].label}. Check your printer settings: {required.nozzle} mm nozzle, {required.layer} mm layers, {required.width} × {required.depth} × {required.height} mm build volume and {required.clearance} mm clearance.</FieldDescription>}
    {result.unmatched && !required && stored!=='edited' && stored!=='replaced' && <FieldDescription>Other layouts are saved for a different shape or size. They aren’t applied here.</FieldDescription>}
    {plan?.stale && <div role="alert">Saved ribs don’t match this preview. Choose new ribs or confirm the automatic layout before exporting.
      <Button size="sm" variant="outline" onClick={()=>change(plan.automatic)}>Use automatic layout</Button>
    </div>}
    {connection.current.pendingRestore && <FieldDescription role="status">The replaced setup will return when an edited setup slot opens in this preview.</FieldDescription>}
    {supported && pose.fit!=='oversize' && <SliceOptimizer {...{job,options,index,select,editor,plans,layer}} regions={current?.regions} show={setScan} jump={n=>{setMode(null);setLayer(n);}}/>}
    <LayerView {...{pose,layer,setLayer,height,current,supported}} editor={{...editor,scan}}/>
    <FieldDescription className="flex flex-wrap justify-between gap-x-2 text-xs">
      <span>{profile.layer} mm per layer</span><span>{pose.bounds.map(n=>n.toFixed(2)).join(' × ')} mm</span>
    </FieldDescription>
    {saving ? <Button variant="outline" onClick={cancel}>Cancel oriented 3MF</Button> :
      <Button disabled={planning || pose.fit==='oversize' || plan?.stale || (supported && (!current || current.limited))} onClick={()=>{
        if (!mediaCurrent()) return;
        const session=connection.current;
        session.current=mediaCurrent;
        setSaving(true);session.worker.postMessage({save:true,index,supported:hasRibs,selected:[...selected],id:++session.exportId});
      }}><Download data-icon="inline-start"/>{exportLabel}</Button>}
    {planning ? <FieldDescription role="status">Checking support positions before export.</FieldDescription> : hasRibs ? <>
      {fallback && <FieldDescription>This 3MF uses {selected.size} automatic ribs instead of your saved edits.</FieldDescription>}
      <FieldDescription>Keep parts together. Set first and regular layers to {profile.layer} mm.</FieldDescription>
      <FieldDescription>Tallest rib: {tallest.h.toFixed(2)} mm high, {Math.min(tallest.w,tallest.d).toFixed(2)} mm across. Check first-layer paths and whether a brim joins ribs to the model.</FieldDescription>
      <FieldDescription>In the slicer, inspect the layers just above {heights.length>5?'these sample rib tops':'the rib tops'}: {inspect.map(h=>h.toFixed(2)).join(', ')} mm.</FieldDescription>
    </> : <FieldDescription>This oriented 3MF contains the model only, without ribs.</FieldDescription>}
    {pose.overhang>0 && <FieldDescription>
      {!pose.undersides.length && 'Thin features can fall between slices. Check your slicer. '}
      Inspect long bridges for unsupported ends and loose strands. Bed-only ribs can’t reach above lower parts. Compare slicer supports that can start on the model.
    </FieldDescription>}
    {!stored ? <FieldDescription role="alert">Can’t identify this mesh. Export before closing the preview.</FieldDescription> : (stored==='edited' || stored==='replaced') && <FieldDescription>{exampleName?'Save as new project to keep these edits.':'Support edits are part of this project. Wait for “Saved on this device” or download the project.'} {!supported && 'Turn supports on to review your edits.'}</FieldDescription>}
    {!cached && <FieldDescription role="alert">Tab recovery unavailable. Use My projects to reopen after saving.</FieldDescription>}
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
