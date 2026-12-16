export const front = [
  '##...##',
  '##...##',
  '##...##',
  '#######',
  '##...##',
  '##...##',
  '##...##',
];

export const side = [
  '#.....#',
  '#.....#',
  '#.....#',
  '#..#..#',
  '#.###.#',
  '###.###',
  '.##.##.',
];

// At each height, keep the cells inside both extruded silhouettes.
export function intersect(front, side) {
  const cubes = [];
  for (const [row, frontRow] of front.entries()) {
    const y = front.length - row - 1;
    for (let x = 0; x < frontRow.length; x++) {
      if (frontRow[x] !== '#') continue;
      for (let z = 0; z < side[row].length; z++) {
        if (side[row][z] === '#') cubes.push([x, y, z]);
      }
    }
  }
  return cubes;
}
