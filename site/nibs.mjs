const angle = -35 * Math.PI / 180;
const c = Math.cos(angle), s = Math.sin(angle);
export const tips = {
  round: null,
  chisel: [[-.5,-.275],[.5,-.275],[.5,.275],[-.5,.275]].map(([x,y]) => [x*c-y*s, x*s+y*c]),
  diamond: [[0,-.5],[.41,0],[0,.5],[-.41,0]],
};

function footprint(tip, {x,y,width}) {
  return tip.map(([dx,dy]) => [x + dx*width, y + dy*width]);
}

function turn([ax,ay], [bx,by], [cx,cy]) {
  return (bx-ax)*(cy-ay) - (by-ay)*(cx-ax);
}

function chain(points) {
  const side = [];
  for (const point of points) {
    while (side.length > 1 && turn(side.at(-2),side.at(-1),point) <= 0) side.pop();
    side.push(point);
  }
  side.pop();
  return side;
}

// The hull joins both pressure-scaled polygon imprints without gaps, even
// when a fast stroke only reports its two endpoints. Mirror the entire hull.
export function nibSweep(tip, last, next) {
  const points = footprint(tip, next);
  if (!last) return points;
  points.push(...footprint(tip, last));
  points.sort(([x,y],[u,v]) => x-u || y-v);
  return chain(points).concat(chain(points.reverse()));
}
