import { maskHeight, maskWidth } from './masks.mjs';
import { tips, nibSweep } from './nibs.mjs';
import { shapePath, shapeTools, snapAngle, snapPoint } from './drawing.mjs';

export const size = 768;
export const pigment = '#3257dc';

// Four-way flood: a diagonally touching outline still encloses its interior.
function bucket(ctx, x, y, overlay, remove = false) {
  x = Math.floor(x); y = Math.floor(y);
  if (x < 0 || y < 0 || x >= size || y >= size) return;
  const image = ctx.getImageData(0, 0, size, size);
  const queue = new Uint32Array(size * size);
  let count = 0;
  function add(i) {
    const p = i * 4;
    if ((image.data[p + 3] >= 128) !== remove) return;
    queue[count++] = i;
    image.data[p] = 50;
    image.data[p + 1] = 87;
    image.data[p + 2] = 220;
    image.data[p + 3] = remove ? 0 : 255;
  }
  add(y * size + x);
  if (!count) return false;
  for (let i = 0; i < count; i++) {
    const p = queue[i];
    if (p % size) add(p - 1);
    if (p % size < size - 1) add(p + 1);
    if (p >= size) add(p - size);
    if (p < size * (size - 1)) add(p + size);
  }
  ctx.putImageData(image, 0, 0);
  if (overlay) {
    const edits = overlay.getImageData(0, 0, size, size);
    for (let i = 0; i < count; i++) {
      const p = queue[i] * 4;
      edits.data[p] = remove ? 0 : 255;
      edits.data[p + 3] = 255;
    }
    overlay.putImageData(edits, 0, 0);
  }
  return true;
}

// Opaque white forces ink, opaque black forces paper; transparent pixels
// follow the photo. Store coverage and intensity only, once per edit.
function paperContext() {
  const sheet = document.createElement('canvas');
  sheet.width = sheet.height = size;
  return sheet.getContext('2d', { willReadFrequently: true });
}

function overlayFor(edits) {
  const layer = paperContext();
  if (edits) {
    const frame = layer.createImageData(size, size);
    for (let i = 0; i < edits.length; i += 2) {
      frame.data[2*i] = edits[i];
      frame.data[2*i+3] = edits[i+1];
    }
    layer.putImageData(frame, 0, 0);
  }
  return layer;
}

function pack(layer) {
  const pixels = layer.getImageData(0, 0, size, size).data;
  const edits = new Uint8Array(size * size * 2);
  for (let i = 0; i < edits.length; i += 2) {
    edits[i] = pixels[2*i];
    edits[i+1] = pixels[2*i+3];
  }
  return edits;
}

// Apply one paper-space operation to all photo planes, including the manual
// override layer. Keep the old planes immutable for Undo and Original.
function reposition({image, metadata, layers}, {dx=0,dy=0,x=1,y=1,angle=0}) {
  function move(layer) {
    const target=paperContext();
    target.translate(size/2+dx,size/2+dy);
    target.rotate(angle*Math.PI/180);
    target.scale(x,y);
    target.drawImage(layer.canvas,-size/2,-size/2);
    return target;
  }
  function plane(frame) {
    const layer=paperContext();
    layer.putImageData(frame,Math.floor((size-frame.width)/2),Math.floor((size-frame.height)/2));
    return move(layer).getImageData(0,0,size,size);
  }
  if (layers) return { layers: layers.map(plane), metadata };
  if (!metadata.source) return {image:plane(image),metadata};
  const {source,edits}=metadata;
  const original=plane(source.original);
  const matte=source.matte===source.original ? original : source.matte && plane(source.matte);
  const next={...metadata,source:{...source,original,matte},edits:edits && pack(move(overlayFor(edits)))};
  return {image:metadata.render(next),metadata:next};
}

// Keep the original artwork at pen resolution. Fit the ink, not the paper,
// to the shared cap height; use coverage rather than point samples.
export function sampleInk({ data, width, height }, drawing = false) {
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) {
    const offset = y * width * 4 + 3;
    let first = 0, last = width - 1;
    while (first < width && data[offset + first * 4] < 128) first++;
    if (first === width) continue;
    while (last > first && data[offset + last * 4] < 128) last--;
    left = Math.min(left, first); right = Math.max(right, last);
    top = Math.min(top, y); bottom = y;
  }
  if (right < left) return null;
  const w = right - left + 1, h = bottom - top + 1;
  const cols = Math.max(1, Math.min(maskWidth, Math.round(maskHeight * w / h)));
  const rows = [];
  let underfilled = false;
  for (let row = 0; row < maskHeight; row++) {
    const start = top + Math.floor(row * h / maskHeight);
    const end = top + Math.ceil((row + 1) * h / maskHeight);
    let line = '', best = 0, index = 0;
    for (let col = 0; col < cols; col++) {
      const a = left + Math.floor(col * w / cols), b = left + Math.ceil((col + 1) * w / cols);
      let hits = 0;
      for (let y = start; y < end; y++) for (let x = a; x < b; x++) {
        if (data[(y * width + x) * 4 + 3] >= 128) hits++;
      }
      if (hits > best) { best = hits; index = col; }
      const filled = hits >= (end - start) * (b - a) * 0.24;
      if (hits && !filled) underfilled = true;
      line += filled ? '#' : '.';
    }
    if (best && !line.includes('#')) line = line.slice(0, index) + '#' + line.slice(index + 1);
    rows.push(line);
  }
  if (drawing && underfilled) {
    // A thin line straddling a cell boundary can fall below coverage on
    // both sides. Follow narrow runs across adjacent scans, then keep their
    // centers in the grid. Scan both axes to handle steep and shallow lines.
    const origin = (top * width + left) * 4 + 3;
    const preserve = (across, along, stride, advance, columns, levels, vertical) => {
      // A stroke can split over two cells at the 24% coverage threshold.
      // A 45° stroke spans up to √2 times its thickness on a scan line.
      const limit = Math.ceil(2 * .24 * Math.SQRT2 * across / columns);
      const minimum = Math.max(4, Math.ceil(.75 * along / levels));
      // At most one run per two pixels. Retain the longest path to each
      // center, then scan backwards to include both arms of a fork equally.
      const capacity = Math.ceil(across / 2) * along;
      const centers = new Uint16Array(capacity), lengths = new Uint16Array(capacity);
      const ends = new Uint32Array(along + 1);
      let previous = new Uint16Array(2 * across + 4), current = previous.slice();
      const extend = k => 1 + Math.max(previous[k - 2], previous[k - 1], previous[k], previous[k + 1], previous[k + 2]);
      let used = 0;
      function mark(a, b) {
        const x = vertical ? a : b, y = vertical ? b : a;
        if (rows[y][x] !== '#') rows[y] = rows[y].slice(0, x) + '#' + rows[y].slice(x + 1);
      }
      // Centers are in half-pixels. Break exact ties outwards on each side
      // so mirrored marks stay mirrored. A centered seam occupies both cells.
      const cell = (v, extent, count) => Math.floor((v * count - Number(v <= extent)) / (2 * extent));
      function add(center, index) {
        const a = cell(center, across, columns), b = cell(2 * index + 1, along, levels);
        const ax = center === across && columns % 2 === 0 ? 1 : 0;
        const by = 2 * index + 1 === along && levels % 2 === 0 ? 1 : 0;
        for (let x = a; x <= a + ax; x++) for (let y = b; y <= b + by; y++) mark(x, y);
      }
      for (let i = 0; i < along; i++) {
        const base = origin + i * advance;
        current.fill(0);
        for (let j = 0; j < across;) {
          if (data[base + j * stride] < 128) { j++; continue; }
          const start = j++;
          while (j < across && data[base + j * stride] >= 128) j++;
          if (j - start > limit) continue;
          const center = start + j;
          centers[used] = center;
          current[center + 2] = extend(center + 2);
          lengths[used++] = current[center + 2];
        }
        ends[i + 1] = used;
        [previous, current] = [current, previous];
      }
      previous.fill(0);
      for (let i = along - 1; i >= 0; i--) {
        current.fill(0);
        for (let j = ends[i]; j < ends[i + 1]; j++) {
          const k = centers[j] + 2;
          current[k] = extend(k);
          if (lengths[j] + current[k] - 1 >= minimum) add(centers[j], i);
        }
        [previous, current] = [current, previous];
      }
    };
    preserve(w, h, 4, width * 4, cols, maskHeight, true);
    preserve(h, w, width * 4, 4, maskHeight, cols, false);
  }
  return { mask: rows, aspect: Math.max(1 / maskHeight, w / h) };
}

export function mountPad(canvas, options, changed) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const snapshot = () => ctx.getImageData(0, 0, size, size);
  const points = new Map();
  let history = [{ image: snapshot() }], cursor = 0, stroke, gesture, curve, blocked = false;
  let planes, blank;
  let view = { x: 0, y: 0, k: 1 };
  const emptyLayer = () => blank ??= ctx.createImageData(size, size);

  function loadLayers(layers) {
    planes ??= [paperContext(), paperContext()];
    planes.forEach((plane, index) => plane.putImageData(layers[index], 0, 0));
  }
  function composite() {
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, size, size);
    for (const plane of planes) ctx.drawImage(plane.canvas, 0, 0);
    ctx.restore();
  }
  function sameAlpha(a, b) {
    if (a === b) return true;
    for (let i = 3; i < a.data.length; i += 4) if (a.data[i] !== b.data[i]) return false;
    return true;
  }
  function transform(k, x, y) {
    const limit = value => Math.max(size * (1 - k), Math.min(0, value));
    view = { k, x: limit(x), y: limit(y) };
    canvas.parentElement.style.setProperty('--axis', `${(view.x / size + k / 2) * 100}%`);
    canvas.parentElement.style.setProperty('--ink-zoom', k);
    canvas.style.transform = `translate(${view.x / size * 100}%, ${view.y / size * 100}%) scale(${k})`;
    canvas.parentElement.style.setProperty('--photo-view', canvas.style.transform);
  }
  function notify(initial = false) {
    // History entries own immutable pixels. Reuse their proof on undo/redo,
    // including empty sheets and fitted-only corrections supplied on open.
    const entry = history[cursor];
    entry.fitted ??= sampleInk(entry.image, entry.metadata?.kind === 'draw') ?? {};
    changed({ image: entry.image, layers: entry.layers, metadata: entry.metadata, ...entry.fitted, atOpening: !!entry.opening,
      undo: cursor > 0, redo: cursor + 1 < history.length }, initial);
  }
  function commit(metadata = history[cursor].metadata, group, layers) {
    const previous = history[cursor];
    let image = snapshot();
    // A shared proof may have intentionally empty columns and a finer
    // physical aspect than its editable raster. Never refit unchanged ink.
    const unchanged = sameAlpha(image, previous.image);
    const beforeLayers = previous.layers ?? (layers && [previous.image, emptyLayer()]);
    const sameLayers = !beforeLayers || (layers && layers.every((layer, index) => sameAlpha(layer, beforeLayers[index])));
    const sameKind = metadata?.kind === previous.metadata?.kind;
    if (unchanged && sameLayers && sameKind && metadata?.source === previous.metadata?.source && metadata?.adjust === previous.metadata?.adjust) {
      const before = previous.metadata?.edits, after = metadata?.edits;
      if (before === after || (after && !after.some((v, i) => v !== (before?.[i] ?? 0)))) return;
    }
    history.splice(cursor + 1);
    if (group && group === history[cursor].group) history.pop();
    if (unchanged && layers) image = previous.image;
    history.push({ image, layers, metadata, group, fitted: unchanged && sameKind ? previous.fitted : undefined });
    if (history.length > (metadata?.source ? 12 : 20)) history.splice(0, history.length - (metadata?.source ? 12 : 20));
    cursor = history.length - 1;
    notify();
  }
  function setCurve(next) {
    if (curve === next) return;
    curve = next;
    options.current.onCurvePending?.(Boolean(curve));
  }
  function cancel() {
    if (stroke || curve) ctx.putImageData(history[cursor].image, 0, 0);
    setCurve(null);
    stroke = null;
    gesture = null;
    blocked = points.size > 0;
  }
  function interrupt() {
    // Switching windows can swallow pointerup. An old pointer must neither
    // finish a provisional stroke nor turn the next press into a pinch.
    points.clear();
    cancel();
  }
  function local(e) {
    const bounds = canvas.parentElement.getBoundingClientRect();
    return { pointerType: e.pointerType, x: (e.clientX - bounds.left) * size / bounds.width, y: (e.clientY - bounds.top) * size / bounds.height };
  }
  function centroid() {
    const [a, b = a] = points.values();
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
  }
  function mirrored(context, paint) {
    paint(context);
    if (stroke.mirror) {
      context.save(); context.translate(size, 0); context.scale(-1, 1);
      paint(context); context.restore();
    }
  }
  function crop(context, left, top, width, height, color, operation = 'source-over') {
    context.save();
    context.globalCompositeOperation = operation;
    context.fillStyle = color;
    context.beginPath(); context.rect(0, 0, size, size); context.rect(left, top, width, height); context.fill('evenodd');
    context.restore();
  }
  function paintEvent(e, end = false) {
    mark(e, end);
    if (stroke.surface || (end && stroke.layers && stroke.tool === 'crop' && !stroke.noChange)) composite();
  }
  function mark(e, end) {
    const p = local(e), { tool, diameter, smoothing, pressure } = stroke;
    let x = (p.x - view.x) / view.k, y = (p.y - view.y) / view.k;
    const isShape = shapeTools.includes(tool);
    if (stroke.snap && (isShape || tool === 'line' || tool === 'crop')) ({ x, y } = snapPoint({ x, y }));
    const surface = stroke.surface ?? ctx;
    const frame = stroke.layers?.[stroke.layer] ?? history[cursor].image;
    if (tool==='move') {
      stroke.origin ??= {x,y};
      const dx=Math.round(x-stroke.origin.x),dy=Math.round(y-stroke.origin.y);
      const entry=history[cursor];
      ctx.clearRect(0,0,size,size);
      ctx.putImageData(entry.image,dx,dy);
      stroke.delta={dx,dy};
      return;
    }
    if (tool === 'fill') {
      if (stroke.remove) {
        // Latch the original target; sliding onto another island must not
        // erase it. A drag or a second pointer cancels the removal.
        stroke.anchor ??= { x, y, clientX: e.clientX, clientY: e.clientY };
        const a = stroke.anchor;
        if (Math.hypot(e.clientX - a.clientX, e.clientY - a.clientY) > 8) stroke.noChange = true;
        if (end && !stroke.noChange) stroke.noChange = !bucket(surface, a.x, a.y, stroke.overlay, true);
      } else if (end) stroke.noChange = !bucket(surface, x, y, stroke.overlay);
      return;
    }
    if (tool === 'crop') {
      stroke.anchor ??= { x, y };
      const left = Math.min(x, stroke.anchor.x), top = Math.min(y, stroke.anchor.y);
      const width = Math.abs(x - stroke.anchor.x), height = Math.abs(y - stroke.anchor.y);
      ctx.putImageData(history[cursor].image, 0, 0);
      if (width < 5 || height < 5) {
        if (end) stroke.noChange = true;
        return;
      }
      if (end && stroke.layers) {
        for (const plane of planes) crop(plane, left, top, width, height, 'black', 'destination-out');
      } else crop(ctx, left, top, width, height, end ? 'black' : '#191b2170', end ? 'destination-out' : 'source-over');
      if (end && stroke.overlay) crop(stroke.overlay, left, top, width, height, 'black');
      return;
    }
    if (isShape) {
      const point = { x, y };
      stroke.anchor ??= point;
      const start = curve?.start ?? stroke.anchor, stop = curve?.end ?? point;
      const control = curve ? point : { x: (start.x + stop.x) / 2, y: (start.y + stop.y) / 2 };
      stroke.end = stop;
      surface.putImageData(frame, 0, 0);
      const dx = Math.abs(start.x - stop.x), dy = Math.abs(start.y - stop.y);
      stroke.noChange = tool === 'curve' ? Math.hypot(dx, dy) < 2 : dx < 2 || dy < 2;
      if (!stroke.noChange) {
        function outline(context, color) {
          context.globalCompositeOperation = 'source-over';
          context.strokeStyle = color;
          context.lineWidth = diameter;
          context.lineCap = context.lineJoin = 'round';
          mirrored(context, target => shapePath(target, tool, start, stop, control));
        }
        outline(surface, pigment);
        if (end && stroke.overlay && (tool !== 'curve' || curve)) outline(stroke.overlay, 'white');
      }
      return;
    }
    if (tool === 'line') {
      stroke.anchor ??= { x, y, width: diameter };
      if (stroke.canSnap && e.shiftKey) ({ x, y } = snapAngle(stroke.anchor, x, y, stroke.snap));
      surface.putImageData(frame, 0, 0);
    }
    const last = tool === 'line' ? stroke.anchor : stroke.last;
    let width = diameter;
    if (pressure && tool !== 'line' && e.pointerType === 'pen') width = end ? last.width : diameter * (0.22 + 0.78 * Math.sqrt(e.pressure));
    if (last && tool !== 'line') {
      const d = Math.hypot(last.x - x, last.y - y);
      const weight = end ? 1 : 1 - smoothing / 100 * Math.exp(-d / 28);
      x = last.x + weight * (x - last.x); y = last.y + weight * (y - last.y);
    }
    surface.globalCompositeOperation = tool === 'erase' ? 'destination-out' : 'source-over';
    surface.fillStyle = surface.strokeStyle = pigment;
    surface.lineCap = 'round';
    const tip = tool !== 'erase' && tips[stroke.nib];
    const polygon = tip && nibSweep(tip, last, {x,y,width});
    function sweep(context) {
      if (polygon) {
        context.beginPath();
        context.moveTo(...polygon[0]);
        for (let i = 1; i < polygon.length; i++) context.lineTo(...polygon[i]);
        context.closePath();
        context.fill();
        return;
      }
      if (last) {
        context.lineWidth = (last.width + width) / 2;
        context.beginPath(); context.moveTo(last.x, last.y); context.lineTo(x, y); context.stroke();
      }
      context.beginPath(); context.arc(x, y, width / 2, 0, Math.PI * 2); context.fill();
    }
    mirrored(surface, sweep);
    if (stroke.overlay && (tool !== 'line' || end)) {
      const layer = stroke.overlay;
      layer.lineCap = 'round';
      layer.fillStyle = layer.strokeStyle = tool === 'erase' ? 'black' : 'white';
      mirrored(layer, sweep);
    }
    stroke.last = { x, y, width };
  }
  function down(e) {
    const eraser = e.pointerType === 'pen' && (e.button === 5 || (e.buttons & 32) !== 0);
    const pan = e.pointerType === 'mouse' && e.button === 1 && view.k > 1;
    if (pan) {
      e.preventDefault(); // Keep the browser's auto-scroll out of a zoomed canvas.
      if (points.size) return;
    } else if ((!eraser && e.button !== 0) || (stroke?.pen && e.pointerType === 'touch')) return;
    canvas.setPointerCapture(e.pointerId);
    // A new pen or touch takes over instead of pinching against the mouse.
    if (gesture?.middle) {
      points.clear();
      cancel();
    }
    if (e.pointerType === 'pen' && options.current.tool !== 'hand' && points.size &&
        [...points.values()].every(point => point.pointerType === 'touch')) {
      // Discard provisional palm ink. Late touch events must not finish the pen stroke.
      points.clear();
      cancel();
    }
    points.set(e.pointerId, local(e));
    if (pan || points.size > 1 || options.current.tool === 'hand') {
      cancel();
      gesture = { ...centroid(), view, middle: pan };
    } else if (!blocked) {
      stroke = { ...options.current, pen: e.pointerType === 'pen' };
      // Shift with Brush already means a straight line at any angle.
      stroke.canSnap = stroke.tool === 'line';
      stroke.remove = stroke.tool === 'fill' && (stroke.remove || e.shiftKey);
      const { image, metadata, layers } = history[cursor];
      if (metadata?.source) stroke.overlay = overlayFor(metadata.edits);
      // The eraser end may stop reporting its button during motion or lift.
      if (eraser) stroke.tool = 'erase';
      else if (e.shiftKey && stroke.tool === 'brush') stroke.tool = 'line';
      if (curve && stroke.tool !== 'curve') {
        ctx.putImageData(image, 0, 0);
        setCurve(null);
      }
      stroke.layer = stroke.layer === 1 ? 1 : 0;
      if (metadata?.kind === 'draw' && stroke.tool !== 'move') {
        stroke.layers = layers ?? (stroke.layer && stroke.tool !== 'crop' ? [image, emptyLayer()] : undefined);
        if (stroke.layers) {
          loadLayers(stroke.layers);
          if (stroke.tool !== 'crop') stroke.surface = planes[stroke.layer];
        }
      }
      paintEvent(e);
    }
  }
  function move(e) {
    if (!points.has(e.pointerId)) return;
    // Chorded buttons only emit pointerup when the last button is released.
    if (stroke && e.pointerType === 'mouse' && !(e.buttons & 1)) {
      // Finish at primary release, not where the other button lifts later.
      return up(e, true);
    }
    if (gesture?.middle && !(e.buttons & 4)) {
      points.delete(e.pointerId);
      return cancel();
    }
    points.set(e.pointerId, local(e));
    if (gesture) {
      const c = centroid(), old = gesture.view;
      const k = Math.max(1, Math.min(8, old.k * c.distance / gesture.distance));
      transform(k, c.x - (gesture.x - old.x) * k / old.k, c.y - (gesture.y - old.y) * k / old.k);
    } else if (stroke) {
      const events = e.getCoalescedEvents?.();
      for (const sample of events?.length ? events : [e]) paintEvent(sample);
    }
  }
  function up(e, finish = e.type === 'pointerup') {
    if (!points.delete(e.pointerId)) return;
    if (stroke && finish) {
      paintEvent(e, true);
      if (stroke.noChange) return cancel();
      if (stroke.tool === 'curve' && !curve) {
        setCurve({ start: stroke.anchor, end: stroke.end });
        stroke = null;
        return;
      }
      if (stroke.delta) {
        const delta=stroke.delta;
        cancel();
        if (delta.dx || delta.dy) arrange(delta);
        return;
      }
      const metadata = history[cursor].metadata;
      const next = stroke.overlay ? { ...metadata, edits: pack(stroke.overlay) } : metadata;
      const layers = stroke.layers?.map((layer, index) => stroke.tool === 'crop' || index === stroke.layer
        ? planes[index].getImageData(0, 0, size, size) : layer);
      stroke = null;
      setCurve(null);
      commit(next, null, layers);
    }
    cancel();
  }
  function arrange(operation) {
    cancel();
    const next = reposition(history[cursor], operation);
    if (next.layers) {
      loadLayers(next.layers);
      composite();
    } else ctx.putImageData(next.image, 0, 0);
    commit(next.metadata, null, next.layers);
  }
  function zoom(factor, x = size / 2, y = size / 2) {
    const k = Math.max(1, Math.min(8, view.k * factor));
    if (k !== view.k) transform(k, x + (view.x - x) * k / view.k, y + (view.y - y) * k / view.k);
  }
  function wheel(e) {
    if (!e.cancelable || e.defaultPrevented || !e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.parentElement.clientHeight : 1;
    if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    e.preventDefault();
    if (points.size) return;
    const { x, y } = local(e);
    const pixels = Math.max(-120, Math.min(120, e.deltaY * unit));
    zoom(Math.exp(-pixels * .002), x, y);
  }
  const host = canvas.ownerDocument?.defaultView;
  host?.addEventListener('blur', interrupt);
  canvas.addEventListener('wheel', wheel, { passive: false });
  const events = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: up, lostpointercapture: up };
  for (const [name, handler] of Object.entries(events)) canvas.addEventListener(name, handler);
  return {
    arrange,
    cancelCurve() {
      if (!curve && stroke?.tool !== 'curve') return false;
      cancel();
      return true;
    },
    replace(image, initial = false, metadata, group, fitted, layers) {
      cancel();
      ctx.clearRect(0, 0, size, size);
      if (metadata?.kind === 'draw' && Array.isArray(layers) && layers.length === 2 &&
          layers.every(layer => layer instanceof ImageData && layer.width === size && layer.height === size)) {
        loadLayers(layers);
        composite();
      } else {
        layers = undefined;
        if (image) ctx.putImageData(image, 0, 0);
      }
      if (!initial && !image && !metadata && history[cursor].layers) layers = [emptyLayer(), emptyLayer()];
      if (!initial && !image && !metadata && history[cursor].metadata?.source) {
        const layer = overlayFor();
        layer.fillRect(0, 0, size, size);
        metadata = { ...history[cursor].metadata, edits: pack(layer) };
      }
      if (initial) { history = [{ image: snapshot(), layers, metadata, fitted, opening: true }]; cursor = 0; notify(true); }
      else commit(metadata, group, layers);
    },
    step(delta) {
      const pending = Boolean(curve);
      cancel();
      if (pending || !history[cursor + delta]) return;
      cursor += delta;
      ctx.putImageData(history[cursor].image, 0, 0);
      notify();
    },
    zoom(factor) {
      cancel();
      zoom(factor);
    },
    destroy() {
      host?.removeEventListener('blur', interrupt);
      canvas.removeEventListener('wheel', wheel);
      for (const [name, handler] of Object.entries(events)) canvas.removeEventListener(name, handler);
    },
  };
}
