import { buildSculpture } from './masks.mjs';
import { autosave, detachProject, rememberSetup, resumeProject, unsaved } from './library.jsx';
import { cacheLayouts, pendingForProject, reloadSetup } from './support-layouts.mjs';
import { artworkURL, readArtwork } from './artwork.mjs';
import { showTransport, showWorkbench } from './workbench.jsx';
import { showPairs } from './pairs.jsx';
import { examples } from './examples.mjs';
import { inspectPrint, preparePrint, measurePrint } from './print-check.mjs';
import { drawProjections } from './projections.mjs';
import { backgrounds, createRenderer } from './renderer.mjs';
import { readSettings, settingsURL, printScales, finishes } from './settings.mjs';
import { printSize } from './size.mjs';

const element = id => document.getElementById(id);
const stage = element('stage');
const canvases = [element('sculpture'), element('fallback')];
const renderer = createRenderer(...canvases);
const angle = element('angle');
const viewLabel = element('view-label');
const views = [...document.querySelectorAll('[data-angle]')];
const viewWords = views.map(button => button.querySelector('strong'));
const proofs = views.map(button => button.querySelector('canvas'));
const edit = element('edit');
document.querySelector('.skip').addEventListener('click', event => {
  event.preventDefault();
  if (!element('work').classList.contains('editing')) edit.click();
  element('messages-heading').focus();
  element('messages-heading').scrollIntoView({ block: 'nearest' });
});
edit.addEventListener('click', () => {
  const editing = element('work').classList.toggle('editing');
  edit.querySelector('span').textContent = editing ? 'Back to gallery' : 'Edit sculpture';
  if (editing) element('messages-heading').focus({ preventScroll: true });
  window.scrollTo(0, 0);
});
const empty = element('empty');
const exhibit = stage.closest('.exhibit');
const revealButton = element('reveal');
const revealLabel = element('reveal-label');
const revealStatus = element('reveal-status');
const projectionToggle = element('projection-toggle');
const projectionPanel = element('projection-panel');
const projectionViews = element('projection-views');
const projectionEmpty = element('projection-empty');
const projectionCanvases = [element('projection-front'), element('projection-side')];
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const pointers = new Map();
const camera = { yaw: 32, pitch: 19, zoom: 1 };
let settings, model;
let displayedRevision, displayedWords;
let savedWork, exampleName, projectKey, drafts = [{},{}];
let setup=reloadSetup(history.state?.doubletakeReturn?.exampleName);
let customized = false;
function customize() {
  if (exampleName && !customized) {
    customized = true;
    refreshPairs();
  }
}
let art = [null, null], warning = '';
let conflicts = [];
let posts = '', pendingPosts = null, postNote = '';
let acceptedPosts='';
const recipeReady=()=>!posts || posts===acceptedPosts;
let postPreview = null, selectedPart = 0;
const marker = document.createElement('span');
marker.className = 'part-marker';
marker.setAttribute('aria-hidden','true');
marker.hidden = true;
stage.append(marker);
function clearPosts() {
  acceptedPosts='';
  postPreview = null;
  selectedPart = 0;
  posts = '';
  pendingPosts = null;
  postNote = '';
}
function togglePost(id) {
  if (smoothing || postPreview || modelFrame || !model.islands?.some(p=>p.id===id)) return;
  selectedPart = model.islands.findIndex(p=>p.id===id);
  const selection = posts.split('.').filter(Boolean);
  const index = selection.findIndex(token=>token.startsWith(id+'_'));
  if (index>=0) selection.splice(index,1);
  else selection.push(id);
  pendingPosts = selection.join('.');
  postNote = '';
  refreshModel();
}
function resolvePreview(keep) {
  if (!postPreview || modelFrame || smoothing) return;
  if (keep) {
    acceptedPosts = posts = postPreview.recipe;
    customize();
  }
  else model = postPreview.before;
  postPreview = null;
  preparedPrint = {parts:model.parts, floating:model.floating, highlighted:new Set()};
  saveSettings();
  present();
}
function applyFixes(pair) {
  customize();
  clearPosts();
  art = pair;
  saveSettings();
  refreshModel();
}
let invalidLink = false;
const reading = i => art[i] ? (art[i].kind === 'draw' ? 'Drawing' : 'Image') : settings[`message${i + 1}`];
function shareURL() {
  const url = artworkURL(settingsURL(location.href, settings), art);
  if (posts) url.searchParams.set('posts',posts);
  else url.searchParams.delete('posts');
  return url;
}
// Update before the next animation frame so Copy sees even a just-typed edit.
let snapshot, pendingExport;
function currentShare() { return snapshot; }
function trackShare(url,action) {
  if (snapshot?.url === url) return;
  snapshot = { url };
  if (!pendingExport) return;
  // Address normalization can reorder the same parameters on refresh.
  const key=exportKey(url);
  if (key===pendingExport.key) return;
  // A text edit can implicitly clear letter offsets or posts. The already
  // named print snapshot still belongs to the originally requested words.
  if (action==='camera' || ((action==='text' || action==='appearance') && pendingExport.kind!=='proof sheet')) {
    pendingExport.key=key;
    return;
  }
  pendingExport.controller.abort();
}

function exportKey(url) {
  if (!url) return null;
  const {searchParams,hash}=new URL(url);
  searchParams.sort();
  return searchParams.toString()+hash;
}

async function prepareExport(kind,controller,onName) {
  requireFinishedModel();
  const job={controller,kind,key:exportKey(snapshot.url)};
  pendingExport=job;
  try {
    if (kind==='proof sheet') {
      // Canvas encoding cannot be interrupted, but it need not hold the UI lock.
      const canceled=new Promise((_,reject)=>{
        controller.signal.onabort=()=>reject(controller.signal.reason);
      });
      await Promise.race([downloadSheet(controller.signal),canceled]);
    }
    else await download(kind,controller.signal,onName);
  } finally {
    controller.signal.onabort=null;
    if (pendingExport===job) pendingExport=null;
  }
}
function setArt(i, item) {
  customize();
  clearPosts();
  art[i] = item;
  if (item) linked = false;
  camera.zoom = 1;
  saveSettings();
  refreshModel();
}
let sourceModel, printAnalysis, preparedPrint;
let smoothing = false, smoothJob, smoothTimer, idleWorker;
let spacingTimer, generation = 0;
const hasSolid = () => Boolean(model.indices?.length || model.cubes?.length);
let frame = 0;
let modelFrame = 0;
let animation = 0;
let timer = 0;
let targetYaw = null;
let revealing = false;
let linked = false;
let inspecting = false;
let revision = 0;
let editNumber = 0, deferredSave;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const wrap = yaw => ((yaw % 360) + 360) % 360;
const shortest = (from, to) => wrap(to - from + 180) - 180;

function render() {
  frame = 0;
  const island = inspecting && !smoothing && model.islands?.[selectedPart];
  const center = island && island.min.map((v,i)=>(v+island.max[i])/2);
  const point = renderer.draw(camera,center);
  marker.hidden = !point || point.some(n=>n<0 || n>100);
  if (!marker.hidden) {
    marker.style.left = `${point[0]}%`;
    marker.style.top = `${point[1]}%`;
    marker.textContent = selectedPart+1;
  }
  const yaw = wrap(camera.yaw);
  const front = yaw === 0 && camera.pitch === 0;
  const side = yaw === 90 && camera.pitch === 0;
  const degrees = Math.round(yaw) % 360;
  const label = front ? 'Front view' : side ? 'Side view' : 'Angled view';
  const message = front ? displayedWords[0] : side ? displayedWords[1] : '';
  const revealAction = reducedMotion.matches ? (front ? 'Show side view' : 'Show front view') :
    revealing ? 'Stop reveal' : 'Reveal both views';
  if (revealLabel.textContent !== revealAction) {
    revealLabel.textContent = revealAction;
    revealButton.toggleAttribute('data-revealing', revealing);
  }
  angle.textContent = `${degrees}°`;
  viewLabel.textContent = (smoothing || modelFrame) && hasSolid() ? 'Updating…' : targetYaw === null ? label : targetYaw === 0 ? 'Turning to front' : 'Turning to side';
  exhibit.dataset.view = front ? 'front' : side ? 'side' : 'angled';
  showTransport({ degrees, label, cycling: settings.isCycling, rotate, setCycling });
  for (const button of views) {
    const buttonYaw = Number(button.dataset.angle);
    button.setAttribute('aria-pressed', buttonYaw === 0 ? front : side);
    button.toggleAttribute('data-turning', buttonYaw === targetYaw);
  }
  const description = empty.hidden ? (message ? `${label}: ${message}` : 'Sculpture at an angle') : 'No sculpture yet';
  for (const canvas of canvases) canvas.setAttribute('aria-label', description);
  element('zoom-out').disabled = camera.zoom <= 0.35;
  element('zoom-in').disabled = camera.zoom >= 4;
}

function requestRender() {
  if (!frame) frame = requestAnimationFrame(render);
}

let addressRetry, addressStale = false;
function tryAddress(url,checkpoint) {
  const outOfDate = () => {
    const previous = history.state?.doubletakeReturn;
    return location.href!==url.href || checkpoint?.url!==previous?.url ||
      checkpoint?.exampleName!==previous?.exampleName || checkpoint?.customized!==previous?.customized;
  };
  if (outOfDate()) {
    try {
      const state = {...history.state};
      if (checkpoint) state.doubletakeReturn = checkpoint;
      else delete state.doubletakeReturn;
      history.replaceState(state, '', url);
    } catch (error) {
      // Browsers may throttle rapid slider or text edits. Keep rendering.
      if (error.name !== 'SecurityError') throw error;
    }
  }
  return !outOfDate();
}

function writeAddress(url, attempt = 0) {
  clearTimeout(addressRetry);
  const before = location.href;
  // A broken artwork link can lead to an example without a return address.
  const checkpoint = exampleName && {url:savedWork?.url ?? null,exampleName,customized};
  addressStale = !tryAddress(url,checkpoint);
  if (!addressStale && before!==location.href && (setup.layouts.length || setup.legacy)) cacheLayouts(setup.layouts,setup.legacy,exampleName);
  if (!addressStale || attempt === 3) return;
  addressRetry = setTimeout(() => {
    // Later writes and navigation cancel this timer. A restored legacy
    // address need not equal the normalized Copy link for the same design.
    if (location.href !== before) return;
    writeAddress(url, attempt + 1);
    if (!addressStale) refreshEditor();
  }, [1000, 5000, 25000][attempt]);
}

function saveProject(supportDescription) {
  editNumber++;
  deferredSave=null;
  if (invalidLink) return;
  if (exampleName) {
    if (supportDescription) rememberSetup(setup,capture(),supportDescription);
    return;
  }
  // A post proposal starts only on an accepted mesh. capture() contains
  // the committed posts, never pendingPosts or postPreview.recipe. Keep
  // saving appearance edits even if the proposal is later abandoned.
  if (!recipeReady()) {
    if (smoothing) deferredSave=revision;
    unsaved();
    return;
  }
  autosave(capture(),false,supportDescription,setup.legacy,()=>addressStale && !exampleName ? location.href : undefined);
}

function saveSettings(action) {
  saveProject();
  if (invalidLink) return;
  const url = shareURL();
  trackShare(postPreview || pendingPosts!==null || !recipeReady() ? null : url.href,action);
  writeAddress(url);
}

function capture() {
  return {settings:{...settings},art:[...art],drafts:drafts.map((d,i)=>({artwork:art[i] ?? d.artwork})),posts,linked,
    ...(setup.layouts.length?{layouts:setup.layouts}:{})};
}

function projectURL(design) {
  const url=artworkURL(settingsURL(location.href,design.settings),design.art);
  url.searchParams.delete('posts');
  if (design.posts) url.searchParams.set('posts',design.posts);
  return url;
}

function openProject(design,id) {
  if (!tryAddress(projectURL(design),null)) return false;
  clearTimeout(addressRetry);
  cancelMotion();
  clearPosts();
  savedWork=exampleName=null;
  projectKey=id;
  invalidLink=addressStale=customized=false;
  ({settings,art,drafts,posts,linked}=design);
  setup={layouts:design.layouts??[],legacy:pendingForProject(id)};
  cacheLayouts(setup.layouts,setup.legacy);
  // Only validated recipes enter the library. A transient worker failure
  // cannot invalidate that provenance or prevent saving a finish change.
  acceptedPosts=posts;
  revision++;
  inspecting=!!(posts || settings.product || settings.target);
  Object.assign(camera,{yaw:32,pitch:19,zoom:1});
  refreshModel();
  if(settings.isCycling) cycle();
  return true;
}

function showPrintModel() {
  const highlights = inspecting && preparedPrint.highlighted.size ? preparedPrint.highlighted : undefined;
  renderer.setModel(model, highlights);
  requestRender();
}

function refreshProjections() {
  drawProjections(model, proofs);
  for (const button of views) button.disabled = !hasSolid();
  if (projectionPanel.hidden) return;
  const hasModel = hasSolid();
  projectionViews.hidden = !hasModel;
  projectionEmpty.hidden = hasModel;
  if (!hasModel) return;
  projectionCanvases[0].setAttribute('aria-label', `Front silhouette: ${displayedWords[0]}`);
  projectionCanvases[1].setAttribute('aria-label', `Side silhouette: ${displayedWords[1]}`);
  drawProjections(model, projectionCanvases);
}

function cancelSmooth() {
  generation++;
  clearTimeout(spacingTimer);
  spacingTimer = null;
  clearTimeout(smoothTimer);
  smoothJob?.terminate();
  smoothJob = null;
  smoothing = false;
}

function refreshPrint(profilesReady = false) {
  if (profilesReady) {
    const request = ++generation;
    smoothing = true;
    preparedPrint = {parts:0, floating:0, highlighted:new Set()};
    // Keep the last complete mesh for consecutive edits, never across a
    // navigation or example change. Pending work cannot be exported.
    if (displayedRevision !== revision || !model?.indices) model = {edges:sourceModel.edges,cubes:[]};
    empty.textContent = 'Shaping curves…';
    present();
    function finish(mesh) {
      if (request !== generation || job !== smoothJob) return;
      if (mesh) {
        // Keep the compiled geometry engine warm between completed edits.
        job.onmessage = job.onerror = job.onmessageerror = null;
        idleWorker = job;
        smoothJob = null;
      }
      cancelSmooth();
      if (pendingPosts !== null) {
        if (mesh && !mesh.invalidPosts) {
          if (pendingPosts.length > posts.length) postPreview = {recipe:mesh.recipe,before:model};
          else acceptedPosts = posts = mesh.recipe;
          pendingPosts = null;
          if (!postPreview) saveSettings();
        } else {
          pendingPosts = null;
          postNote = 'No clear path to grounded material. Try a flat base or adjust the shape.';
          refreshModel();
          return;
        }
      }
      if (mesh) {
        if (!postPreview) acceptedPosts=mesh.invalidPosts ? '' : posts;
        if (mesh.invalidPosts) warning = 'These posts no longer match this shape. Remove them to continue.';
        model = mesh;
        if (deferredSave===revision && !mesh.invalidPosts) saveProject();
        preparedPrint = {parts:mesh.parts, floating:mesh.floating, highlighted:new Set()};
      } else {
        model = {edges:sourceModel.edges,cubes:[]};
        warning = 'Could not shape these curves. Simplify the design or choose Pixel.';
        empty.textContent = warning;
      }
      present();
    }
    let job = null;
    try {
      job = idleWorker ?? new Worker(new URL('./smooth-worker.mjs',import.meta.url), {type:'module'});
      idleWorker = null;
      smoothJob = job;
      job.onmessage = ({data}) => finish(data);
      job.onerror = job.onmessageerror = () => finish(null);
      smoothTimer = setTimeout(()=>finish(null),30000);
      job.postMessage({settings:{...settings,posts:pendingPosts ?? posts},art:art.map(item=>item && ({mask:item.mask,
        aspect: Math.round((item.aspect ?? item.mask[0].length/item.mask.length)*1e6)/1e6}))});
    } catch { finish(null); }
    return;
  }
  preparedPrint = preparePrint(sourceModel, printAnalysis, settings);
  model = preparedPrint.model;
  present();
}

function present() {
  stage.setAttribute('aria-busy',String(smoothing));
  if (!smoothing || !hasSolid()) {
    displayedRevision = revision;
    displayedWords = [reading(0), reading(1)];
    viewWords.forEach((word,i) => word.textContent = displayedWords[i]);
  }
  showPrintModel();
  refreshProjections();
  empty.hidden = hasSolid();
  revealButton.disabled = !hasSolid();
  if (revealing && !hasSolid()) cancelMotion();
  refreshEditor();
}

function refreshEditor() {
  // An IndexedDB read may finish after navigation, a local-only edit or a
  // new uncommitted gesture. Only the initiating editor may switch designs.
  const atRevision=revision, atEdit=editNumber;
  const canRestore=()=>revision===atRevision && editNumber===atEdit && !postPreview &&
    pendingPosts===null && !document.querySelector('[role="dialog"]');
  const { parts, floating, removed, bridges, hasBase } = preparedPrint;
  if (parts && !settings.smooth && preparedPrint.model?.cubes?.length) preparedPrint.dimensions ??= measurePrint(preparedPrint.model);
  const available = { repair: printAnalysis.removableParts, bridge: printAnalysis.floatingParts, base: printAnalysis.groundedParts >= 2 };
  const notes = [];
  const {factor,unsafeScale} = printSize(model,settings);
  const nearestScale = unsafeScale && printScales.filter(s=>!model.invalidScales?.includes(s))
    .sort((a,b)=>Math.abs(a-settings.printScale)-Math.abs(b-settings.printScale))[0];
  if (removed) notes.push(`Removed ${removed} ${removed === 1 ? 'part' : 'parts'}. Both message silhouettes match the original.`);
  if (bridges) notes.push('Connected floating parts without changing either silhouette.');
  if (settings.bridge && !bridges && floating) notes.push('No connection fits inside both silhouettes.');
  if (hasBase) notes.push('The base joins the grounded parts.');
  if (floating) notes.push('Turn the preview to see the highlighted parts. Any that remain after repair need support.');
  else if (parts > 1) notes.push('These parts touch the bed separately. Add a base to join them.');
  else if (parts && !notes.length) notes.push('One connected part touches the bed.');
  if (settings.smooth) {
    notes.length = 0;
    if (floating) notes.push('Floating parts need support. Check the sliced model.');
    if (floating && model.postLimit) notes.push('Selective posts are available for designs with up to 128 separate parts.');
    if (!floating && parts > 1) notes.push('Separate parts touch the bed. Try adding a base.');
    else if (parts===1 && !floating) notes.push('One connected part. Check adhesion and supports in your slicer.');
  }
  trackShare(invalidLink || !recipeReady() || postPreview || pendingPosts !== null || (posts && smoothing) ? null : shareURL().href);
  const finished=finishedModel();
  showWorkbench({
    finished,
    setup,saveLayouts(owner,layouts,recovery,supportDescription,confirmOnly=false) {
      if (owner!==setup || atRevision!==revision || finished!==finishedModel()) return false;
      if (confirmOnly) {
        if (exampleName && layouts===setup.layouts) rememberSetup(setup,capture(),supportDescription);
        return true;
      }
      if (recovery) setup={layouts,legacy:[...recovery.overflow,...setup.legacy.filter(item=>JSON.parse(item.key)[1]!==recovery.mesh)]};
      else setup.layouts=layouts;
      const cached=cacheLayouts(layouts,setup.legacy,exampleName);
      if (exampleName && !customized) {
        customize();
        writeAddress(shareURL());
      }
      saveProject(supportDescription);
      refreshEditor();
      return cached;
    },
    mediaCurrent:()=>finished && finished===finishedModel() && atEdit===editNumber && atRevision===revision,
    capture:snapshot.url ? capture : null, restore:(design,id)=>canRestore() && openProject(design,id),
    dimensions: preparedPrint.dimensions,
    settings: { ...settings }, linked, revision, update, example, inspect, download:prepareExport, downloadLoop,
    drafts, exampleName, projectKey, customized, returnToWork:savedWork && returnToWork,
    restoredCheckpoint:savedWork && !savedWork.settings,
    returnBlocked:savedWork?.blocked==='editor',
    art: [...art], setArt, warning, url: snapshot.url, snapshot, currentShare,
    conflicts, applyFixes, addressStale,
    print: { parts, floating, notes: notes.join(' '), available, open: inspecting, smoothing,
      sample: inspecting ? finished : null,
      factor, unsafeScale:!smoothing && unsafeScale, nearestScale,
      optimize: !posts && settings.smooth && canRestore() ? changes=>{
        if (!canRestore() || smoothing || modelFrame || posts) return;
        Object.assign(settings,changes);
        customize(); saveSettings(); refreshModel();
      } : null,
      islands:model.islands, togglePost, postNote, invalidPosts:!recipeReady() && !smoothing,
      preview:postPreview && model, resolvePreview, selectedPart,
      selectPart(i) { selectedPart=i; requestRender(); refreshEditor(); },
      bounds: model.indices ? [0,2,1].map(i=>model.edges[i][1]*2) : null },
  });
}

function refreshColor() {
  renderer.setColor(settings.color,settings);
  stage.style.backgroundColor=backgrounds[settings.environment] ?? '';
  requestRender();
}

function refreshModel() {
  cancelSmooth();
  cancelAnimationFrame(modelFrame);
  modelFrame = 0;
  const result = buildSculpture(settings, art.map(item => item?.mask), art.map(item => item?.aspect), settings.smooth && !invalidLink);
  if (invalidLink) {
    result.model.cubes = [];
    result.error = 'Incomplete artwork link. Open the full link or choose an example to start again.';
  }
  sourceModel = result.model;
  warning = result.error || '';
  conflicts = warning ? [] : result.conflicts;
  if (!warning && result.conflicts.length) {
    const views = [...new Set(result.conflicts.map(({ empty }) => empty ? 'Side' : 'Front'))];
    warning = `Partial preview. Fill gaps in ${views.join(' and ')} to match both views at every height.`;
  }
  empty.textContent = warning || 'Enter both messages to see your sculpture.';
  printAnalysis = result.profilesReady ? {} : inspectPrint(sourceModel);
  refreshColor();
  refreshPrint(result.profilesReady);
  refreshPairs();
}

function queueModelRefresh() {
  // Invalidate now: the worker can reply before the next animation frame.
  if (smoothJob) cancelSmooth();
  if (!modelFrame) {
    modelFrame = requestAnimationFrame(refreshModel);
    // Invalidate media now, even if a recorder finishes before that frame.
    refreshEditor();
  }
}

function update(key, value, reason) {
  if (key==='spacing-end') {
    if (spacingTimer) refreshModel();
    return;
  }
  if (key === 'clear-posts') {
    clearPosts();
    saveSettings();
    return refreshModel();
  }
  if (key==='printScale' && settings.target) delete settings.target;
  else if (settings[key]===value && key!=='link-fonts') return;
  if (key==='smooth' && !value) delete settings.product;
  const appearance=key==='color' || Object.hasOwn(finishes,key);
  if (!appearance && !['printScale','target','link-fonts'].includes(key) && settings[key]!==value) clearPosts();
  if (key === 'link-fonts') {
    linked = value;
    if (!linked || settings.font1 === settings.font2) {
      saveProject();
      return refreshEditor();
    }
    clearPosts();
    settings.font2 = settings.font1;
  } else {
    settings[key] = value;
    if (key==='product' && !value) delete settings.product;
    if (key.startsWith('message')) delete settings[`offsets${key.at(-1)}`];
    if ((key.startsWith('weight') || key.startsWith('offsets')) && !value || value===finishes[key]?.[0]) delete settings[key];
    if (linked && (key === 'font1' || key === 'font2')) settings.font1 = settings.font2 = value;
  }
  customize();
  saveSettings(appearance?'appearance':key.startsWith('message')?'text':undefined);
  if (key === 'printScale' || key==='target') return refreshEditor();
  if (appearance) {
    refreshColor();
    refreshEditor();
  } else if (settings.smooth && key==='spacing' && (reason==='drag' || reason==='track-press')) {
    // Move the thumb immediately; do not restart WASM for every pointermove.
    // The timeout also settles interrupted drags with no commit callback.
    cancelSmooth();
    cancelAnimationFrame(modelFrame);
    modelFrame=0;
    smoothing=true;
    preparedPrint={parts:0,floating:0,highlighted:new Set()};
    stage.setAttribute('aria-busy','true');
    requestRender();
    refreshEditor();
    spacingTimer=setTimeout(refreshModel,160);
  } else if (key === 'spacing' || key.startsWith('message')) {
    queueModelRefresh();
  } else if (!settings.smooth && !modelFrame && ['repair', 'bridge', 'base'].includes(key)) {
    refreshPrint();
  } else {
    refreshModel();
  }
}

function cancelMotion() {
  cancelAnimationFrame(animation);
  clearTimeout(timer);
  if (revealing || targetYaw !== null) {
    revealing = false;
    targetYaw = null;
    requestRender();
  }
}

function stopCycle() {
  cancelMotion();
  if (!settings.isCycling) return;
  setCycling(false);
}

function turnTo(yaw, { next, duration = null, lift = 19, zoom = null } = {}) {
  const origin = { ...camera };
  const distance = shortest(origin.yaw, yaw);
  const finish = () => {
    targetYaw = null;
    camera.yaw = yaw;
    camera.pitch = 0;
    if (zoom !== null) camera.zoom = zoom;
    requestRender();
    next?.();
  };
  if (reducedMotion.matches || (!distance && !origin.pitch && (zoom === null || origin.zoom === zoom))) {
    finish();
    return;
  }
  targetYaw = yaw;
  requestRender();
  const start = performance.now();
  const travelTime = duration ?? clamp(170 + Math.abs(distance) * 3.2, 170, 520);
  const arc = Math.min(lift, Math.abs(distance) * lift / 90);
  function tick(now) {
    const t = Math.min(1, (now - start) / travelTime);
    if (t === 1) {
      finish();
      return;
    }
    const eased = t * t * (3 - 2 * t);
    camera.yaw = origin.yaw + distance * eased;
    camera.pitch = origin.pitch * (1 - eased) + Math.sin(Math.PI * eased) * arc;
    if (zoom !== null) camera.zoom = origin.zoom + (zoom - origin.zoom) * eased;
    requestRender();
    animation = requestAnimationFrame(tick);
  }
  animation = requestAnimationFrame(tick);
}

function cycle(yaw = 0) {
  turnTo(yaw, { duration: 850, next: () => { timer = setTimeout(() => cycle(90 - yaw), 1700); } });
}

function announceReading(yaw) {
  revealStatus.textContent = yaw === 0 ? `Front reads ${displayedWords[0]}.` : `Side reads ${displayedWords[1]}.`;
}

function revealSide() {
  turnTo(90, { duration: 1120, lift: 24, next: () => {
    revealing = false;
    announceReading(90);
  } });
}

function initialSettings(search) {
  const initial = readSettings(search);
  if (!search) Object.assign(initial,{smooth:true,message1:'YES',message2:'NO',font1:'grotesk',font2:'grotesk'});
  return initial;
}

function restoreSettings(returning=false) {
  detachProject();
  if (revision) setup=returning===true?reloadSetup():{layouts:[]};
  if (!setup.legacy) cacheLayouts(setup.layouts,undefined,history.state?.doubletakeReturn?.exampleName);
  projectKey=null;
  savedWork = exampleName = null;
  customized = false;
  const checkpoint = history.state?.doubletakeReturn;
  if (checkpoint && typeof checkpoint.url==='string' && URL.canParse(checkpoint.url)) {
    const target = new URL(checkpoint.url);
    if (target.origin===location.origin && target.pathname===location.pathname) {
      savedWork = {url:target.href};
    }
  }
  if (savedWork || checkpoint?.url===null) {
    exampleName = checkpoint.exampleName;
    // A reload can interrupt the history retry after the tab saved edits.
    // Examples start with no layouts, so a recovered setup is itself an edit.
    customized = checkpoint.customized || setup.layouts.length>0;
  }
  drafts = [{},{}];
  clearTimeout(addressRetry);
  addressStale = false;
  cancelMotion();
  settings = initialSettings(location.search);
  clearPosts();
  const params = new URLSearchParams(location.search);
  if (params.has('posts')) {
    const value = params.get('posts');
    posts = params.getAll('posts').length === 1 && value.length<=300 && /^v1-[a-z0-9]+-[a-z0-9]+_\d{1,2}(\.v1-[a-z0-9]+-[a-z0-9]+_\d{1,2}){0,11}$/.test(value) ? value : 'invalid';
    settings.smooth = true;
  }
  const restored = readArtwork(location.hash, new URLSearchParams(location.search).has('artwork'));
  invalidLink = !restored;
  art = restored ?? [null, null];
  revision++;
  linked = false;
  inspecting = Boolean(posts || settings.repair || settings.base || settings.bridge);
  if (settings.printScale !== 100 || settings.target || settings.product) inspecting = true;
  refreshModel();
  if (settings.isCycling) cycle();
}

function refreshPairs() {
  showPairs(customized ? null : exampleName ?? `${reading(0)}/${reading(1)}`, example, reducedMotion.matches, savedWork && returnToWork, savedWork?.blocked==='gallery');
}

function returnToWork() {
  if (!savedWork) return;
  const target = new URL(savedWork.url);
  // Do not discard the example or its recovery checkpoint until the
  // browser accepts the navigation. Retry a transient throttle once.
  if (!tryAddress(target,null) && !tryAddress(target,null)) {
    savedWork.blocked=element('work').classList.contains('editing') ? 'editor' : 'gallery';
    refreshPairs();
    refreshEditor();
    return;
  }
  clearTimeout(addressRetry);
  addressStale=false;
  cancelMotion();
  clearPosts();
  const previous = savedWork;
  savedWork = exampleName = null;
  customized = false;
  edit.focus();
  if (!previous.settings) {
    restoreSettings(true);
    return resumeSavedWork();
  }
  ({settings,art,posts,acceptedPosts,linked,inspecting,drafts,setup} = previous);
  cacheLayouts(setup.layouts,setup.legacy);
  Object.assign(camera,previous.camera);
  revision++;
  refreshModel();
  if (settings.isCycling) cycle();
}

function example(pair, options = examples[pair] ?? {}) {
  if (customized && !window.confirm('Replace your edits to this example?'+(savedWork?' Your original work will still be available.':''))) return;
  customized = false;
  if (!invalidLink && !exampleName && !savedWork) {
    savedWork = {settings:{...settings},art,posts,acceptedPosts,linked,inspecting,drafts,setup,camera:{...camera},url:addressStale?shareURL().href:location.href};
    cacheLayouts(setup.layouts,setup.legacy,false,savedWork.url);
  }
  // Reset from the original work, never from edits to the last example.
  if (savedWork) {
    const original = savedWork.settings ?? initialSettings(new URL(savedWork.url).search);
    settings = {...original,isCycling:settings.isCycling};
    linked = savedWork.linked ?? false;
  }
  exampleName = pair;
  setup={layouts:[]};
  cacheLayouts([],undefined,true);
  drafts = [{},{}];
  clearPosts();
  invalidLink = false;
  art = options.art ? [...options.art] : [null, null];
  if (examples[pair]) {
    stopCycle();
    settings.smooth = true;
    settings.spacing = 0;
    linked = false;
    Object.assign(camera,{yaw:0,pitch:0});
  }
  [settings.message1, settings.message2] = pair.split('/');
  for (const key of ['offsets1','offsets2','weight1','weight2']) delete settings[key];
  revision++;
  camera.zoom = 1;
  settings.repair = settings.bridge = false;
  settings.base = Boolean(options.base);
  settings.printScale = 100;
  delete settings.product;
  delete settings.target;
  if (options.font) settings.font1 = settings.font2 = options.font;
  if (options.pixel) settings.smooth = false;
  if (options.inspect) inspecting = true;
  if (options.angle !== undefined) {
    stopCycle();
    camera.yaw = options.angle;
    camera.pitch = 0;
  }
  saveSettings();
  refreshModel();
}

function inspect(open) {
  if (inspecting === open) return;
  inspecting = open;
  if (!open && postPreview) return resolvePreview(false);
  if (!open && pendingPosts!==null) {
    pendingPosts=null;
    return refreshModel();
  }
  showPrintModel();
  refreshEditor();
}

for (const button of views) button.addEventListener('click', () => {
  stopCycle();
  turnTo(Number(button.dataset.angle));
});

revealButton.addEventListener('click', () => {
  const wasRevealing = revealing;
  stopCycle();
  if (wasRevealing) return;
  if (reducedMotion.matches) {
    const yaw = camera.yaw === 0 && camera.pitch === 0 ? 90 : 0;
    turnTo(yaw, { zoom: 1 });
    announceReading(yaw);
    return;
  }
  revealing = true;
  turnTo(0, { duration: 570, zoom: 1, next: () => {
    announceReading(0);
    timer = setTimeout(revealSide, 720);
  } });
});

projectionToggle.addEventListener('click', () => {
  projectionPanel.hidden = !projectionPanel.hidden;
  projectionToggle.setAttribute('aria-expanded', !projectionPanel.hidden);
  if (projectionPanel.hidden) return;
  refreshProjections();
  const clipped = projectionPanel.getBoundingClientRect().bottom + 8 - window.innerHeight;
  const aboveToggle = projectionToggle.getBoundingClientRect().top - 8;
  if (clipped > 0 && aboveToggle > 0) window.scrollBy(0, Math.min(clipped, aboveToggle));
});

function rotate(value) {
  stopCycle();
  camera.yaw = value;
  camera.pitch = 0;
  requestRender();
}

function setCycling(enabled) {
  cancelMotion();
  settings.isCycling = enabled;
  saveSettings('camera');
  refreshEditor();
  requestRender();
  if (settings.isCycling) cycle();
}

function zoomBy(factor) {
  stopCycle();
  camera.zoom = clamp(camera.zoom * factor, 0.35, 4);
  requestRender();
}

element('zoom-in').addEventListener('click', () => zoomBy(1.2));
element('zoom-out').addEventListener('click', () => zoomBy(1 / 1.2));
element('fit').addEventListener('click', () => {
  stopCycle();
  camera.zoom = 1;
  requestRender();
});

stage.addEventListener('wheel', event => {
  if (!stage.matches(':focus-within') || !canvases.includes(event.target) || event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  zoomBy(Math.exp(-event.deltaY * (event.deltaMode ? 0.045 : 0.0015)));
}, { passive: false });

stage.addEventListener('pointerdown', event => {
  if (event.button !== 0 || !canvases.includes(event.target)) return;
  stopCycle();
  stage.focus({ preventScroll: true });
  pointers.set(event.pointerId, [event.clientX, event.clientY]);
  stage.setPointerCapture(event.pointerId);
});

stage.addEventListener('pointermove', event => {
  const old = pointers.get(event.pointerId);
  if (!old) return;
  const point = [event.clientX, event.clientY];
  pointers.set(event.pointerId, point);
  if (pointers.size === 1) {
    stopCycle();
    camera.yaw = wrap(camera.yaw + (point[0] - old[0]) * 0.45);
    camera.pitch = clamp(camera.pitch + (point[1] - old[1]) * 0.4, -85, 85);
    requestRender();
  } else if (pointers.size === 2) {
    const other = [...pointers.entries()].find(([id]) => id !== event.pointerId)[1];
    const previous = Math.hypot(old[0] - other[0], old[1] - other[1]);
    if (previous > 0) zoomBy(Math.hypot(point[0] - other[0], point[1] - other[1]) / previous);
  }
});

stage.addEventListener('lostpointercapture', event => pointers.delete(event.pointerId));

document.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const key = event.key;
  if (event.target === stage && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(key)) {
    event.preventDefault();
    stopCycle();
    if (key === 'ArrowLeft') camera.yaw = wrap(camera.yaw - 8);
    if (key === 'ArrowRight') camera.yaw = wrap(camera.yaw + 8);
    if (key === 'ArrowUp') camera.pitch = clamp(camera.pitch + 8, -85, 85);
    if (key === 'ArrowDown') camera.pitch = clamp(camera.pitch - 8, -85, 85);
    requestRender();
  } else if (event.target === document.body && (key === 'ArrowLeft' || key === 'ArrowRight')) {
    event.preventDefault();
    stopCycle();
    turnTo(key === 'ArrowLeft' ? 0 : 90);
  }
});

function finishedModel() {
  return !warning && !modelFrame && !smoothing && !postPreview && pendingPosts===null && recipeReady() && hasSolid() ? model : null;
}

function requireFinishedModel() {
  if (modelFrame) refreshModel();
  if (!finishedModel()) throw new Error('Incomplete sculpture');
}

async function downloadLoop() {
  requireFinishedModel();
  const specimen=model, finish={...settings};
  const {turntable}=await import('./turntable.mjs');
  saveMedia(await turntable(specimen,finish),'doubletake-reveal.gif');
}

async function downloadSheet(signal) {
  const specimen = {model, labels:[...displayedWords], color:settings.color, finish:{...settings}, scale:printSize(model,settings).factor};
  const {proofSheet} = await import('./sheet.mjs');
  signal.throwIfAborted();
  const blob=await proofSheet(specimen);
  signal.throwIfAborted();
  saveMedia(blob,'doubletake-proof-sheet.png');
}

function saveMedia(blob,filename) {
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
  } finally {
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
}

async function download(format,signal,onName) {
  const {unsafeScale,factor}=printSize(model,settings);
  if (unsafeScale) throw new Error('Unsafe STL scale');
  const filename = [reading(0), reading(1)].join('_').toLowerCase().replaceAll(' ', '-');
  onName(`${filename}.${format.toLowerCase()}`);
  const worker = new Worker(new URL('./export-worker.mjs', import.meta.url), { type: 'module' });
  let timeout;
  try {
    const bytes = await new Promise((resolve, reject) => {
      signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
      // A terminated or unresponsive worker may never send an error event.
      timeout = setTimeout(() => reject(new Error('STL export timed out')), 90000);
      worker.onmessage = event => resolve(event.data);
      worker.onmessageerror = () => reject(new Error('Unreadable STL reply'));
      worker.onerror = event => {
        event.preventDefault();
        reject(event.error);
      };
      worker.postMessage({ ...model, factor, format });
    });
    signal.throwIfAborted();
    // Binary STL: 80-byte header, little-endian count, 50 bytes per triangle.
    if (!(bytes instanceof ArrayBuffer) || bytes.byteLength < 134 ||
        (format==='3MF' ? new DataView(bytes).getUint32(0)!==0x504b0304 : bytes.byteLength !== 84 + 50 * new DataView(bytes).getUint32(80, true))) {
      throw new Error('Incomplete STL');
    }
    const url = URL.createObjectURL(new Blob([bytes], { type: format==='3MF'?'model/3mf':'model/stl' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${filename}.${format.toLowerCase()}`;
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    link.click();
  } finally {
    clearTimeout(timeout);
    worker.terminate();
  }
}

reducedMotion.addEventListener('change', () => {
  refreshPairs();
  const destination = targetYaw;
  const wasRevealing = revealing;
  cancelMotion();
  if (settings.isCycling) {
    const nearest = Math.abs(shortest(camera.yaw, 0)) <= Math.abs(shortest(camera.yaw, 90)) ? 0 : 90;
    cycle(destination ?? nearest);
  } else if (destination !== null) {
    turnTo(destination, {
      zoom: wasRevealing ? 1 : null,
      next: wasRevealing ? () => announceReading(destination) : undefined,
    });
  }
  requestRender();
});
window.addEventListener('popstate', () => restoreSettings());
new ResizeObserver(requestRender).observe(stage);
const projectionObserver = new ResizeObserver(refreshProjections);
for (const canvas of [...proofs, ...projectionCanvases]) projectionObserver.observe(canvas);
restoreSettings();
function resumeSavedWork() {
  // Reloading an example must leave the original pointer for Return to my work.
  if (exampleName) return;
  const initialSetup=setup,initialRevision=revision,initialEdit=editNumber;
  resumeProject(invalidLink?[]:setup.layouts,(design,id,staleAddress)=>{
    if (setup!==initialSetup || revision!==initialRevision || editNumber!==initialEdit || exampleName ||
        postPreview || pendingPosts!==null || document.querySelector('[role="dialog"]') ||
        (!staleAddress && exportKey(projectURL(design))!==exportKey(shareURL()))) return false;
    return openProject(design,id);
  });
}
resumeSavedWork();
