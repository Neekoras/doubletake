import test from 'node:test';
import assert from 'node:assert/strict';
import { artworkURL, readArtwork, restoreInk } from './site/artwork.mjs';

test('a shared mask too detailed for the raster retains isolated ink within its bounds', t => {
  const rows = new Map();
  const ctx = {
    fillRect(x,y,w,h) {
      for (let i = y; i < y+h; i++) {
        if (!rows.has(i)) rows.set(i,new Set());
        rows.get(i).add(x);
      }
    },
    getImageData() { return rows; },
  };
  const prior = globalThis.document;
  t.after(() => { if (prior) globalThis.document = prior; else delete globalThis.document; });
  globalThis.document = {createElement: () => ({getContext: () => ctx})};
  function render(aspect, line) {
    rows.clear();
    const mask = Array.from({length:42},(_,i) => line(i));
    const url = artworkURL(new URL('https://example.org'),[{mask,aspect,kind:'draw'},null]);
    const [item] = readArtwork(url.hash);
    restoreInk(item.mask,item.aspect);
    return [...rows.keys()].sort((a,b)=>a-b);
  }
  assert.deepEqual(render(384,i => ([0,20,41].includes(i)?'#':'.').repeat(64)),[383,384]);
  const texture = i => (i%2 ? '#.' : '.#') + '.'.repeat(30) + (i===26?'#':'.') + '.'.repeat(31);
  const levels = render(768/9,i => i>=19 && i<23 ? '.'.repeat(64) : texture(i));
  assert.equal(levels.length,7);
  assert.ok(levels.every(y => y>=380 && y<388));
  assert.ok([...rows.values()].some(xs => xs.has(384)));
  assert.deepEqual(render(768,texture),[384]);
  const disjoint = render(768/9,i => (i<19?'#':'.').repeat(32) + (i>19?'#':'.').repeat(32));
  assert.deepEqual(disjoint,[380,381,382,383,385,386,387]);
  render(768/9,i => '#' + (i%2 ? '#' : '.') + '.'.repeat(30) + (i===18 ? '.' : '#') + '.'.repeat(31));
  const column = Array.from({length:8},(_,i)=>rows.get(380+i).has(384)?'#':'.').join('');
  assert.match(column,/^#+\.+#+$/);
  for (const flip of [false,true]) {
    render(768/9,i => {
      const line = Array(64).fill('.');
      line[0]='#';line[1]=i%2?'#':'.';line[32]=i===18?'.':'#';
      for (let x=2;x<=7;x++) if (i===5*x-6) line[x]='#';
      return (flip ? line.reverse() : line).join('');
    });
    const scan = x => {
      const left = Math.round(384+691.2*((flip ? 63-x : x)/64-.5));
      return Array.from({length:8},(_,i)=>rows.get(380+i).has(left)?'#':'.').join('');
    };
    // The extra marks move the common boundary one pixel on both orientations.
    assert.equal(scan(32),'####.###');
    for (let x=2;x<=7;x++) assert.match(scan(x),/^\.*#\.*$/);
  }
});
