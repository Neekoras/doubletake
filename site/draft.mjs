import { size } from './ink.mjs';

const key = name => `doubletake:sketch:1:${name}`;
const pixels = size * size;
const runLimit = pixels / 4;

function encode(bytes) {
  if (bytes.toBase64) return bytes.toBase64();
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

// Cap run storage; noisy artwork uses the original raw-alpha format.
function pack(data) {
  const runs = new Uint8Array(runLimit);
  let used = 0;
  for (let i = 3; i < data.length;) {
    if (used === runs.length) {
      const alpha = new Uint8Array(pixels);
      for (let j = 0; j < pixels; j++) alpha[j] = data[j * 4 + 3];
      return encode(alpha);
    }
    const value = data[i];
    let count = 1;
    i += 4;
    while (count < 255 && data[i] === value) { count++; i += 4; }
    runs[used++] = count;
    runs[used++] = value;
  }
  return 'r:' + encode(runs.subarray(0, used));
}

function unpack(saved) {
  if (saved.startsWith('r:')) {
    if (saved.length > 2 + runLimit * 4 / 3) return null;
    const runs = atob(saved.slice(2));
    if (runs.length % 2) return null;
    const alpha = new Uint8Array(pixels);
    let end = 0;
    for (let i = 0; i < runs.length; i += 2) {
      const count = runs.charCodeAt(i);
      if (!count || end + count > pixels) return null;
      alpha.fill(runs.charCodeAt(i + 1), end, end + count);
      end += count;
    }
    return end === pixels ? alpha : null;
  }
  if (saved.length !== pixels * 4 / 3) return null;
  const raw = atob(saved);
  if (raw.length !== pixels) return null;
  const alpha = new Uint8Array(pixels);
  for (let i = 0; i < pixels; i++) alpha[i] = raw.charCodeAt(i);
  return alpha;
}

// One unfinished drawing per view in the current tab only. Preserve alpha
// exactly, including anti-aliased edges. Never store imported photographs.
export function remember(name, image) {
  try {
    if (!image) sessionStorage.removeItem(key(name));
    else sessionStorage.setItem(key(name), pack(image.data));
    return true;
  } catch { return false; }
}

export function recover(name) {
  try {
    const saved = sessionStorage.getItem(key(name));
    const values = saved && unpack(saved);
    if (!values) return null;
    const result = new ImageData(size, size);
    for (let i = 0; i < values.length; i++) {
      const alpha = values[i];
      if (alpha) {
        result.data[4*i] = 50;
        result.data[4*i+1] = 87;
        result.data[4*i+2] = 220;
        result.data[4*i+3] = alpha;
      }
    }
    return result;
  } catch { return null; }
}
