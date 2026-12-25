import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { Copy, Download, RotateCcw } from 'lucide-react';
import { Pad, Proof } from './pad.jsx';
import { CustomFont } from './custom-font.jsx';
import { ARPreview } from './ar.jsx';
import { Printer,usePrinter } from './printer.jsx';
import { Preflight } from './preflight.jsx';
import { LayerStudy } from './layer-study.jsx';
import { Video } from './video.jsx';
import { Product,ExactSize,Optimize } from './making.jsx';
import { Library, SaveStatus, setHistoryPrinter } from './library.jsx';
import { examples } from './examples.mjs';
import { Alignment } from './align.jsx';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { fonts } from './alphabet.mjs';
import { cleanMessage, messageLimit, spacingLimit, printScales, finishes } from './settings.mjs';

const typefaces = Object.entries(fonts).map(([value, label]) => ({ value, label }));
typefaces.push({value:'upload',label:'Upload font…'});

function Transport({ degrees, label, cycling, rotate, setCycling }) {
  return <>
    <span id="rotation-label">Rotation</span>
    <Slider id="rotation" value={degrees} max={359} onValueChange={rotate}
      thumbProps={{ 'aria-labelledby': 'rotation-label', 'aria-valuetext': `${degrees} degrees, ${label.toLowerCase()}` }} />
    <FieldLabel className="min-h-11 whitespace-nowrap">
      <Switch id="cycle" checked={cycling} onCheckedChange={setCycling} />Auto-turn
    </FieldLabel>
  </>;
}

function Reading({ index, name, settings, revision, update, art, setArt, drafts, exampleName, projectKey }) {
  const active = art[index - 1];
  const [editing, setEditing] = useState(false);
  const [custom,setCustom]=useState(false);
  const cache = drafts[index-1];
  useEffect(() => {
    if (active) cache.artwork = active;
  }, [active,cache]);
  const initial = active ?? cache.artwork;
  function apply(item) {
    setEditing(false);
    setArt(index - 1, item);
  }
  const message = `message${index}`;
  const font = `font${index}`;
  function edit(event) {
    if (event.nativeEvent.isComposing) return;
    const input = event.currentTarget;
    const text = cleanMessage(input.value);
    if (text !== input.value) {
      const caret = cleanMessage(input.value.slice(0, input.selectionStart)).length;
      input.value = text;
      input.setSelectionRange(caret, caret);
    }
    update(message, text.trim());
  }
  return <FieldGroup className="min-w-0 gap-3">
    <div className="mt-3 grid gap-2">
      <span className="text-sm font-medium">{name}</span>
      <div className="art-actions" role="group" aria-label={`${name} input`}>
        <Button variant={active ? 'outline' : 'default'} aria-pressed={!active} aria-label={`${name} text`} onClick={() => active && setArt(index - 1, null)}>Text</Button>
        <Button variant={active ? 'default' : 'outline'} aria-pressed={!!active} aria-label={`${name} artwork`} onClick={() => setEditing(true)}>Artwork</Button>
      </div>
    </div>
    {active ?
      <Button variant="outline" className="h-24" aria-label={`Edit ${name} silhouette`} onClick={() => setEditing(true)}><Proof mask={active.mask} aspect={active.aspect} />Edit</Button>
    : <>
    <Field>
      <FieldLabel className="sr-only" htmlFor={message}>{name} message</FieldLabel>
      <Input key={revision} type="text" id={message} defaultValue={settings[message]} maxLength={messageLimit}
        autoComplete="off" autoCapitalize="characters" spellCheck={false} aria-describedby="text-help"
        onInput={edit} onCompositionEnd={edit} />
    </Field>
    <Field>
      <FieldLabel id={`${font}-label`} htmlFor={font}>{name} font</FieldLabel>
      <Select items={typefaces} value={settings[font]} onValueChange={value => value==='upload'?setCustom(true):update(font, value)}>
        <SelectTrigger id={font} aria-labelledby={`${font}-label`}><SelectValue /></SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          <SelectGroup>{typefaces.map(({ label, value }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectGroup>
        </SelectContent>
      </Select>
    </Field>
    </>}
    {custom && <CustomFont name={name} message={settings[message]} close={()=>setCustom(false)} edit={item=>{setCustom(false);setEditing(item);}}/>}
    {editing && <Pad name={name} initial={editing===true?initial:editing} apply={apply} draftKey={[projectKey,exampleName,name].filter(Boolean).join(':')} close={() => setEditing(false)} />}
  </FieldGroup>;
}

function Check({ id, checked, disabled = false, update, children }) {
  return <Field orientation="horizontal" data-disabled={disabled}>
    <Checkbox id={id} checked={checked} disabled={disabled} onCheckedChange={value => update(id, value)} />
    <FieldLabel className="min-h-10" htmlFor={id}>{children}</FieldLabel>
  </Field>;
}

function Lettering({settings,index,update}) {
  const name=index===1?'Front':'Side';
  const letters=[...settings[`message${index}`]];
  const key=`offsets${index}`;
  const offsets=(settings[key] || '').padEnd(letters.length,'4');
  const [selection,select]=useState(1);
  const choices=letters.flatMap((letter,i)=>i && letter!==' '?[{value:i,label:`${i+1} · ${letter}`}]:[]);
  const at=choices.some(c=>c.value===selection)?selection:choices[0]?.value;
  return <div className="grid gap-2">
    <Check id={`weight${index}`} checked={!!settings[`weight${index}`]} update={update}>{name} · Heavier strokes</Check>
    {at && <>
      <FieldLabel htmlFor={key}>{name} letter position</FieldLabel>
      <Select items={choices} value={at} onValueChange={select}>
        <SelectTrigger id={key}><SelectValue /></SelectTrigger>
        <SelectContent><SelectGroup>{choices.map(({value,label})=><SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectGroup></SelectContent>
      </Select>
      <div className="flex items-center gap-3 text-sm">Left
        <Slider min={0} max={8} value={Number(offsets[at])} thumbProps={{'aria-label':`${name} letter offset`}} onValueChange={value=>{
          const next=offsets.slice(0,at)+value+offsets.slice(at+1);
          update(key,next.replace(/4+$/,''));
        }}/>Right
        <Button size="sm" variant="ghost" onClick={()=>update(key,'')}>Center all</Button>
      </div>
    </>}
  </div>;
}

function Finish({ settings, update, art }) {
  const color = useRef(null);
  return <details>
    <summary>Finish options</summary>
    <FieldGroup className="gap-2 pb-3">
      <Field className="gap-0">
        <div className="flex justify-between"><span id="spacing-label">Letter spacing</span><output id="spacing-value" aria-live="off">{settings.spacing}</output></div>
        <Slider id="spacing" max={spacingLimit} step={0.01} value={settings.spacing}
          thumbProps={{ 'aria-labelledby': 'spacing-label' }} onValueChange={(value,event) => update('spacing', value, event.reason)}
          onValueCommitted={()=>update('spacing-end')} />
      </Field>
      {art.map((item,i)=>!item && <Lettering key={i} settings={settings} index={i+1} update={update}/>)}
      {!art.every(Boolean) && <FieldDescription>The first letter stays fixed. Editing the message resets letter positions.</FieldDescription>}
      <Field orientation="horizontal">
        <FieldLabel htmlFor="color">Color</FieldLabel>
        <Input type="color" id="color" ref={color} value={settings.color ?? '#3257dc'}
          onInput={event => update('color', event.currentTarget.value)} onChange={() => {}} />
        <Button id="reset-color" variant="outline" disabled={!settings.color} onClick={() => {
          update('color', null);
          color.current.focus();
        }}><RotateCcw data-icon="inline-start" />Reset color</Button>
      </Field>
      {Object.entries(finishes).map(([key,values])=><Field key={key} className="gap-1">
        <FieldLabel htmlFor={key}>{key[0].toUpperCase()+key.slice(1)}</FieldLabel>
        <Select items={values.map(value=>({label:value,value}))} value={settings[key] ?? values[0]} onValueChange={v=>update(key,v)}>
          <SelectTrigger id={key}><SelectValue/></SelectTrigger>
          <SelectContent><SelectGroup>{values.map(v=><SelectItem key={v} value={v}>{v}</SelectItem>)}</SelectGroup></SelectContent>
        </Select>
      </Field>)}
    </FieldGroup>
  </details>;
}

const scaleOptions = printScales.map(value => ({ value, label: `${value}%` }));
const nozzleKey='doubletake:nozzle';
function savedNozzle() {
  try {
    const value=Number(localStorage.getItem(nozzleKey));
    if (value>=0.1 && value<=2) return value;
  } catch { /* Storage is optional. */ }
  return 0.4;
}

function PostProof({model,axis,label,selected}) {
  const width = model.edges[axis*2][1], height = model.edges[1][1];
  const post = model.islands[selected].post;
  const center = axis ? post.z : post.x;
  const path = model.projections[axis].map(loop=>`M${loop.join('L')}Z`).join('');
  return <figure className="min-w-0 text-center text-xs">
    <svg viewBox={`0 0 ${width} ${height}`} className="h-14 w-full overflow-visible" aria-hidden="true">
      <path transform={`translate(0 ${height}) scale(1 -1)`} fill="var(--accent)" fillRule="evenodd" d={path}/>
      <rect x={center-post.radius} width={2*post.radius} y={height-post.top} height={post.top-post.start} fill="#ffbb63"/>
      <circle cx={center} cy={height-(post.start+post.top)/2} r={width*.045} fill="none" stroke="var(--floating)" strokeWidth="1.5" vectorEffect="non-scaling-stroke"/>
    </svg><figcaption>{label}</figcaption>
  </figure>;
}

function useSections(model) {
  const [report,set]=useState(null);
  useEffect(()=>{
    if (!model) return;
    let worker,closed=false;
    const finish=data=>{
      if (closed) return;
      closed=true;
      worker?.terminate();
      set({model,...data});
    };
    const fail=()=>finish({error:true});
    try {
      worker=new Worker(new URL('./section-worker.mjs',import.meta.url),{type:'module'});
      worker.onmessage=({data})=>finish(data);
      worker.onerror=worker.onmessageerror=fail;
      worker.postMessage(model);
    } catch { fail(); }
    return ()=>{closed=true;worker?.terminate();};
  },[model]);
  return report?.model===model ? report : null;
}

function PrintAdvice({report,factor,nozzle}) {
  if(!report) return <FieldDescription>Sampling cross-sections…</FieldDescription>;
  if(report.error || report.thin==null) return <FieldDescription>Sampling unavailable. Inspect the layer preview in your slicer.</FieldDescription>;
  const thin=report.thin*factor, neck=report.neck, area=report.overhang*factor**2;
  return <div className="grid gap-2 py-2 text-sm" id="print-advice">
    <strong>Layer preview estimates</strong>
    <p>Thin sections · {thin.toFixed(2)} mm. {thin<2*nozzle?`Below two ${nozzle} mm lines. Try heavier strokes or a larger scale.`:'Check isolated fine edges in the slicer.'}</p>
    {neck && <p>Possible weak connection · {(neck.area*factor**2).toFixed(2)} mm² at {(neck.height*factor).toFixed(1)} mm up. Inspect this layer and thicken the join.</p>}
    {area>.1 && <p>Steep overhangs · {area.toFixed(1)} mm² projected. Check bridges and supports under these faces.</p>}
    <FieldDescription>Sampled widths and horizontal sections can miss small features. Downward faces beyond 45° may need support. Verify in your slicer.</FieldDescription>
  </div>;
}

function PrintCheck({ settings, update, print, inspect, dimensions,art,revision,url,finished,mediaCurrent,setup,saveLayouts,exampleName }) {
  const [nozzle,setNozzle]=useState(savedNozzle);
  const belowReference=mm=>mm<nozzle-1e-8;
  function onNozzle(value) {
    setNozzle(value);
    try { localStorage.setItem(nozzleKey,String(value)); } catch { /* Keep this session usable. */ }
  }
  const printer=usePrinter(nozzle,onNozzle);
  useLayoutEffect(()=>setHistoryPrinter(printer.profile,finished,print.factor),[printer.profile,finished,print.factor]);
  const report=useSections(settings.smooth?finished:print.sample);
  const [inches,setInches]=useState(false);
  const focusPost = useRef(false);
  const postAction = useRef(null);
  useLayoutEffect(()=>{
    if (!focusPost.current || print.smoothing) return;
    focusPost.current=false;
    if (print.open && document.activeElement===document.body) postAction.current?.focus();
  });
  function changePost(action) {
    focusPost.current=true;
    action();
  }
  const factor = print.factor;
  const run = dimensions && dimensions.narrowest * factor;
  const narrow = dimensions && belowReference(run);
  const suggestion = narrow && printScales.find(percent => !belowReference(dimensions.narrowest * percent / 100));
  const { parts, floating, notes, available, open } = print;
  const atLimit = print.islands?.filter(p=>p.attached).length>=12;
  const summary = floating ? `${floating} floating` : parts ? `${parts} ${parts === 1 ? 'part' : 'parts'}` : '';
  return <><details id="print-check" open={open} onToggle={event => inspect(event.currentTarget.open)}>
    <summary>Print Check <span id="print-summary" data-floating={floating || undefined}>{summary}</span></summary>
    {print.invalidPosts && <Button variant="outline" onClick={()=>update('clear-posts')}>Remove unmatched posts</Button>}
    {settings.smooth && !print.preview && <Product settings={settings} update={update} factor={factor}/>}
    {print.smoothing ? <p role="status">Shaping curves…</p> : parts ? <div className="pb-3">
      <dl className="print-stats">
        <div><dt>Solid parts</dt><dd id="print-parts">{parts}</dd></div>
        <div><dt>Floating parts</dt><dd id="print-floating" data-floating={floating || undefined}>{floating}</dd></div>
        {print.bounds && <div className="col-span-2"><dt>Width × depth × height</dt><dd id="print-bounds">{print.bounds.map(n=>(n*factor).toFixed(2)).join(' × ')} mm</dd></div>}
        {dimensions && <>
          <div><dt>Bed contact</dt><dd id="bed-contact">{(dimensions.contact * factor ** 2).toFixed(2)} mm²</dd></div>
          <div><dt>Narrowest XY run</dt><dd id="xy-run">{narrow && run.toFixed(3)===nozzle.toFixed(3) ? `<${nozzle.toFixed(3)}` : run.toFixed(3)} mm</dd></div>
          <div className="col-span-2"><dt>Width × depth × height</dt><dd id="print-bounds">{dimensions.bounds.map(n => (n * factor).toFixed(2)).join(' × ')} mm</dd></div>
        </>}
      </dl>
      <FieldDescription id="print-note" role="status">{notes}</FieldDescription>
      {!!print.islands?.length && <FieldSet className="gap-2 py-2">
        <FieldLegend>Attach floating parts</FieldLegend>
        <FieldDescription>Each post becomes part of the print and can change both views. Editing the shape resets the posts.</FieldDescription>
        {atLimit && <FieldDescription>12 posts used. Remove a post before attaching another part.</FieldDescription>}
        {print.preview ? <>
          <p role="status" className="text-sm">Preview · Part {print.selectedPart+1} · {(0.8*factor).toFixed(2)} mm post</p>
          <div className="grid grid-cols-2 gap-2">
            <PostProof model={print.preview} selected={print.selectedPart} axis={0} label="Front"/>
            <PostProof model={print.preview} selected={print.selectedPart} axis={1} label="Side"/>
          </div>
          <div className="flex gap-2">
            <Button ref={postAction} onClick={()=>changePost(()=>print.resolvePreview(true))}>Keep post</Button>
            <Button variant="outline" onClick={()=>changePost(()=>print.resolvePreview(false))}>Cancel</Button>
          </div>
        </> : print.islands.map(({id,min,attached},i) => <div key={id} className="flex items-center justify-between gap-2 text-sm">
          <Button size="sm" variant="ghost" aria-pressed={print.selectedPart===i} onClick={()=>print.selectPart(i)}>Part {i+1} · {(2*min[1]*factor).toFixed(1)} mm up</Button>
          <Button size="sm" disabled={!attached && atLimit} aria-label={`${attached?'Remove post from':'Preview post for'} part ${i+1}`} variant="outline"
            ref={print.selectedPart===i ? postAction : null} onClick={()=>changePost(()=>print.togglePost(id))}>{attached?'Remove post':'Preview post'}</Button>
        </div>)}
      </FieldSet>}
      {print.postNote && <FieldDescription role="status">{print.postNote}</FieldDescription>}
      {!settings.product && <FieldSet className="gap-0 py-2">
        <FieldLegend className="sr-only">Print adjustments</FieldLegend>
        {settings.smooth ? <Check id="base" checked={settings.base} update={update}>Add a flat base</Check> : Object.entries({ repair: 'Remove redundant floating parts', bridge: 'Connect parts within the silhouettes', base: 'Add a base to join grounded parts' }).map(([id, text]) =>
          <Check key={id} id={id} checked={settings[id]} disabled={!settings[id] && !available[id]} update={update}>{text}</Check>)}
      </FieldSet>}
      <Field className="mb-3">
        <FieldLabel id="scale-label" htmlFor="print-scale">Print and preview scale</FieldLabel>
        <Select items={scaleOptions} value={settings.target?null:settings.printScale} onValueChange={value => update('printScale', value)}>
          <SelectTrigger id="print-scale" aria-labelledby="scale-label"><SelectValue placeholder="Custom size" /></SelectTrigger>
          <SelectContent alignItemWithTrigger={false}><SelectGroup>{scaleOptions.map(({value,label}) =>
            <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectGroup></SelectContent>
        </Select>
      </Field>
      {(print.bounds || dimensions) && <ExactSize key={`${revision}:${settings.target}`} settings={settings} update={update} bounds={print.bounds??dimensions.bounds} factor={factor} inches={inches} setInches={setInches}/>}
      {settings.target && print.unsafeScale && print.nearestScale && print.bounds && <div className="grid gap-1 pb-3">
        <FieldDescription>Resetting to {print.nearestScale}% removes the lock and changes {['width','depth','height'][settings.target[0]]} to {(print.bounds[settings.target[0]]*print.nearestScale/100).toFixed(2)} mm.</FieldDescription>
        <Button variant="outline" onClick={()=>update('printScale',print.nearestScale)}>Use {print.nearestScale}% instead</Button>
      </div>}
      {print.sample && print.optimize && <Optimize key={`${revision}:${url}`} settings={settings} art={art} apply={print.optimize}/>}
      {dimensions?.starts > 0 && <FieldDescription id="print-starts">
        {dimensions.starts === 1 ? '1 region starts' : `${dimensions.starts} regions start`} above the bed with no material directly below in the model grid. Check these areas for supports in your slicer.
      </FieldDescription>}
      {narrow && <FieldDescription id="scale-hint">
        Some details are narrower than a {nozzle} mm nozzle. {suggestion
          ? `At ${suggestion}%, the narrowest XY run is ${(dimensions.narrowest * suggestion / 100).toFixed(3)} mm. Check bed fit and the layer preview.`
          : `Even at 500%, the narrowest XY run is below ${nozzle} mm. Try thicker strokes or simpler shapes.`}
      </FieldDescription>}
      {print.sample && !print.unsafeScale && <LayerStudy model={print.sample} factor={factor} profile={printer.profile} mediaCurrent={mediaCurrent} setup={setup} saveLayouts={saveLayouts} exampleName={exampleName}/>}
      {print.sample && <PrintAdvice report={report} factor={factor} nozzle={nozzle}/>}
      {print.sample && <Printer model={print.sample} factor={factor} printer={printer} unsafe={print.unsafeScale}/>}
      <FieldDescription>{settings.smooth ? 'Exact grid runs and grid repairs are available in Pixel mode.' : 'Bed contact measures the STL footprint. Check adhesion, overhangs and supports in your slicer.'}</FieldDescription>
    </div> : <p id="print-empty">Enter both messages to check the print.</p>}
  </details>
  {finished && <Preflight {...{printer,print,factor,update,dimensions,finished}} report={settings.smooth?report:null} lock={print.unsafeScale?settings.target:null} bounds={print.bounds??dimensions.bounds}
    editPrinter={()=>{
      inspect(true);
      requestAnimationFrame(()=>{
        const panel=document.querySelector('#printer details');
        if (panel) panel.open=true;
        document.getElementById('printer-profile')?.focus();
      });
    }}
    editSize={()=>{
      inspect(true);
      requestAnimationFrame(()=>document.getElementById('millimeters')?.focus());
    }}/>}
  </>;
}

function viewSculpture() {
  const stage = document.getElementById('stage');
  if (document.getElementById('work').classList.contains('editing')) document.getElementById('edit').click();
  stage.focus({ preventScroll: true });
  stage.scrollIntoView({ block: 'nearest', behavior: 'instant' });
}

function Actions({ snapshot, currentShare, download, downloadLoop, canExport, unsafeScale, mediaCurrent, children }) {
  const [copy, setCopy] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [fileName,setFileName]=useState('');
  const pending=useRef(null);
  // Snapshot identity changes even when two edits restore the same URL.
  const latest = useRef(0);
  const { url } = snapshot;
  const status = copy?.snapshot === snapshot && copy.ok ? 'Link copied.' : '';
  const message = result?.snapshot === snapshot ? result.message : '';
  async function share() {
    const target = currentShare();
    if (!target.url) return;
    const request = ++latest.current;
    setCopy(null);
    let ok = false;
    try {
      await navigator.clipboard.writeText(target.url);
      ok = true;
    } catch { /* Offer manual copying for the same edit. */ }
    if (latest.current === request && currentShare() === target) setCopy({snapshot:target, ok});
  }
  async function save(kind='STL') {
    if (pending.current) return;
    const controller=new AbortController();
    pending.current=controller;
    const target = currentShare();
    setBusy(kind);
    setFileName('');
    setResult(null);
    try {
      await (kind==='GIF' ? downloadLoop() : download(kind,controller,setFileName));
      if (currentShare() === target) setResult({snapshot:target, message:kind==='proof sheet'?'Proof sheet ready.':`${kind} ready.`});
    } catch (error) {
      const active = currentShare();
      if (error?.name==='AbortError') {
        setResult({snapshot:active,message:`${kind} export canceled.`});
        return;
      }
      setResult({snapshot:active, message:active === target ? `Could not create the ${kind}. Try again.` : `The earlier ${kind} export failed.`});
    } finally {
      pending.current=null;
      setBusy(false);
    }
  }
  return <>
    <div className="actions">
      <Button id="share" variant="outline" disabled={!url} onClick={share}><Copy data-icon="inline-start" />Copy link</Button>
      <Button id="export" aria-describedby="standard-print-files" disabled={!!busy || !canExport || !!unsafeScale} onClick={()=>save()}><Download data-icon="inline-start" />Download STL</Button>
    </div>
    <Button id="three-mf" aria-describedby="standard-print-files" className="mt-2 w-full" variant="outline" disabled={!!busy || !canExport || !!unsafeScale} onClick={()=>save('3MF')}><Download/>Download 3MF · upright only</Button>
    <FieldDescription id="standard-print-files">STL and 3MF here omit supports. For your orientation and ribs, download from Print Check → Orientation &amp; layer preview.</FieldDescription>
    {busy && fileName && <p role="status" className="mt-2 text-sm [overflow-wrap:anywhere]">Exporting <strong>{fileName}</strong> as it was when you started.</p>}
    {busy && busy!=='GIF' && <Button className="mt-2 w-full" variant="outline" onClick={()=>pending.current?.abort()}>Cancel {busy} export</Button>}
    <Button id="proof-sheet" className="mt-2 w-full" variant="outline" disabled={!!busy || !canExport} onClick={()=>save('proof sheet')}><Download/>Download proof sheet · PNG</Button>
    <div className="contents" onClickCapture={event=>{
      // A text edit queues geometry for the next frame. Recheck before a
      // gesture starts an export or an immersive session on the old model.
      if (event.target.closest('#ar-start,#ar-download,#download-video') && !mediaCurrent()) event.stopPropagation();
    }}>
      <Button id="gif" className="mt-2 w-full" variant="outline" disabled={!!busy || !canExport} onClick={()=>save('GIF')}><Download/>Download reveal · GIF</Button>
      {children}
    </div>
    <p id="status" role="status">{[status, busy ? `Preparing ${busy}…` : message].filter(Boolean).join(' ')}</p>
    <Button id="view-sculpture" variant="ghost" onClick={viewSculpture} aria-controls="stage">
      View sculpture
    </Button>
    {copy?.snapshot === snapshot && !copy.ok && <Field className="mt-2">
      <FieldLabel htmlFor="share-url">Copy this link</FieldLabel>
      <Input id="share-url" type="url" value={url} readOnly autoFocus onFocus={event => event.currentTarget.select()} />
    </Field>}
  </>;
}

function revealReturnError(node) {
  node?.scrollIntoView({block:'nearest'});
}

function Workbench(props) {
  const { settings, linked, update, example, print, download } = props;
  return <>
    <div role="group" aria-label="Sculpture style" className="flex items-center gap-1">
      <span className="mr-auto text-sm font-medium">Sculpture style</span>
      {[true,false].map(smooth => <Button key={String(smooth)} size="sm" aria-pressed={settings.smooth === smooth}
        variant={settings.smooth === smooth ? 'default' : 'outline'} onClick={()=>update('smooth',smooth)}>{smooth ? 'Smooth' : 'Pixel'}</Button>)}
    </div>
    <FieldGroup className="grid grid-cols-2 gap-3">
      <Reading key={`front-${props.revision}`} {...props} index={1} name="Front" />
      <Reading key={`side-${props.revision}`} {...props} index={2} name="Side" />
    </FieldGroup>
    {props.warning && <p role="alert" className="art-warning">{props.warning}</p>}
    {!!props.conflicts.length && <Alignment key={props.url} settings={settings} art={props.art} conflicts={props.conflicts} apply={props.applyFixes} />}
    {!props.art.every(Boolean) && <FieldDescription id="text-help">Letters A to Z and spaces, up to {messageLimit} characters each.</FieldDescription>}
    {!props.art.some(Boolean) && <Check id="link-fonts" checked={linked} update={update}>Use the same font on both sides</Check>}
    <Library capture={props.capture} restore={props.restore} exampleLayouts={props.exampleName && props.setup.layouts.length>0} shaping={props.print.smoothing} />
    <SaveStatus />
    <details className="examples" open>
      <summary>Examples</summary>
      <FieldDescription className="pb-2">Each view needs an outline. Pair two image cutouts, or draw the side you want to see when you turn the front.</FieldDescription>
      <div className="grid grid-cols-2 gap-2 pb-2">
        {Object.entries(examples).filter(([,item])=>item.art).map(([pair,{title,art,inspect}])=>
          <Button key={pair} variant="outline" className="h-auto flex-col gap-1 py-3" aria-pressed={!props.customized && props.exampleName===pair} onClick={()=>example(pair)}>
            <span className="flex h-10 gap-2 text-primary" aria-hidden="true">{art.map(({mask,aspect},i)=><Proof key={i} mask={mask} aspect={aspect}/>)}</span>
            {title}<span className="text-xs text-muted-foreground">{inspect?'Attach two parts':art[1].kind==='draw'?'Image + drawing':'Image + image'}</span>
          </Button>)}
      </div>
      <div className="flex flex-wrap gap-2 pb-3">
        <Button variant="outline" onClick={() => example('ECHO/QUIET')}>Echo / Quiet</Button>
        <Button variant="outline" onClick={() => example('GROW/BLOOM', { inspect: true, angle: 15, font: 'classic', pixel: true })}>Grow / Bloom</Button>
        <Button variant="outline" onClick={() => example('HELLO/WORLD', { inspect: true })}>Hello / World</Button>
        <Button variant="outline" onClick={() => example('DOUBLE/TAKE', { inspect: true })}>Double / Take</Button>
        <Button variant="outline" onClick={() => example('GOOD MORNING/GOOD NIGHT')}>Good Morning / Good Night</Button>
      </div>
      {props.customized ? <FieldDescription role="status">Customized example. In My projects, choose Save as new project to keep your edits. Shared links omit support layouts.</FieldDescription> : examples[props.exampleName] && <FieldDescription role="status">{examples[props.exampleName].caption}</FieldDescription>}
      {props.restoredCheckpoint && <FieldDescription>Return restores the fitted outlines. Source photos and editing history stayed in the previous session.</FieldDescription>}
      {props.returnToWork && <Button variant="ghost" onClick={props.returnToWork}><RotateCcw/>Return to my work</Button>}
      {props.returnBlocked && <p role="alert" className="art-warning" ref={revealReturnError}>Couldn’t return yet. Try again in a moment.</p>}
    </details>
    <Separator />
    <Finish settings={settings} update={update} art={props.art} />
    <Separator />
    <PrintCheck {...props} />
    <Separator />
    {props.addressStale && <FieldDescription role="status">The address bar is out of date. In My projects, choose Download current project before reloading.</FieldDescription>}
    {print.unsafeScale && !settings.target && <div role="alert" className="art-warning">
      The STL loses detail at {settings.printScale}%. {print.nearestScale ?
        <Button variant="outline" onClick={()=>update('printScale',print.nearestScale)}>Use {print.nearestScale}% instead</Button> : 'Try a base, adjust the shape or choose Pixel.'}
    </div>}
    <Actions mediaCurrent={props.mediaCurrent} snapshot={props.snapshot} currentShare={props.currentShare} download={download} downloadLoop={props.downloadLoop} unsafeScale={print.unsafeScale} canExport={!!props.finished}>
      <Video model={props.finished} finish={settings}/>
      <ARPreview model={props.finished} factor={print.factor} finish={settings}/>
    </Actions>
  </>;
}

// Keep the camera's animation frames independent of the editor and its open menus.
const cameraRoot = createRoot(document.getElementById('transport'));
const editorRoot = createRoot(document.getElementById('workbench'));
export const showTransport = props => cameraRoot.render(<Transport {...props} />);
let previousMedia;
export function showWorkbench(props) {
  const {finished,settings:{color,material,lighting,environment}}=props;
  const media=finished && [finished,color,material,lighting,environment,props.print.factor];
  const invalidate=previousMedia && previousMedia.some((value,i)=>value!==media?.[i]);
  previousMedia=media;
  const render=()=>editorRoot.render(<Workbench {...props} />);
  // Commit layout-effect cleanup before an already queued recorder callback.
  if (invalidate) flushSync(render);
  else render();
}
