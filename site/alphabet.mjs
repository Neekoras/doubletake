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
});

const outlines = Object.fromEntries(Object.entries(fontPatterns).map(([font, patterns]) =>
  [font, Object.fromEntries(Object.entries(patterns).map(([letter, rows]) => [letter, rows.split('/')]))]));

export function fontGrid(font) {
  const masks = Object.hasOwn(outlines, font) ? outlines[font] : glyphs;
  return { masks, height: masks === glyphs ? 7 : fontHeight };
}
