function connectedParts({ cubes, edges }) {
  // The unused border between rows and layers keeps neighbor keys from wrapping.
  const row = edges[0].length;
  const layer = row * edges[1].length;
  const steps = [-1, 1, -row, row, -layer, layer];
  const keyFor = ([x, y, z]) => x + y * row + z * layer;
  const remaining = new Map(cubes.map(cube => [keyFor(cube), cube]));
  const parts = [];
  for (const [key, start] of remaining) {
    remaining.delete(key);
    const cells = [start];
    let grounded = false;
    for (const cube of cells) {
      grounded ||= cube[1] === 0;
      const key = keyFor(cube);
      for (const step of steps) {
        const neighbor = remaining.get(key + step);
        if (neighbor) {
          remaining.delete(key + step);
          cells.push(neighbor);
        }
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
