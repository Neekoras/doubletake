import { expect, test } from '@playwright/test';

async function enter(page) {
  await page.goto('/');
  await page.locator('#edit').click();
  const button = name => page.getByRole('button', { name, exact: true });
  await button('Front artwork').click();
  const dialog = page.getByRole('dialog');
  const canvas = dialog.locator('canvas[data-tool]');
  const touch = await page.evaluate(() => navigator.maxTouchPoints > 0);
  const advanced = dialog.getByText('Advanced', { exact: true });
  const showAdvanced = async () => {
    if (!await button('Rectangle').isVisible()) await advanced.click();
  };
  async function positions() {
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox();
    return (x, y) => [box.x + x * box.width / 768, box.y + y * box.height / 768];
  }
  async function drag([x1, y1], [x2, y2]) {
    const at = await positions();
    await page.mouse.move(...at(x1, y1));
    await page.mouse.down();
    await page.mouse.move(...at(x2, y2), { steps: 5 });
    await page.mouse.up();
  }
  const tap = async (x, y) => {
    const point = (await positions())(x, y);
    if (touch) await page.touchscreen.tap(...point);
    else await page.mouse.click(...point);
  };
  const alpha = (...points) => canvas.evaluate((c, points) => points.map(([x, y]) =>
    c.getContext('2d').getImageData(x, y, 1, 1).data[3]), points);
  return { advanced, showAdvanced, dialog, canvas, button, drag, tap, alpha };
}

test('advanced outlines snap and mirror in paper coordinates without leaking into the default toolbar', async ({ page }, info) => {
  const { advanced, showAdvanced, dialog, button, drag, alpha } = await enter(page);
  await expect(button('Rectangle')).toBeHidden();
  await expect(dialog.locator('.ink-grid')).toHaveCount(0);
  await showAdvanced();
  await expect.poll(() => dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);

  const size = dialog.getByRole('slider', { name: 'Brush size' });
  await size.press('Home');
  await button('Snap to grid').click();
  await button('Mirror strokes').click();
  await button('Rectangle').click();
  await drag([105, 167], [248, 343]);
  expect(await alpha([96, 240], [672, 240], [105, 240], [160, 160], [160, 240])).toEqual([255, 255, 0, 255, 0]);
  await button('Undo').click();

  await button('Ellipse').click();
  await drag([248, 343], [105, 167]);
  expect(await alpha([176, 160], [592, 160], [97, 161], [176, 256])).toEqual([255, 255, 0, 0]);
  await dialog.screenshot({ path: info.outputPath('advanced-outlines.png') });

  await button('Zoom in').click();
  await button('Rectangle').click();
  await drag([230, 270], [392, 420]);
  expect(await alpha([224, 384], [544, 384], [230, 384])).toEqual([255, 255, 0]);
  await advanced.click();
  await expect(button('Brush')).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog.locator('.ink-grid')).toHaveCount(0);
});

test('a quadratic bend commits once and Escape cancels a provisional curve', async ({ page }) => {
  const { showAdvanced, dialog, button, drag, tap, alpha } = await enter(page);
  await showAdvanced();
  await button('Curve').click();
  await drag([160, 480], [608, 480]);
  await expect(button('Use front')).toBeDisabled();
  await expect(button('Cancel curve')).toBeEnabled();
  expect(await alpha([384, 480])).toEqual([255]);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await expect(button('Cancel curve')).toBeDisabled();
  expect(await alpha([384, 480])).toEqual([0]);

  await drag([160, 480], [608, 480]);
  await tap(384, 160);
  expect(await alpha([384, 320], [384, 480], [384, 160])).toEqual([255, 0, 0]);
  await expect(button('Use front')).toBeEnabled();
  await button('Undo').click();
  await expect(button('Undo')).toBeDisabled();
  expect(await alpha([384, 320])).toEqual([0]);
  await button('Redo').click();
  expect(await alpha([384, 320])).toEqual([255]);
});

test('overlap edits are reversible and layers survive local projects while links flatten', async ({ page }) => {
  test.setTimeout(90_000);
  const { showAdvanced, button, drag, tap, alpha } = await enter(page);
  const overlap = [384, 384], lower = [384, 224], upper = [544, 384];
  const values = () => alpha(overlap, lower, upper);
  await showAdvanced();
  await button('Line').click();
  await drag([384, 128], [384, 640]);
  await button('Layer 2').click();
  await tap(...overlap); // Entirely covered by the ink on Layer 1.
  await expect(button('Undo')).toBeEnabled();
  await button('Undo').click();
  expect(await values()).toEqual([255, 255, 0]);
  await expect(button('Undo')).toBeEnabled(); // The overlap was its own edit despite leaving the proof unchanged.
  await expect(button('Redo')).toBeEnabled();
  await button('Redo').click();
  await drag([384, 384], [640, 384]);
  expect(await values()).toEqual([255, 255, 255]);
  await button('Use front').click();

  await button('Edit Front silhouette').click();
  await showAdvanced();
  await button('Layer 2').click();
  await button('Eraser').click();
  await drag([360, 384], [660, 384]);
  expect(await values()).toEqual([255, 255, 0]);
  await button('Undo').click();
  expect(await values()).toEqual([255, 255, 255]);
  await page.getByText('Transform artwork', { exact: true }).click();
  await button('Flip across').click();
  expect(await alpha([224, 384], upper)).toEqual([255, 0]);
  await button('Undo').click();
  await button('Crop').click();
  await drag([320, 288], [480, 480]);
  expect(await values()).toEqual([255, 0, 0]);
  await button('Undo').click();
  expect(await values()).toEqual([255, 255, 255]);
  await button('Use front').click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved on this device' })).toBeVisible();

  await page.reload();
  await page.locator('#edit').click();
  await button('Edit Front silhouette').click();
  await showAdvanced();
  await button('Layer 2').click();
  await button('Eraser').click();
  await tap(...overlap);
  await expect(button('Undo')).toBeDisabled(); // A link restores all ink on Layer 1.
  await button('Close').click();

  await page.getByText('My projects', { exact: true }).click();
  await page.locator('.project-row').click();
  await button('Edit Front silhouette').click();
  await showAdvanced();
  await button('Layer 2').click();
  await button('Eraser').click();
  await drag([360, 384], [660, 384]);
  expect(await values()).toEqual([255, 255, 0]);
});
