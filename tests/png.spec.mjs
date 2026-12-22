import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('ink PNG keeps every committed alpha byte and excludes the original photo and pending edits', async ({page},info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({width:320,height:568});
  await page.goto('/');
  const action = name => page.getByRole('button',{name,exact:true});
  const ink = page.locator('canvas[data-tool]');
  const save = action('Download ink PNG');
  const snapshot = () => ink.evaluate(c => {
    window.committed = c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    return window.committed.some((v,i) => i%4 === 3 && v>0 && v<255);
  });
  async function download(side, provisional = false) {
    const [file] = await Promise.all([page.waitForEvent('download'),provisional ? save.evaluate(b => b.click()) : save.click()]);
    expect(file.suggestedFilename()).toBe(`doubletake-${side}-ink.png`);
    const bytes = await readFile(await file.path());
    const matches = await page.evaluate(async data => {
      const img = new Image(); img.src = 'data:image/png;base64,'+data;
      await img.decode();
      if (img.width !== 768 || img.height !== 768) return false;
      const copy = document.createElement('canvas');copy.width = copy.height = 768;
      const ctx = copy.getContext('2d');ctx.drawImage(img,0,0);
      const pixels = ctx.getImageData(0,0,768,768).data;
      for (let i=3;i<pixels.length;i+=4) if (pixels[i] !== window.committed[i]) return false;
      return true;
    },bytes.toString('base64'));
    expect(matches).toBe(true);
    return bytes;
  }
  await page.locator('#edit').click();await action('Front artwork').click();
  await expect(save).toBeDisabled();
  await ink.scrollIntoViewIfNeeded();
  const box = await ink.boundingBox();
  const move = (x,y) => page.mouse.move(box.x+x*box.width,box.y+y*box.height);
  await move(.25,.25);await page.mouse.down();await move(.75,.75);await page.mouse.up();
  expect(await snapshot()).toBe(true);
  await move(.75,.25);await page.mouse.down();
  expect(await ink.evaluate(c => c.getContext('2d').getImageData(576,192,1,1).data[3])).toBe(255);
  const png = await download('front',true);
  await page.mouse.up();await action('Undo').click();await download('front');
  await action('Undo').click();await expect(save).toBeDisabled();
  await action('Redo').click();await download('front');
  await page.keyboard.press('Escape');await action('Side artwork').click();
  await page.locator('input[type=file]').setInputFiles({name:'art.png',mimeType:'image/png',buffer:png});
  await expect(page.getByText('Transparent background',{exact:true})).toBeVisible();
  await action('Show original photo').click();await action('Zoom in').click();
  await action('Eraser').click();await ink.click();
  await snapshot();await download('side');
  const dialog = page.getByRole('dialog');
  expect(await dialog.evaluate(d => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({path:info.outputPath('png.png'),scale:'css'});
});
