import { fontGrid, gap } from './alphabet.mjs';
import { smoothSTL } from './triangles.mjs';

export const printRelief = 0.04;

function layout(message, spacing, font, height, weight=0, offsets) {
  const { masks, height: fontHeight } = font;
  const cellSize = 7 / fontHeight * font.stretch;
  const letters = [];
  const edges = [0];
  const advance = distance => edges.push(edges.at(-1) + distance);
  for (const [index, letter] of [...message].entries()) {
    if (index) advance(gap(spacing,offsets,index));
    if (letter === ' ') {
      advance(3);
      continue;
    }
    const mask = weight ? masks[letter].map(row=>[...row,'.'].map((v,i)=>v==='#' || row[i-1]==='#'?'#':'.').join('')) : masks[letter];
    const rows = height === fontHeight ? mask : Array.from({ length: height },
      (_, row) => mask[Math.floor(row * fontHeight / height)]);
    const width = rows[0].length;
    letters.push({ rows, width, start: edges.length - 1 });
    for (let column = 0; column < width; column++) advance(cellSize);
  }
  return { letters, edges };
}

function sliceLetters(letters, count) {
  const slices = [];
  for (const [index, { rows, width, start }] of letters.entries()) {
    const pieces = Math.floor((index + 1) * count / letters.length) - Math.floor(index * count / letters.length);
    for (let piece = 0; piece < pieces; piece++) {
      const left = Math.floor(piece * width / pieces);
      const right = Math.ceil((piece + 1) * width / pieces);
      const center = (left + right - 1) / 2;
      const columns = rows.map(row => {
        const filled = [];
        let nearest = -1;
        for (let col = 0; col < width; col++) {
          if (row[col] !== '#') continue;
          if (col >= left && col < right) filled.push(col + start);
          if (nearest < 0 || Math.abs(col - center) < Math.abs(nearest - center)) nearest = col;
        }
        // A thin stroke may miss a slice entirely. Borrow a column from the same
        // glyph and row so the opposite letter still has support at this height.
        return filled.length ? filled : [nearest + start];
      });
      slices.push(columns);
    }
  }
  return slices;
}

export function createModel(message1, message2, spacing = 0, { font1 = 'classic', font2 = 'classic', weight1,weight2,offsets1,offsets2 } = {}) {
  const frontFont = fontGrid(font1);
  const sideFont = fontGrid(font2);
  const height = Math.max(frontFont.height, sideFont.height);
  const front = layout(message1, spacing, frontFont, height,weight1,offsets1);
  const side = layout(message2, spacing, sideFont, height,weight2,offsets2);
  const edges = [front.edges, Array.from({ length: height + 1 }, (_, i) => i * 7 / height), side.edges];
  const cubes = [];
  if (front.letters.length && side.letters.length) {
    const count = Math.max(front.letters.length, side.letters.length);
    const slices = sliceLetters(front.letters, count);
    for (const [slot, rows] of sliceLetters(side.letters, count).entries()) {
      for (const [row, columns] of rows.entries()) {
        for (const x of slices[slot][row]) {
          for (const z of columns) cubes.push([x, height - row - 1, z]);
        }
      }
    }
  }
  return { cubes, edges };
}

export function textRows(message, spacing, font, height,weight,offsets) {
  const { letters, edges } = layout(message, spacing, fontGrid(font), height,weight,offsets);
  const rows = Array.from({ length: height }, () => []);
  for (const { rows: glyph, start } of letters) {
    glyph.forEach((line, y) => {
      for (let x = 0; x < line.length; x++) if (line[x] === '#') rows[y].push(start + x);
    });
  }
  return { rows, edges };
}

// Corner order is counterclockwise when seen from outside the solid.
const sides = [
  [[-1, 0, 0], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]]],
  [[1, 0, 0], [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]]],
  [[0, -1, 0], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]]],
  [[0, 1, 0], [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]]],
  [[0, 0, -1], [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]]],
  [[0, 0, 1], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]],
];

function occupancy(cubes, edges) {
  const [width, height, depth] = edges.map(axis => axis.length - 1);
  const key = (x, y, z) => (z * height + y) * width + x;
  // Direct lookup is cheap for filled silhouettes. Keep sparse or very wide
  // grids proportional to their occupied cells, not their bounding box.
  const volume = width * height * depth;
  if (volume <= 1_000_000 && volume <= cubes.length * 16) {
    const occupied = new Uint8Array(volume);
    for (const [x, y, z] of cubes) occupied[key(x, y, z)] = 1;
    return (x, y, z) => x >= 0 && x < width && y >= 0 && y < height && z >= 0 && z < depth && occupied[key(x, y, z)] === 1;
  }
  const cells = new Set(cubes.map(([x, y, z]) => key(x, y, z)));
  return (x, y, z) => x >= 0 && x < width && y >= 0 && y < height && z >= 0 && z < depth && cells.has(key(x, y, z));
}

export function* surface({ cubes, edges }, highlighted) {
  const has = occupancy(cubes, edges);
  for (const cube of cubes) {
    const [x, y, z] = cube;
    for (const [normal, corners] of sides) {
      if (has(x + normal[0], y + normal[1], z + normal[2])) continue;
      yield { normal, highlighted: highlighted?.has(cube), corners: corners.map(corner => corner.map((offset, axis) => edges[axis][cube[axis] + offset])) };
    }
  }
}

export function* previewSurface({ cubes, edges }, highlighted) {
  const has = occupancy(cubes, edges);
  for (const [direction, [normal, corners]] of sides.entries()) {
    const axis = Math.floor(direction / 2);
    const across = (axis + 1) % 3;
    const up = (axis + 2) % 3;
    const stride = edges[across].length - 1;
    const planes = new Map();
    for (const cube of cubes) {
      const [x, y, z] = cube;
      if (has(x + normal[0], y + normal[1], z + normal[2])) continue;
      const plane = cube[axis] + direction % 2;
      if (!planes.has(plane)) planes.set(plane, new Map());
      planes.get(plane).set(cube[up] * stride + cube[across], highlighted?.has(cube) === true);
    }
    for (const [plane, faces] of planes) {
      for (const key of [...faces.keys()].sort((a, b) => a - b)) {
        if (!faces.has(key)) continue;
        const tint = faces.get(key);
        const left = key % stride;
        const bottom = Math.floor(key / stride);
        let width = 1;
        let height = 1;
        while (left + width < stride && faces.get(key + width) === tint) width++;
        const rowMatches = row => {
          for (let column = 0; column < width; column++) {
            if (faces.get(row + column) !== tint) return false;
          }
          return true;
        };
        while (rowMatches(key + height * stride)) height++;
        for (let row = 0; row < height; row++) {
          for (let column = 0; column < width; column++) faces.delete(key + row * stride + column);
        }
        yield { normal, highlighted: tint, corners: corners.map(offset => {
          const point = [];
          point[axis] = edges[axis][plane];
          point[across] = edges[across][left + offset[across] * width];
          point[up] = edges[up][bottom + offset[up] * height];
          return point;
        }) };
      }
    }
  }
}

const reliefCells = Array.from({ length: 27 }, (_, index) => {
  const offsets = [index % 3, Math.floor(index / 3) % 3, Math.floor(index / 9)];
  const [dx, dy, dz] = offsets.map(offset => offset - 1);
  let required = 0;
  for (const x of [0, dx]) {
    for (const y of [0, dy]) {
      for (const z of [0, dz]) required |= 1 << (13 + x + 3 * y + 9 * z);
    }
  }
  const neighbors = sides.map(([normal], direction) => {
    const axis = Math.floor(direction / 2);
    const next = offsets[axis] + normal[axis];
    const crossesCell = next < 0 || next > 2;
    const step = (crossesCell ? -2 : 1) * normal[axis] * 3 ** axis;
    return { crossesCell, bit: 1 << (index + step) };
  });
  return { offsets, delta: [dx, dy, dz], required, neighbors };
});

function walkPrintFaces(model, visit) {
  const row = model.edges[0].length;
  const layer = row * model.edges[1].length;
  const keyFor = ([x, y, z]) => x + y * row + z * layer;
  const masks = new Map(model.cubes.map(cube => [keyFor(cube), 0]));
  const shifts = reliefCells.map(({ delta: [x, y, z] }) => x + y * row + z * layer);
  const faceShifts = [-1, 1, -row, row, -layer, layer];
  // Pack the 27 relief subcells of each voxel into a mask. The same occupancy
  // rule keeps face contacts joined and leaves clearance at thin contacts.
  for (const cube of model.cubes) {
    const key = keyFor(cube);
    let neighbors = 0;
    for (const [index, shift] of shifts.entries()) {
      if (masks.has(key + shift)) neighbors |= 1 << index;
    }
    let mask = 0;
    for (const [index, { required }] of reliefCells.entries()) {
      if ((neighbors & required) === required) mask |= 1 << index;
    }
    masks.set(key, mask);
  }

  for (const cube of model.cubes) {
    const key = keyFor(cube);
    const mask = masks.get(key);
    for (let cells = mask; cells; cells &= cells - 1) {
      const { offsets: [dx, dy, dz], neighbors } = reliefCells[31 - Math.clz32(cells & -cells)];
      for (const [direction, { crossesCell, bit }] of neighbors.entries()) {
        const adjacent = crossesCell ? masks.get(key + faceShifts[direction]) : mask;
        if (adjacent & bit) continue;
        visit(direction, 3 * cube[0] + dx, 3 * cube[1] + dy, 3 * cube[2] + dz);
      }
    }
  }
}

export function exportSTL(model, factor = 1) {
  if (!Number.isFinite(factor) || factor <= 0) throw new RangeError('Invalid print scale');
  if (model.indices) return smoothSTL(model,factor);
  const center = model.edges.map(axis => axis.at(-1) / 2);
  const axes = model.edges.map((axis, axisIndex) => axis.flatMap((point, index) => {
    const values = index === axis.length - 1 ? [point] : [point, point + printRelief, axis[index + 1] - printRelief];
    return values.map(value => axisIndex === 1 ? 2 * (value - printRelief) : 2 * (value - center[axisIndex]));
  }));
  // Uniformly scale the finished geometry, including relief and bed offset.
  if (factor !== 1) for (const axis of axes) {
    for (let i = 0; i < axis.length; i++) axis[i] *= factor;
  }
  const [xValues, yValues, zValues] = axes;
  const faceOrder = [0, 1, 2, 0, 2, 3];
  const blockBytes = 100 * 1024;
  const blocks = [];
  let view;
  let offset = blockBytes;
  let faces = 0;
  walkPrintFaces(model, (direction, x, y, z) => {
    if (offset === blockBytes) {
      const block = new Uint8Array(blockBytes);
      blocks.push(block);
      view = new DataView(block.buffer);
      offset = 0;
    }
    const [[nx, ny, nz], corners] = sides[direction];
    for (let triangle = 0; triangle < 2; triangle++) {
      view.setFloat32(offset, nx, true);
      view.setFloat32(offset + 4, -nz, true);
      view.setFloat32(offset + 8, ny, true);
      for (let vertex = 0; vertex < 3; vertex++) {
        const [dx, dy, dz] = corners[faceOrder[triangle * 3 + vertex]];
        const start = offset + 12 + vertex * 12;
        view.setFloat32(start, xValues[x + dx], true);
        view.setFloat32(start + 4, -zValues[z + dz], true);
        view.setFloat32(start + 8, yValues[y + dy], true);
      }
      offset += 50;
    }
    faces++;
  });

  const bytes = new Uint8Array(84 + faces * 100);
  bytes.set(new TextEncoder().encode('Doubletake | millimeters'));
  new DataView(bytes.buffer).setUint32(80, faces * 2, true);
  for (const [index, block] of blocks.entries()) {
    bytes.set(index === blocks.length - 1 ? block.subarray(0, offset) : block, 84 + index * blockBytes);
  }
  return bytes.buffer;
}
