import { useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { planeRows } from './plane-rows.mjs';

function Move({move,shelf,profile,pose,slot,rib,choose,busy}) {
  const {a,b,x,y,z,type,length,line}=move;
  const rows=planeRows(Math.round(z/profile.layer),profile.layer,move.rows);
  const dx=(profile.width-pose.bounds[0])/2,dy=(profile.depth-pose.bounds[1])/2;
  const left=Math.min(a-dx,x-dx,shelf.x),right=Math.max(a-dx,x-dx,shelf.right);
  const low=Math.min(b-dy,y-dy,shelf.y),high=Math.max(b-dy,y-dy,shelf.back);
  const pad=Math.max(right-left,high-low)*.07;
  const top=pose.bounds[1]-high;
  const xy=(x,y)=>`${x.toFixed(3)}, ${y.toFixed(3)}`;
  return <section className="slice-move">
    <strong>{type} · {length.toFixed(3)} mm</strong>
    {move.choices.length>1 && <select aria-label={`${type} move`} value={move.index} disabled={busy} onChange={e=>choose(Number(e.target.value))}>
      {move.choices.map((item,i)=><option key={item.line} value={i}>Line {item.line} · {item.length.toFixed(3)} mm</option>)}
    </select>}
    <svg viewBox={`${left-pad} ${top-pad} ${right-left+2*pad} ${high-low+2*pad}`} aria-hidden="true">
      <path d={shelf.path} fill="var(--accent)" opacity=".22"/>
      {rib && <rect x={rib.x} y={pose.bounds[1]-rib.y-rib.d} width={rib.w} height={rib.d} fill="var(--rib)" stroke="var(--rib)" vectorEffect="non-scaling-stroke"/>}
      <line x1={a-dx} y1={pose.bounds[1]-b+dy} x2={x-dx} y2={pose.bounds[1]-y+dy} stroke="var(--ink)" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
      <circle cx={a-dx} cy={pose.bounds[1]-b+dy} r={pad*.42} fill="var(--ink)"/>
    </svg>
    <p>Line {line} · Z {z} mm<br/>Start {xy(a,b)} → end {xy(x,y)}</p>
    <table>
      <caption>Shown move only · XY hits out of 1,001</caption>
      <thead><tr><th>Z (mm)</th><th>Any</th><th>Support</th><th>Ends hit</th></tr></thead>
      <tbody>{rows.map(r=><tr key={r.z}><td>{r.z}</td>
        {r.missing?<td colSpan={3}>No extrusion plane</td>:<>
          <td>{r.count}</td><td>{r.generated}</td><td>{r.start?r.end?'Both':'Start':r.end?'End':'Neither'}</td>
        </>}</tr>)}</tbody>
    </table>
    {!rows.length && <p>No extrusion planes in the comparison range.</p>}
    {rib && <p>Position {slot+1} at Z{rib.h.toFixed(2)}: {move.positions[slot]===null?'no matching plane in range.':`${move.positions[slot]}/1,001 hits from file paths inside the rib footprint.`}</p>}
  </section>;
}

export function SliceContact({shelf,pose,editor,layer,contour,slot}) {
  const {profile,ribs,selected}=editor;
  const input=useRef(null),worker=useRef(null);
  const [report,setReport]=useState(null);
  function reset() {
    worker.current?.terminate();worker.current=null;
    setReport(null);
  }
  useLayoutEffect(()=>{
    reset();
    return ()=>worker.current?.terminate();
  },[shelf,selected]);
  function compare(event) {
    const file=event.target.files[0];
    if (!file) return;
    event.target.value='';
    reset();
    const failed=()=>setReport({error:'Could not compare this slice. Choose another file.'});
    try {
      const reader=new Worker(new URL('./contact-worker.mjs',import.meta.url),{type:'module'});
      worker.current=reader;
      setReport({pending:true});
      reader.onmessage=({data})=>{
        if (worker.current!==reader) return;
        if (data.error) reader.terminate();
        setReport({...data,name:file.name});
      };
      reader.onerror=reader.onmessageerror=()=>{
        if (worker.current!==reader) return;
        reader.terminate();failed();
      };
      const slots=shelf.slots.map(i=>({...ribs[i],used:selected.has(i)}));
      reader.postMessage({file,setup:{profile,pose,shelf,layer,slots,contour,ribs}});
    } catch {reset();failed();}
  }
  function choose(group,index) {
    const indices=report.moves.map((move,i)=>group===i?index:move.index);
    setReport({...report,busy:true});
    worker.current.postMessage({indices});
  }
  return <details className="slice-contact" onToggle={event=>{if (!event.currentTarget.open) reset();}}>
    <summary>Compare sliced paths</summary>
    <p>Slice this export centered at 100% in PrusaSlicer. Use fixed {profile.layer} mm layers including the first, absolute E and text G-code. Read locally only, up to 24 MiB.</p>
    <input hidden type="file" ref={input} accept=".gcode" aria-label="Choose sliced G-code" onChange={compare}/>
    <div className="shelf-row">
      <Button size="sm" variant="outline" onClick={()=>input.current.click()}>Choose G-code</Button>
      {report && <Button size="sm" variant="ghost" onClick={reset}>{report.pending?'Cancel':'Dismiss'}</Button>}
    </div>
    {report?.pending && <p role="status">Checking slice…</p>}
    {report?.error && <p role="alert">{report.error}</p>}
    {report?.moves && <>
      <p role="status">File only: <bdi>{report.name}</bdi>. Confirm the same model and edits. Dimensions alone can’t identify a file.</p>
      {!report.matches && <p role="alert">Couldn’t align the file’s outer paths with this layer. Check rotation, centering and scale in the slicer before relying on these coordinates.</p>}
      {report.differs && <p role="alert">First-layer paths at this shelf’s rib positions differ from your selection. Check placement and re-slice.</p>}
      {!report.moves.length ? <p>No matching bridge or overhang midpoint on layer {layer}. Inspect nearby layers. This does not rule out unsupported paths.</p> : <>
        <p>Moves with midpoints over this shelf, longest first. Check shorter moves too. The dot marks the start. Move length is not unsupported span.</p>
        <p>Any includes model, ribs and slicer supports. Support counts only slicer-generated supports. Ends hit uses any path.</p>
        {report.moves.map((move,i)=><Move key={move.type} {...{move,shelf,pose,profile,slot}} rib={ribs[shelf.slots[slot]]} busy={report.busy} choose={index=>choose(i,index)}/>)}
        <p>Nominal bead overlap down to three layer heights below. Z differences are not air gaps. No proof of adhesion, stability or removal.</p>
      </>}
    </>}
  </details>;
}
