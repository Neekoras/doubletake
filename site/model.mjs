import { glyphs } from './alphabet.mjs';
import { intersect } from './sculpture.mjs';

const height = 7;
const printRelief = 0.04;

function layout(message, spacing) {
  const letters = [];
  const edges = [0];
  const advance = distance => edges.push(edges.at(-1) + distance);
  for (const [index, letter] of [...message].entries()) {
    if (index) advance(1 + spacing / 2);
    if (letter === ' ') {
      advance(3);
      continue;
    }
    const rows = glyphs[letter];
    const width = rows[0].length;
    letters.push({ rows, width, start: edges.length - 1 });
    for (let column = 0; column < width; column++) advance(1);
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

export function createModel(message1, message2, spacing = 0) {
  const front = layout(message1, spacing);
  const side = layout(message2, spacing);
  const edges = [front.edges, Array.from({ length: height + 1 }, (_, i) => i), side.edges];
  const cubes = [];
  if (front.letters.length && side.letters.length) {
    if (front.letters.length === 1 && side.letters.length === 1) {
      cubes.push(...intersect(front.letters[0].rows, side.letters[0].rows));
    } else {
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
  }
  return { cubes, edges };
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
  const cells = new Set(cubes.map(([x, y, z]) => key(x, y, z)));
  return (x, y, z) => x >= 0 && x < width && y >= 0 && y < height && z >= 0 && z < depth && cells.has(key(x, y, z));
}

export function* surface({ cubes, edges }) {
  const has = occupancy(cubes, edges);
  for (const cube of cubes) {
    const [x, y, z] = cube;
    for (const [normal, corners] of sides) {
      if (has(x + normal[0], y + normal[1], z + normal[2])) continue;
      yield { normal, corners: corners.map(corner => corner.map((offset, axis) => edges[axis][cube[axis] + offset])) };
    }
  }
}

function printModel({ cubes, edges }) {
  const has = occupancy(cubes, edges);
  const printEdges = edges.map(axis => axis.flatMap((point, index) =>
    index === axis.length - 1 ? [point] : [point, point + printRelief, axis[index + 1] - printRelief]));
  const printCubes = [];
  // Leave a tiny relief at edge- and corner-only contacts. Face neighbors stay
  // joined; requiring every cell around a joint prevents non-manifold seams.
  for (const [x, y, z] of cubes) {
    for (let dz = -1; dz <= 1; dz++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          let joined = true;
          for (let iz = 0; iz <= Math.abs(dz) && joined; iz++) {
            for (let iy = 0; iy <= Math.abs(dy) && joined; iy++) {
              for (let ix = 0; ix <= Math.abs(dx) && joined; ix++) {
                joined = has(x + ix * dx, y + iy * dy, z + iz * dz);
              }
            }
          }
          if (joined) printCubes.push([3 * x + dx + 1, 3 * y + dy + 1, 3 * z + dz + 1]);
        }
      }
    }
  }
  return { cubes: printCubes, edges: printEdges };
}

export function exportSTL(model) {
  const faces = [...surface(printModel(model))];
  const triangleCount = faces.length * 2;
  const bytes = new ArrayBuffer(84 + triangleCount * 50);
  new Uint8Array(bytes).set(new TextEncoder().encode('Doubletake | millimeters'));
  const view = new DataView(bytes);
  view.setUint32(80, triangleCount, true);
  let offset = 84;
  const center = model.edges.map(axis => axis.at(-1) / 2);
  const stlAxes = ([x, y, z]) => [x, -z, y];
  for (const { normal, corners } of faces) {
    const coordinates = corners.map(([x, y, z]) => stlAxes([2 * (x - center[0]), 2 * (y - printRelief), 2 * (z - center[2])]));
    for (const indices of [[0, 1, 2], [0, 2, 3]]) {
      for (const vector of [stlAxes(normal), ...indices.map(index => coordinates[index])]) {
        for (const axis of vector) {
          view.setFloat32(offset, axis, true);
          offset += 4;
        }
      }
      offset += 2;
    }
  }
  return bytes;
}
