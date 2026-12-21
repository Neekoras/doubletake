import { printRelief } from './model.mjs';

// A hanging tip can join the rest of the sculpture higher up. Check each
// horizontal patch independently, not every overhanging cell in the patch.
function countStarts(occupied, row, layer) {
  const pending = new Set();
  for (const k of occupied) {
    if (k % layer >= row && !occupied.has(k - row)) pending.add(k);
  }
  const steps = [-1, 1, -layer, layer];
  const stack = [];
  let starts = 0;
  for (const first of pending) {
    pending.delete(first);
    stack.push(first);
    let supported = false;
    while (stack.length) {
      const k = stack.pop();
      for (const step of steps) {
        const neighbor = k + step;
        if (pending.delete(neighbor)) stack.push(neighbor);
        else if (occupied.has(neighbor) && occupied.has(neighbor - row)) supported = true;
      }
    }
    if (!supported) starts++;
  }
  return starts;
}

// Measure the prepared mesh, including any new platform. A relieved corner
// touches the bed only when all four cells around it share the bottom face.
export function measurePrint({ cubes, edges }) {
  if (!cubes.length) return null;
  const row = edges[0].length, layer = row * edges[1].length;
  const key = ([x, y, z]) => x + row * y + layer * z;
  const occupied = new Set(cubes.map(key));
  const relief = printRelief * 2;
  const span = (axis, start, end) => 2 * (edges[axis][end] - edges[axis][start]) - 2 * relief;
  let contact = 0, narrowest = Infinity;
  const low = [Infinity, Infinity, Infinity], high = [-1, -1, -1];
  for (const cell of cubes) {
    for (let axis = 0; axis < 3; axis++) {
      low[axis] = Math.min(low[axis], cell[axis]);
      high[axis] = Math.max(high[axis], cell[axis]);
    }
    const k = key(cell);
    for (const axis of [0, 2]) {
      const step = axis === 0 ? 1 : layer;
      if (occupied.has(k - step)) continue;
      let length = 1;
      while (occupied.has(k + length * step)) length++;
      narrowest = Math.min(narrowest, span(axis, cell[axis], cell[axis] + length));
    }
    const [x, y, z] = cell;
    if (y !== 0) continue;
    const w = span(0, x, x + 1), d = span(2, z, z + 1);
    contact += w * d;
    for (const dx of [-1, 1]) {
      if (!occupied.has(k + dx)) continue;
      contact += relief * d;
      for (const dz of [-layer, layer]) {
        if (occupied.has(k + dz) && occupied.has(k + dx + dz)) contact += relief ** 2;
      }
    }
    if (occupied.has(k - layer)) contact += relief * w;
    if (occupied.has(k + layer)) contact += relief * w;
  }
  const bounds = [0, 2, 1].map(axis => span(axis, low[axis], high[axis] + 1));
  return { contact, narrowest, bounds, starts: countStarts(occupied, row, layer) };
}

function connectedParts({ cubes, edges }) {
  // The unused border between rows and layers keeps neighbor keys from wrapping.
  const row = edges[0].length;
  const layer = row * edges[1].length;
  const steps = [-1, 1, -row, row, -layer, layer];
  const keyFor = ([x, y, z]) => x + y * row + z * layer;
  // Preserve the original cube objects (used for highlights and repairs),
  // plus insertion and neighbor order (used to choose bridges). Store one-
  // based indices only when a padded grid is both small and densely occupied.
  const volume = layer * edges[2].length;
  const dense = volume <= 1_000_000 && volume <= cubes.length * 16;
  let slots = dense ? new Uint32Array(volume) : null;
  for (let i = 0; slots && i < cubes.length; i++) {
    const key = keyFor(cubes[i]);
    // Fall back for off-grid inputs rather than silently dropping a cell.
    if (!Number.isInteger(key) || key < 0 || key >= volume) slots = null;
    else slots[key] = i + 1;
  }
  const remaining = slots ? null : new Map(cubes.map(cube => [keyFor(cube), cube]));
  function take(key) {
    if (slots) {
      const index = slots[key];
      if (!index) return;
      slots[key] = 0;
      return cubes[index - 1];
    }
    const cube = remaining.get(key);
    if (cube) remaining.delete(key);
    return cube;
  }
  const parts = [];
  // Map iteration skips cells already consumed by the previous search.
  for (const candidate of slots ? cubes : remaining.values()) {
    const start = take(keyFor(candidate));
    if (!start) continue;
    const cells = [start];
    let grounded = false;
    for (const cube of cells) {
      grounded ||= cube[1] === 0;
      const key = keyFor(cube);
      for (const step of steps) {
        const neighbor = take(key + step);
        if (neighbor) cells.push(neighbor);
      }
    }
    parts.push({ cells, grounded });
  }
  return parts;
}

function coverage(cubes, axis, height) {
  const counts = new Map();
  for (const cube of cubes) {
    const ray = cube[axis] * height + cube[1];
    counts.set(ray, (counts.get(ray) ?? 0) + 1);
  }
  return counts;
}

export function inspectPrint(model) {
  const parts = connectedParts(model);
  const floating = parts.filter(part => !part.grounded);
  const axes = [0, 2];
  const removable = new Set();
  let removableParts = 0;
  const height = model.edges[1].length;
  const counts = floating.length ? axes.map(axis => coverage(model.cubes, axis, height)) : [];
  for (const part of floating) {
    const rays = axes.map(axis => coverage(part.cells, axis, height));
    if (!rays.every((view, index) => [...view].every(([ray, count]) => counts[index].get(ray) > count))) continue;
    // Recheck against the remaining volume so two parts never remove their shared last ray.
    for (const [index, view] of rays.entries()) {
      for (const [ray, count] of view) counts[index].set(ray, counts[index].get(ray) - count);
    }
    for (const cube of part.cells) removable.add(cube);
    removableParts++;
  }
  return {
    components: parts,
    parts: parts.length,
    groundedParts: parts.length - floating.length,
    floatingParts: floating.length,
    floatingCells: new Set(floating.flatMap(part => part.cells)),
    removableParts,
    removable,
  };
}

function columnGroups(length, rays, height) {
  const groups = new Int32Array(length).fill(-1);
  for (const ray of rays.keys()) groups[Math.floor(ray / height)] = 0;
  let group = -1;
  for (let index = 0; index < length; index++) {
    if (groups[index] < 0) continue;
    if (index === 0 || groups[index - 1] < 0) group++;
    groups[index] = group;
  }
  return groups;
}

function findBridges({ cubes, edges }, components) {
  const [width, height, depth] = edges.map(axis => axis.length - 1);
  const front = coverage(cubes, 0, height);
  const side = coverage(cubes, 2, height);
  const columns = columnGroups(width, front, height);
  const rows = columnGroups(depth, side, height);
  const keyFor = ([x, y, z]) => (z * height + y) * width + x;
  const blockFor = ([x, , z]) => columns[x] + width * rows[z];
  const grounded = new Map();
  for (const { cells, grounded: onBed } of components) {
    if (!onBed) continue;
    const block = blockFor(cells[0]);
    if (!grounded.has(block)) grounded.set(block, []);
    for (const cube of cells) grounded.get(block).push(cube);
  }
  const floating = new Map();
  for (const { cells, grounded: onBed } of components) {
    if (onBed) continue;
    const block = blockFor(cells[0]);
    if (!grounded.has(block)) continue;
    if (!floating.has(block)) floating.set(block, []);
    floating.get(block).push(cells);
  }

  const occupied = new Set(cubes.map(keyFor));
  const added = new Map();
  // An empty column in either projection divides the allowed volume. Only search
  // the blocks that contain both a grounded component and a floating component.
  for (const [block, islands] of floating) {
    const targets = new Map();
    for (const cells of islands) {
      for (const cube of cells) targets.set(keyFor(cube), cells);
    }
    const queue = grounded.get(block);
    const parents = new Map(queue.map(cube => [keyFor(cube), null]));
    for (const cube of queue) {
      if (!targets.size) break;
      const key = keyFor(cube);
      const target = targets.get(key);
      if (target) {
        for (const cell of target) targets.delete(keyFor(cell));
        for (let step = cube; step; step = parents.get(keyFor(step))) {
          const stepKey = keyFor(step);
          if (!occupied.has(stepKey)) added.set(stepKey, step);
        }
      }
      const [x, y, z] = cube;
      for (const next of [[x - 1, y, z], [x + 1, y, z], [x, y - 1, z], [x, y + 1, z], [x, y, z - 1], [x, y, z + 1]]) {
        const [nx, ny, nz] = next;
        if (nx < 0 || nx >= width || ny < 0 || ny >= height || nz < 0 || nz >= depth || blockFor(next) !== block) continue;
        if (!front.has(nx * height + ny) || !side.has(nz * height + ny)) continue;
        const nextKey = keyFor(next);
        if (parents.has(nextKey)) continue;
        parents.set(nextKey, cube);
        queue.push(next);
      }
    }
  }
  return added;
}

export function preparePrint(model, analysis, { repair, base, bridge }) {
  const removed = repair ? analysis.removableParts : 0;
  let kept = removed ? model.cubes.filter(cube => !analysis.removable.has(cube)) : model.cubes;
  let check = bridge && removed ? inspectPrint({ ...model, cubes: kept }) : analysis;
  let bridges = 0;
  if (bridge && check.floatingParts) {
    const additions = findBridges({ ...model, cubes: kept }, check.components);
    bridges = additions.size;
    if (bridges) {
      kept = kept.concat([...additions.values()]);
      check = inspectPrint({ ...model, cubes: kept });
    }
  }
  const removedFromCheck = check === analysis ? removed : 0;
  const addBase = base && check.groundedParts > 1;
  let highlighted = check.floatingCells;
  let cubes = kept;
  let edges = model.edges;
  if (addBase) {
    highlighted = new Set();
    cubes = kept.map(cube => {
      const [x, y, z] = cube;
      const position = [x, y + 1, z];
      if (check.floatingCells.has(cube)) highlighted.add(position);
      return position;
    });
    const feet = kept.filter(([, y]) => y === 0);
    // A connected strip under the footprint avoids filling the entire rectangular bed.
    feet.sort(([x1, , z1], [x2, , z2]) => x1 - x2 || (x1 % 2 ? z2 - z1 : z1 - z2));
    const platform = new Map();
    const add = (x, z) => platform.set(`${x},${z}`, [x, 0, z]);
    let [x, , z] = feet[0];
    for (const [nextX, , nextZ] of feet) {
      while (x !== nextX) add(x++, z);
      while (z !== nextZ) {
        add(x, z);
        z += Math.sign(nextZ - z);
      }
      add(x, z);
    }
    for (const cell of platform.values()) cubes.push(cell);
    edges = [edges[0], [0, ...edges[1].map(y => y + 1)], edges[2]];
  }
  return {
    model: { cubes, edges },
    highlighted,
    removed,
    bridges,
    hasBase: addBase,
    parts: check.parts - removedFromCheck - (addBase ? check.groundedParts - 1 : 0),
    floating: check.floatingParts - removedFromCheck,
  };
}
