import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Proof } from './pad.jsx';
import { History, historyByteLimit, versionLimit } from './history.jsx';
import { readProject, validateProjectPosts, writeProject } from './portable.mjs';
import { hasEdits, matchLayout, planningInputs, readLayouts, rememberPending, samePose, validSelection } from './support-layouts.mjs';
import { poseBounds } from './orient.mjs';
import { exportBounds } from './size.mjs';

// Metadata and editable pixels commit together. Listing projects never reads
// the source images. A competing tab must fork rather than overwrite edits.
let database, tail = Promise.resolve(), current, timer, pending;
let sequence=0;
const reloadKey='doubletake.saved-project.v1';
function rememberOwner(owner,staleURL) {
  try {
    // The address may still be retrying or already showing an example.
    // reloadSetup checks the document URL; restore compares the saved design.
    if (owner) sessionStorage.setItem(reloadKey,JSON.stringify({id:owner.id,version:owner.version,staleURL}));
    else sessionStorage.removeItem(reloadKey);
  } catch { /* Opening from My projects works without tab storage. */ }
}

// The tab is a pointer, never the source of saved artwork or ownership.
// A fresh navigation, changed cache or superseding edit stays independent.
export async function resumeProject(layouts,restore) {
  const started=sequence,url=location.href;
  try {
    const token=JSON.parse(sessionStorage.getItem(reloadKey));
    rememberOwner(null);
    if (!layouts.length || performance.getEntriesByType('navigation')[0]?.type!=='reload' ||
        typeof token?.id!=='string' || typeof token.version!=='string') return;
    const snapshot=await transaction((cards,designs,done)=>{
      cards.get(token.id).onsuccess=({target:{result:card}})=>{
        if (!card) return;
        const latest=card.version===token.version;
        const source=latest?card:card.history.find(item=>item.version===token.version);
        if (!source) return;
        designs.get(latest?token.id:[token.id,token.version]).onsuccess=event=>
          done({design:event.target.result,summary:source.summary,name:card.name});
      };
    },'readonly');
    if (!snapshot || started!==sequence || current || url!==location.href ||
        JSON.stringify(readLayouts(snapshot.design.layouts,ids=>ids))!==JSON.stringify(layouts)) return;
    const {design,summary,name}=snapshot;
    if (!restore(design,token.id,token.staleURL===url)) return;
    // Keep the old version so a later save still forks on a concurrent edit.
    current={id:token.id,version:token.version,name};
    rememberSetup(current,design,supportFields(summary));
    rememberOwner(current);
    report('Saved on this device');
  } catch { /* Keep the URL and tab recovery when IndexedDB is unavailable. */ }
}
const uid=()=>crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-');
const events = new EventTarget();
let status = '';
function report(text) {
  status = text;
  events.dispatchEvent(new Event('change'));
}
export function unsaved() {
  sequence++;
  report('Not saved. Remove unmatched posts or retry shaping.');
}
async function connect() {
  if (database) return database;
  database = new Promise((resolve,reject) => {
    const request = indexedDB.open('doubletake-projects',1);
    request.onupgradeneeded = () => {
      for (const key of ['cards','designs']) request.result.createObjectStore(key);
    };
    request.onerror = request.onblocked = () => reject(new Error('Storage unavailable'));
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); database = null; };
      resolve(db);
    };
  });
  try { return await database; } catch (error) { database = null; throw error; }
}
async function transaction(action, mode='readwrite') {
  const db = await connect();
  return new Promise((resolve,reject) => {
    const tx = db.transaction(['cards','designs'],mode);
    let result;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(tx.error);
    action(tx.objectStore('cards'),tx.objectStore('designs'), value => { result = value; });
  });
}
function enqueue(action) {
  const run = tail.then(action);
  tail = run.catch(() => {});
  return run;
}

// Compare sets exactly. Sparse selections use sorted IDs; dense ones use
// one bit per candidate so cards never need the full planner or mesh.
function placement(ids) {
  let highest=-1;
  for (const id of ids) highest=Math.max(highest,id);
  if (highest>=ids.length*32) return [...ids].sort((a,b)=>a-b);
  const bits=new Uint8Array(Math.ceil((highest+1)/8));
  for (const id of ids) bits[id>>3]|=1<<(id&7);
  return btoa(String.fromCharCode(...bits));
}

// Printer settings live outside the project. Record which planner inputs
// produced a label without changing the current printer on restore.
let historyPrinter,historyModel;
export function setHistoryPrinter(profile,model,factor) {
  historyPrinter=planningInputs(profile);
  historyModel=model && {model,factor};
}

function compatibleImport(layout) {
  if (!hasEdits(layout) || !historyPrinter) return false;
  const previous=JSON.parse(layout.key)[2];
  if (JSON.stringify(previous)===JSON.stringify(historyPrinter)) return true;
  if (!historyModel) return false;
  const spans=exportBounds(historyModel.model,historyModel.factor);
  return Object.keys(layout.poses).some(i=>samePose({bounds:poseBounds(spans,i)},historyPrinter,previous));
}

// Files can include other printers, sizes and poses. Describe what was
// imported without implying the current preview has applied those slots.
function importedSupports(layouts=[]) {
  const selections=layouts.flatMap(layout=>Object.values(layout.poses));
  if (!selections.length) return;
  const count=selections[0].length;
  const saved=selections.length>1?`${selections.length} saved layouts`:
    count?`${count} saved rib${count===1?'':'s'}`:'cleared layout';
  return {supports:`Imported file: ${saved} (check preview)`};
}

// Archive the displayed label, but recompute it for a new checkpoint.
function supportFields(summary) {
  if (!summary?.supports && !summary?.supportPlans) return;
  const {supports,supportPlans}=summary;
  return {supports,supportPlans};
}

function checkpoint(design,supportDescription) {
  const previews = design.art.map((item, i) => item ? {mask: item.mask, aspect: item.aspect} : design.settings[`message${i+1}`]);
  const title = previews.map(preview => typeof preview === 'string' ? preview || 'Blank' : 'Artwork').join(' / ');
  const summary = {...design.settings, linked: design.linked, posts: design.posts ? design.posts.split('.').length : 0};
  if (design.layouts?.length) {
    // Stored layouts can belong to other sizes. Only the active planner
    // knows which selection applies to this particular checkpoint.
    Object.assign(summary,supportFields(supportDescription));
    // Editing promotes a setup for eviction purposes, even after Undo.
    // Compare placements by setup key without changing the saved order.
    const edited=design.layouts.filter(hasEdits).sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0);
    if (edited.length) summary.ribPlacement=JSON.stringify(edited.map(({key,poses})=>
      [key,Object.entries(poses).map(([pose,ids])=>[pose,placement(ids)])]));
  }
  return {previews, title, summary};
}

function pixelBytes(design) {
  const artwork = new Set([...design.art, ...design.drafts.map(draft => draft.artwork)]);
  let bytes = 0;
  for (const item of artwork) {
    if (!item) continue;
    const planes = new Set([item.image?.data, item.source?.original?.data, item.source?.matte?.data, item.edits,
      ...(item.layers ?? []).map(layer => layer.data)]);
    for (const plane of planes) bytes += plane?.byteLength ?? 0;
  }
  return bytes;
}

function archive(designs, old, previous) {
  const {id, version, updated, history = []} = old;
  if (!previous) return history;
  const prior = {version, updated, ...checkpoint(previous,old.summary), bytes: pixelBytes(previous)};
  const retained = [];
  let bytes = 0;
  for (const item of [prior, ...history]) {
    if (retained.length === versionLimit - 1 || bytes + item.bytes > historyByteLimit) {
      if (item !== prior) designs.delete([id, item.version]);
      continue;
    }
    bytes += item.bytes;
    retained.push(item);
  }
  if (retained.includes(prior)) designs.put(previous, [id, version]);
  return retained;
}

function flush() {
  clearTimeout(timer);
  if (!pending) return tail;
  const { owner, design, number, supportDescription, legacy, staleAddress } = pending;
  pending = null;
  return enqueue(async () => {
    const card = await transaction((cards,designs,done) => {
      cards.get(owner.id).onsuccess = ({target:{result:old}}) => {
        const conflict = owner.version !== old?.version;
        const id = conflict ? uid() : owner.id;
        const proof = checkpoint(design,supportDescription);
        const name = conflict ? `${old?.name || proof.title} (copy)` : (old ? old.name : owner.name);
        function commit(history) {
          const next = {id, ...proof, updated: Date.now(), version: uid(), name, history};
          cards.put(next,id);
          designs.put(design,id);
          done(next);
        }
        if (old && !conflict) {
          designs.get(id).onsuccess = event => commit(archive(designs, old, event.target.result));
        } else commit([]);
      };
    });
    // A newer edit can be queued while the transaction forks the project.
    // Carry the notice to the next successful save for this owner only.
    rememberPending(card.id,legacy);
    if (owner.id!==card.id) owner.forked=true;
    Object.assign(owner,{id:card.id,version:card.version,name:card.name});
    if (number===sequence) {
      rememberOwner(design.layouts?.length?owner:null,staleAddress?.());
      report(owner.forked ? `Project changed elsewhere. Saved on this device as “${card.name}”.` : 'Saved on this device');
      delete owner.forked;
    }
  }).catch(() => {
    if (number === sequence) report('Could not save locally. Download the project before leaving.');
  });
}
// A file may contain unvalidated slots. Only count selections the editor
// confirmed, tracking their immutable arrays across reordering and eviction.
function recordPlan({mesh,options,confirmedIds},layouts,prior,keyForDesign) {
  const confirmed=[];
  const plan=prior?.plans.find(item=>item.mesh===mesh);
  for (const {key,poses} of layouts) {
    if (JSON.parse(key)[1]!==mesh) continue;
    const previous=prior?.layouts.find(item=>item.key===key);
    for (const [index,ids] of Object.entries(poses)) {
      if (ids===confirmedIds || (previous?.poses[index]===ids &&
          plan?.confirmed.some(([k,i])=>k===key && i===index))) confirmed.push([key,index]);
    }
  }
  return {mesh,options,confirmed,key:keyForDesign};
}

function setupLabel(layouts,{mesh,options,confirmed}) {
  if (!historyPrinter) return;
  const {saved}=matchLayout(layouts,mesh,historyPrinter,options);
  if (!saved) return;
  const {index,enabled,poses}=saved;
  const ids=poses[index];
  const counted=ids && confirmed.some(([key,i])=>Number(i)===index &&
    layouts.find(item=>item.key===key)?.poses[index]===ids);
  return `${options[index].label}, ${!enabled?'off':counted?`${ids.length} ribs`:'on'}`;
}

// Save as new takes the exact immutable layout list, including from examples
// that have no project owner. Never infer a count from matching slot values.
const confirmedSetups=new WeakMap();
const importedSetups=new WeakMap();
export function rememberSetup(owner,design,description) {
  const {color,isCycling,material,lighting,environment,...shape}=design.settings;
  const key=JSON.stringify([Object.entries(shape).sort(([a],[b])=>a.localeCompare(b)),design.posts]);
  // Keep file provenance separate from planner confirmation. A finish change
  // or an explicit copy can reuse the neutral label for the same snapshot.
  if (description?.supports?.startsWith('Imported file:') && design.layouts) {
    importedSetups.set(design.layouts,{key,art:design.art,supports:description.supports});
  }
  const source=importedSetups.get(design.layouts);
  if (!description && source?.key===key && design.art.every((item,i)=>item===source.art[i]) &&
      design.layouts.some(compatibleImport)) {
    return {supports:source.supports};
  }
  const prior=owner.setup && design.art.every((item,i)=>item===owner.setup.art[i])?owner.setup:null;
  let plans=description?.supportPlans??[];
  if (description?.mesh) {
    const plan=recordPlan(description,design.layouts,prior,key);
    // Retain at most one description per saved mesh, never an evicted size.
    const meshes=new Set(design.layouts.map(item=>JSON.parse(item.key)[1]));
    plans=[plan,...(prior?.plans??[]).filter(p=>p.mesh!==plan.mesh && p.key!==key && meshes.has(p.mesh))];
  } else if (!description && prior && prior.layouts===design.layouts) plans=prior.plans;
  owner.setup=plans.length?{layouts:design.layouts,art:design.art,plans}:null;
  if (owner.setup) confirmedSetups.set(design.layouts,owner.setup);
  const active=plans.find(plan=>plan.key===key);
  return plans.length?{supportPlans:plans,supports:active && setupLabel(design.layouts,active)}:description;
}

export function autosave(design, immediate=false, supportDescription, legacy, staleAddress) {
  current ??= {id:uid()};
  supportDescription=rememberSetup(current,design,supportDescription);
  pending = {owner:current,design,supportDescription,legacy,staleAddress,number:++sequence};
  report('Saving…');
  clearTimeout(timer);
  if (immediate) return flush();
  timer = setTimeout(flush,400);
}
export function detachProject() {
  flush();
  current = null;
  sequence++;
  report('');
}
document.addEventListener('visibilitychange',()=>{ if (document.hidden) flush(); });
window.addEventListener('pagehide',flush);

function downloadProject(design, name) {
  const url = URL.createObjectURL(writeProject(design, name.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 80)));
  const link = document.createElement('a');
  link.href = url;
  const filename = name.trim().replace(/[^\p{L}\p{N} ._-]+/gu, '-').slice(0, 80);
  link.download = `${filename || 'project'}.doubletake`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

// A reloaded example has no IndexedDB checkpoint. Ask the preview worker
// for the actual scaled mesh and slot range before recording its first count.
function checkExample(layouts,signal) {
  const profile=historyPrinter;
  return new Promise(resolve=>{
    let worker,description,ids;
    const timeout=setTimeout(()=>finish(),15000);
    function finish(result) {
      clearTimeout(timeout);
      worker?.terminate();
      resolve(result);
    }
    signal.addEventListener('abort',()=>finish(),{once:true});
    try {
      worker=new Worker(new URL('./layer-worker.mjs',import.meta.url),{type:'module'});
      worker.onerror=worker.onmessageerror=()=>finish();
      worker.onmessage=({data})=>{
        if (data.plan) {
          if (validSelection(ids,data.plan.ribs.length)) description.confirmedIds=ids;
          return finish(description);
        }
        if (!data.mesh) return finish();
        const {saved}=matchLayout(layouts,data.mesh,profile,data.options);
        if (!saved) return finish();
        description={mesh:data.mesh,options:data.options.map(({label,bounds,fit})=>({label,bounds,fit}))};
        ids=saved.poses[saved.index];
        if (!ids) return finish(description);
        worker.postMessage({index:saved.index,supported:true,height:profile.layer});
      };
      worker.postMessage({...historyModel,profile});
    } catch { finish(); }
  });
}

export function Library({ capture, restore, exampleLayouts, shaping }) {
  const switching = useRef(null);
  const picker = useRef(null);
  const [cards,setCards] = useState([]);
  const [notice,setNotice] = useState(status);
  const [feedback, setFeedback] = useState('');
  const [editing,edit] = useState(null);
  const [history, showHistory] = useState(null);
  const [open,toggle] = useState(false);
  const [importing, setImporting] = useState(false);
  useEffect(() => () => switching.current?.abort(), []);
  useEffect(()=>{
    let active=true;
    function refresh() {
      setNotice(status);
      if (!open || status==='Saving…') return;
      transaction((store,_,done)=>{store.getAll().onsuccess=e=>done(e.target.result);},'readonly')
        .then(list=>{ if(active) setCards(list.sort((a,b)=>b.updated-a.updated)); })
        .catch(()=>{ if(active) setNotice(status || 'Local storage unavailable. You can still download a project file.'); });
    }
    refresh();
    events.addEventListener('change',refresh);
    return ()=>{active=false;events.removeEventListener('change',refresh);};
  },[open]);

  function cancelSwitch() {
    switching.current?.abort();
    switching.current = null;
    setImporting(false);
    setFeedback(text => text === 'Reading project on this device…' ? '' : text);
  }

  function startSwitch() {
    cancelSwitch();
    const request = new AbortController();
    const started = sequence;
    switching.current = request;
    return {request, ready: () => !request.signal.aborted && started === sequence && !pending};
  }

  function switchTo(design, owner, save = false, supportDescription) {
    // The editor mutates these containers; keep the queued checkpoint intact.
    const opened = {...design, settings: {...design.settings}, art: [...design.art], drafts: design.drafts.map(draft => ({...draft}))};
    if (!restore(opened, owner.id)) return false;
    current = owner;
    if (save) autosave(design, true, supportDescription);
    else {
      rememberSetup(owner,design,supportDescription);
      rememberOwner(design.layouts?.length?owner:null);
      sequence++;
      report('Saved on this device');
    }
    return true;
  }

  async function importProject(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file || status === 'Saving…') return;
    const {request, ready} = startSwitch();
    setImporting(true);
    setFeedback('Reading project on this device…');
    try {
      const {design, name} = await readProject(file);
      if (!ready()) return;
      await validateProjectPosts(design, request.signal);
      if (!ready() || !switchTo(design, {id: uid(), name}, true, importedSupports(design.layouts))) return;
      showHistory(null);
      edit(null);
      setFeedback('Opened the imported project.');
    } catch (error) {
      if (ready()) setFeedback(error.message);
    } finally {
      if (switching.current === request) {
        switching.current = null;
        setImporting(false);
        setFeedback(text => text === 'Reading project on this device…' ? 'The editor changed. Choose the file again to import it.' : text);
      }
    }
  }

  async function act(card,action,value) {
    if (status==='Saving…') return;
    const started = sequence;
    const switchingProject = action === 'open' || action === 'restore';
    const operation = switchingProject ? startSwitch() : null;
    setFeedback('');
    if (action==='remove' && !confirm(`Remove ${card.name || card.title} from this device?`)) return;
    try {
      const result=await enqueue(()=>transaction((store,designs,done)=>{
        store.get(card.id).onsuccess=e=>{
          const fresh=e.target.result;
          if (!fresh || fresh.version!==card.version) return;
          if(action==='remove') {
            store.delete(card.id);
            designs.delete(card.id);
            for (const entry of fresh.history ?? []) designs.delete([card.id, entry.version]);
            done(true);
            return;
          }
          if(action==='rename') {
            const name = value.trim().slice(0, 80) || null;
            store.put({...fresh,name},card.id);
            done({name});
            return;
          }
          const source = action === 'restore' ? fresh.history?.find(entry => entry.version === value) : fresh;
          if (!source) return;
          const supportDescription=supportFields(source.summary);
          const key = action === 'restore' ? [card.id, value] : card.id;
          designs.get(key).onsuccess=event=>{
            const design=event.target.result;
            if(!design) return;
            if(action==='copy') {
              const id=uid();
              store.put({...fresh, ...checkpoint(design,supportDescription), id, history: [], version:uid(),updated:Date.now(),name:`${fresh.name || fresh.title} (copy)`},id);
              designs.put(design,id);
            }
            done({design, name: fresh.name, supportDescription});
          };
        };
      }));
      if (operation && !operation.ready()) return;
      if (!result) {
        setFeedback('Projects changed in another tab. Try again.');
        events.dispatchEvent(new Event('change'));
        return;
      }
      if (switchingProject) {
        if (!switchTo(result.design, {id:card.id,version:card.version,name:result.name}, action === 'restore', result.supportDescription)) {
          setFeedback('Could not switch projects. Try again.');
          return;
        }
        if (action === 'open') toggle(false);
        else setFeedback('Opened the earlier version.');
      } else if (action === 'download') {
        downloadProject(result.design, result.name || card.title);
      } else {
        if (current?.id === card.id) {
          if (action === 'remove' && started === sequence) current = null;
          if (action === 'rename') current.name = result.name;
        }
        setFeedback(action==='remove' ? 'Removed from this device.' : 'Project list updated.');
        events.dispatchEvent(new Event('change'));
      }
      edit(null);
    } catch {
      if (!operation || operation.ready()) setFeedback(action === 'download' ? 'Could not download this project.' : 'Could not access projects.');
    }
  }

  const saving = notice === 'Saving…';
  const historyCard = cards.find(card => card.id === history);
  return <details open={open} onToggle={event => {
    const expanded = event.currentTarget.open;
    toggle(expanded);
    if (!expanded) cancelSwitch();
  }}>
    <summary>My projects</summary>
    <p className="text-sm text-muted-foreground">Edits autosave in this browser. Project files include artwork, applied photos and support layouts. Shared links omit layouts.</p>
    {open && <input ref={picker} hidden type="file" accept=".doubletake" aria-label="Choose Doubletake project" onChange={importProject}/>}
    <div className="my-2 flex flex-wrap gap-1">
      <Button variant="outline" size="sm" disabled={!capture || saving || (exampleLayouts && shaping)} onClick={async() => {
        if (pending || status === 'Saving…') return;
        cancelSwitch();
        const design=capture();
        const owner={id:uid(),setup:confirmedSetups.get(design.layouts)};
        let description;
        if (exampleLayouts && !owner.setup && historyModel) {
          const {request,ready}=startSwitch();
          description=await checkExample(design.layouts,request.signal);
          if (!ready()) return;
        }
        setFeedback(switchTo(design, owner, true, description) ? '' : 'Could not start a project. Try again.');
      }}>Save as new project</Button>
      <Button variant="outline" size="sm" disabled={!capture} onClick={() => {
        try {
          const design = capture();
          downloadProject(design, current?.name || checkpoint(design).title);
        } catch { setFeedback('Could not download the current project.'); }
      }}>Download current project</Button>
      <Button variant="outline" size="sm" disabled={saving} onClick={() => picker.current.click()}>Import project</Button>
      {importing && <Button variant="ghost" size="sm" onClick={() => { cancelSwitch(); setFeedback('Import canceled.'); }}>Cancel import</Button>}
    </div>
    {notice && <p className="text-sm text-muted-foreground">{notice}</p>}
    {feedback && <p className="text-sm text-muted-foreground" role="status">{feedback}</p>}
    <div className="project-list">{cards.map(card=><div key={card.id} className="py-2 border-t">
      <button className="project-row" onClick={()=>act(card,'open')} disabled={saving}>
        <span className="project-thumb" aria-hidden="true">{card.previews.map((p,i)=>typeof p==='string'?<b key={i}>{p.slice(0,5)}</b>:<Proof key={i} {...p}/>)}</span>
        <span className="truncate">{card.name || card.title}</span>
      </button>
      {editing===card.id ? <form className="flex gap-1" onSubmit={e=>{e.preventDefault();act(card,'rename',e.currentTarget.elements.title.value);}}>
        <Input name="title" aria-label="Project name" maxLength={80} defaultValue={card.name || card.title}/><Button type="submit">Save</Button><Button type="button" variant="ghost" onClick={()=>edit(null)}>Cancel</Button>
      </form> : <div className="flex flex-wrap gap-1">
        <Button size="sm" variant="ghost" onClick={()=>act(card,'download')} disabled={saving}>Download</Button>
        <Button size="sm" variant="ghost" aria-expanded={history===card.id} onClick={() => showHistory(history === card.id ? null : card.id)}>History</Button>
        <Button size="sm" variant="ghost" onClick={()=>edit(card.id)}>Rename</Button>
        <Button size="sm" variant="ghost" onClick={()=>act(card,'copy')} disabled={saving}>Duplicate</Button>
        <Button size="sm" variant="ghost" onClick={()=>act(card,'remove')} disabled={saving}>Remove</Button>
      </div>}
    </div>)}</div>
    {historyCard && <History key={historyCard.id} card={historyCard} disabled={saving} onRestore={version => act(historyCard, 'restore', version)} />}
  </details>;
}

export function SaveStatus() {
  const [text,set] = useState(status);
  useEffect(()=>{const update=()=>set(status);events.addEventListener('change',update);return ()=>events.removeEventListener('change',update);},[]);
  return text && <small role="status" className="block text-muted-foreground">{text}</small>;
}
