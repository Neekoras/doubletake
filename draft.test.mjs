import { test } from 'node:test';
import assert from 'node:assert/strict';
import { remember, recover } from './site/draft.mjs';
import { size } from './site/ink.mjs';

test('recover exact alpha from compact strokes, legacy drafts and noisy art after quota failure', t => {
  const store = new Map();
  globalThis.sessionStorage = {
    getItem: key => store.get(key),
    setItem: (key, value) => store.set(key, value),
    removeItem: key => store.delete(key),
  };
  globalThis.ImageData = class {
    constructor(w, h) { this.data = new Uint8ClampedArray(w * h * 4); }
  };
  t.after(() => { delete globalThis.sessionStorage; delete globalThis.ImageData; });
  const image = new ImageData(size, size);
  const stroke = Buffer.alloc(size * size);
  for (let i = 0; i < 256; i++) stroke.fill(i, i * 1024, (i + 1) * 1024);
  const load = alpha => { for (let i = 0; i < alpha.length; i++) image.data[4 * i + 3] = alpha[i]; };
  const check = (side, alpha) => {
    const restored = recover(side).data;
    for (let i = 0; i < alpha.length; i++) if (restored[i * 4 + 3] !== alpha[i]) assert.fail(`Wrong alpha at ${i}`);
  };
  const front = 'doubletake:sketch:1:Front';
  store.set(front, stroke.toString('base64'));
  check('Front', stroke);
  load(stroke);
  assert(remember('Front', image));
  assert(store.get(front).length < stroke.length / 10);
  const noisy = Buffer.from(stroke.map((_, i) => i % 256));
  load(noisy);
  assert(remember('Side', image));
  assert.equal(store.get('doubletake:sketch:1:Side'), noisy.toString('base64'));
  sessionStorage.setItem = () => { throw new Error('quota'); };
  assert.equal(remember('Front', image), false);
  check('Front', stroke);
  assert(remember('Front', null));
  assert.equal(recover('Front'), null);
  check('Side', noisy);
  for (const malformed of ['r:AA==','r:AAA=','r:/wA=','r:!','r:' + '/'.repeat(6200),'r:' + 'A'.repeat(200000)]) {
    store.set(front, malformed);
    assert.equal(recover('Front'), null);
  }
});
