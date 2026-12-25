import {useLayoutEffect,useRef,useState} from 'react';
import {Button} from '@/components/ui/button';
import {FieldDescription} from '@/components/ui/field';

const mm=n=>`${n.toFixed(1)} mm`;
const summary=({missing,longest,ends,grams,time})=>`${mm(longest)} longest gap · ${ends} missed ends · ${mm(missing)} uncovered${grams?` · ${grams} g`:''}${time?` · ${time}`:''}`;
const same=(a,b)=>a.size===b.size && [...a].every(id=>b.has(id));

function GapMap({map}) {
  const canvas=useRef(null);
  useLayoutEffect(()=>{canvas.current.getContext('2d').drawImage(map,0,0);},[map]);
  return <figure>
    <canvas ref={canvas} width={map.width} height={map.height} role="img" aria-label="All sampled gaps projected onto the top view"/>
    <figcaption>All layers from above. Dark amber: gaps of 10 mm or longer. Light amber: shorter gaps.</figcaption>
  </figure>;
}

export function SliceOptimizer({job,options,index,select,editor,plans,layer,jump,show,regions}) {
  const {ribs,selected,change,profile,limited,stale}=editor;
  const pose=options[index];
  const input=useRef(null),worker=useRef(null);
  const [reports,setReports]=useState({});
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [rank,setRank]=useState(0);
  const [open,setOpen]=useState(false);
  const report=reports[index];
  const current=report && same(report.selected,selected) && !stale && !limited;
  const active=current && !busy && !error && open;
  const choice=active && report.add[rank];
  const row=active && report.layers.find(r=>r.layer===layer);
  const region=choice && choice.layer===layer?regions?.findIndex(r=>r.slots.includes(choice.id)):-1;
  const slot=region>=0?regions[region].slots.indexOf(choice.id):-1;
  const ranked=Object.keys(reports).map(Number).filter(i=>same(reports[i].selected,plans[i].history.at(-1)))
    .sort((a,b)=>reports[a].longest-reports[b].longest || reports[a].missing-reports[b].missing);
  function cancel() {
    worker.current?.terminate();worker.current=null;setBusy(false);
  }
  useLayoutEffect(()=>{
    setError('');setBusy(false);setRank(0);
    return ()=>{worker.current?.terminate();worker.current=null;};
  },[index,selected]);
  useLayoutEffect(()=>{
    show(row?{row,id:choice?.layer===layer?choice.id:null}:null);
    if (slot>=0) {editor.setRegion(region);editor.setPosition(slot);}
    return ()=>show(null);
  },[row,choice,layer,region,slot]);
  function scan(event) {
    const file=event.target.files?.[0];event.target.value='';
    if (!file) return;
    cancel();setBusy(true);setError('');
    try {
      const reader=new Worker(new URL('./optimize-slice-worker.mjs',import.meta.url),{type:'module'});
      worker.current=reader;
      function finish(data) {
        if (worker.current!==reader) return;
        cancel();
        if (data.error) {setError(data.error);return;}
        const before=report && {name:report.name,missing:report.missing,longest:report.longest,ends:report.ends,grams:report.grams,time:report.time};
        setReports(prev=>({...prev,[index]:{...data,selected,name:file.name,before}}));
        setRank(0);
        if (data.layers.length) jump(data.add[0]?.layer??data.layers[0].layer);
      }
      reader.onmessage=e=>finish(e.data);
      reader.onerror=()=>finish({error:'Scan failed. Try a smaller slice.'});
      const {indices,positions,cubes,edges}=job.model;
      reader.postMessage({file,model:indices?{indices,positions,edges}:{edges,cubes},factor:job.factor,profile:job.profile,pose,ribs,selected});
    } catch {cancel();setError('Could not start the local scan.');}
  }
  function apply(items,remove=false) {
    const next=new Set(selected);
    for (const {id} of items) {
      if (remove) next.delete(id);else next.add(id);
    }
    change(next);
  }
  const mass=items=>(items.reduce((sum,r)=>sum+r.volume,0)*profile.density/1000).toFixed(2);
  return <details className="slice-optimizer" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>Optimize for printing</summary>
    {!active && <FieldDescription>Scan all layers of one centered PrusaSlicer file locally. Use the current ribs, orientation and fixed layer height. For a plain file, clear the ribs first. Text G-code up to 24 MiB.</FieldDescription>}
    <input hidden type="file" ref={input} accept=".gcode" aria-label="Scan whole G-code" onChange={scan}/>
    <div className="flex flex-wrap gap-2">
      {busy?<Button size="sm" variant="outline" onClick={cancel}>Cancel scan</Button>:
        <Button size="sm" variant="outline" disabled={limited||stale||!plans[index]} onClick={()=>input.current.click()}>{report?'Compare re-slice':'Suggest supports'}</Button>}
      {(report||error) && !busy && <Button size="sm" variant="ghost" onClick={()=>{setError('');setReports({});setRank(0);}}>Clear scans</Button>}
    </div>
    {busy && <p role="status">Checking all extrusion planes…</p>}
    {error && <p role="alert">{error}</p>}
    {report && !current && !error && <p role="status">Layout changed. Export and re-slice to compare with <bdi>{report.name}</bdi>, or undo the edit.</p>}
    {active && <>
      <p role="status"><strong><bdi>{report.name}</bdi></strong> · {report.planes} extrusion planes · {report.moves} bridge and overhang moves</p>
      {report.before && <p>Before · <bdi>{report.before.name}</bdi><br/>{summary(report.before)}</p>}
      <p>{report.before?'After':'File'} · {summary(report)}</p>
      {report.before && <p>Uncovered length: {Math.abs(report.missing-report.before.missing)<.05?'unchanged':`${mm(Math.abs(report.missing-report.before.missing))} ${report.missing<report.before.missing?'less':'more'}`}. Check both files used the same slicer settings.</p>}
      {report.map && <GapMap map={report.map}/>}
      <FieldDescription>Gaps have no projected overlap in the three layer heights below, including slicer supports. Check the file and warnings in your slicer. Overlap cannot prove adhesion or stability.</FieldDescription>
      {!!report.layers.length && <label>Inspect by longest gap
        <select aria-label="Inspect scanned layer" value={row?layer:''} onChange={e=>jump(Number(e.target.value))}>
          <option value="" disabled>Choose layer</option>
          {report.layers.map(r=><option key={r.layer} value={r.layer}>Layer {r.layer} · {mm(r.longest)} · {r.ends} missed ends</option>)}
        </select>
      </label>}
      {row && <p>Layer {layer} · {row.moves} moves · {mm(row.missing)} uncovered{row.empty?' · No lower extrusion plane in range':''}</p>}
      {choice?<>
        <label>Ranked by span, missed ends and material
          <select aria-label="Suggested rib" value={rank} onChange={e=>{const i=Number(e.target.value);setRank(i);jump(report.add[i].layer);}}>
            {report.add.map((r,i)=><option key={r.id} value={i}>#{i+1} · Layer {r.layer} · up to {mm(r.mm)}</option>)}
          </select>
        </label>
        <p>{slot>=0?`Shelf ${region+1}, rib ${slot+1}`:'Dashed footprint'} on layer {choice.layer} · center X {(ribs[choice.id].x+(profile.width-pose.bounds[0]+ribs[choice.id].w)/2).toFixed(2)}, Y {(ribs[choice.id].y+(profile.depth-pose.bounds[1]+ribs[choice.id].d)/2).toFixed(2)} mm. Up to {mm(choice.mm)} across moves and {choice.ends} missed ends within reach.</p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={()=>apply([choice])}>Add #{rank+1} · +{mass([choice])} g</Button>
          {report.add.length>1 && <Button size="sm" variant="outline" onClick={()=>apply(report.add.slice(0,3))}>Add top {Math.min(3,report.add.length)} · +{mass(report.add.slice(0,3))} g</Button>}
        </div>
      </>:<p>No unused bed rib reaches a sampled gap.</p>}
      {report.trim.length?<Button size="sm" variant="outline" onClick={()=>apply(report.trim,true)}>Trim {report.trim.length} ribs · −{mass(report.trim)} g</Button>:<p>No redundant ribs found.</p>}
      <FieldDescription>Estimates use solid ribs and ideal footprints. Untagged surfaces may still need support. Undo restores the previous layout. Re-slice to check actual paths, time and material.</FieldDescription>
    </>}
    {ranked.length>0 && !busy && !error && <details>
      <summary>Orientation ranking · {ranked.length} of 6 scanned</summary>
      <div className="grid gap-1">
      <FieldDescription>Shortest maximum gap first, then least uncovered length. Bed adhesion is not scored. Switch orientations above and scan each matching file with the same settings.</FieldDescription>
      {ranked.map((i,n)=><div className="grid gap-1" key={i}>
        <Button variant={i===index?'secondary':'outline'} size="sm" disabled={i===index} onClick={()=>select(i)}>{n+1}. {options[i].label} · {mm(reports[i].longest)}</Button>
        <p>{reports[i].ends} missed ends{reports[i].grams && ` · ${reports[i].grams} g`}{reports[i].time && ` · ${reports[i].time}`}</p>
      </div>)}
      </div>
    </details>}
  </details>;
}
