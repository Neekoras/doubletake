import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Proof } from './pad.jsx';
import { History, historyByteLimit, versionLimit } from './history.jsx';
import { readProject, validateProjectPosts, writeProject } from './portable.mjs';

// Metadata and editable pixels commit together. Listing projects never reads
// the source images. A competing tab must fork rather than overwrite edits.
let database, tail = Promise.resolve(), current, timer, pending;
let sequence=0;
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

function checkpoint(design) {
  const previews = design.art.map((item, i) => item ? {mask: item.mask, aspect: item.aspect} : design.settings[`message${i+1}`]);
  const title = previews.map(preview => typeof preview === 'string' ? preview || 'Blank' : 'Artwork').join(' / ');
  const summary = {...design.settings, linked: design.linked, posts: design.posts ? design.posts.split('.').length : 0};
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
  const prior = {version, updated, ...checkpoint(previous), bytes: pixelBytes(previous)};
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
  const { owner, design, number } = pending;
  pending = null;
  return enqueue(async () => {
    const card = await transaction((cards,designs,done) => {
      cards.get(owner.id).onsuccess = ({target:{result:old}}) => {
        const conflict = owner.version !== old?.version;
        const id = conflict ? uid() : owner.id;
        const proof = checkpoint(design);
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
    Object.assign(owner,{id:card.id,version:card.version,name:card.name});
    if (number===sequence) report('Saved on this device');
  }).catch(() => {
    if (number === sequence) report('Could not save locally. Download the project or copy a link before leaving.');
  });
}
export function autosave(design, immediate=false) {
  current ??= {id:uid()};
  pending = {owner:current,design,number:++sequence};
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

export function Library({ capture, restore }) {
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

  function switchTo(design, owner, save = false) {
    // The editor mutates these containers; keep the queued checkpoint intact.
    const opened = {...design, settings: {...design.settings}, art: [...design.art], drafts: design.drafts.map(draft => ({...draft}))};
    if (!restore(opened, owner.id)) return false;
    current = owner;
    if (save) autosave(design, true);
    else {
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
      if (!ready() || !switchTo(design, {id: uid(), name}, true)) return;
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
          if (action === 'restore' && !fresh.history?.some(entry => entry.version === value)) return;
          const key = action === 'restore' ? [card.id, value] : card.id;
          designs.get(key).onsuccess=event=>{
            const design=event.target.result;
            if(!design) return;
            if(action==='copy') {
              const id=uid();
              store.put({...fresh, ...checkpoint(design), id, history: [], version:uid(),updated:Date.now(),name:`${fresh.name || fresh.title} (copy)`},id);
              designs.put(design,id);
            }
            done({design, name: fresh.name});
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
        if (!switchTo(result.design, {id:card.id,version:card.version,name:result.name}, action === 'restore')) {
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
    <p className="text-sm text-muted-foreground">Edits autosave in this browser. Project files include editable artwork and applied photos. Shared links include shapes only.</p>
    {open && <input ref={picker} hidden type="file" accept=".doubletake" aria-label="Choose Doubletake project" onChange={importProject}/>}
    <div className="my-2 flex flex-wrap gap-1">
      <Button variant="outline" size="sm" disabled={!capture || saving} onClick={() => {
        if (pending || status === 'Saving…') return;
        cancelSwitch();
        setFeedback(switchTo(capture(), {id: uid()}, true) ? '' : 'Could not start a project. Try again.');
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
