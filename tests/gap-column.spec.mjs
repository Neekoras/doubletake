import { test, expect } from '@playwright/test';
import { artworkURL, readArtwork } from '../site/artwork.mjs';

test('gap suggestion follows off-center ink, accepts overrides and survives undo and reload', async ({ page, baseURL }) => {
  const mask = Array(42).fill('.#......');
  mask[18] = mask[19] = '........';
  const url = artworkURL(new URL('/', baseURL), [{ kind: 'draw', mask }, { kind: 'image', mask: Array(42).fill('###') }]);
  await page.goto(url.href); await page.locator('#edit').click();
  const button = name => page.getByRole('button', {name, exact:true});
  await button('Fix height gaps (2)').click();
  const column = page.getByRole('slider', {name:'Ink column'});
  await expect(column).toHaveAttribute('aria-valuenow','1');
  await column.press('End'); await expect(column).toHaveAttribute('aria-valuenow','7');
  await button('Add ink').click(); await button('Undo').click();
  await expect(column).toHaveAttribute('aria-valuenow','1');
  await button('Add ink').click(); await button('Add ink').click();
  expect(new URL(page.url()).hash).toBe(url.hash);
  await button('Apply fixes').click(); await expect(page.locator('#export')).toBeEnabled();
  await page.reload(); await page.locator('#edit').click();
  expect(readArtwork(new URL(page.url()).hash)[0].mask).toEqual(Array(42).fill('.#......'));
  await expect(page.locator('#print-parts')).toHaveText('1');
});
