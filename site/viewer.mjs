import { createModel } from './model.mjs';
import { fonts } from './alphabet.mjs';
import { inspectPrint, preparePrint } from './print-check.mjs';
import { drawProjections } from './projections.mjs';
import { createRenderer } from './renderer.mjs';
import { cleanMessage, readSettings, settingsURL } from './settings.mjs';

const element = id => document.getElementById(id);
const stage = element('stage');
const canvases = [element('sculpture'), element('fallback')];
const renderer = createRenderer(...canvases);
const rotation = element('rotation');
const angle = element('angle');
const viewLabel = element('view-label');
const views = [...document.querySelectorAll('[data-angle]')];
const viewWords = views.map(button => button.querySelector('strong'));
const messages = [element('message1'), element('message2')];
const fontInputs = [element('font1'), element('font2')];
const linkFonts = element('link-fonts');
const spacing = element('spacing');
const spacingValue = element('spacing-value');
const empty = element('empty');
const exhibit = stage.closest('.exhibit');
const color = element('color');
const defaultColor = color.defaultValue;
const resetColor = element('reset-color');
const printCheck = element('print-check');
const repair = element('repair');
const bridge = element('bridge');
const base = element('base');
const cycleInput = element('cycle');
const revealButton = element('reveal');
const revealLabel = element('reveal-label');
const revealStatus = element('reveal-status');
const projectionToggle = element('projection-toggle');
const projectionPanel = element('projection-panel');
const projectionViews = element('projection-views');
const projectionEmpty = element('projection-empty');
const projectionCanvases = [element('projection-front'), element('projection-side')];
const exportButton = element('export');
const shareFallback = element('share-fallback');
const status = element('status');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const pointers = new Map();
const camera = { yaw: 32, pitch: 19, zoom: 1 };
let settings, model;
let sourceModel, printAnalysis, preparedPrint;
let frame = 0;
let modelFrame = 0;
let animation = 0;
let timer = 0;
let targetYaw = null;
let revealing = false;
let exporting = false;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const wrap = yaw => ((yaw % 360) + 360) % 360;
const shortest = (from, to) => wrap(to - from + 180) - 180;

function updateRange(input, value) {
  input.value = value;
  input.style.setProperty('--progress', `${value / Number(input.max) * 100}%`);
}

function render() {
  frame = 0;
  renderer.draw(camera);
  const yaw = wrap(camera.yaw);
  const front = yaw === 0 && camera.pitch === 0;
  const side = yaw === 90 && camera.pitch === 0;
  const degrees = Math.round(yaw) % 360;
  const label = front ? 'Front view' : side ? 'Side view' : 'Angled view';
  const message = front ? settings.message1 : side ? settings.message2 : '';
  const revealAction = reducedMotion.matches ? (front ? 'Show side view' : 'Show front view') :
    revealing ? 'Stop reveal' : 'Reveal both views';
  if (revealLabel.textContent !== revealAction) revealLabel.textContent = revealAction;
  angle.textContent = `${degrees}°`;
  viewLabel.textContent = targetYaw === null ? label : targetYaw === 0 ? 'Turning to front' : 'Turning to side';
  exhibit.dataset.view = front ? 'front' : side ? 'side' : 'angled';
  updateRange(rotation, degrees);
  rotation.setAttribute('aria-valuetext', `${degrees} degrees, ${label.toLowerCase()}`);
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

function saveSettings() {
  const url = settingsURL(location.href, settings);
  if (url.href !== location.href) history.replaceState(history.state, '', url);
  shareFallback.hidden = true;
}

function showPrintModel() {
  const highlights = printCheck.open && preparedPrint.highlighted.size ? preparedPrint.highlighted : undefined;
  renderer.setModel(model, highlights);
  requestRender();
}

function refreshProjections() {
  if (projectionPanel.hidden) return;
  const hasModel = model.cubes.length > 0;
  projectionViews.hidden = !hasModel;
  projectionEmpty.hidden = hasModel;
  if (!hasModel) return;
  projectionCanvases[0].setAttribute('aria-label', `Front silhouette: ${settings.message1}`);
  projectionCanvases[1].setAttribute('aria-label', `Side silhouette: ${settings.message2}`);
  drawProjections(model, projectionCanvases);
}

function refreshPrint() {
  preparedPrint = preparePrint(sourceModel, printAnalysis, settings);
  model = preparedPrint.model;
  const { parts, floating, removed, bridges, hasBase } = preparedPrint;
  const summary = element('print-summary');
  const floatingCount = element('print-floating');
  summary.textContent = floating ? `${floating} floating` : parts ? `${parts} ${parts === 1 ? 'part' : 'parts'}` : '';
  summary.toggleAttribute('data-floating', floating > 0);
  floatingCount.textContent = floating;
  floatingCount.toggleAttribute('data-floating', floating > 0);
  element('print-parts').textContent = parts;
  element('print-empty').hidden = parts > 0;
  element('print-results').hidden = parts === 0;
  repair.checked = settings.repair;
  bridge.checked = settings.bridge;
  base.checked = settings.base;
  repair.disabled = !settings.repair && !printAnalysis.removableParts;
  bridge.disabled = !settings.bridge && !printAnalysis.floatingParts;
  base.disabled = !settings.base && printAnalysis.groundedParts < 2;
  const notes = [];
  if (removed) notes.push(`Removed ${removed} ${removed === 1 ? 'part' : 'parts'}. Both message silhouettes match the original.`);
  if (bridges) notes.push('Connected floating parts without changing either silhouette.');
  if (settings.bridge && !bridges && floating) notes.push('No connection fits inside both silhouettes.');
  if (hasBase) notes.push('The base joins the grounded parts below the letters.');
  if (floating) notes.push('Turn the preview to see the highlighted parts. Any that remain after repair need support.');
  else if (parts > 1) notes.push('These parts touch the bed separately. Add a base to join them.');
  else if (parts && !notes.length) notes.push('One connected part touches the bed.');
  element('print-note').textContent = notes.join(' ');
  showPrintModel();
  refreshProjections();
  empty.hidden = model.cubes.length > 0;
  revealButton.disabled = !model.cubes.length;
  if (revealing && !model.cubes.length) cancelMotion();
  exportButton.disabled = exporting || !model.cubes.length;
}

function refreshColor() {
  renderer.setColor(settings.color);
  resetColor.disabled = !settings.color;
  requestRender();
}

function refreshModel() {
  cancelAnimationFrame(modelFrame);
  modelFrame = 0;
  sourceModel = createModel(settings.message1, settings.message2, settings.spacing, settings);
  printAnalysis = inspectPrint(sourceModel);
  refreshColor();
  refreshPrint();
  updateRange(spacing, settings.spacing);
  spacingValue.value = settings.spacing;
  viewWords[0].textContent = settings.message1;
  viewWords[1].textContent = settings.message2;
}

function queueModelRefresh() {
  if (!modelFrame) modelFrame = requestAnimationFrame(refreshModel);
}

for (const input of fontInputs) {
  for (const [id, name] of Object.entries(fonts)) input.add(new Option(name, id));
  input.addEventListener('change', () => {
    settings[input.id] = input.value;
    if (linkFonts.checked) settings.font1 = settings.font2 = input.value;
    syncFonts();
    saveSettings();
    refreshModel();
  });
}

function syncFonts() {
  fontInputs[0].value = settings.font1;
  fontInputs[1].value = settings.font2;
}

linkFonts.addEventListener('change', () => {
  if (!linkFonts.checked || settings.font1 === settings.font2) return;
  settings.font2 = settings.font1;
  syncFonts();
  saveSettings();
  refreshModel();
});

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
  settings.isCycling = cycleInput.checked = false;
  saveSettings();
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
  revealStatus.textContent = yaw === 0 ? `Front reads ${settings.message1}.` : `Side reads ${settings.message2}.`;
}

function revealSide() {
  turnTo(90, { duration: 1120, lift: 24, next: () => {
    revealing = false;
    announceReading(90);
  } });
}

function restoreSettings() {
  cancelMotion();
  settings = readSettings(location.search);
  if (!location.search) settings.font1 = settings.font2 = 'grotesk';
  if (settings.font1 !== settings.font2) linkFonts.checked = false;
  syncFonts();
  messages[0].value = settings.message1;
  messages[1].value = settings.message2;
  color.value = settings.color ?? defaultColor;
  cycleInput.checked = settings.isCycling;
  if (settings.repair || settings.base || settings.bridge) printCheck.open = true;
  shareFallback.hidden = true;
  refreshModel();
  if (settings.isCycling) cycle();
}

for (const [index, input] of messages.entries()) {
  input.addEventListener('input', event => {
    if (event.isComposing) return;
    const text = cleanMessage(input.value);
    if (text !== input.value) {
      const caret = cleanMessage(input.value.slice(0, input.selectionStart)).length;
      input.value = text;
      input.setSelectionRange(caret, caret);
    }
    settings[`message${index + 1}`] = text.trim();
    saveSettings();
    queueModelRefresh();
  });
  input.addEventListener('compositionend', () => input.dispatchEvent(new Event('input')));
}

for (const button of document.querySelectorAll('[data-pair]')) {
  button.addEventListener('click', () => {
    [settings.message1, settings.message2] = button.dataset.pair.split('/');
    messages[0].value = settings.message1;
    messages[1].value = settings.message2;
    camera.zoom = 1;
    settings.repair = settings.base = settings.bridge = false;
    if (button.dataset.font) {
      settings.font1 = settings.font2 = button.dataset.font;
      syncFonts();
    }
    if (button.hasAttribute('data-inspect')) printCheck.open = true;
    if (button.hasAttribute('data-preview-angle')) {
      stopCycle();
      camera.yaw = Number(button.dataset.previewAngle);
      camera.pitch = 0;
    }
    saveSettings();
    refreshModel();
  });
}

spacing.addEventListener('input', () => {
  settings.spacing = Number(spacing.value);
  saveSettings();
  queueModelRefresh();
});

color.addEventListener('input', () => {
  settings.color = color.value;
  saveSettings();
  refreshColor();
});

resetColor.addEventListener('click', () => {
  settings.color = null;
  color.value = defaultColor;
  color.focus();
  saveSettings();
  refreshColor();
});

printCheck.addEventListener('toggle', showPrintModel);
for (const input of [repair, bridge, base]) {
  input.addEventListener('change', () => {
    settings[input.id] = input.checked;
    saveSettings();
    if (modelFrame) refreshModel();
    else refreshPrint();
  });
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

rotation.addEventListener('input', () => {
  stopCycle();
  camera.yaw = Number(rotation.value);
  camera.pitch = 0;
  requestRender();
});

cycleInput.addEventListener('change', () => {
  cancelMotion();
  settings.isCycling = cycleInput.checked;
  saveSettings();
  if (settings.isCycling) cycle();
});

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

element('share').addEventListener('click', async () => {
  const url = settingsURL(location.href, settings).href;
  try {
    await navigator.clipboard.writeText(url);
    status.textContent = 'Link copied.';
  } catch {
    status.textContent = '';
    shareFallback.hidden = false;
    const field = element('share-url');
    field.value = url;
    field.focus();
    field.select();
  }
});

exportButton.addEventListener('click', () => {
  if (modelFrame) refreshModel();
  if (!model.cubes.length) return;
  const filename = [settings.message1, settings.message2].join('_').toLowerCase().replaceAll(' ', '-');
  exporting = true;
  exportButton.disabled = true;
  status.textContent = 'Preparing STL…';
  let worker;
  function finish(bytes) {
    worker?.terminate();
    exporting = false;
    exportButton.disabled = !model.cubes.length;
    if (!bytes) {
      status.textContent = 'Could not create the STL. Try again.';
      return;
    }
    const url = URL.createObjectURL(new Blob([bytes], { type: 'model/stl' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${filename}.stl`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    status.textContent = 'STL ready.';
  }
  try {
    worker = new Worker(new URL('./export-worker.mjs', import.meta.url), { type: 'module' });
    worker.onmessage = event => finish(event.data);
    worker.onerror = event => {
      event.preventDefault();
      finish(null);
    };
    worker.postMessage(model);
  } catch {
    finish(null);
  }
});

reducedMotion.addEventListener('change', () => {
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
for (const canvas of projectionCanvases) projectionObserver.observe(canvas);
restoreSettings();
