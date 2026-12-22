import { test, expect } from '@playwright/test';

test('middle drag pans zoomed paper without drawing or switching away from Line', async ({ page }) => {
  await page.goto('/');
  await page.locator('#edit').click();
  const button = name => page.getByRole('button', { name, exact: true });
  await button('Front artwork').click();
  await button('Line').click();
  const ink = page.locator('canvas[data-tool]');
  await ink.scrollIntoViewIfNeeded();
  const paper = await ink.boundingBox();
  expect(await ink.evaluate(c => c.dispatchEvent(new PointerEvent('pointerdown', {
    pointerType: 'mouse', button: 1, buttons: 4, cancelable: true,
  })))).toBe(true);
  await button('Zoom in').click();
  await ink.evaluate(c => c.parentElement.scrollIntoView({block:'nearest'}));
  const before = await ink.boundingBox();
  const cx = before.x + before.width / 2, cy = before.y + before.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(cx + 42, cy - 30);
  await page.mouse.up({ button: 'middle' });
  const after = await ink.boundingBox();
  expect(after.x - before.x).toBeCloseTo(42, 0);
  expect(after.y - before.y).toBeCloseTo(-30, 0);
  await expect(ink).toHaveAttribute('data-tool', 'line');
  await expect(button('Undo')).toBeDisabled();
  await expect(button('Use front')).toBeDisabled();
  await page.mouse.move(cx, cy); await page.mouse.down();
  await page.mouse.move(cx + 35, cy); await page.mouse.up();
  await expect(button('Use front')).toBeEnabled();
  await button('Undo').click(); await expect(button('Undo')).toBeDisabled();
  await button('Fit canvas').click();
  expect((await ink.boundingBox()).width).toBeCloseTo(paper.width, 2);
});

test('middle release during a chord stops panning and a new pen or touch takes over', async ({ page }) => {
  await page.goto('/'); await page.locator('#edit').click();
  const button = name => page.getByRole('button', { name, exact: true });
  await button('Front artwork').click(); await button('Zoom in').click();
  const ink = page.locator('canvas[data-tool]');
  for (const input of ['chord', 'pen', 'touch']) {
    const result = await ink.evaluate((canvas, input) => {
      const box = canvas.parentElement.getBoundingClientRect();
      const send = (type, id, pointerType, button, buttons, dx) => canvas.dispatchEvent(new PointerEvent(type, {
        pointerId: id, pointerType, button, buttons, pressure: .75, cancelable: true,
        clientX: box.x + box.width / 2 + dx, clientY: box.y + box.height / 2,
      }));
      canvas.setPointerCapture = () => {};
      try {
        send('pointerdown', 11, 'mouse', 1, 4, 0);
        const view = canvas.style.transform;
        if (input === 'chord') {
          send('pointermove', 11, 'mouse', 0, 5, 0);
          send('pointermove', 11, 'mouse', 1, 1, 0);
        } else {
          send('pointerdown', 12, input, 0, 1, 0);
          send('pointermove', 12, input, -1, 1, 40);
        }
        send('pointermove', 11, 'mouse', -1, input === 'chord' ? 1 : 4, -50);
        send('pointerup', 11, 'mouse', input === 'chord' ? 0 : 1, 0, -50);
        if (input !== 'chord') send('pointerup', 12, input, 0, 0, 40);
        return canvas.style.transform === view;
      } finally { delete canvas.setPointerCapture; }
    }, input);
    expect(result).toBe(true);
    if (input !== 'chord') await button('Undo').click();
    await expect(button('Undo')).toBeDisabled();
    await expect(button('Use front')).toBeDisabled();
  }
});
