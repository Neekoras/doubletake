import { test, expect } from '@playwright/test';

test('failed cutout releases decoder and worker before contrast editing', async ({page}) => {
  await page.goto('/');
  await page.locator('#edit').click();
  await page.getByRole('button',{name:'Front artwork'}).click();
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 180;
    const ctx = c.getContext('2d');
    ctx.fillStyle = 'white'; ctx.fillRect(0,0,180,180);
    ctx.fillStyle = 'black'; ctx.fillRect(40,40,100,100);
    window.events = [];
    const close = ImageBitmap.prototype.close;
    ImageBitmap.prototype.close = function () { window.events.push('close'); close.call(this); };
    window.Worker = class {
      postMessage() { window.events.push('send'); throw new Error('unavailable'); }
      terminate() { window.events.push('terminate'); }
    };
    return c.toDataURL().split(',')[1];
  });
  await page.locator('input[type=file]').setInputFiles({name:'square.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await expect(page.getByRole('dialog').getByRole('status')).toContainText('Cutout unavailable');
  expect(await page.evaluate(() => window.events)).toEqual(['close','send','terminate']);
  await page.getByRole('button',{name:'Use front'}).click();
  await expect(page.locator('#export')).toBeEnabled();
});
