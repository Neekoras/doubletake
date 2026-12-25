import { textRows } from './model.mjs';

// A vertical connection needs a shared column in BOTH projections. Stop
// at blank separators and where the opposite view breaks into a new slice.
export function gapColumn(pair, conflicts, step, settings) {
  const { row, empty } = conflicts[step];
  const mask = pair[empty].mask, other = 1 - empty;
  const opposite = pair[other]?.mask;
  const text = !opposite && textRows(settings[`message${other + 1}`], settings.spacing,
    settings[`font${other + 1}`], mask.length,settings[`weight${other+1}`],settings[`offsets${other+1}`]).rows;
  function overlaps(y) {
    if (y < 1 || y >= mask.length) return false;
    if (text) return text[y].some(x => text[y - 1].includes(x));
    return [...opposite[y]].some((cell, x) => cell === '#' && opposite[y - 1][x] === '#');
  }
  let end = row + 1;
  for (let i = step + 1; conflicts[i]?.row === end && conflicts[i].empty === empty && overlaps(end); i++) end++;
  const above = overlaps(row) ? mask[row - 1] : null;
  // A pending repair on the opposite side could still create contact.
  const pending = conflicts[step + end - row];
  const below = overlaps(end) || (pending?.row === end && pending.empty !== empty) ? mask[end] : null;
  const width = mask[row].length, center = (width - 1) / 2;
  const original = Math.floor(width / 2);
  // Keep every existing attachment. Moving within the same unbroken run
  // still reaches that branch, but jumping across a gap can strand it.
  let left = 0, right = width - 1;
  for (const line of [above, below]) {
    if (line?.[original] !== '#') continue;
    left = Math.max(left, line.lastIndexOf('.', original) + 1);
    const stop = line.indexOf('.', original);
    if (stop !== -1) right = Math.min(right, stop - 1);
  }
  let best = original, score = 0;
  for (let x = left; x <= right; x++) {
    // Prefer both ends, then support below, then the nearest column.
    const bottom = Number(below?.[x] === '#'), top = Number(above?.[x] === '#');
    const value = 2 * bottom + top;
    if (value > score || (value === score && Math.abs(x - center) <= Math.abs(best - center))) {
      best = x;
      score = value;
    }
  }
  return best;
}
