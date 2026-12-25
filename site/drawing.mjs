export const gridStep = 32;
export const shapeTools = ['curve', 'rectangle', 'ellipse'];

export function snapPoint({ x, y }) {
  return { x: Math.round(x / gridStep) * gridStep, y: Math.round(y / gridStep) * gridStep };
}

export function snapAngle(start, x, y, grid) {
  const dx = x - start.x, dy = y - start.y, step = Math.PI / 4;
  const direction = Math.round(Math.atan2(dy, dx) / step);
  const angle = direction * step;
  const length = Math.hypot(dx, dy);
  if (!grid) return { x: start.x + length * Math.cos(angle), y: start.y + length * Math.sin(angle) };
  const stride = gridStep * (direction % 2 ? Math.SQRT2 : 1);
  const steps = Math.round(length / stride) * stride;
  return snapPoint({ x: start.x + steps * Math.cos(angle), y: start.y + steps * Math.sin(angle) });
}

export function shapePath(context, tool, start, end, control) {
  context.beginPath();
  if (tool === 'curve') {
    context.moveTo(start.x, start.y);
    context.quadraticCurveTo(control.x, control.y, end.x, end.y);
  } else if (tool === 'rectangle') {
    context.rect(start.x, start.y, end.x - start.x, end.y - start.y);
  } else {
    context.ellipse((start.x + end.x) / 2, (start.y + end.y) / 2,
      Math.abs(end.x - start.x) / 2, Math.abs(end.y - start.y) / 2, 0, 0, 2 * Math.PI);
  }
  context.stroke();
}
