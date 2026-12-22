import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Copy, Download, RotateCcw, Pencil, ImagePlus, Type } from 'lucide-react';
import { Pad, Proof } from './pad.jsx';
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
import { cleanMessage, messageLimit, spacingLimit, printScales } from './settings.mjs';

const typefaces = Object.entries(fonts).map(([value, label]) => ({ value, label }));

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

function Reading({ index, name, settings, revision, update, art, setArt, drafts, exampleName }) {
  const active = art[index - 1];
  const [kind, open] = useState(null);
  const cache = drafts[index-1];
  useEffect(() => {
    if (active) cache[active.kind] = active;
  }, [active,cache]);
  const initial = active?.kind === kind ? active : cache[kind];
  function apply(item) {
    cache[item.kind] = item;
    open(null);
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
    {active ? <>
      <FieldLabel>{name} {active.kind === 'draw' ? 'drawing' : 'image'}</FieldLabel>
      <Button variant="outline" className="h-24" aria-label={`Edit ${name} silhouette`} onClick={() => open(active.kind)}><Proof mask={active.mask} aspect={active.aspect} />Edit</Button>
    </> : <>
    <Field>
      <FieldLabel htmlFor={message}>{name} message</FieldLabel>
      <Input key={revision} type="text" id={message} defaultValue={settings[message]} maxLength={messageLimit}
        autoComplete="off" autoCapitalize="characters" spellCheck={false} aria-describedby="text-help"
        onInput={edit} onCompositionEnd={edit} />
    </Field>
    <Field>
      <FieldLabel id={`${font}-label`} htmlFor={font}>{name} font</FieldLabel>
      <Select items={typefaces} value={settings[font]} onValueChange={value => update(font, value)}>
        <SelectTrigger id={font} aria-labelledby={`${font}-label`}><SelectValue /></SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          <SelectGroup>{typefaces.map(({ label, value }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectGroup>
        </SelectContent>
      </Select>
    </Field>
    </>}
    <div className="art-actions">
      {active && <Button variant="outline" aria-label={`${name} text`} onClick={() => setArt(index - 1, null)}><Type />Text</Button>}
      {active?.kind !== 'draw' && <Button variant="outline" aria-label={`${name} draw`} onClick={() => open('draw')}><Pencil />Draw</Button>}
      {active?.kind !== 'image' && <Button variant="outline" aria-label={`${name} image`} onClick={() => open('image')}><ImagePlus />Image</Button>}
    </div>
    {kind && <Pad {...{ kind, name, initial, apply }} draftKey={exampleName ? `${exampleName}:${name}` : name} close={() => open(null)} />}
  </FieldGroup>;
}

function Check({ id, checked, disabled = false, update, children }) {
  return <Field orientation="horizontal" data-disabled={disabled}>
    <Checkbox id={id} checked={checked} disabled={disabled} onCheckedChange={value => update(id, value)} />
    <FieldLabel className="min-h-10" htmlFor={id}>{children}</FieldLabel>
  </Field>;
}

function Finish({ settings, update }) {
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
      <Field orientation="horizontal">
        <FieldLabel htmlFor="color">Color</FieldLabel>
        <Input type="color" id="color" ref={color} value={settings.color ?? '#3257dc'}
          onInput={event => update('color', event.currentTarget.value)} onChange={() => {}} />
        <Button id="reset-color" variant="outline" disabled={!settings.color} onClick={() => {
          update('color', null);
          color.current.focus();
        }}><RotateCcw data-icon="inline-start" />Reset color</Button>
      </Field>
    </FieldGroup>
  </details>;
}

const scaleOptions = printScales.map(value => ({ value, label: `${value}%` }));
const belowReference = mm => mm < 0.4 - 1e-8;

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

function PrintCheck({ settings, update, print, inspect, dimensions }) {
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
  const factor = settings.printScale / 100;
  const run = dimensions && dimensions.narrowest * factor;
  const narrow = dimensions && belowReference(run);
  const suggestion = narrow && printScales.find(percent => !belowReference(dimensions.narrowest * percent / 100));
  const { parts, floating, notes, available, open } = print;
  const atLimit = print.islands?.filter(p=>p.attached).length>=12;
  const summary = floating ? `${floating} floating` : parts ? `${parts} ${parts === 1 ? 'part' : 'parts'}` : '';
  return <details id="print-check" open={open} onToggle={event => inspect(event.currentTarget.open)}>
    <summary>Print Check <span id="print-summary" data-floating={floating || undefined}>{summary}</span></summary>
    {print.smoothing ? <p role="status">Shaping curves…</p> : parts ? <div className="pb-3">
      <dl className="print-stats">
        <div><dt>Solid parts</dt><dd id="print-parts">{parts}</dd></div>
        <div><dt>Floating parts</dt><dd id="print-floating" data-floating={floating || undefined}>{floating}</dd></div>
        {print.bounds && <div className="col-span-2"><dt>Width × depth × height</dt><dd id="print-bounds">{print.bounds.map(n=>(n*factor).toFixed(2)).join(' × ')} mm</dd></div>}
        {dimensions && <>
          <div><dt>Bed contact</dt><dd id="bed-contact">{(dimensions.contact * factor ** 2).toFixed(2)} mm²</dd></div>
          <div><dt>Narrowest XY run</dt><dd id="xy-run">{narrow && run.toFixed(3) === '0.400' ? '<0.400' : run.toFixed(3)} mm</dd></div>
          <div className="col-span-2"><dt>Width × depth × height</dt><dd id="print-bounds">{dimensions.bounds.map(n => (n * factor).toFixed(2)).join(' × ')} mm</dd></div>
        </>}
      </dl>
      <FieldDescription id="print-note" role="status">{notes}</FieldDescription>
      {print.invalidPosts && <Button variant="outline" onClick={()=>update('clear-posts')}>Remove unmatched posts</Button>}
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
      <FieldSet className="gap-0 py-2">
        <FieldLegend className="sr-only">Print adjustments</FieldLegend>
        {settings.smooth ? <Check id="base" checked={settings.base} update={update}>Add a flat base</Check> : Object.entries({ repair: 'Remove redundant floating parts', bridge: 'Connect parts within the silhouettes', base: 'Add a base to join grounded parts' }).map(([id, text]) =>
          <Check key={id} id={id} checked={settings[id]} disabled={!settings[id] && !available[id]} update={update}>{text}</Check>)}
      </FieldSet>
      <Field className="mb-3">
        <FieldLabel id="scale-label" htmlFor="print-scale">STL scale</FieldLabel>
        <Select items={scaleOptions} value={settings.printScale} onValueChange={value => update('printScale', value)}>
          <SelectTrigger id="print-scale" aria-labelledby="scale-label"><SelectValue /></SelectTrigger>
          <SelectContent alignItemWithTrigger={false}><SelectGroup>{scaleOptions.map(({value,label}) =>
            <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectGroup></SelectContent>
        </Select>
      </Field>
      {dimensions?.starts > 0 && <FieldDescription id="print-starts">
        {dimensions.starts === 1 ? '1 region starts' : `${dimensions.starts} regions start`} above the bed with no material directly below in the model grid. Check these areas for supports in your slicer.
      </FieldDescription>}
      {narrow && <FieldDescription id="scale-hint">
        Some details are narrower than a 0.4 mm nozzle. {suggestion
          ? `At ${suggestion}%, the narrowest XY run is ${(dimensions.narrowest * suggestion / 100).toFixed(3)} mm. Check bed fit and the layer preview.`
          : 'Even at 500%, the narrowest XY run is below 0.4 mm. Try thicker strokes or simpler shapes.'}
      </FieldDescription>}
      <FieldDescription>{settings.smooth ? 'Grid repairs and feature-width checks are available in Pixel mode.' : 'Bed contact measures the STL footprint. Check adhesion, overhangs and supports in your slicer.'}</FieldDescription>
    </div> : <p id="print-empty">Enter both messages to check the print.</p>}
  </details>;
}

function viewSculpture() {
  const stage = document.getElementById('stage');
  if (document.getElementById('work').classList.contains('editing')) document.getElementById('edit').click();
  stage.focus({ preventScroll: true });
  stage.scrollIntoView({ block: 'nearest', behavior: 'instant' });
}

function Actions({ snapshot, currentShare, download, downloadSheet, canExport, unsafeScale }) {
  const [copy, setCopy] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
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
  async function save(sheet=false) {
    const target = currentShare();
    const kind = sheet ? 'proof sheet' : 'STL';
    setBusy(kind);
    setResult(null);
    try {
      await (sheet ? downloadSheet() : download());
      if (currentShare() === target) setResult({snapshot:target, message:sheet?'Proof sheet ready.':'STL ready.'});
    } catch {
      const active = currentShare();
      setResult({snapshot:active, message:active === target ? `Could not create the ${kind}. Try again.` : `The earlier ${kind} export failed.`});
    } finally {
      setBusy(false);
    }
  }
  return <>
    <div className="actions">
      <Button id="share" variant="outline" disabled={!url} onClick={share}><Copy data-icon="inline-start" />Copy link</Button>
      <Button id="export" disabled={!!busy || !canExport || !!unsafeScale} onClick={()=>save()}><Download data-icon="inline-start" />Download STL</Button>
    </div>
    <Button id="proof-sheet" className="mt-2 w-full" variant="outline" disabled={!!busy || !canExport} onClick={()=>save(true)}><Download/>Download proof sheet · PNG</Button>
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
      {props.customized ? <FieldDescription role="status">Customized example. Copy a link to keep this version.</FieldDescription> : examples[props.exampleName] && <FieldDescription role="status">{examples[props.exampleName].caption}</FieldDescription>}
      {props.restoredCheckpoint && <FieldDescription>Return restores the fitted outlines. Source photos and editing history stayed in the previous session.</FieldDescription>}
      {props.returnToWork && <Button variant="ghost" onClick={props.returnToWork}><RotateCcw/>Return to my work</Button>}
      {props.returnBlocked && <p role="alert" className="art-warning" ref={revealReturnError}>Couldn’t return yet. Try again in a moment.</p>}
    </details>
    <Separator />
    <Finish settings={settings} update={update} />
    <Separator />
    <PrintCheck {...props} />
    <Separator />
    {props.addressStale && <FieldDescription role="status">The address bar is out of date. Use Copy link to save your changes before reloading.</FieldDescription>}
    {print.unsafeScale && <div role="alert" className="art-warning">
      The STL loses detail at {settings.printScale}%. {print.nearestScale ?
        <Button variant="outline" onClick={()=>update('printScale',print.nearestScale)}>Use {print.nearestScale}% instead</Button> : 'Try a base, adjust the shape or choose Pixel.'}
    </div>}
    <Actions snapshot={props.snapshot} currentShare={props.currentShare} download={download} downloadSheet={props.downloadSheet} unsafeScale={print.unsafeScale} canExport={!props.warning && !print.preview && print.parts > 0} />
  </>;
}

// Keep the camera's animation frames independent of the editor and its open menus.
const cameraRoot = createRoot(document.getElementById('transport'));
const editorRoot = createRoot(document.getElementById('workbench'));
export const showTransport = props => cameraRoot.render(<Transport {...props} />);
export const showWorkbench = props => editorRoot.render(<Workbench {...props} />);
