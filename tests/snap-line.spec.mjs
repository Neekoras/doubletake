import {test,expect} from '@playwright/test';

test('Shift in Line snaps at 45 degree steps while Shift-brush keeps the original angle',async ({page})=>{
  await page.goto('/');
  const action=name=>page.getByRole('button',{name,exact:true});
  await page.locator('#edit').click();await action('Front artwork').click();
  const ink=page.locator('canvas[data-tool]');await ink.scrollIntoViewIfNeeded();
  const samples=points=>ink.evaluate((c,points)=>points.map(([x,y])=>c.getContext('2d').getImageData(x*768,y*768,1,1).data[3]),points);
  const start=async(x,y)=>{
    const box=await ink.boundingBox();
    const move=(x,y)=>page.mouse.move(box.x+x*box.width,box.y+y*box.height);
    await page.keyboard.down('Shift');await move(x,y);await page.mouse.down();return move;
  };
  const lift=async()=>{await page.mouse.up();await page.keyboard.up('Shift');};
  await action('Line').click();
  let move=await start(.15,.2);await move(.85,.4);
  const points=[[.75,.2],[.75,.37]];
  expect(await samples(points)).toEqual([255,0]);
  await lift();expect(await samples(points)).toEqual([255,0]);
  await action('Undo').click();expect(await samples(points)).toEqual([0,0]);
  await action('Brush').click();move=await start(.15,.2);await move(.85,.4);await lift();
  expect(await samples(points)).toEqual([0,255]);await action('Undo').click();
  await action('Line').click();await action('Mirror strokes').click();
  move=await start(.1,.15);await move(.42,.34);await lift();
  expect(await samples([[.3,.35],[.7,.35],[.3,.27],[.7,.27]])).toEqual([255,255,0,0]);
  await action('Undo').click();await action('Mirror strokes').click();await action('Zoom in').click();
  move=await start(.5,.7);await move(.65,.3);await lift();
  expect(await samples([[.5,.4],[.61,.4]])).toEqual([255,0]);
});
