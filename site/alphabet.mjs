import { front, side } from './sculpture.mjs';
import { fontHeight, fontPatterns } from './font-masks.mjs';

const patterns = {
  A: '.###./##.##/##.##/#####/##.##/##.##/##.##',
  B: '####./##.##/##.##/####./##.##/##.##/####.',
  C: '.####/##.../##.../##.../##.../##.../.####',
  D: '####./##.##/##.##/##.##/##.##/##.##/####.',
  E: '#####/##.../##.../####./##.../##.../#####',
  F: '#####/##.../##.../####./##.../##.../##...',
  G: '.####/##.../##.../##.##/##..#/##..#/.####',
  I: '###/.#./.#./.#./.#./.#./###',
  J: '..###/...##/...##/...##/...##/##.##/.###.',
  K: '##..##/##.##./####../###.../####../##.##./##..##',
  L: '##.../##.../##.../##.../##.../##.../#####',
  M: '##...##/###.###/#######/##.#.##/##...##/##...##/##...##',
  N: '##...##/###..##/####.##/##.####/##..###/##...##/##...##',
  O: '.###./##.##/##.##/##.##/##.##/##.##/.###.',
  P: '####./##.##/##.##/####./##.../##.../##...',
  Q: '.####./##..##/##..##/##..##/##.###/.####./....##',
  R: '####./##.##/##.##/####./####./##.##/##.##',
  S: '.####/##.../##.../.###./...##/...##/####.',
  T: '######/..##../..##../..##../..##../..##../..##..',
  U: '##.##/##.##/##.##/##.##/##.##/##.##/.###.',
  V: '##...##/##...##/##...##/.##.##./.##.##./..###../...#...',
  X: '##...##/.##.##./..###../...#.../..###../.##.##./##...##',
  Y: '##..##/##..##/.####./..##../..##../..##../..##..',
  Z: '######/....##/...##./..##../.##.../##..../######',
};

export const glyphs = Object.freeze({
  ...Object.fromEntries(Object.entries(patterns).map(([letter, pattern]) => [letter, pattern.split('/')])),
  H: front,
  W: side,
});

export const fonts = Object.freeze({
  grotesk: 'Grotesk Sans',
  editorial: 'Editorial Serif',
  heavy: 'Heavy Sans',
  classic: 'Classic Blocks',
  condensed: 'Condensed Sans',
  expanded: 'Wide Serif',
});

export function face(font) {
  if (font==='condensed') return {family:'heavy',stretch:.72};
  if (font==='expanded') return {family:'editorial',stretch:1.28};
  return {family:font,stretch:1};
}

// Each letter moves independently between its neighbours. Even opposite
// nudges leave a positive gap, required by the paired solid construction.
export function gap(spacing,offsets='',index) {
  const shift=i=>i ? (Number(offsets[i]) || 0) - (offsets[i] ? 4 : 0) : 0;
  return 1+spacing/2+(shift(index)-shift(index-1))*.1;
}

const outlines = Object.fromEntries(Object.entries(fontPatterns).map(([font, patterns]) =>
  [font, Object.fromEntries(Object.entries(patterns).map(([letter, rows]) => [letter, rows.split('/')]))]));

export function fontGrid(font) {
  const {family,stretch}=face(font);
  const masks = Object.hasOwn(outlines, family) ? outlines[family] : glyphs;
  return { masks, stretch, height: masks === glyphs ? 7 : fontHeight };
}
