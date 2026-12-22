import {test, expect} from '@playwright/test';

test('Shift-fill removes one island through photo retuning and undo, without crossing corners', async ({page},info) => {
  await page.goto('/');await page.locator('#edit').click();
  const button = name => page.getByRole('button',{name,exact:true});
  await button('Front artwork').click();
  const data = await page.evaluate(() => {
    const c = document.createElement('canvas');c.width = c.height = 768;
    const ctx = c.getContext('2d');
    ctx.fillRect(96,96,288,288);ctx.fillRect(384,384,288,288);
    return c.toDataURL().split(',')[1];
  });
  await page.locator('input[type=file]').setInputFiles({name:'corners.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')});
  await expect(page.getByText('Transparent background',{exact:true})).toBeVisible();
  await button('Fill').click();
  const canvas = page.locator('canvas[data-tool]');
  const check = () => canvas.evaluate(c => [110,250,383,384,520,669].map(i => c.getContext('2d').getImageData(i,i,1,1).data[3]));
  const both = [255,255,255,255,255,255], single = [0,0,0,255,255,255];
  const target = async (fraction,shift) => {
    await canvas.scrollIntoViewIfNeeded();const box=await canvas.boundingBox();
    await canvas.click({position:{x:box.width*fraction,y:box.height*fraction},modifiers:shift?['Shift']:[]});
  };
  await target(.3,true);expect(await check()).toEqual(single);
  await target(.3,true);await target(.7,false);
  await button('Undo').click();expect(await check()).toEqual(both);
  await button('Redo').click();expect(await check()).toEqual(single);
  await button('Contrast').click();expect(await check()).toEqual(single);
  await page.screenshot({path:info.outputPath('island.jpg'),quality:85,scale:'css'});
  await button('Cutout').click();expect(await check()).toEqual(single);
});

test('Shift-fill latches on press, cancels drags and can undo clearing a full drawing', async ({page}) => {
  await page.goto('/');await page.locator('#edit').click();
  const button = name => page.getByRole('button',{name,exact:true});
  await button('Side artwork').click();await button('Fill').click();
  const canvas=page.locator('canvas[data-tool]');await canvas.click();
  await canvas.scrollIntoViewIfNeeded();const b=await canvas.boundingBox();
  const x=b.x+b.width/2,y=b.y+b.height/2;
  for(const drag of [true,false]){
    await page.mouse.move(x,y);await page.keyboard.down('Shift');await page.mouse.down();
    await page.keyboard.up('Shift');
    if(drag){await page.mouse.move(x+32,y);await page.mouse.move(x,y);}
    await page.mouse.up();
    if(drag)await expect(button('Use side')).toBeEnabled();
  }
  await expect(button('Use side')).toBeDisabled();
  await button('Undo').click();await expect(button('Use side')).toBeEnabled();
  await button('Undo').click();await expect(button('Undo')).toBeDisabled();
});
