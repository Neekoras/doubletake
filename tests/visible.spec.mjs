import { test, expect } from '@playwright/test';
import { artworkURL, readArtwork } from '../site/artwork.mjs';

test('links omit hidden words, while switching back restores the local draft', async ({page,baseURL}) => {
  await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async link=>{window.copied=link}}}));
  const legacy = artworkURL(new URL('/?keep=ok&message2=SIDE&printScale=150',baseURL),[
    {kind:'image',mask:Array(42).fill('##')},null,
  ]);
  legacy.searchParams.append('message1','FIRST DRAFT');
  legacy.searchParams.append('message1','SECOND DRAFT');
  const button = name=>page.getByRole('button',{name,exact:true});
  async function copy() {
    await page.locator('#share').click();
    return new URL(await page.evaluate(()=>window.copied));
  }
  await page.goto(legacy.href);await page.locator('#edit').click();
  const link = await copy();
  expect(link.searchParams.getAll('message1')).toEqual([]);
  expect(link.searchParams.get('message2')).toBe('SIDE');
  expect(link.searchParams.get('keep')).toBe('ok');
  expect(link.searchParams.get('printScale')).toBe('150');
  expect(link.hash).toBe(legacy.hash);
  await button('Side artwork').click();await button('Fill').click();
  await page.locator('canvas[data-tool]').click();await button('Use side').click();
  const both = await copy();
  expect(both.href).toBe(page.url());
  expect(both.searchParams.has('message1')).toBe(false);
  expect(both.searchParams.has('message2')).toBe(false);
  expect(readArtwork(both.hash).map(a=>a.kind)).toEqual(['image','draw']);
  await button('Front text').click();await expect(page.locator('#message1')).toHaveValue('FIRST DRAFT');
  await button('Side text').click();await expect(page.locator('#message2')).toHaveValue('SIDE');
  const text=await copy();
  expect(text.searchParams.get('message1')).toBe('FIRST DRAFT');
  expect(text.searchParams.get('message2')).toBe('SIDE');
  await page.goto('about:blank');await page.goto(both.href);await page.locator('#edit').click();
  await expect(page.locator('#export')).toBeEnabled();
  await button('Front text').click();await expect(page.locator('#message1')).toHaveValue('H');
});
