import { size } from './ink.mjs';
import { buildSculpture, maskHeight, maskWidth } from './masks.mjs';
import { readSettings } from './settings.mjs';
import { readLayouts, maxCandidates } from './support-layouts.mjs';

const format = 'doubletake-project';
const originalVersion = 1, layoutVersion = 2;
const prefix = new TextEncoder().encode('DOUBLETK');
const headerOffset = prefix.length + 4;
const headerLimit = 64 * 1024;
const fileLimit = 34 * 1024 * 1024;
const editBytes = size * size * 2;
const settingsKeys = Object.keys(readSettings(''));
const optionalSettings = ['target', 'product', 'offsets1', 'offsets2', 'weight1', 'weight2', 'material', 'lighting', 'environment'];
const artworkKeys = ['kind', 'mask', 'originalMask', 'aspect', 'corrected', 'image', 'source', 'adjust', 'edits', 'layers'];

function check(valid) {
  if (!valid) throw new Error('This is not a valid Doubletake project file.');
}

function record(value, keys) {
  check(value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).every(key => keys.includes(key)));
}

function pair(value) {
  check(Array.isArray(value) && value.length === 2 && Object.hasOwn(value, 0) && Object.hasOwn(value, 1));
  return value;
}

function projectName(value) {
  check(typeof value === 'string' && value.length <= 80 && !/[\u0000-\u001f\u007f]/.test(value));
  return value;
}

function settingsFrom(value) {
  record(value, [...settingsKeys, ...optionalSettings]);
  const params = new URLSearchParams();
  for (const [key, option] of Object.entries(value)) {
    check(option === null || ['string', 'boolean', 'number'].includes(typeof option));
    if (option !== null) params.set(key, option);
  }
  const canonical = readSettings(params);
  check(Object.keys(canonical).length === Object.keys(value).length &&
    Object.entries(canonical).every(([key, option]) => Object.hasOwn(value, key) && value[key] === option));
  return canonical;
}

function silhouette(mask) {
  check(Array.isArray(mask) && mask.length === maskHeight && typeof mask[0] === 'string');
  const width = mask[0].length;
  check(width > 0 && width <= maskWidth && mask.every(row =>
    typeof row === 'string' && row.length === width && /^[.#]+$/.test(row)) && mask.some(row => row.includes('#')));
  return mask;
}

function dimensions(width, height, square) {
  check([width, height].every(n => Number.isInteger(n) && n > 0 && n <= size));
  if (square) check(width === size && height === size);
}

function picture(item, codec) {
  if (item === null) return null;
  record(item, artworkKeys);
  check(item.kind === 'draw' || item.kind === 'image');
  const mask = silhouette(item.mask);
  const result = {kind: item.kind, mask};
  if (item.aspect !== undefined) {
    const unitWidth = item.aspect * 7 / mask[0].length;
    check(typeof item.aspect === 'number' && unitWidth >= 0.1 && unitWidth <= 84);
    result.aspect = item.aspect;
  }
  if (item.originalMask !== undefined) result.originalMask = silhouette(item.originalMask);
  if (item.corrected !== undefined) {
    check(typeof item.corrected === 'boolean');
    result.corrected = item.corrected;
  }
  if (item.image !== undefined) result.image = codec.image(item.image, true);
  if (item.source !== undefined) {
    check(item.kind === 'image');
    record(item.source, ['original', 'matte', 'method']);
    const { original, matte, method } = item.source;
    check(typeof method === 'string' && method.length <= 100 && !/[\u0000-\u001f\u007f]/.test(method));
    result.source = {original: codec.image(original), method};
    if (matte !== undefined) {
      result.source.matte = codec.image(matte);
      check(original.width === matte.width && original.height === matte.height);
    }
    record(item.adjust, ['detail', 'contrast', 'invert', 'clean']);
    const {detail, contrast, invert, clean} = item.adjust;
    check(Number.isInteger(detail) && detail >= 1 && detail <= 99 && typeof contrast === 'boolean' &&
      typeof invert === 'boolean' && (clean === undefined || typeof clean === 'boolean'));
    result.adjust = {detail, contrast, invert, ...(clean === undefined ? {} : {clean})};
    if (item.edits !== undefined) result.edits = codec.edits(item.edits);
  } else check(item.adjust === undefined && item.edits === undefined);
  if (item.layers !== undefined) {
    check(item.kind === 'draw');
    result.layers = pair(item.layers).map(layer => codec.image(layer, true));
  }
  return result;
}

function designFrom(value, codec, writing = false) {
  record(value, ['settings', 'art', 'drafts', 'linked', 'posts', 'layouts']);
  const settings = settingsFrom(value.settings);
  const { linked, posts } = value;
  check(typeof linked === 'boolean');
  check(typeof posts === 'string' && posts.length <= 300 && (posts === '' || (settings.smooth &&
    /^v1-[a-z0-9]+-[a-z0-9]+_\d{1,2}(\.v1-[a-z0-9]+-[a-z0-9]+_\d{1,2}){0,11}$/.test(posts))));
  const art = pair(value.art).map(item => picture(item, codec));
  const drafts = pair(value.drafts).map((draft, index) => {
    record(draft, ['artwork']);
    if (draft.artwork == null) return {};
    if (writing && draft.artwork === value.art[index]) return {artwork: true};
    if (!writing && draft.artwork === true) {
      check(art[index]);
      return {artwork: art[index]};
    }
    // The editor keeps one applied artwork per view, including while hidden.
    check(!art[index]);
    return {artwork: picture(draft.artwork, codec)};
  });
  const design={settings, art, drafts, posts, linked};
  if (value.layouts!==undefined) {
    const layouts=readLayouts(value.layouts,writing?ids=>ids:codec.selection);
    // Keep the bounded manifest small. Store selections after the pixel
    // planes, preserving insertion order (and an explicit empty selection).
    if (writing) for (const layout of layouts) {
      for (const [pose,ids] of Object.entries(layout.poses)) layout.poses[pose]=codec.selection(ids);
    }
    if (layouts.length) design.layouts=layouts;
  }
  return design;
}

// The versioned UTF-8 manifest describes fixed-size raw pixel planes stored in
// traversal order. Raw RGBA preserves even partially transparent edits exactly
// and has no image decoder, metadata fetch, or decompression on import.
export function writeProject(design, name = '') {
  const parts = [];
  const codec = {
    selection(ids) {
      const data=new DataView(new ArrayBuffer(ids.length*4));
      ids.forEach((id,i)=>data.setUint32(i*4,id));
      parts.push(data.buffer);
      return ids.length;
    },
    image(image, square) {
      check(image?.data instanceof Uint8ClampedArray && (image.colorSpace === undefined || image.colorSpace === 'srgb'));
      const {width, height, data} = image;
      dimensions(width, height, square);
      check(data.length === width * height * 4);
      parts.push(data);
      return {width, height};
    },
    edits(data) {
      check(data instanceof Uint8Array && data.length === editBytes);
      parts.push(data);
      return true;
    },
  };
  const encoded=designFrom(design,codec,true);
  const manifest = {format, version:encoded.layouts?layoutVersion:originalVersion, name: projectName(name), design:encoded};
  const header = new TextEncoder().encode(JSON.stringify(manifest));
  const lead = new Uint8Array(headerOffset);
  lead.set(prefix);
  new DataView(lead.buffer).setUint32(prefix.length, header.length);
  const blob = new Blob([lead, header, ...parts], {type: 'application/octet-stream'});
  check(header.length <= headerLimit && blob.size <= fileLimit);
  return blob;
}

export async function readProject(file) {
  if (file.size > fileLimit) throw new Error('Choose a Doubletake project file under 34 MB.');
  const buffer = await file.arrayBuffer();
  check(buffer.byteLength === file.size && buffer.byteLength >= headerOffset);
  const front = new Uint8Array(buffer, 0, prefix.length);
  check(prefix.every((byte, index) => byte === front[index]));
  const headerLength = new DataView(buffer).getUint32(prefix.length);
  let offset = headerOffset + headerLength;
  check(headerLength > 0 && headerLength <= headerLimit && offset <= buffer.byteLength);
  let manifest;
  try {
    const header = new Uint8Array(buffer, headerOffset, headerLength);
    manifest = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(header));
  } catch { check(false); }
  record(manifest, ['format', 'version', 'name', 'design']);
  check(manifest.format === format);
  const expected=manifest.design?.layouts!==undefined?layoutVersion:originalVersion;
  if (manifest.version !== expected) throw new Error('This Doubletake project file uses an unsupported version.');
  function take(ArrayType, length) {
    check(offset + length <= buffer.byteLength);
    // Keep each plane independent when the editor stores it in IndexedDB.
    const bytes = new ArrayType(buffer, offset, length).slice();
    offset += length;
    return bytes;
  }
  const codec = {
    selection(count) {
      check(Number.isInteger(count) && count>=0 && count<=maxCandidates && offset+count*4<=buffer.byteLength);
      const data=new DataView(buffer,offset,count*4);
      offset+=count*4;
      return Array.from({length:count},(_,i)=>data.getUint32(i*4));
    },
    image(image, square) {
      record(image, ['width', 'height']);
      const {width, height} = image;
      dimensions(width, height, square);
      return new ImageData(take(Uint8ClampedArray, width * height * 4), width, height);
    },
    edits(marker) {
      check(marker === true);
      return take(Uint8Array, editBytes);
    },
  };
  const design = designFrom(manifest.design, codec);
  check(offset === buffer.byteLength);
  return {name: projectName(manifest.name), design};
}

export function validateProjectPosts(design, signal) {
  if (!design.posts) return Promise.resolve();
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const {settings, art} = design;
    if (!buildSculpture(settings, art.map(a => a?.mask), art.map(a => a?.aspect), settings.smooth).profilesReady) {
      throw new Error('The stored posts require two complete silhouettes.');
    }
    const worker = new Worker(new URL('./smooth-worker.mjs', import.meta.url), {type: 'module'});
    const timer = setTimeout(() => finish(), 30000);
    const abort = () => finish();
    function finish(mesh) {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      worker.terminate();
      if (signal.aborted) reject(signal.reason);
      else if (mesh?.indices?.length && !mesh.invalidPosts && mesh.recipe === design.posts) resolve();
      else reject(new Error('The stored posts do not match this project’s shape.'));
    }
    signal.addEventListener('abort', abort, {once: true});
    worker.onmessage = ({data}) => finish(data);
    worker.onerror = worker.onmessageerror = () => finish();
    try {
      worker.postMessage({settings: {...design.settings, posts: design.posts}, art: design.art.map(item => item && ({
        mask: item.mask, aspect: Math.round((item.aspect ?? item.mask[0].length / item.mask.length) * 1e6) / 1e6,
      }))});
    } catch { finish(); }
  });
}
