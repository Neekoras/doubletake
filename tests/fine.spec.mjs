import { test, expect } from '@playwright/test';
import { readArtwork } from '../site/artwork.mjs';

test('fine line beside a heavy stroke survives undo, share and reopening', async ({ page }, info) => {
  await page.goto('/');
  const button = name => page.getByRole('button', { name, exact: true });
  await page.locator('#edit').click();
  await button('Front artwork').click();
  await button('Line').click();
  const canvas = page.locator('canvas[data-tool]');
  const proof = page.locator('.ink-bottom .ink-proof path');
  async function line(x) {
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox();
    const move = y => page.mouse.move(box.x + x * box.width, box.y + y * box.height);
    await move(.05); await page.mouse.down(); await move(.95); await page.mouse.up();
  }
  await line(.15);
  const heavy = await proof.getAttribute('d');
  const size = page.getByRole('slider', { name: 'Brush size' });
  await size.press('Home');
  await expect(size).toHaveAttribute('aria-valuenow', '4');
  await line(.85);
  const both = await proof.getAttribute('d');
  await button('Undo').click(); await expect(proof).toHaveAttribute('d', heavy);
  await button('Redo').click(); await expect(proof).toHaveAttribute('d', both);
  await page.screenshot({ path: info.outputPath('fine.jpg'), quality: 85, scale: 'css' });
  await button('Use front').click();
  const hash = new URL(page.url()).hash;
  const [front] = readArtwork(hash);
  for (const row of front.mask.slice(2, -2)) expect(row).toMatch(/^#+\.+#$/);
  await page.reload(); await page.locator('#edit').click(); await button('Edit Front silhouette').click();
  await expect(proof).toHaveAttribute('d', both);
});
