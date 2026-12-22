import { test, expect } from '@playwright/test';

test('cancel import releases a pending cutout and preserves edits through late decode and retry',async ({page},info)=>{
  if (info.project.name==='mobile') await page.setViewportSize({width:320,height:568});
  await page.goto('/');
  const action = name => page.getByRole('button',{name,exact:true});
  await page.locator('#edit').click();await action('Front artwork').click();
  await page.evaluate(()=>{
    const decode = window.createImageBitmap.bind(window);
    window.createImageBitmap = async file => {
      const c=document.createElement('canvas');c.width=c.height=100;
      const ctx=c.getContext('2d');
      if(file.name==='slow.png') await new Promise(resolve=>{window.finishDecode=resolve;});
      if(file.name==='opaque.png') ctx.fillRect(0,0,100,100);
      else ctx.fillRect(file.name==='first.png'?0:60,0,40,100);
      const image = await decode(c);
      if(file.name==='slow.png') window.delayed=image;
      return image;
    };
    window.Worker = class {
      postMessage(){window.active=this;}
      terminate(){this.stopped=true;}
    };
  });
  const upload = name => page.locator('input[type=file]').setInputFiles({name,mimeType:'image/png',buffer:Buffer.from('fixture')});
  const canvas = page.locator('canvas[data-tool]');
  const pixels = () => canvas.evaluate(c=>[.2,.5,.8].map(x=>c.getContext('2d').getImageData(x*c.width,384,1,1).data[3]));
  const cancel = action('Cancel import');
  await upload('slow.png');await action('Choose image').focus();
  await page.keyboard.press('Tab');await expect(cancel).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(action('Choose image')).toBeFocused();
  await upload('first.png');await expect.poll(pixels).toEqual([255,0,0]);
  await canvas.click();await expect.poll(pixels).toEqual([255,255,0]);
  await action('Show original photo').click();
  await upload('opaque.png');await page.waitForFunction(()=>!!window.active);
  await expect(action('Use front')).toBeDisabled();
  await expect(action('Download ink PNG')).toBeDisabled();
  expect(await page.getByRole('dialog').evaluate(d=>d.scrollWidth-d.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({path:info.outputPath('cancel.jpg'),quality:80,scale:'css'});
  await cancel.click();await expect(action('Replace')).toBeFocused();
  expect(await page.evaluate(()=>window.active.stopped)).toBe(true);
  await page.evaluate(()=>{window.finishDecode();window.active.onmessage({data:new Uint8ClampedArray(320*320)});});
  await page.waitForFunction(()=>window.delayed?.width===0);
  await expect(action('Show original photo')).toHaveAttribute('aria-pressed','true');
  await expect(action('Use front')).toBeEnabled();await expect(action('Download ink PNG')).toBeEnabled();
  expect(await pixels()).toEqual([255,255,0]);
  await action('Undo').click();expect(await pixels()).toEqual([255,0,0]);
  await action('Redo').click();expect(await pixels()).toEqual([255,255,0]);
  await page.evaluate(()=>{window.active=null;});
  await upload('opaque.png');await page.waitForFunction(()=>!!window.active);
  await cancel.focus();
  await page.evaluate(()=>window.active.onmessage({data:new Uint8ClampedArray(320*320).fill(255)}));
  await expect(action('Replace')).toBeFocused();await expect(cancel).toHaveCount(0);
  await upload('other.png');await expect.poll(pixels).toEqual([0,0,255]);
});
