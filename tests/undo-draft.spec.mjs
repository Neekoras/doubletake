import { test, expect } from '@playwright/test';
import { artworkURL } from '../site/artwork.mjs';

test('undo to the opening drawing clears only its provisional draft and keeps fitted fixes', async ({page,baseURL}) => {
  const mask = row => Array.from({length:42},(_,i)=>[0,row,41].includes(i) ? '..##.' : '.....');
  const pair = [{kind:'draw',mask:mask(12),aspect:.5},{kind:'image',mask:mask(24),aspect:1}];
  await page.goto(artworkURL(new URL('/?printScale=250',baseURL),pair).href);
  const button = name => page.getByRole('button',{name,exact:true});
  const saved = () => page.evaluate(()=>Boolean(sessionStorage.getItem('doubletake:sketch:1:Front')));
  await page.locator('#edit').click();
  await button('Fix height gaps (2)').click();
  await button('Add ink').click();await button('Add ink').click();await button('Apply fixes').click();
  await expect(page.locator('#export')).toBeEnabled();
  const fixed = page.url();
  await button('Edit Front silhouette').click();
  await page.locator('canvas[data-tool]').click();
  expect(await saved()).toBe(true);
  await button('Undo').click();expect(await saved()).toBe(false);
  await button('Redo').click();expect(await saved()).toBe(true);
  await button('Undo').click();await page.keyboard.press('Escape');
  await page.reload();await page.locator('#edit').click();
  await button('Edit Front silhouette').click();
  await expect(button('Resume sketch')).toHaveCount(0);
  await button('Use front').click();
  expect(page.url()).toBe(fixed);
  await expect(page.locator('#export')).toBeEnabled();
});
