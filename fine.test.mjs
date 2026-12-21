import test from 'node:test';
import assert from 'node:assert/strict';
import { sampleInk } from './site/ink.mjs';
import { artworkURL, readArtwork } from './site/artwork.mjs';

function raster(inside) {
  const width = 756, data = new Uint8ClampedArray(width ** 2 * 4);
  for (let y = 0; y < width; y++) for (let x = 0; x < width; x++) {
    if (inside(x, y)) data[(y * width + x) * 4 + 3] = 255;
  }
  return { width, height: width, data };
}

test('fine strokes beside heavy ink survive fitting and sharing in both directions', () => {
  for (const vertical of [true, false]) for (const offset of [0, 7, 16]) {
    const image = raster((x, y) => {
      const t = vertical ? x : y;
      return t < 90 || t >= 666 || (t >= 360 + offset && t < 364 + offset);
    });
    const fitted = sampleInk(image, true);
    const pair = [{ kind: 'draw', ...fitted }, null];
    const [reopened] = readArtwork(artworkURL(new URL('https://example.org'), pair).hash);
    assert.deepEqual(reopened, pair[0]);
    for (let i = 0; i < 42; i++) {
      const line = vertical ? fitted.mask[i] : fitted.mask.map(row => row[i]).join('');
      assert.match(line, /^#{5}\.+#{1,2}\.+#{5}$/);
    }
  }
});

test('drawing rescue keeps a thin diagonal beside a solid strip; photo threshold stays unchanged', () => {
  const image = raster((x,y) => x < 90 || x >= 666 || Math.abs(x - 200 - y / 2) < 2);
  const drawing = sampleInk(image, true), photo = sampleInk(image);
  for (const [i, row] of drawing.mask.entries()) {
    const x = Math.floor((200 + (i + .5) * 9) / 18);
    assert.ok(row.slice(x - 1, x + 2).includes('#'));
  }
  assert.ok(photo.mask.every(row => /^#{5}\.+#{5}$/.test(row)));
});

test('a narrow seam line leaves a deliberate break and ignores isolated specks', () => {
  const image = raster((x, y) => x < 90 || x >= 666 ||
    (x >= 358 && x < 362 && (y < 360 || y >= 396)) ||
    (x >= 500 && x < 503 && y > 50 && y < 55));
  const { mask } = sampleInk(image, true);
  for (const [i, row] of mask.entries()) {
    assert.equal(row.slice(5, -5).replaceAll('.', ''), i === 20 || i === 21 ? '' : '#');
  }
});

test('seam pairs remain mirrored and a faint one-pixel line survives beside heavy ink', () => {
  for (const width of [1, 4]) {
    const image = raster(x => {
      const t = Math.min(x, 755 - x);
      return t < 46 || (t >= 252 - Math.floor(width/2) && t < 252 + Math.ceil(width/2));
    });
    for (const row of sampleInk(image, true).mask) {
      assert.equal(row, [...row].reverse().join(''));
      assert.equal(row.match(/#+/g).length, 4);
    }
  }
});

test('rescuing a fine line never removes existing fitted cells elsewhere', () => {
  const image = raster((x, y) => y < 46 || y >= 710 ||
    (x >= 144 && x < 288 && y >= 263 && y < 309) ||
    (x >= 502 && x < 506 && y > 140 && y < 664));
  const prior = sampleInk(image).mask, next = sampleInk(image, true).mask;
  assert.equal(prior[17][8], '#');
  for (const [i, line] of prior.entries()) for (const [x, c] of [...line].entries()) {
    if (c === '#') assert.equal(next[i][x], '#');
  }
});

test('a stray pixel at a fork cannot break one side of a reflected stroke', () => {
  for (const width of [755, 756]) {
    const image = raster((x, y) => {
      if (x >= width) return false;
      const t = Math.min(x, width - 1 - x);
      return t < 46 || (t === 251 && y < 30) || (t === 253 && y === 29) ||
        (t === 252 && y >= 30 && y < 42);
    });
    const { mask } = sampleInk(image, true);
    assert.equal(mask[2][14], '#');
    for (const row of mask) assert.equal(row, [...row].reverse().join(''));
  }
});

test('a four-pixel oblique stroke keeps a continuous reading at fractional pitches', () => {
  const width = 768, slope = .9;
  for (const height of [455, 499]) {
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      const center = 384 + (y + .5 - height / 2) * slope;
      for (let x = 0; x < width; x++) {
        if (x < 46 || x >= 722 || Math.abs(x + .5 - center) < 2 * Math.hypot(1, slope)) {
          data[(width * y + x) * 4 + 3] = 255;
        }
      }
    }
    const { mask } = sampleInk({ width, height, data }, true);
    for (const [i, row] of mask.entries()) {
      const x = Math.floor((384 + ((i + .5) / 42 - .5) * height * slope) * row.length / width);
      assert.ok(row.slice(x - 1, x + 2).includes('#'));
    }
  }
});
