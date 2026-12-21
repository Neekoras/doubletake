import test from 'node:test';
import assert from 'node:assert/strict';
import { artworkURL, readArtwork } from './site/artwork.mjs';
import { buildSculpture } from './site/masks.mjs';
import { sampleInk } from './site/ink.mjs';

test('every truncated link is rejected, including missing whole side, scale or fragment', () => {
  const drawing = { kind: 'draw', aspect: 12.5, mask: Array(42).fill('#'.repeat(64)) };
  const photo = { kind: 'image', aspect: 1, mask: Array(42).fill('#'.repeat(42)) };
  for (const pair of [[drawing, photo], [drawing,null], [null,photo]]) {
    const url = artworkURL(new URL('https://example.org'), pair);
    assert.deepEqual(readArtwork(url.hash), pair);
    for (let i = 0; i < url.hash.length; i++) assert.equal(readArtwork(url.hash.slice(0,i),url.searchParams.has('artwork')), null);
    assert.equal(readArtwork(url.hash.replace(/~\d+/, '')), null);
  }
  assert.deepEqual(readArtwork(''), [null,null]);
});

test('the physical pitch preserves a horizontal stroke even when its sampled width is capped', () => {
  const image = { width: 587, height: 47, data: new Uint8ClampedArray(587 * 47 * 4).fill(255) };
  const { mask, aspect } = sampleInk(image);
  const { model } = buildSculpture({}, [mask, Array(42).fill('##')], [aspect, undefined]);
  assert.equal(model.edges[0].length, 65);
  assert.ok(Math.abs(model.edges[0].at(-1) / model.edges[1].at(-1) - 587/47) < 1e-9);
});
