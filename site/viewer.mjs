import { buildSculpture } from './masks.mjs';
import { artworkURL, readArtwork } from './artwork.mjs';
import { showTransport, showWorkbench } from './workbench.jsx';
import { showPairs } from './pairs.jsx';
import { inspectPrint, preparePrint, measurePrint } from './print-check.mjs';
import { drawProjections } from './projections.mjs';
import { createRenderer } from './renderer.mjs';
import { readSettings, settingsURL } from './settings.mjs';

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
let art = [null, null], warning = '';
let conflicts = [];
function applyFixes(pair) {
  art = pair;
  saveSettings();
  refreshModel();
}
let invalidLink = false;
const reading = i => art[i] ? (art[i].kind === 'draw' ? 'Drawing' : 'Image') : settings[`message${i + 1}`];
const shareURL = () => artworkURL(settingsURL(location.href, settings), art);
// Update before the next animation frame so Copy sees even a just-typed edit.
let snapshot;
function currentShare() { return snapshot; }
function trackShare(url) {
  if (snapshot?.url !== url) snapshot = { url };
}
function setArt(i, item) {
  art[i] = item;
  if (item) linked = false;
  camera.zoom = 1;
  saveSettings();
  refreshModel();
}
let sourceModel, printAnalysis, preparedPrint;
let smoothing = false, smoothJob, smoothTimer, idleWorker;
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

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const wrap = yaw => ((yaw % 360) + 360) % 360;
const shortest = (from, to) => wrap(to - from + 180) - 180;

function render() {
  frame = 0;
  renderer.draw(camera);
  const yaw = wrap(camera.yaw);
  const front = yaw === 0 && camera.pitch === 0;
  const side = yaw === 90 && camera.pitch === 0;
  const degrees = Math.round(yaw) % 360;
  const label = front ? 'Front view' : side ? 'Side view' : 'Angled view';
  const message = front ? reading(0) : side ? reading(1) : '';
  const revealAction = reducedMotion.matches ? (front ? 'Show side view' : 'Show front view') :
    revealing ? 'Stop reveal' : 'Reveal both views';
  if (revealLabel.textContent !== revealAction) {
    revealLabel.textContent = revealAction;
    revealButton.toggleAttribute('data-revealing', revealing);
  }
  angle.textContent = `${degrees}°`;
  viewLabel.textContent = targetYaw === null ? label : targetYaw === 0 ? 'Turning to front' : 'Turning to side';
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
function writeAddress(url, attempt = 0) {
  clearTimeout(addressRetry);
  const before = location.href;
  if (before !== url.href) {
    try {
      history.replaceState(history.state, '', url);
    } catch (error) {
      // Browsers may throttle rapid slider or text edits. Keep rendering.
      if (error.name !== 'SecurityError') throw error;
    }
  }
  addressStale = location.href !== url.href;
  if (!addressStale || attempt === 3) return;
  addressRetry = setTimeout(() => {
    if (location.href !== before || snapshot.url !== url.href) return;
    writeAddress(url, attempt + 1);
    if (!addressStale) refreshEditor();
  }, [1000, 5000, 25000][attempt]);
}

function saveSettings() {
  if (invalidLink) return;
  const url = shareURL();
  trackShare(url.href);
  writeAddress(url);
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
  projectionCanvases[0].setAttribute('aria-label', `Front silhouette: ${reading(0)}`);
  projectionCanvases[1].setAttribute('aria-label', `Side silhouette: ${reading(1)}`);
  drawProjections(model, projectionCanvases);
}

function cancelSmooth() {
  clearTimeout(smoothTimer);
  smoothJob?.terminate();
  smoothJob = null;
  smoothing = false;
}

function refreshPrint(profilesReady = false) {
  if (profilesReady) {
    smoothing = true;
    preparedPrint = {parts:0, floating:0, highlighted:new Set()};
    model = {edges:sourceModel.edges,cubes:[]};
    empty.textContent = 'Shaping curves…';
    present();
    function finish(mesh) {
      if (job !== smoothJob) return;
      if (mesh) {
        // Keep the compiled geometry engine warm between completed edits.
        job.onmessage = job.onerror = job.onmessageerror = null;
        idleWorker = job;
        smoothJob = null;
      }
      cancelSmooth();
      if (mesh) {
        model = mesh;
        preparedPrint = {parts:mesh.parts, floating:mesh.floating, highlighted:new Set()};
      } else {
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
      job.postMessage({settings,art:art.map(item=>item && ({mask:item.mask,aspect:item.aspect}))});
    } catch { finish(null); }
    return;
  }
  preparedPrint = preparePrint(sourceModel, printAnalysis, settings);
  model = preparedPrint.model;
  present();
}

function present() {
  showPrintModel();
  refreshProjections();
  empty.hidden = hasSolid();
  revealButton.disabled = !hasSolid();
  if (revealing && !hasSolid()) cancelMotion();
  refreshEditor();
}

function refreshEditor() {
  const { parts, floating, removed, bridges, hasBase } = preparedPrint;
  if (inspecting && parts && !settings.smooth) preparedPrint.dimensions ??= measurePrint(preparedPrint.model);
  const available = { repair: printAnalysis.removableParts, bridge: printAnalysis.floatingParts, base: printAnalysis.groundedParts >= 2 };
  const notes = [];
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
    else if (parts > 1) notes.push('Separate parts touch the bed. Try adding a base.');
    else if (parts) notes.push('One connected part. Check adhesion and supports in your slicer.');
  }
  trackShare(invalidLink ? null : shareURL().href);
  showWorkbench({
    dimensions: inspecting ? preparedPrint.dimensions : null,
    settings: { ...settings }, linked, revision, update, example, inspect, download,
    art: [...art], setArt, warning, url: snapshot.url, snapshot, currentShare,
    conflicts, applyFixes, addressStale,
    print: { parts, floating, notes: notes.join(' '), available, open: inspecting, smoothing,
      bounds: model.indices ? [0,2,1].map(i=>model.edges[i][1]*2) : null },
  });
}

function refreshColor() {
  renderer.setColor(settings.color);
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
  viewWords[0].textContent = reading(0);
  viewWords[1].textContent = reading(1);
  showPairs(`${reading(0)}/${reading(1)}`, example, reducedMotion.matches);
}

function queueModelRefresh() {
  if (!modelFrame) modelFrame = requestAnimationFrame(refreshModel);
}

function update(key, value) {
  if (key === 'link-fonts') {
    linked = value;
    if (!linked || settings.font1 === settings.font2) return refreshEditor();
    settings.font2 = settings.font1;
  } else {
    settings[key] = value;
    if (linked && (key === 'font1' || key === 'font2')) settings.font1 = settings.font2 = value;
  }
  saveSettings();
  if (key === 'printScale') return refreshEditor();
  if (key === 'color') {
    refreshColor();
    refreshEditor();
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
  revealStatus.textContent = yaw === 0 ? `Front reads ${reading(0)}.` : `Side reads ${reading(1)}.`;
}

function revealSide() {
  turnTo(90, { duration: 1120, lift: 24, next: () => {
    revealing = false;
    announceReading(90);
  } });
}

function restoreSettings() {
  clearTimeout(addressRetry);
  addressStale = false;
  cancelMotion();
  settings = readSettings(location.search);
  const restored = readArtwork(location.hash, new URLSearchParams(location.search).has('artwork'));
  invalidLink = !restored;
  art = restored ?? [null, null];
  if (!location.search) {
    settings.smooth = true;
    settings.message1 = 'YES';
    settings.message2 = 'NO';
    settings.font1 = settings.font2 = 'grotesk';
  }
  revision++;
  linked = false;
  inspecting = settings.repair || settings.base || settings.bridge;
  if (settings.printScale !== 100) inspecting = true;
  refreshModel();
  if (settings.isCycling) cycle();
}

function example(pair, options = {}) {
  invalidLink = false;
  art = [null, null];
  [settings.message1, settings.message2] = pair.split('/');
  revision++;
  camera.zoom = 1;
  settings.repair = settings.base = settings.bridge = false;
  settings.printScale = 100;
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
  saveSettings();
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

async function download() {
  if (modelFrame) refreshModel();
  if (smoothing || !hasSolid() || warning) throw new Error('Incomplete sculpture');
  const filename = [reading(0), reading(1)].join('_').toLowerCase().replaceAll(' ', '-');
  const worker = new Worker(new URL('./export-worker.mjs', import.meta.url), { type: 'module' });
  let timeout;
  try {
    const bytes = await new Promise((resolve, reject) => {
      // A terminated or unresponsive worker may never send an error event.
      timeout = setTimeout(() => reject(new Error('STL export timed out')), 90000);
      worker.onmessage = event => resolve(event.data);
      worker.onmessageerror = () => reject(new Error('Unreadable STL reply'));
      worker.onerror = event => {
        event.preventDefault();
        reject(event.error);
      };
      worker.postMessage({ ...model, factor: settings.printScale / 100 });
    });
    // Binary STL: 80-byte header, little-endian count, 50 bytes per triangle.
    if (!(bytes instanceof ArrayBuffer) || bytes.byteLength < 134 ||
        bytes.byteLength !== 84 + 50 * new DataView(bytes).getUint32(80, true)) {
      throw new Error('Incomplete STL');
    }
    const url = URL.createObjectURL(new Blob([bytes], { type: 'model/stl' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${filename}.stl`;
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    link.click();
  } finally {
    clearTimeout(timeout);
    worker.terminate();
  }
}

reducedMotion.addEventListener('change', () => {
  showPairs(`${reading(0)}/${reading(1)}`, example, reducedMotion.matches);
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
window.addEventListener('popstate', restoreSettings);
new ResizeObserver(requestRender).observe(stage);
const projectionObserver = new ResizeObserver(refreshProjections);
for (const canvas of [...proofs, ...projectionCanvases]) projectionObserver.observe(canvas);
restoreSettings();
