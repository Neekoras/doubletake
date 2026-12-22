import { test, expect } from '@playwright/test';

test('Remove ink works by touch, stays separate from Mirror and resets on tool changes', async ({ page }, info) => {
  const mobile = info.project.name === 'mobile';
  if (mobile) await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/');
  const button = name => page.getByRole('button', { name, exact: true });
  const touch = locator => mobile ? locator.tap() : locator.click();
  await touch(page.locator('#edit'));
  await touch(button('Front artwork'));
  await touch(button('Mirror strokes'));
  const canvas = page.locator('canvas[data-tool]');
  async function dot() {
    await canvas.scrollIntoViewIfNeeded();
    const b = await canvas.boundingBox();
    const position = { x:b.width / 4, y:b.height / 2 };
    if (mobile) await canvas.tap({ position });
    else await canvas.click({ position });
  }
  const pixels = () => canvas.evaluate(c => [192,576].map(x => c.getContext('2d').getImageData(x,384,1,1).data[3]));
  await dot(); expect(await pixels()).toEqual([255,255]);
  await touch(button('Fill'));
  const remove = button('Remove ink');
  await expect(remove).toHaveAttribute('aria-pressed','false');
  await touch(remove); await expect(remove).toHaveAttribute('aria-pressed','true');
  await dot(); expect(await pixels()).toEqual([0,255]);
  await page.screenshot({path:info.outputPath('tap.jpg'),scale:'css',quality:90});
  expect(await page.locator('.ink-dialog').evaluate(d=>d.scrollWidth-d.clientWidth)).toBeLessThanOrEqual(1);
  await touch(button('Undo')); expect(await pixels()).toEqual([255,255]);
  await touch(button('Brush')); await expect(button('Mirror strokes')).toHaveAttribute('aria-pressed','true');
  await touch(button('Fill')); await expect(remove).toHaveAttribute('aria-pressed','false');
  await touch(remove); await page.keyboard.press('f');
  await expect(remove).toHaveAttribute('aria-pressed','false');
  await dot(); expect(await pixels()).toEqual([255,255]);
});
