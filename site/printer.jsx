import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { exportBounds } from './size.mjs';
import { bedFit, materials, normalizeProfiles, nozzleSizes, printSpeed, profileLimits, profileName, skinLayers, validProfileNumber, wallLines } from './printer.mjs';

const storageKey = 'doubletake:printer-profiles:v1';
const profileOptions = Object.entries(profileName).map(([value, label]) => ({ value, label }));
const materialOptions = Object.keys(materials).map(value => ({ value, label: value }));
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

function loadProfiles() {
  try { return normalizeProfiles(JSON.parse(localStorage.getItem(storageKey))); }
  catch { return normalizeProfiles(); }
}

function useEstimate(model, factor, profile) {
  const connection = useRef(null);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const request = useMemo(() => ({ factor, profile }), [factor, profile]);

  useEffect(() => {
    let worker, closed = false;
    const fail = () => {
      if (closed) return;
      closed = true;
      worker?.terminate();
      connection.current = null;
      setResult({ model, attempt, error: true });
    };
    try {
      worker = new Worker(new URL('./printer-worker.mjs', import.meta.url), { type: 'module' });
      const job = { worker, fail, id: 0, request: null };
      connection.current = job;
      worker.onmessage = ({ data }) => {
        if (!closed && data.id === job.id) setResult({ model, attempt, request: job.request, ...data });
      };
      worker.onerror = worker.onmessageerror = fail;
    } catch { fail(); }
    return () => {
      if (!closed) worker?.terminate();
      closed = true;
      connection.current = null;
    };
  }, [model, attempt]);

  useEffect(() => {
    const job = connection.current;
    if (!job) return;
    const { cubes, edges, indices, positions } = model;
    const geometry = indices ? { edges, indices, positions } : { edges, cubes };
    job.request = request;
    try { job.worker.postMessage({ id: ++job.id, model: job.id === 1 ? geometry : undefined, ...request }); }
    catch { job.fail(); }
  }, [model, attempt, request]);

  const current = result?.model === model && result.attempt === attempt && (!result.request || result.request === request);
  return { result: current ? result : null, retry: () => setAttempt(value => value + 1) };
}

export function ProfileSelect({ name, label, items, value, onChange }) {
  const id = `printer-${name}`;
  // WebKit can paint the popup before focus moves off the trigger. Keep an
  // early Home/End until the list receives its initial keyboard focus.
  const edge=useRef(null);
  function rememberEdge(event) {
    if (event.currentTarget.getAttribute('aria-expanded')!=='true') return;
    if (event.key!=='Home' && event.key!=='End') return;
    event.preventDefault();
    edge.current=event.key;
  }
  function focusEdge(event) {
    if (!edge.current) return;
    const options=event.currentTarget.querySelectorAll('[role="option"]');
    const option=options[edge.current==='Home'?0:options.length-1];
    edge.current=null;
    option?.focus();
  }
  return <Field className="min-w-0 gap-1">
    <FieldLabel id={`${id}-label`} htmlFor={id}>{label}</FieldLabel>
    <Select items={items} value={value} onOpenChange={()=>{edge.current=null;}} onValueChange={next => next !== null && onChange(next)}>
      <SelectTrigger id={id} onKeyDownCapture={rememberEdge} aria-labelledby={`${id}-label`}><SelectValue /></SelectTrigger>
      <SelectContent alignItemWithTrigger={false} onFocus={focusEdge}>
        <SelectGroup>{items.map(item => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectGroup>
      </SelectContent>
    </Select>
  </Field>;
}

function ProfileNumber({ name, label, value, onChange }) {
  const [draft, setDraft] = useState(null);
  const [invalid, setInvalid] = useState(false);
  const id = `printer-${name}`;
  const [min, max] = profileLimits[name];
  return <Field className="min-w-0 gap-1" data-invalid={invalid || undefined}>
    <FieldLabel htmlFor={id}>{label}</FieldLabel>
    <Input id={id} type="number" inputMode="decimal" min={min} max={max} step="any" value={draft ?? value}
      aria-invalid={invalid || undefined} aria-describedby={invalid ? `${id}-error` : undefined}
      onChange={event => { setDraft(event.currentTarget.value); setInvalid(false); }}
      onBlur={event => {
        if (draft === null) return;
        const next = event.currentTarget.valueAsNumber;
        if (!validProfileNumber(name, next)) { setInvalid(true); return; }
        onChange(next);
        setDraft(null);
      }}
      onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
    {invalid && <FieldError id={`${id}-error`}>Enter {min}–{max}. Using {value}.</FieldError>}
  </Field>;
}

function formatTime(seconds) {
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) return '<1 min';
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

function Estimate({ result, retry, bounds, profile }) {
  if (!result) return <FieldDescription>Estimating the print…</FieldDescription>;
  if (result.error) return <div className="flex flex-wrap items-center gap-2">
    <FieldDescription>Estimate unavailable. Check the model in your slicer.</FieldDescription>
    <Button type="button" size="sm" variant="outline" onClick={retry}>Retry estimate</Button>
  </div>;
  const { grams, cost, seconds } = result.estimate;
  const {fit}=bedFit(bounds,profile);
  const fitText = {
    fits: 'Fits as shown',
    rotate: 'Fits at 90°',
    oversize: 'Too large',
  };
  return <>
    <dl className="print-stats">
      <div><dt>Filament</dt><dd>{grams < 0.01 ? '<0.01' : grams.toFixed(2)} g</dd></div>
      <div><dt>Material cost</dt><dd>{cost > 0 && cost < 0.01 ? '<$0.01' : currency.format(cost)}</dd></div>
      <div><dt>Extrusion time</dt><dd>{formatTime(seconds)}</dd></div>
      <div><dt>Build volume</dt><dd className={fit === 'oversize' ? 'text-[var(--floating)]' : undefined}>{fitText[fit]}</dd></div>
    </dl>
    <FieldDescription>Model: {bounds.map(size => size.toFixed(2)).join(' × ')} mm (width × depth × height). Fit checks both orientations with {profile.clearance} mm reserved per bed edge.</FieldDescription>
  </>;
}

export function usePrinter(nozzle,onNozzle) {
  const [store, setStore] = useState(loadProfiles);
  const { active, profiles } = store;
  const savedProfile = profiles[active];
  const diameter = validProfileNumber('nozzle', nozzle) ? nozzle : savedProfile.nozzle;
  const profile = useMemo(() => ({ ...savedProfile, nozzle: diameter }), [savedProfile, diameter]);

  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify({ active, profiles: { ...profiles, [active]: profile } })); }
    catch { /* Printer settings still work when storage is blocked. */ }
  }, [active, profiles, profile]);

  function selectProfile(next) {
    if (next === active) return;
    setStore({ active: next, profiles: { ...profiles, [active]: profile } });
    onNozzle(profiles[next].nozzle);
  }

  function update(changes) {
    setStore(current => ({ ...current, profiles: {
      ...current.profiles, [current.active]: { ...current.profiles[current.active], ...changes },
    } }));
  }

  return {active,profile,selectProfile,update,onNozzle};
}

function LiveEstimate({model,factor,profile}) {
  const {result,retry}=useEstimate(model,factor,profile);
  return <Estimate result={result} retry={retry} bounds={exportBounds(model,factor)} profile={profile}/>;
}

export function Printer({ model, factor, printer, unsafe }) {
  const {active,profile,selectProfile,update,onNozzle}=printer;
  const diameter=profile.nozzle;
  const nozzleOptions = [...new Set([...nozzleSizes, diameter])].sort((a, b) => a - b)
    .map(value => ({ value, label: `${value} mm` }));
  return <section id="printer" className="grid min-w-0 gap-2 py-2 text-sm" aria-labelledby="printer-title">
    <Separator />
    <h3 id="printer-title" className="font-semibold">Printer estimate</h3>
    <FieldDescription>{profileName[active]} · {profile.material} · {diameter} mm nozzle</FieldDescription>
    <div aria-live="polite">{unsafe ? <FieldDescription>Choose a valid print size to estimate material and time.</FieldDescription> : <LiveEstimate model={model} factor={factor} profile={profile}/>}</div>
    <details>
      <summary>Printer settings</summary>
      <FieldGroup className="grid grid-cols-2 gap-2 pb-2">
        <div className="col-span-2"><ProfileSelect name="profile" label="Printer profile" items={profileOptions} value={active} onChange={selectProfile} /></div>
        <ProfileSelect name="nozzle" label="Nozzle diameter" items={nozzleOptions} value={diameter} onChange={onNozzle} />
        <ProfileNumber key={`${active}:layer`} name="layer" label="Layer height (mm)" value={profile.layer} onChange={layer => update({ layer })} />
        <ProfileSelect name="material" label="Filament material" items={materialOptions} value={profile.material}
          onChange={material => update({ material, density: materials[material].density })} />
        <ProfileNumber key={`${active}:${profile.material}:density`} name="density" label="Density (g/cm³)" value={profile.density} onChange={density => update({ density })} />
        {[
          ['price', 'Price (USD/kg)'], ['infill', 'Infill (%)'],
          ['width', 'Bed width (mm)'], ['depth', 'Bed depth (mm)'], ['height', 'Build height (mm)'],
          ['clearance', 'Edge clearance (mm)'],
        ].map(([name, label]) => <ProfileNumber key={`${active}:${name}`} name={name} label={label} value={profile[name]} onChange={value => update({ [name]: value })} />)}
        <FieldDescription className="col-span-2">Allow room on each side for supports and brims. Set 0 to use the full bed. Check toolpaths in your slicer.</FieldDescription>
        <FieldDescription className="col-span-2">{materials[profile.material].guidance}</FieldDescription>
        {profile.layer > 0.8 * diameter && <FieldDescription className="col-span-2 text-[var(--floating)]">
          Layer height exceeds 80% of the nozzle diameter. Check the printer’s recommended range.
        </FieldDescription>}
        <FieldDescription className="col-span-2">Profiles are saved in this browser.</FieldDescription>
      </FieldGroup>
    </details>
    <FieldDescription>Rough FDM estimates assume {wallLines} walls, {skinLayers} top and bottom layers each, and {printSpeed} mm/s extrusion. Supports, travel, warm-up, and waste are excluded. Verify in your slicer.</FieldDescription>
  </section>;
}
