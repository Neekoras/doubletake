import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { artworkURL } from '../site/artwork.mjs';

test('shared ultra-wide bars retain the transparent separator in the editor and PNG', async ({page,baseURL}) => {
  const mask = Array.from({length:42},(_,i) => (i>=19 && i<23 ? '.' : '#').repeat(64));
  const url = artworkURL(new URL('/?message2=H',baseURL),[{kind:'image',mask,aspect:768/9},null]);
  await page.goto(url.href);await page.locator('#edit').click();
  const button = name => page.getByRole('button',{name,exact:true});
  await button('Edit Front silhouette').click();
  const scan = async data => page.evaluate(async data => {
    const c = document.createElement('canvas');c.width = c.height = 768;
    const ctx = c.getContext('2d');
    if (data) {
      const img = new Image();img.src='data:image/png;base64,'+data;await img.decode();ctx.drawImage(img,0,0);
    } else ctx.drawImage(document.querySelector('canvas[data-tool]'),0,0);
    return Array.from(ctx.getImageData(384,0,1,768).data).filter((_,i)=>i%4===3).map(a=>a?'#':'.').join('');
  },data);
  const rows = await scan();
  expect(rows).toMatch(/^\.{380}#{3,4}\.#{3,4}\.{380}$/);
  const [file] = await Promise.all([page.waitForEvent('download'),button('Download ink PNG').click()]);
  expect(await scan((await readFile(await file.path())).toString('base64'))).toBe(rows);
  await button('Use front').click();
  expect(new URL(page.url()).hash).toBe(url.hash);
});
