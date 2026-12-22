import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('near-solid ink PNG keeps a small erasure on reimport without automatic cutout', async ({ page }) => {
  await page.goto('/'); await page.locator('#edit').click();
  const button = name => page.getByRole('button', { name, exact: true });
  await button('Front artwork').click();
  const canvas = page.locator('canvas[data-tool]');
  await button('Fill').click(); await canvas.click();
  await button('Eraser').click();
  for (let i = 0; i < 3; i++) await canvas.click();
  const clear = await canvas.evaluate(c => {
    const data = c.getContext('2d').getImageData(0, 0, 768, 768).data;
    window.alpha = data;
    return data.filter((a, i) => i % 4 === 3 && a < 32).length;
  });
  expect(clear).toBeGreaterThan(0); expect(clear).toBeLessThan(2950);
  const [file] = await Promise.all([page.waitForEvent('download'), button('Download ink PNG').click()]);
  const buffer = await readFile(await file.path());
  await page.keyboard.press('Escape'); await button('Side artwork').click();
  await page.evaluate(() => {
    window.workers = 0;
    window.Worker = new Proxy(window.Worker, { construct(target, args) {
      window.workers++; return Reflect.construct(target, args);
    } });
  });
  await page.locator('input[type=file]').setInputFiles({name:'renamed.png', mimeType:'image/png', buffer});
  await expect(page.getByText('Transparent background', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.workers)).toBe(0);
  expect(await canvas.evaluate(c => {
    const data = c.getContext('2d').getImageData(0, 0, 768, 768).data;
    for (let i = 3; i < data.length; i += 4) if (data[i] !== (window.alpha[i] >= 128 ? 255 : 0)) return false;
    return !sessionStorage.getItem('doubletake:sketch:1:Side');
  })).toBe(true);
});
