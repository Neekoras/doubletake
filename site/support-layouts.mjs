import { bedFit } from './printer.mjs';

// Pose and rib indexes refer to the ordering of the current planner, not to
// coordinates supplied by a file. Change the planner tag if that order changes.
export const layoutLimit=6;
export const maxCandidates=300000; // two passes, each bounded to 150000 cells
export const hasEdits=layout=>Object.keys(layout.poses).length>0;
export function planningInputs({nozzle,layer,width,depth,height,clearance}) {
  return {nozzle,layer,width,depth,height,clearance};
}
export function layoutKey(mesh,profile) {
  return JSON.stringify(['ribs1',mesh,planningInputs(profile)]);
}

// The planner uses the mesh, nozzle, layer and signed pose basis. Bed limits
// affect that basis only through the quarter-turn in comparePoses. Oversize
// poses are unturned too; current bed fit gates export, not slot identity.
export function samePose({bounds,fit},profile,previous) {
  if (previous.layer!==profile.layer || previous.nozzle!==profile.nozzle) return false;
  const [w,d,h]=bounds;
  const original=fit==='rotate'?[d,w,h]:bounds;
  return (bedFit(original,profile).fit==='rotate')===(bedFit(original,previous).fit==='rotate');
}

export function matchLayout(layouts,mesh,profile,options) {
  const key=layoutKey(mesh,profile);
  const poses={},remaining=[],mismatches={};
  let preview,fallback,required;
  for (const layout of layouts) {
    const [tag,digest,previous]=JSON.parse(layout.key);
    if (tag!=='ribs1' || digest!==mesh) { remaining.push(layout);continue; }
    const compatible=i=>samePose(options[i],profile,previous);
    const rest={};
    for (const [i,ids] of Object.entries(layout.poses)) {
      if (compatible(i)) {
        poses[i]??=ids;
        fallback??={index:Number(i),enabled:layout.enabled};
      }
      else { rest[i]=ids;mismatches[i]??=previous;required??=previous; }
    }
    if (layout.key===key) preview=layout;
    else if (compatible(layout.index)) preview??=layout;
    if (Object.keys(rest).length) remaining.push({...layout,poses:rest});
    else if (!hasEdits(layout) && layout.key!==key) remaining.push(layout);
  }
  const active=preview??fallback;
  const saved=active && {key,poses,index:active.index,enabled:active.enabled};
  return {saved,required,remaining,mismatches};
}

// Current choices come first, then the tab's newest edits. A price change
// used to create a separate record, so merge poses rather than entire keys.
export function recoverLayouts(layouts,legacy,options) {
  const all=[...layouts],overflow=[];
  let free=layoutLimit-layouts.filter(hasEdits).length;
  for (const item of legacy) {
    const [,mesh,profile]=JSON.parse(item.key);
    const {saved}=matchLayout(all,mesh,profile,options);
    const pending={};
    for (const [i,ids] of Object.entries(item.poses)) {
      if (saved?.poses[i]) continue;
      // Reuse an edited slot before promoting a preview or allocating a slot.
      const compatible=layout=>{
        const [,digest,previous]=JSON.parse(layout.key);
        return mesh===digest && samePose(options[i],profile,previous);
      };
      let target=all.findIndex(layout=>hasEdits(layout) && compatible(layout));
      if (target<0) {
        if (!free) { pending[i]=ids;continue; }
        free--;
        target=all.findIndex(compatible);
      }
      if (target<0) all.push({...item,poses:{[i]:ids}});
      else {
        const current=all[target];
        all[target]={...current,poses:{...current.poses,[i]:ids}};
      }
    }
    if (Object.keys(pending).length) overflow.push({...item,poses:pending});
  }
  // Never touch recency when the project already supersedes the tab. Keep
  // matching previews ahead of recovered records so their controls still win.
  const changed=all.filter(item=>!layouts.includes(item));
  if (!changed.length) return {layouts,overflow};
  const mesh=JSON.parse(changed[0].key)[1];
  const matching=item=>JSON.parse(item.key)[1]===mesh;
  const ordered=[];
  let afterPreference=0;
  for (const item of all) {
    if (changed.includes(item)) ordered.splice(afterPreference++,0,item);
    else {
      ordered.push(item);
      if (matching(item)) afterPreference=ordered.length;
    }
  }
  return {layouts:ordered,overflow};
}

// A new immutable snapshot per edit: older autosaves, duplicates and undo
// checkpoints must not share a mutable poses object with the active worker.
export function updateLayouts(layouts,layout) {
  const recent=[{...layout,poses:{...layout.poses}},...layouts.filter(item=>item.key!==layout.key)];
  const edits=recent.filter(hasEdits), previews=recent.filter(item=>!hasEdits(item));
  const oldest=edits.length>layoutLimit?edits.at(-1):previews.length>layoutLimit?previews.at(-1):null;
  return {layouts:recent.filter(item=>item!==oldest),replaced:edits.length>layoutLimit};
}

// A preview must never split, re-key or promote an edited setup. An exact
// match owns its controls; otherwise use one of the separate preview slots.
export function updatePreview(layouts,{key,index,enabled}) {
  const exact=layouts.find(item=>item.key===key);
  if (exact && hasEdits(exact)) return layouts.map(item=>item===exact?{...item,index,enabled}:item);
  return updateLayouts(layouts,{key,index,enabled,poses:{}}).layouts;
}

// Change one pose in its source setup, including on Undo. Re-keying its
// siblings can split a setup on a rotated bed and evict an unrelated edit.
export function editPose(layouts,layout,options) {
  const [,mesh,profile]=JSON.parse(layout.key);
  const {index}=layout;
  const ids=layout.poses[index];
  const compatible=item=>{
    const [,digest,previous]=JSON.parse(item.key);
    return digest===mesh && samePose(options[index],profile,previous);
  };
  const source=layouts.find(item=>item.poses[index] && compatible(item)) ?? layouts.find(item=>hasEdits(item) && compatible(item));
  if (ids && !source) return updateLayouts(layouts,{...layout,poses:{[index]:ids}});
  const kept=[];
  for (const item of layouts) {
    if (ids && item===source) {
      kept.unshift({...item,poses:{...item.poses,[index]:ids}});
    } else if (!item.poses[index] || !compatible(item)) {
      kept.push(item);
    } else {
      const poses={...item.poses};
      delete poses[index];
      if (Object.keys(poses).length) kept.push({...item,poses});
    }
  }
  return {layouts:updatePreview(kept,layout)};
}

export function validSelection(ids,count) {
  return Array.isArray(ids) && ids.length<=count && ids.every(i=>Number.isInteger(i) && i>=0 && i<count) && new Set(ids).size===ids.length;
}

// The tab copy is only for refreshing the same document. Opening a project,
// example, shared URL or checkpoint starts from that design's own snapshot.
const tabKey='doubletake.current-layouts.v1';
const exampleKey='doubletake.example-layouts.v1';
const pendingKey='doubletake.pending-supports.v1';
const pendingPoses=legacy=>legacy?.map(item=>({key:item.key,poses:Object.keys(item.poses)}));

// Only a successful save can associate the tab's offer with a project. Keep
// the actual legacy slots out of project snapshots until explicit recovery.
export function rememberPending(id,legacy) {
  if (!legacy) return;
  try {
    // Reload restores the document, not its IndexedDB owner. A subsequent
    // autosave can create a new project; it must not move or clear the offer.
    const owner=JSON.parse(sessionStorage.getItem(pendingKey))?.id;
    if (owner && owner!==id) return;
    if (legacy.length) sessionStorage.setItem(pendingKey,JSON.stringify({id,pending:pendingPoses(legacy)}));
    else sessionStorage.removeItem(pendingKey);
  } catch { /* The current document can still offer recovery. */ }
}
export function pendingForProject(id) {
  try {
    const offer=JSON.parse(sessionStorage.getItem(pendingKey));
    if (offer?.id===id && Array.isArray(offer.pending)) return readLegacy(offer.pending);
  } catch { /* Optional tab storage. */ }
}

function readLegacy(pending) {
  let old;
  try { old=JSON.parse(sessionStorage.getItem('doubletake.supports.v1')); }
  catch { return; }
  const candidates=[];
  if (Array.isArray(old)) for (const item of old.slice(0,2*layoutLimit)) {
    try {
      const [mesh,profile]=JSON.parse(item.key);
      const key=layoutKey(mesh,profile);
      const [layout]=readLayouts([{...item,key}],ids=>ids);
      if (pending && !pending.includes(key)) {
        for (const i of Object.keys(layout.poses)) {
          if (!pending.some(entry=>entry?.key===key && entry.poses.includes(i))) delete layout.poses[i];
        }
      }
      if (hasEdits(layout)) candidates.push(layout);
    } catch { /* Skip only the unreadable setup. */ }
  }
  if (candidates.length) return candidates;
}

export function cacheLayouts(layouts,legacy,example=false,url=location.href) {
  const key=example?exampleKey:tabKey;
  try {
    const pending=pendingPoses(legacy);
    sessionStorage.setItem(key,JSON.stringify({url,layouts,pending}));
    return true;
  } catch {
    try { sessionStorage.removeItem(key); } catch { /* unavailable */ }
    return false;
  }
}
export function reloadSetup(example=false) {
  try {
    if (performance.getEntriesByType('navigation')[0]?.type==='reload') {
      const raw=sessionStorage.getItem(example?exampleKey:tabKey);
      const cached=JSON.parse(raw);
      if (raw!==null && cached?.url!==location.href) return {layouts:[]};
      const layouts=cached?readLayouts(cached.layouts,ids=>ids):[];
      // Pre-project builds had no owner or URL. Do not assign these edits to
      // a project automatically, even when its geometry happens to match.
      if (!example && (raw===null || Array.isArray(cached?.pending))) {
        return {layouts,legacy:readLegacy(cached?.pending)};
      }
      return {layouts};
    }
  } catch { /* A tab cache is optional, never the project authority. */ }
  return {layouts:[]};
}

function requireLayout(valid) {
  if (!valid) throw Error('Invalid support layout in this Doubletake project.');
}
export function readLayouts(list,decode) {
  requireLayout(Array.isArray(list) && list.length<=2*layoutLimit);
  const seen=new Set();
  const layouts=list.map(({key,index,enabled,poses})=>{
    requireLayout(typeof key==='string' && key.length<=512 && !seen.has(key));
    seen.add(key);
    const [,mesh,profile]=JSON.parse(key);
    requireLayout(typeof mesh==='string' && mesh.split('.').length===32 && mesh.split('.').every(n=>/^\d{1,3}$/.test(n) && +n<=255));
    requireLayout(Object.values(planningInputs(profile)).every(Number.isFinite) && layoutKey(mesh,profile)===key);
    requireLayout(Number.isInteger(index) && index>=0 && index<6 && typeof enabled==='boolean');
    requireLayout(poses && typeof poses==='object' && !Array.isArray(poses));
    const selected={};
    for (const [pose,value] of Object.entries(poses)) {
      requireLayout(/^[0-5]$/.test(pose));
      const ids=decode(value);
      requireLayout(validSelection(ids,maxCandidates));
      selected[pose]=ids;
    }
    return {key,index,enabled,poses:selected};
  });
  const edited=layouts.filter(hasEdits).length;
  requireLayout(edited<=layoutLimit && layouts.length-edited<=layoutLimit);
  return layouts;
}
