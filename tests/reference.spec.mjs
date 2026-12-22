import { test, expect } from '@playwright/test';

test('original photo follows zoom and replacement history without entering the ink or link', async ({page}, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({width:320,height:568});
  await page.goto('/');
  const action = name => page.getByRole('button',{name,exact:true});
  const upload = async portrait => {
    const png = await page.evaluate(vertical => {
      const c=document.createElement('canvas');
      c.width=vertical?513:768; c.height=vertical?768:513;
      const ctx=c.getContext('2d');
      ctx.fillStyle=vertical?'red':'blue';
      ctx.fillRect(0,0,c.width/2,c.height);
      return c.toDataURL().split(',')[1];
    },portrait);
    await page.locator('input[type=file]').setInputFiles({name:'trace.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  };
  await page.locator('#edit').click();
  await action('Front artwork').click();
  await upload(false);
  await action('Use front').click();
  const href=page.url();
  await action('Edit Front silhouette').click();
  const toggle=action('Show original photo');
  const layer=page.locator('.ink-original');
  const ink=page.locator('.ink-paper canvas[data-tool]');
  await expect(layer).toHaveCount(0);
  await toggle.click();
  const check = async vertical => {
    await expect.poll(()=>layer.evaluate(c=>{
      const ctx=c.getContext('2d');
      return [[0,126],[0,127],[126,0],[127,0]].map(([x,y])=>Array.from(ctx.getImageData(x,y,1,1).data).join(','));
    })).toEqual(vertical ? ['0,0,0,0','0,0,0,0','0,0,0,0','255,0,0,255'] : ['0,0,0,0','0,0,255,255','0,0,0,0','0,0,0,0']);
  };
  await check(false);
  await expect(action('Undo')).toBeDisabled();
  await action('Zoom in').click();
  await action('Pan').click();
  const box=await page.locator('.ink-paper').boundingBox();
  await page.mouse.move(box.x+box.width*.5,box.y+box.height*.5);
  await page.mouse.down();await page.mouse.move(box.x+box.width*.7,box.y+box.height*.7);await page.mouse.up();
  const geometry = node => node.evaluate(c => {
    const style = getComputedStyle(c);
    return [style.transform,style.transformOrigin,style.width,style.height,c.offsetLeft,c.offsetTop];
  });
  expect(await geometry(layer)).toEqual(await geometry(ink));
  const originalBox=await layer.boundingBox(), inkBox=await ink.boundingBox();
  // Browser protocol coordinates can differ by fractions of a milli-pixel.
  for(const key of ['x','y','width','height']) expect(Math.abs(originalBox[key]-inkBox[key])).toBeLessThan(.001);
  expect((await layer.boundingBox()).width).toBeGreaterThan(box.width*1.9);
  await upload(true);await check(true);
  await action('Undo').click();await check(false);
  await action('Redo').click();await check(true);
  await action('Undo').click();await check(false);
  expect(await page.getByRole('dialog').evaluate(d=>d.scrollWidth-d.clientWidth)).toBeLessThanOrEqual(1);
  await action('Use front').click();
  expect(page.url()).toBe(href);
  expect(await page.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith('doubletake:sketch:')))).toEqual([]);
  await page.reload();await page.locator('#edit').click();await action('Edit Front silhouette').click();
  await expect(toggle).toHaveCount(0);
});
