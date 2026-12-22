import { test, expect } from '@playwright/test';

test('closing the tip picker restores drawing shortcuts', async ({page}) => {
  await page.goto('/');
  await page.locator('#edit').click();
  await page.getByRole('button',{name:'Front artwork'}).click();
  await page.getByRole('combobox',{name:/Brush tip/}).click();
  await page.getByRole('option',{name:'Chisel'}).click();
  const canvas = page.locator('.ink-paper canvas');
  await canvas.click();
  await page.keyboard.press('e');
  await expect(canvas).toHaveAttribute('data-tool','erase',{timeout:1500});
  await page.keyboard.press('Control+z');
  await expect(page.locator('.ink-bottom .ink-proof path')).toHaveCount(0);
});

test('brush tips give distinct mirrored proofs and a zoom-aware size preview', async ({page},info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({width:320,height:568});
  await page.goto('/');await page.locator('#edit').click();
  const button = name => page.getByRole('button',{name,exact:true});
  await button('Front artwork').click();
  await button('Mirror strokes').click();
  const paper = page.locator('.ink-paper canvas');
  const masks = new Set();
  for (const name of ['Round','Chisel','Diamond']) {
    if (name !== 'Round') {
      await page.getByRole('combobox',{name:/Brush tip/}).click();
      await page.getByRole('option',{name}).click();
    }
    const b = await paper.boundingBox();
    await page.mouse.move(b.x+b.width*.16,b.y+b.height*.22);await page.mouse.down();
    await page.mouse.move(b.x+b.width*.4,b.y+b.height*.78);await page.mouse.up();
    const path = page.locator('.ink-bottom .ink-proof path');
    const d = await path.getAttribute('d');
    masks.add(d);
    expect(await paper.evaluate(canvas => {
      const {width:w,height:h}=canvas;
      const data=canvas.getContext('2d').getImageData(0,0,w,h).data;
      let mismatches=0, gaps=0;
      for(let y=0;y<h;y++) {
        let ink=false;
        for(let x=0;x<w/2;x++) {
          const a=data[(y*w+x)*4+3],b=data[(y*w+w-1-x)*4+3];
          if(Math.abs(a-b)>64)mismatches++;
          if(a>127)ink=true;
        }
        if(!ink && y>.24*h && y<.76*h)gaps++;
      }
      return gaps===0 && mismatches < 100;
    })).toBe(true);
    await button('Undo').click();await expect(path).toHaveCount(0);
    await button('Redo').click();await expect(path).toHaveAttribute('d',d);
    if(name==='Chisel')await page.screenshot({path:info.outputPath('chisel.png')});
    await button('Clear').click();
  }
  expect(masks.size).toBe(3);
  const size=page.getByRole('slider',{name:'Brush size'});
  await size.focus();const cue=page.locator('.ink-cue');
  const first=await cue.boundingBox();await button('Zoom in').click();await size.focus();
  await expect(cue).toBeVisible();expect(Math.abs((await cue.boundingBox()).width-2*first.width)).toBeLessThan(1);
  await button('Zoom in').click();await button('Zoom in').click();await size.focus();
  expect(Math.abs((await cue.boundingBox()).width-8*first.width)).toBeLessThan(1);
  await paper.click();await expect(cue).toHaveCount(0);
  expect(await page.getByRole('dialog').evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
});
