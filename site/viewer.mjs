import { front, intersect, side } from './sculpture.mjs';

const svg = document.querySelector('#sculpture');
const slider = document.querySelector('#rotation');
const angleLabel = document.querySelector('#angle');
const buttons = [...document.querySelectorAll('[data-angle]')];
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const cubes = intersect(front, side);

// Each face is described by its outward normal and its four local corners.
const surfaces = [
  { normal: [-1, 0, 0], corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], color: '#c3b5ff' },
  { normal: [0, 0, 1], corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], color: '#ffc886' },
  { normal: [0, 1, 0], corners: [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]], color: '#fff1d9' },
];
const occupied = new Set(cubes.map(cube => cube.join(',')));
const faces = [];
for (const cube of cubes) {
  for (const { normal, corners, color } of surfaces) {
    const neighbor = cube.map((value, axis) => value + normal[axis]);
    if (occupied.has(neighbor.join(','))) continue;
    const polygon = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    polygon.setAttribute('fill', color);
    polygon.setAttribute('stroke', color);
    polygon.setAttribute('stroke-width', '0.5');
    faces.push({ normal, polygon, corners: corners.map(corner => corner.map((value, axis) => value + cube[axis] - 3.5)) });
  }
}

let angle = Number(slider.value);
let frame;

function render(degrees) {
  angle = degrees;
  const yaw = degrees * Math.PI / 180;
  const elevation = Math.sin(2 * yaw) * 0.42;
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  const rise = Math.sin(elevation);
  const level = Math.cos(elevation);
  const camera = [-sin * level, rise, cos * level];
  const scale = 27;
  const visible = [];

  for (const { normal, corners, polygon } of faces) {
    const facingCamera = normal.reduce((sum, value, axis) => sum + value * camera[axis], 0);
    if (facingCamera < 0.0001) continue;
    let depth = 0;
    const points = corners.map(([x, y, z]) => {
      const forward = -x * sin + z * cos;
      depth += forward * level + y * rise;
      const screenX = 160 + (x * cos + z * sin) * scale;
      const screenY = 160 - (y * level - forward * rise) * scale;
      return `${screenX.toFixed(2)},${screenY.toFixed(2)}`;
    });
    polygon.setAttribute('points', points.join(' '));
    visible.push({ depth, polygon });
  }

  visible.sort((a, b) => a.depth - b.depth);
  svg.replaceChildren(...visible.map(face => face.polygon));
  const rounded = Math.round(degrees);
  const letter = degrees === 0 ? 'H' : degrees === 90 ? 'W' : '';
  angleLabel.textContent = `${rounded}°`;
  slider.value = rounded;
  slider.setAttribute('aria-valuetext', letter ? `${rounded} degrees, letter ${letter}` : `${rounded} degrees`);
  svg.setAttribute('aria-label', letter ? `Sculpture showing the letter ${letter}` : 'H/W sculpture at an angle');
  for (const button of buttons) button.setAttribute('aria-pressed', Number(button.dataset.angle) === degrees);
}

function turnTo(target) {
  cancelAnimationFrame(frame);
  if (angle === target || reducedMotion.matches) {
    render(target);
    return;
  }
  const origin = angle;
  const start = performance.now();
  const duration = 180 + Math.abs(target - origin) * 3.4;
  function tick(now) {
    const t = Math.min(1, (now - start) / duration);
    const eased = t * t * (3 - 2 * t);
    render(origin + (target - origin) * eased);
    if (t < 1) frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);
}

slider.addEventListener('input', () => {
  cancelAnimationFrame(frame);
  render(Number(slider.value));
});
for (const button of buttons) button.addEventListener('click', () => turnTo(Number(button.dataset.angle)));
render(angle);
