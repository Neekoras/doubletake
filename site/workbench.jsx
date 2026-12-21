import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Copy, Download, RotateCcw, Pencil, ImagePlus, Type } from 'lucide-react';
import { Pad, Proof } from './pad.jsx';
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

function Reading({ index, name, settings, revision, update, art, setArt }) {
  const active = art[index - 1];
  const [kind, open] = useState(null);
  const drafts = useRef({});
  useEffect(() => {
    if (active) drafts.current[active.kind] = active;
  }, [active]);
  const initial = active?.kind === kind ? active : drafts.current[kind];
  function apply(item) {
    drafts.current[item.kind] = item;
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
    {kind && <Pad {...{ kind, name, initial, apply }} close={() => open(null)} />}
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
          thumbProps={{ 'aria-labelledby': 'spacing-label' }} onValueChange={value => update('spacing', value)} />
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

function PrintCheck({ settings, update, print, inspect, dimensions }) {
  const factor = settings.printScale / 100;
  const run = dimensions && dimensions.narrowest * factor;
  const narrow = dimensions && belowReference(run);
  const suggestion = narrow && printScales.find(percent => !belowReference(dimensions.narrowest * percent / 100));
  const { parts, floating, notes, available, open } = print;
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

function Actions({ snapshot, currentShare, download, canExport }) {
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
  async function save() {
    const target = currentShare();
    setBusy(true);
    setResult(null);
    try {
      await download();
      if (currentShare() === target) setResult({snapshot:target, message:'STL ready.'});
    } catch {
      const active = currentShare();
      setResult({snapshot:active, message:active === target ? 'Could not create the STL. Try again.' : 'The earlier STL export failed.'});
    } finally {
      setBusy(false);
    }
  }
  return <>
    <div className="actions">
      <Button id="share" variant="outline" disabled={!url} onClick={share}><Copy data-icon="inline-start" />Copy link</Button>
      <Button id="export" disabled={busy || !canExport} onClick={save}><Download data-icon="inline-start" />Download STL</Button>
    </div>
    <p id="status" role="status">{[status, busy ? 'Preparing STL…' : message].filter(Boolean).join(' ')}</p>
    <Button id="view-sculpture" variant="ghost" onClick={viewSculpture} aria-controls="stage">
      View sculpture
    </Button>
    {copy?.snapshot === snapshot && !copy.ok && <Field className="mt-2">
      <FieldLabel htmlFor="share-url">Copy this link</FieldLabel>
      <Input id="share-url" type="url" value={url} readOnly autoFocus onFocus={event => event.currentTarget.select()} />
    </Field>}
  </>;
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
      <div className="flex flex-wrap gap-2 pb-3">
        <Button variant="outline" aria-label="H / W example" onClick={() => example('H/W')}>H / W</Button>
        <Button variant="outline" aria-label="M / W print repair example" onClick={() => example('M/W', { inspect: true, angle: 15, font: 'classic', pixel: true })}>M / W</Button>
        <Button variant="outline" onClick={() => example('HELLO/WORLD', { inspect: true })}>Hello / World</Button>
        <Button variant="outline" onClick={() => example('DOUBLE/TAKE', { inspect: true })}>Double / Take</Button>
        <Button variant="outline" onClick={() => example('GOOD MORNING/GOOD NIGHT')}>Good Morning / Good Night</Button>
      </div>
    </details>
    <Separator />
    <Finish settings={settings} update={update} />
    <Separator />
    <PrintCheck {...props} />
    <Separator />
    {props.addressStale && <FieldDescription role="status">The address bar is out of date. Use Copy link to save your changes before reloading.</FieldDescription>}
    <Actions snapshot={props.snapshot} currentShare={props.currentShare} download={download} canExport={!props.warning && print.parts > 0} />
  </>;
}

// Keep the camera's animation frames independent of the editor and its open menus.
const cameraRoot = createRoot(document.getElementById('transport'));
const editorRoot = createRoot(document.getElementById('workbench'));
export const showTransport = props => cameraRoot.render(<Transport {...props} />);
export const showWorkbench = props => editorRoot.render(<Workbench {...props} />);
