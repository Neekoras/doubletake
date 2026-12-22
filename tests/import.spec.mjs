import { test, expect } from '@playwright/test';

test('paste and drop accept local bytes only inside the artwork editor', async ({page}) => {
  const requests = [];
  await page.route('https://example.invalid/**', route => { requests.push(route.request().url()); return route.abort(); });
  await page.goto('/');
  const action = name => page.getByRole('button',{name,exact:true});
  await page.locator('#edit').click();
  await action('Front artwork').click();
  const canvas = page.locator('.ink-paper canvas').first();
  const send = (type,shape) => page.evaluate(async ([type,shape]) => {
    const data = new DataTransfer();
    data.setData('text/uri-list','https://example.invalid/private.jpg');
    if (shape) {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      c.getContext('2d').fillRect(shape==='left'?0:32,0,32,64);
      const blob = await new Promise(resolve => c.toBlob(resolve));
      data.items.add(new File([blob],'shape.png',{type:'image/png'}));
    }
    const event = new Event(type,{bubbles:true,cancelable:true});
    Object.defineProperty(event,type==='paste'?'clipboardData':'dataTransfer',{value:data});
    const target = type==='paste' ? document.activeElement : document.querySelector('.ink-paper') ?? document.body;
    return !target.dispatchEvent(event);
  },[type,shape]);
  const pixels = () => canvas.evaluate(c => [192,576].map(x => c.getContext('2d').getImageData(x,384,1,1).data[3]));
  await action('Choose image').focus();
  expect(await send('paste')).toBe(false);
  expect(await send('drop')).toBe(true);
  expect(await send('paste','left')).toBe(true);
  await expect.poll(pixels).toEqual([255,0]);
  expect(await send('dragover','right')).toBe(true);
  expect(await send('drop','right')).toBe(true);
  await expect.poll(pixels).toEqual([0,255]);
  await action('Undo').click();await expect.poll(pixels).toEqual([255,0]);
  await action('Redo').click();await expect.poll(pixels).toEqual([0,255]);
  // A slow picker decode must not replace a newer paste when it completes.
  await page.evaluate(() => {
    const decode = window.createImageBitmap.bind(window);
    window.createImageBitmap = async file => {
      if (file.name !== 'slow.png') return decode(file);
      await new Promise(resolve => { window.finishDecode = resolve; });
      const c = document.createElement('canvas');
      c.getContext('2d').fillRect(150,0,150,150);
      const bitmap = await decode(c);
      window.delayedBitmap = bitmap;
      return bitmap;
    };
  });
  await page.locator('input[type=file]').setInputFiles({name:'slow.png',mimeType:'image/png',buffer:Buffer.from('slow')});
  await expect(page.getByText(/Finding the subject/)).toBeVisible();
  await canvas.click();
  expect(await send('paste','left')).toBe(true);
  await expect.poll(pixels).toEqual([255,0]);
  await page.evaluate(() => window.finishDecode());
  await page.waitForFunction(() => window.delayedBitmap?.width === 0);
  expect(await pixels()).toEqual([255,0]);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await send('drop','left')).toBe(false);
  expect(requests).toEqual([]);
});
