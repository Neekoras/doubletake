import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Proof } from './pad.jsx';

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
  tail = run.catch(() => report('Could not save locally. Copy the link before leaving.'));
  return run;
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
        const previews = design.art.map((a,i)=>a ? {mask:a.mask,aspect:a.aspect} : design.settings[`message${i+1}`]);
        const title = previews.map(p=>typeof p==='string'?p || 'Blank':'Artwork').join(' / ');
        const next = { id, previews, updated:Date.now(), version:uid(),
          name:conflict ? `${title} (copy)` : old?.name, title };
        cards.put(next,id);
        designs.put(design,id);
        done(next);
      };
    });
    Object.assign(owner,{id:card.id,version:card.version});
    if (number===sequence) report('Saved on this device');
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

export function Library({ capture, restore }) {
  const opening=useRef(0);
  const [cards,setCards] = useState([]);
  const [notice,setNotice] = useState(status);
  const [editing,edit] = useState(null);
  const [open,toggle] = useState(false);
  useEffect(()=>{
    let active=true;
    function refresh() {
      setNotice(status);
      if (!open || status==='Saving…') return;
      transaction((store,_,done)=>{store.getAll().onsuccess=e=>done(e.target.result);},'readonly')
        .then(list=>{ if(active) setCards(list.sort((a,b)=>b.updated-a.updated)); })
        .catch(()=>{ if(active) setNotice('Local storage unavailable. Copy a link instead.'); });
    }
    refresh();
    events.addEventListener('change',refresh);
    return ()=>{active=false;events.removeEventListener('change',refresh);};
  },[open]);
  async function act(card,action,name) {
    if (status==='Saving…') return;
    const started=sequence;
    const request=action==='open' ? ++opening.current : null;
    if (action==='remove' && !confirm(`Remove ${card.name || card.title} from this device?`)) return;
    try {
      const result=await enqueue(()=>transaction((store,designs,done)=>{
        store.get(card.id).onsuccess=e=>{
          const fresh=e.target.result;
          if (!fresh || fresh.version!==card.version) return;
          if(action==='remove') {store.delete(card.id); designs.delete(card.id);done(true);}
          if(action==='rename') {store.put({...fresh,name:name.trim() || null},card.id);done(true);}
          if(action==='open' || action==='copy') designs.get(card.id).onsuccess=event=>{
            const design=event.target.result;
            if(!design) return;
            if(action==='copy') {
              const id=uid();
              store.put({...fresh,id,version:crypto.randomUUID(),updated:Date.now(),name:`${fresh.name || fresh.title} (copy)`},id);
              designs.put(design,id);
            }
            done(design);
          };
        };
      }));
      if (started!==sequence || (request && request!==opening.current)) return;
      if (!result) return report('Projects changed in another tab. Try again.');
      if (action==='open') {
        if (pending || status==='Saving…' || !restore(result,card.id)) return report('Could not switch projects. Try again.');
        current={id:card.id,version:card.version};
        toggle(false);
      }
      if(action==='remove' && current?.id===card.id) current=null;
      edit(null);
      report(action==='remove'?'Removed from this device':action==='open'?'Saved on this device':'Project list updated');
    } catch { setNotice('Could not access projects. Copy the link before leaving.'); }
  }
  return <details open={open} onToggle={e=>toggle(e.currentTarget.open)}>
    <summary>My projects</summary>
    <p className="text-sm text-muted-foreground">Edits autosave in this browser, including applied photos. Shared links include shapes only.</p>
    <Button variant="outline" className="my-2 w-full" disabled={!capture || notice==='Saving…'} onClick={()=>{
      const snapshot=capture();
      const id=uid();
      if(!restore(snapshot,id)) return report('Could not start a project. Try again.');
      detachProject();
      current={id};
      autosave(capture(),true);
    }}>Save as new project</Button>
    {notice && <p className="text-sm text-muted-foreground">{notice}</p>}
    <div className="project-list">{cards.map(card=><div key={card.id} className="py-2 border-t">
      <button className="project-row" onClick={()=>act(card,'open')} disabled={notice==='Saving…'}>
        <span className="project-thumb" aria-hidden="true">{card.previews.map((p,i)=>typeof p==='string'?<b key={i}>{p.slice(0,5)}</b>:<Proof key={i} {...p}/>)}</span>
        <span className="truncate">{card.name || card.title}</span>
      </button>
      {editing===card.id ? <form className="flex gap-1" onSubmit={e=>{e.preventDefault();act(card,'rename',e.currentTarget.elements.title.value);}}>
        <Input name="title" aria-label="Project name" maxLength={80} defaultValue={card.name || card.title}/><Button type="submit">Save</Button><Button type="button" variant="ghost" onClick={()=>edit(null)}>Cancel</Button>
      </form> : <div className="flex gap-1">
        <Button size="sm" variant="ghost" onClick={()=>edit(card.id)}>Rename</Button>
        <Button size="sm" variant="ghost" onClick={()=>act(card,'copy')}>Duplicate</Button>
        <Button size="sm" variant="ghost" onClick={()=>act(card,'remove')}>Remove</Button>
      </div>}
    </div>)}</div>
  </details>;
}

export function SaveStatus() {
  const [text,set] = useState(status);
  useEffect(()=>{const update=()=>set(status);events.addEventListener('change',update);return ()=>events.removeEventListener('change',update);},[]);
  return text && <small role="status" className="block text-muted-foreground">{text}</small>;
}
