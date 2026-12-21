import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadPhoto, renderPhoto } from './site/photo.mjs';

test('nearly full ink PNG uses its alpha but ordinary photos still reach the cutout worker', async t => {
  const n = 768;
  const image = { width: n, height: n, data: new Uint8ClampedArray(n * n * 4) };
  for (let i = 0; i < image.data.length; i += 4) image.data.set([50, 87, 220, 255], i);
  let calls = 0;
  class Pixels {
    constructor(width, height) { this.width = width; this.height = height; this.data = new Uint8ClampedArray(width * height * 4); }
  }
  const globals = {
    ImageData: Pixels,
    createImageBitmap: async () => ({ width: n, height: n, close() {} }),
    document: { createElement: () => ({ getContext() {
      return { canvas: this, drawImage() {}, getImageData: () => image };
    } }) },
    Worker: class { constructor() { calls++; throw new Error('offline'); } },
  };
  for (const [name, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    t.after(() => original ? Object.defineProperty(globalThis, name, original) : delete globalThis[name]);
    Object.defineProperty(globalThis, name, { value, configurable: true });
  }
  const load = (type = 'image/png') => loadPhoto({ type, size: 1234 }, new AbortController().signal);
  await load(); assert.equal(calls, 1, 'fully opaque PNG');
  image.data.set([0, 0, 0, 0], 0);
  image.data.set([49, 88, 219, 141], 4);
  image.data.set([51, 86, 219, 90], 8);
  image.data.set([47, 87, 221, 237], 16);
  const source = await load();
  assert.equal(calls, 1, 'the ink export should not invoke automatic cutout');
  assert.equal(source.matte, image);
  const pixels = detail => renderPhoto(source, detail, false, false).data;
  assert.deepEqual([0, 1, 2, 3].map(i => pixels(50)[4 * i + 3]), [0, 255, 0, 255]);
  assert.equal(pixels(70)[11], 255);
  await load('image/webp'); assert.equal(calls, 2);
  image.data.set([255, 30, 20, 255], 12);
  await load(); assert.equal(calls, 3, 'multicolor photo with one clear pixel');
});
