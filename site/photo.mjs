import { pigment, size } from './ink.mjs';
import { vector } from './vector.mjs';

const [red, green, blue] = pigment.slice(1).match(/../g).map(channel => parseInt(channel, 16));

function cutout(data, signal) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./cutout-worker.mjs', import.meta.url), { type: 'module' });
    const timer = setTimeout(() => finish(null), 45000);
    const abort = () => finish(null);
    let finished = false;
    function finish(alpha) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      worker.terminate();
      if (alpha instanceof Uint8ClampedArray && alpha.length === 320 * 320) resolve(alpha);
      else reject(new Error('Automatic cutout unavailable'));
    }
    signal.addEventListener('abort', abort, { once: true });
    worker.onmessage = event => finish(event.data);
    worker.onerror = () => finish(null);
    worker.onmessageerror = () => finish(null);
    try { worker.postMessage(data, [data.buffer]); } catch { finish(null); }
  });
}

function sheet(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  return canvas.getContext('2d', { willReadFrequently: true });
}

async function downsample(file, signal) {
  const bitmap = await createImageBitmap(file);
  try {
    signal.throwIfAborted();
    const scale = size / Math.max(bitmap.width, bitmap.height);
    const w = Math.max(1, Math.round(bitmap.width * scale)), h = Math.max(1, Math.round(bitmap.height * scale));
    const source = sheet(w, h);
    source.drawImage(bitmap, 0, 0, w, h);
    return source;
  } finally { bitmap.close(); }
}

export async function loadPhoto(file, signal) {
  if (file.type==='image/svg+xml' || /\.svg$/i.test(file.name)) return vector(file,signal);
  if (!/^image\/(png|webp|jpeg)$/.test(file.type) || file.size > 25 * 1024 * 1024) throw new Error('Choose a PNG, JPEG or WebP under 25 MB.');
  const source = await downsample(file, signal);
  signal.throwIfAborted();
  const { width: w, height: h } = source.canvas;
  const original = source.getImageData(0, 0, w, h);
  const { data } = original;
  let clear = 0, opaque = 0, inkPixels = 0, translucent = false, ink = file.type === 'image/png';
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 32) clear++;
    if (data[i] < 255) translucent = true;
    if (data[i] < 128) continue;
    opaque++;
    // A tiny erased hole can be the only transparency in an ink export.
    // Check solid areas only: repeated erasing can accumulate rounding
    // errors in the RGB channels of partially transparent pixels.
    if (ink && data[i] === 255) {
      if (Math.abs(data[i - 3] - red) > 2 || Math.abs(data[i - 2] - green) > 2 ||
        Math.abs(data[i - 1] - blue) > 2) ink = false;
      else inkPixels++;
    }
  }
  if (!opaque) throw new Error('This image is transparent. Choose a visible subject.');
  if (clear > 0.005 * w * h || (ink && translucent && inkPixels >= .99 * w * h)) {
    return { original, matte: original, method: 'Transparent background' };
  }
  const input = sheet(320, 320);
  input.drawImage(source.canvas, 0, 0, 320, 320);
  try {
    const scores = await cutout(input.getImageData(0, 0, 320, 320).data, signal);
    const result = input.createImageData(320, 320);
    scores.forEach((value, i) => { result.data[4 * i + 3] = value; });
    input.putImageData(result, 0, 0);
    source.clearRect(0, 0, w, h);
    source.drawImage(input.canvas, 0, 0, w, h);
    return { original, matte: source.getImageData(0, 0, w, h), method: 'Automatic cutout' };
  } catch {
    signal.throwIfAborted();
    return { original, method: 'Cutout unavailable. Adjust contrast or try again.' };
  }
}

export function renderPhoto({ original, matte }, detail, contrast, invert, edits, clean=false) {
  const { width, height, data } = original;
  const frame = new ImageData(size, size);
  const left = Math.floor((size - width) / 2), top = Math.floor((size - height) / 2);
  const alpha = !contrast && matte?.data;
  const threshold = 255 * (1 - detail / 100);
  for (let y = 0; y < height; y++) {
    let p = ((top + y) * size + left) * 4;
    for (let i = y * width * 4, end = i + width * 4; i < end; i += 4, p += 4) {
      if (!data[i+3]) continue;
      const value = alpha ? alpha[i+3] : 255 - (data[i] * 0.2126 + data[i+1] * 0.7152 + data[i+2] * 0.0722);
      if ((invert ? 255 - value : value) < threshold) continue;
      frame.data[p] = 50; frame.data[p+1] = 87; frame.data[p+2] = 220; frame.data[p+3] = 255;
    }
  }
  // A majority pass suppresses isolated flecks and fills pinholes. Do this
  // before the edit layer so intentional brush and eraser marks always win.
  if (clean) {
    const raw=frame.data.slice();
    for (let y=2;y<size-2;y++) for(let x=2;x<size-2;x++) {
      const p=4*(y*size+x);
      let count=0;
      for(let j=-2;j<=2;j++) for(let i=-2;i<=2;i++) count+=raw[p+4*(j*size+i)+3];
      if(count>=13*255) frame.data.set([50,87,220,255],p);
      else frame.data[p+3]=0;
    }
  }
  if (edits) for (let i = 0; i < edits.length; i += 2) {
    if (!edits[i + 1]) continue;
    const p = i * 2, coverage = edits[i+1] / 255;
    frame.data[p] = 50; frame.data[p+1] = 87; frame.data[p+2] = 220;
    frame.data[p+3] = frame.data[p+3] * (1 - coverage) + edits[i] * coverage;
  }
  return frame;
}
