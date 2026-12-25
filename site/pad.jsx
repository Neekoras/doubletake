import { useCallback, useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { Brush, Crop, Eraser, Hand, Minus, Plus, Redo2, Undo2, Trash2, Maximize, ImagePlus, PaintBucket, Slash, FlipHorizontal2 } from 'lucide-react';
import { Toggle } from '@/components/ui/toggle';
import { loadPhoto, renderPhoto } from './photo.mjs';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Slider } from '@/components/ui/slider';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { mountPad, size } from './ink.mjs';
import { gridStep, shapeTools } from './drawing.mjs';
import { tips } from './nibs.mjs';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { restoreInk } from './artwork.mjs';
import { remember, recover } from './draft.mjs';
import './drawing.css';

function hasAlpha(image) {
  for (let i = 3; i < image.data.length; i += 4) if (image.data[i]) return true;
  return false;
}

function saveInk(image, name, failed) {
  // Use the committed raster, never the live preview or original photo layer.
  const output = document.createElement('canvas');
  output.width = image.width;
  output.height = image.height;
  output.getContext('2d').putImageData(image, 0, 0);
  output.toBlob(blob => {
    if (!blob) return failed();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `doubletake-${name.toLowerCase()}-ink.png`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }, 'image/png');
}

function IconAction({ label, icon: Icon, ...props }) {
  return <Button variant="ghost" size="icon" aria-label={label} title={label} {...props}><Icon /></Button>;
}

export function Proof({ mask, aspect }) {
  if (!mask) return null;
  const path = mask.map((line, y) => Array.from(line.matchAll(/#+/g), match =>
    `M${match.index} ${y}h${match[0].length}v1H${match.index}Z`).join('')).join('');
  const width = aspect ? aspect * mask.length : mask[0].length;
  return <svg className="ink-proof" viewBox={`0 0 ${width} ${mask.length}`} aria-label="Fitted silhouette" role="img">
    <path transform={`scale(${width / mask[0].length} 1)`} d={path} fill="currentColor" />
  </svg>;
}

function Tip({ nib, className }) {
  return <svg className={className} aria-hidden="true" viewBox="-.6 -.6 1.2 1.2">
    {tips[nib] ? <polygon points={tips[nib].join(' ')} /> : <circle r=".5" />}
  </svg>;
}

const nibs = Object.keys(tips).map(value => ({value, label: value[0].toUpperCase() + value.slice(1)}));
const render = ({source,adjust:a,edits}) => renderPhoto(source,a.detail,a.contrast,a.invert,edits,a.clean);
const operations = [['Smaller',{x:.9,y:.9}],['Larger',{x:1.1,y:1.1}],['Wider',{x:1.1}],['Narrower',{x:.9}],['Rotate left',{angle:-15}],['Rotate right',{angle:15}],['Flip across',{x:-1}],['Flip vertically',{y:-1}]];
const descriptions = {
  crop: 'Crop · Drag around the area to keep.', hand: 'Pan · Zoom in, then drag to move.',
  fill: 'Fill · Tap a gap or Shift-click to remove connected ink.', remove: 'Remove ink · Tap a connected area to erase it.',
  line: 'Line · Drag freely or hold Shift to snap to 45° steps.', erase: 'Eraser · Drag to remove ink.',
  curve: 'Curve · Drag between the endpoints, then tap or drag to set the bend.',
  rectangle: 'Rectangle · Drag between opposite corners.', ellipse: 'Ellipse · Drag across the area the ellipse should fit.',
};

export function Pad({ name, initial, close, apply, draftKey = name }) {
  const pad = useRef(null);
  const [mode, setTool] = useState('brush');
  const remove = mode === 'remove';
  const tool = remove ? 'fill' : mode;
  const [diameter, setDiameter] = useState(46);
  const [smoothing, setSmoothing] = useState(60);
  const [mirror, setMirror] = useState(false);
  const [snap, setSnap] = useState(false);
  const [layer, setLayer] = useState(0);
  const [curvePending, setCurvePending] = useState(false);
  const [nib, setNib] = useState('round');
  const [sizing, setSizing] = useState(false);
  const [paper, setPaper] = useState({});
  const [pngError, setPngError] = useState(false);
  const options = useRef(null);
  options.current = { tool, remove, diameter, smoothing, pressure: true, mirror, nib, snap, layer, onCurvePending: setCurvePending };
  useEffect(() => { pad.current?.cancelCurve(); }, [tool, diameter, mirror, snap, layer]);
  const kind = paper.metadata?.kind ?? 'draw';
  const photo = kind === 'image';
  const [draft, setDraft] = useState(() => recover(draftKey));
  const hasDraft = useRef(false);
  hasDraft.current = !!draft;
  const [saved, setSaved] = useState(null);
  const picker = useRef(null), choose = useRef(null), request = useRef(null);
  const cancelButton = useRef(null);
  const [busy, setBusy] = useState(false);
  const [reference, showReference] = useState(false);
  const [opacity,setOpacity] = useState(42);
  const group = useRef(null);
  const { source, adjust, edits } = paper.metadata ?? {};
  const original = useCallback(node => {
    if (!node || !source) return;
    const { width, height } = source.original;
    const ctx = node.getContext('2d');
    ctx.clearRect(0, 0, size, size);
    ctx.putImageData(source.original, Math.floor((size - width) / 2), Math.floor((size - height) / 2));
  }, [source]);
  const [status, setStatus] = useState('');
  useEffect(() => () => request.current?.abort(), []);
  function upload(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (file) importPhoto(file);
  }
  function transfer(event) {
    if (!event.currentTarget.contains(event.target)) return;
    const paste = event.type === 'paste';
    if (paste && event.target.closest('input, textarea, [contenteditable]')) return;
    const data = paste ? event.clipboardData : event.dataTransfer;
    // Never navigate to a dropped URL or resolve HTML into a remote image.
    if (!paste) event.preventDefault();
    if (event.type === 'dragover') {
      data.dropEffect = Array.from(data.types).includes('Files') ? 'copy' : 'none';
      return;
    }
    const file = data?.files[0] ?? Array.from(data?.items ?? []).find(item => item.kind === 'file')?.getAsFile();
    if (!file) return;
    event.preventDefault();
    importPhoto(file);
  }
  function cancelImport() {
    request.current?.abort();
    setBusy(false);
    setStatus('');
    choose.current?.focus({ preventScroll: true });
  }
  async function importPhoto(file) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setStatus('Finding the subject on this device…');
    try {
      const next = await loadPhoto(file, controller.signal);
      if (controller.signal.aborted) return;
      const image = renderPhoto(next, 50, !next.matte, false);
      pad.current.zoom(0);
      pad.current.replace(image, false, { render, kind: 'image', source: next, adjust: { detail: 50, contrast: !next.matte, invert: false } });
      setStatus('');
    } catch (error) {
      if (!controller.signal.aborted) setStatus(error instanceof DOMException ? 'Could not read this image.' : error.message);
    } finally {
      if (!controller.signal.aborted) {
        if (document.activeElement === cancelButton.current) choose.current?.focus({ preventScroll: true });
        setBusy(false);
      }
    }
  }
  function tune(change) {
    const next = { render, kind, source, adjust:{ ...adjust, ...change }, edits };
    pad.current.replace(render(next), false, next, group.current);
  }
  const canvas = useCallback(node => {
    node.tabIndex = -1; // Keep menu and keyboard paste inside the popup after a stroke.
    pad.current = mountPad(node, options, (next, opening) => {
      setPaper({ ...next, hasInk: Boolean(next.mask) || hasAlpha(next.image) });
      setPngError(false);
      if (!opening && next.metadata.kind === 'draw') {
        // A blank sheet after a photo must not discard a recoverable sketch.
        if (!next.mask && hasDraft.current) return;
        setDraft(null);
        // Undo can return to the applied raster, which may have fitted-only fixes.
        const pending = !next.atOpening && next.mask;
        const ok = remember(draftKey, pending ? next.image : null);
        setSaved(ok && !pending ? null : ok);
      }
    });
    pad.current.replace(initial?.image ?? (initial?.mask && restoreInk(initial.originalMask ?? initial.mask, initial.aspect)), true,
      { render, kind: initial?.kind ?? 'draw', source: initial?.source, adjust: initial?.adjust, edits: initial?.edits }, null,
      initial && { mask: initial.mask, aspect: initial.aspect }, initial?.layers);
    return () => pad.current.destroy();
  }, [initial, draftKey]);
  function shortcut(event) {
    if (event.target.closest?.('.ink-tip, [role=listbox], [role=option]')) return;
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && ['z', 'y'].includes(key)) {
      event.preventDefault();
      pad.current.step(key === 'y' || event.shiftKey ? 1 : -1);
    } else if (!event.ctrlKey && !event.metaKey && !event.altKey) {
      if (key === 'b') setTool('brush');
      if (key === 'e') setTool('erase');
      if (key === 'h') setTool('hand');
      if (key === 'l') setTool('line');
      if (key === 'f') setTool('fill');
      if (key === 'c') setTool('crop');
      if (key === 'm') setMirror(value => !value);
      if (key === '[') setDiameter(n => Math.max(4, n - 4));
      if (key === ']') setDiameter(n => Math.min(160, n + 4));
    }
  }
  useEffect(() => {
    document.addEventListener('keydown', shortcut);
    return () => document.removeEventListener('keydown', shortcut);
  }, []);
  return <Dialog open onOpenChange={(open, event) => {
    if (open) return;
    if (event.reason === 'escape-key' && pad.current.cancelCurve()) event.cancel();
    else close();
  }}>
    <DialogContent className="ink-dialog" data-photo={!!source}
      onPaste={transfer} onDragOver={transfer} onDrop={transfer}>
      <div className="ink-heading">
        <div className="flex items-center gap-2">
          <DialogTitle>{name} · Artwork</DialogTitle>
          <IconAction icon={Download} label="Download ink PNG" disabled={busy || !paper.hasInk} onClick={() => {
            setPngError(false);
            try { saveInk(paper.image, name, () => setPngError(true)); }
            catch { setPngError(true); }
          }} />
        </div>
        {pngError && <p role="alert">Could not prepare the PNG. Try again.</p>}
        <DialogDescription>{descriptions[mode] || (photo ? 'Photos stay here. Links include only the shape.' : 'Brush · Draw with a finger, mouse or pen.')}</DialogDescription>
      </div>
      {initial?.corrected && !draft && <p className="ink-resume">This shape has fitted fixes. Changing its pixels refits this view without those fixes.</p>}
      {draft && <div className="ink-row ink-resume">
        <Button variant="outline" onClick={() => { setLayer(0); pad.current.replace(draft, false, { kind: 'draw' }); }}>Resume sketch</Button>
        <Button variant="ghost" onClick={() => { remember(draftKey, null); setDraft(null); }}>Discard draft</Button>
      </div>}
      {saved === false && <span className="ink-resume" role="status">Draft storage unavailable. Apply before leaving.</span>}
      <div className="ink-upload">
        <div className="ink-row">
          <input ref={picker} hidden type="file" accept="image/png,image/webp,image/jpeg,image/svg+xml,.svg" aria-label="Choose photo" onChange={upload} />
          <Button ref={choose} variant="outline" onClick={() => picker.current.click()}><ImagePlus data-icon="inline-start" />{source ? 'Replace' : 'Choose image'}</Button>
          {!source && !busy && <span className="text-xs">Photo or outlined SVG</span>}
          {busy && <Button ref={cancelButton} variant="outline" aria-label="Cancel import" onClick={cancelImport}>Cancel</Button>}
          {source && <Toggle variant="outline" pressed={reference} onPressedChange={showReference} aria-label="Show original photo">Original</Toggle>}
          {source && <Toggle variant="outline" pressed={!!adjust.clean} onPressedChange={clean=>tune({clean})}>Smooth edges</Toggle>}
          {photo && <Button variant="outline" disabled={busy} onClick={() => {
            pad.current.zoom(0);
            pad.current.replace(null, false, { kind: 'draw' });
            setLayer(0);
            setTool('brush');
            setStatus('');
          }}>Start blank</Button>}
          <span className="text-sm text-muted-foreground" role="status">{status || source?.method || 'Paste or drop here'}</span>
        </div>
        {source && <div className="ink-row">
          <div className="ink-setting" onPointerDownCapture={() => { group.current = {}; }} onPointerUpCapture={() => { group.current = null; }} onPointerCancel={() => { group.current = null; }}>Detail · {adjust.detail}<Slider min={1} max={99} value={adjust.detail} onValueChange={detail => tune({ detail })} thumbProps={{ 'aria-label': 'Detail' }} /></div>
          {source.matte && <Button variant="outline" onClick={() => tune({ contrast: !adjust.contrast })}>{adjust.contrast ? 'Cutout' : 'Contrast'}</Button>}
          <Button variant="outline" aria-pressed={adjust.invert} onClick={() => tune({ invert: !adjust.invert })}>Invert</Button>
        </div>}
        {source && reference && <div className="ink-row">
          <div className="ink-setting">Reference · {opacity}%<Slider min={5} max={95} value={opacity} onValueChange={setOpacity} thumbProps={{'aria-label':'Reference opacity'}} /></div>
          <Button variant="outline" disabled={busy} onClick={()=>{pad.current.replace(null);setTool('brush');}}>Trace from blank</Button>
        </div>}
        <div className="ink-disclosures">
          <details className="arrange" onToggle={e=>{if(!e.currentTarget.open && mode==='move') setTool('brush');}}>
            <summary>Transform artwork</summary>
            <div className="flex flex-wrap gap-1">
              <Button size="sm" variant="outline" aria-pressed={mode==='move'} onClick={()=>setTool(mode==='move'?'brush':'move')}>Move</Button>
              {operations.map(([title,change])=><Button size="sm" variant="outline" key={title} disabled={!paper.hasInk || busy} onClick={()=>pad.current.arrange(change)}>{title}</Button>)}
            </div>
            <p>Drag with Move. The canvas clips edges. The sculpture fits the ink, so use Wider or Narrower to change proportions.</p>
          </details>
          <details className="arrange ink-advanced" onToggle={event => {
            if (event.currentTarget.open) return;
            if (shapeTools.includes(tool)) setTool('brush');
            setSnap(false);
            setLayer(0);
          }}>
            <summary>Advanced</summary>
            <div className="ink-advanced-controls">
              <ToggleGroup value={[tool]} spacing={0} variant="outline" size="sm" aria-label="Shape tool" onValueChange={([next]) => next && setTool(next)}>
                <ToggleGroupItem value="curve">Curve</ToggleGroupItem>
                <ToggleGroupItem value="rectangle">Rectangle</ToggleGroupItem>
                <ToggleGroupItem value="ellipse">Ellipse</ToggleGroupItem>
              </ToggleGroup>
              <div className="flex flex-wrap gap-1">
                <Toggle variant="outline" size="sm" pressed={snap} onPressedChange={setSnap} title="Snap lines, shapes and crops to the grid">Snap to grid</Toggle>
                {tool === 'curve' && <Button variant="ghost" size="sm" disabled={!curvePending} onClick={() => pad.current.cancelCurve()}>Cancel curve</Button>}
              </div>
              {tool === 'curve' && <span className="sr-only" role="status">{curvePending ? 'Endpoints set. Place the bend.' : ''}</span>}
              {!photo && <div>
                <ToggleGroup value={[String(layer)]} spacing={0} variant="outline" size="sm" aria-label="Active ink layer" onValueChange={([next]) => next && setLayer(Number(next))}>
                  <ToggleGroupItem value="0" title="Bottom layer">Layer 1</ToggleGroupItem>
                  <ToggleGroupItem value="1" title="Top layer">Layer 2</ToggleGroupItem>
                </ToggleGroup>
                <p>Draw, erase and fill on the selected layer. Crop, transforms and Clear affect both.</p>
              </div>}
            </div>
          </details>
        </div>
      </div>
      <div className="ink-row ink-tools">
        <ToggleGroup value={[tool]} spacing={0} variant="outline" aria-label="Drawing tool" onValueChange={([next]) => next && setTool(next)}>
          <ToggleGroupItem value="brush" title="Brush (B)" aria-label="Brush"><Brush /></ToggleGroupItem>
          <ToggleGroupItem value="erase" title="Eraser (E)" aria-label="Eraser"><Eraser /></ToggleGroupItem>
          <ToggleGroupItem value="line" title="Line (L)" aria-label="Line"><Slash /></ToggleGroupItem>
          <ToggleGroupItem value="fill" title="Fill (F)" aria-label="Fill"><PaintBucket /></ToggleGroupItem>
          <ToggleGroupItem value="hand" title="Pan (H)" aria-label="Pan"><Hand /></ToggleGroupItem>
          <ToggleGroupItem value="crop" title="Crop (C)" aria-label="Crop"><Crop /></ToggleGroupItem>
        </ToggleGroup>
        {tool === 'fill'
          ? <Toggle pressed={remove} onPressedChange={next => setTool(next ? 'remove' : 'fill')} variant="outline"><Minus /><span>Remove ink</span></Toggle>
          : <Toggle pressed={mirror} onPressedChange={setMirror} aria-label="Mirror strokes" title="Mirror strokes (M)" variant="outline"><FlipHorizontal2 /><span>Mirror</span></Toggle>}
        <div className="flex">
          <IconAction icon={Undo2} label="Undo" disabled={!paper.undo} onClick={() => pad.current.step(-1)} />
          <IconAction icon={Redo2} label="Redo" disabled={!paper.redo} onClick={() => pad.current.step(1)} />
          <IconAction icon={Trash2} label="Clear" disabled={!paper.mask} onClick={() => pad.current.replace(null)} />
        </div>
      </div>
      <div className="ink-paper" data-mirror={mirror && ['brush','erase','line', ...shapeTools].includes(tool)} data-snap={snap} onPointerDown={() => setSizing(false)}
        style={{ '--nib-size': `${diameter * 120 / size}%` }}>
        {snap && <div className="ink-grid" aria-hidden="true" style={{ '--ink-grid-step': `${gridStep / size * 100}%` }} />}
        <canvas ref={canvas} aria-label={`${name} drawing canvas`} width={size} height={size} data-tool={tool} />
        {reference && source && <canvas className="ink-original" style={{opacity:opacity/100}} aria-hidden="true" ref={original} width={size} height={size} />}
        {sizing && <Tip nib={tool === 'erase' || shapeTools.includes(tool) ? 'round' : nib} className="ink-cue" />}
      </div>
      <div className="ink-row ink-settings">
        <Select items={nibs} value={nib} onValueChange={next => { setNib(next); if (tool !== 'line') setTool('brush'); }}>
          <SelectTrigger aria-label={`Brush tip: ${nib}`} className="ink-tip"><Tip nib={nib} /><SelectValue /></SelectTrigger>
          <SelectContent alignItemWithTrigger={false}><SelectGroup>{nibs.map(({value,label}) =>
            <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectGroup></SelectContent>
        </Select>
        <div className="ink-setting" onFocus={() => setSizing(true)} onBlur={() => setSizing(false)}
          onPointerDown={() => setSizing(true)} onPointerUp={() => setSizing(false)} onPointerCancel={() => setSizing(false)}
          onKeyDown={() => setSizing(true)}>Size · {diameter}<Slider min={4} max={160} value={diameter} onValueChange={setDiameter} thumbProps={{ 'aria-label': 'Brush size' }} /></div>
        <div className="ink-setting">Smooth · {smoothing}<Slider max={95} value={smoothing} onValueChange={setSmoothing} thumbProps={{ 'aria-label': 'Smoothing' }} /></div>
      </div>
      <div className="ink-row ink-bottom">
        <div className="flex" title="Alt or Option + scroll to zoom at the pointer. Middle-drag to pan while zoomed.">
          <IconAction label="Zoom out" icon={Minus} onClick={() => pad.current.zoom(0.5)} />
          <IconAction label="Zoom in" icon={Plus} onClick={() => pad.current.zoom(2)} />
          <IconAction label="Fit canvas" icon={Maximize} onClick={() => pad.current.zoom(0)} />
        </div>
        <Proof mask={paper.mask} aspect={paper.aspect} />
        <Button disabled={busy || !paper.mask} onClick={() => {
          if (!photo && !draft) remember(draftKey, null);
           apply({ kind, image: paper.image, mask: paper.mask, aspect: paper.aspect && Number(paper.aspect.toFixed(6)), source, adjust, edits,
             ...(paper.layers && { layers: paper.layers }),
            originalMask: paper.mask === initial?.mask ? initial?.originalMask : undefined,
            corrected: initial?.corrected && paper.mask === initial.mask });
        }}>Use {name.toLowerCase()}</Button>
      </div>
    </DialogContent>
  </Dialog>;
}
