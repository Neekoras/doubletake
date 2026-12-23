import { createModel, textRows } from './model.mjs';

export const maskHeight = 42;
export const maskWidth = 64;
const maxCells = 90000;
const maxFaces = 36000;

// A checkerboard costs much more to mesh than a larger, solid block.
// Count the outer edges of each Cartesian layer and subtract shared faces
// across layer boundaries before allocating any voxels.
function runs(row) {
  return row.reduce((n, x, i) => n + Number(x !== row[i - 1] + 1), 0);
}

function overlap(row, previous) {
  let n = 0, i = 0;
  for (const x of row) {
    while (previous[i] < x) i++;
    if (previous[i] === x) n++;
  }
  return n;
}

function readMask(mask, aspect) {
  const width = mask[0]?.length;
  if (!width || width > maskWidth || mask.length !== maskHeight ||
      Array.from(mask).some(line => typeof line !== 'string' || line.length !== width || /[^.#]/.test(line))) {
    throw new RangeError('Invalid silhouette grid');
  }
  const pitch = aspect == null ? 7 / maskHeight : aspect * 7 / width;
  if (!Number.isFinite(pitch) || pitch < 0.1 || pitch > 84) throw new RangeError('Invalid silhouette scale');
  return {
    rows: mask.map(line => {
      const cells = [];
      for (let x = 0; x < width; x++) if (line[x] === '#') cells.push(x);
      return cells;
    }),
    edges: Array.from({ length: width + 1 }, (_, i) => aspect == null ? i * 7 / maskHeight : i * pitch),
  };
}

export function buildSculpture(settings, masks, aspects = [], profilesOnly = false) {
  const { message1, message2, spacing } = settings;
  if (!masks[0] && !masks[1]) {
    if (profilesOnly && message1 && message2) {
      return { model: { cubes: [], edges: [[0], [0,7], [0]] }, conflicts: [], profilesReady: true };
    }
    return { model: createModel(message1, message2, spacing, settings), conflicts: [] };
  }
  const [front, side] = masks.map((mask, i) => mask ? readMask(mask, aspects[i]) :
    textRows(settings[`message${i + 1}`], spacing, settings[`font${i + 1}`], maskHeight,settings[`weight${i+1}`],settings[`offsets${i+1}`]));
  const edges = [front.edges, Array.from({ length: maskHeight + 1 }, (_, i) => i * 7 / maskHeight), side.edges];
  const model = { cubes: [], edges };
  const conflicts = [];
  let count = 0, faces = 0;
  for (let row = 0; row < maskHeight; row++) {
    const a = front.rows[row].length, b = side.rows[row].length;
    if (Boolean(a) !== Boolean(b)) conflicts.push({ row, empty: a ? 1 : 0 });
    count += a * b;
    faces += 2 * (runs(front.rows[row]) * b + runs(side.rows[row]) * a + a * b);
    if (row) faces -= 2 * overlap(front.rows[row], front.rows[row - 1]) * overlap(side.rows[row], side.rows[row - 1]);
  }
  if (count > maxCells) return { model, conflicts, error: 'Too much solid material. Shorten the text or crop one view.' };
  if (faces > maxFaces) return { model, conflicts, error: 'Too many fine edges. Simplify the silhouette or shorten the text.' };
  // Smooth consumes the profiles directly. Only materialize a grid for Pixel
  // or for the partial preview used when correcting unmatched rows.
  if (profilesOnly && count && !conflicts.length) return { model, conflicts, profilesReady: true };
  for (let row = 0; row < maskHeight; row++) {
    for (const x of front.rows[row]) {
      for (const z of side.rows[row]) model.cubes.push([x, maskHeight - 1 - row, z]);
    }
  }
  return { model, conflicts };
}
