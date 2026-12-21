const inset = 10;

function pixelEdges(edges, origin, scale) {
  // Keep device-pixel edges crisp when the canvas can resolve each interval.
  // At smaller scales, retain fractional coverage so thin strokes can still show.
  const snap = edges.every((edge, index) => index === 0 ||
    (edge - edges[index - 1]) * Math.abs(scale) >= 1);
  return edges.map(edge => {
    const pixel = origin + (edge - edges[0]) * scale;
    return snap ? Math.round(pixel) : pixel;
  });
}

export function drawProjections(model, [frontCanvas, sideCanvas]) {
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const margin = Math.round(inset * ratio);
  const views = [
    { canvas: frontCanvas, axis: 0, color: '--front' },
    { canvas: sideCanvas, axis: 2, color: '--side' },
  ].flatMap(view => {
    const { width, height } = view.canvas.getBoundingClientRect();
    if (!width || !height) return [];
    return [{ ...view, width: Math.max(1, Math.round(width * ratio)), height: Math.max(1, Math.round(height * ratio)) }];
  });
  if (!views.length) return;

  const capHeight = Math.max(1, Math.min(...views.map(view => view.height)) - 2 * margin);
  const vertical = model.edges[1];
  const physicalHeight = vertical.at(-1) - vertical[0];

  for (const { canvas, axis, color, width, height } of views) {
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) continue;
    context.clearRect(0, 0, width, height);
    if (!model.indices && !model.cubes.length) continue;

    const horizontal = model.edges[axis];
    const physicalWidth = horizontal.at(-1) - horizontal[0];
    const scale = Math.min(Math.max(1, width - 2 * margin) / physicalWidth, capHeight / physicalHeight);
    if (model.projections) {
      context.save();
      context.translate((width-physicalWidth*scale)/2,(height+physicalHeight*scale)/2);
      context.scale(scale,-scale);
      context.fillStyle = getComputedStyle(canvas).getPropertyValue(color).trim();
      context.beginPath();
      for (const loop of model.projections[axis/2]) {
        context.moveTo(...loop[0]);
        for (const p of loop) context.lineTo(...p);
        context.closePath();
      }
      context.fill('evenodd');
      context.restore();
      continue;
    }
    const x = pixelEdges(horizontal, (width - physicalWidth * scale) / 2, scale);
    const y = pixelEdges(vertical, (height + physicalHeight * scale) / 2, -scale);

    const columns = horizontal.length - 1;
    const occupied = new Uint8Array(columns * (vertical.length - 1));
    for (const cube of model.cubes) occupied[cube[1] * columns + cube[axis]] = 1;

    context.fillStyle = getComputedStyle(canvas).getPropertyValue(color).trim();
    context.beginPath();
    for (let index = 0; index < occupied.length; index++) {
      if (!occupied[index]) continue;
      const column = index % columns;
      const row = Math.floor(index / columns);
      context.rect(x[column], y[row + 1], x[column + 1] - x[column], y[row] - y[row + 1]);
    }
    context.fill();
  }
}
