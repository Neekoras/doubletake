import { test, expect } from '@playwright/test';

test('a window switch rolls back provisional ink, and a chord ends at primary release', async ({page}) => {
  await page.goto('/'); await page.locator('#edit').click();
  const button = name => page.getByRole('button',{name,exact:true});
  await button('Front artwork').click(); await button('Line').click();
  const canvas=page.locator('canvas[data-tool]');
  await canvas.scrollIntoViewIfNeeded();
  const box=await canvas.boundingBox();
  const move=x=>page.mouse.move(box.x+box.width*x,box.y+box.height/2);
  const ink=x=>canvas.evaluate((c,x)=>c.getContext('2d').getImageData(Math.floor(c.width*x),c.height/2,1,1).data[3],x);
  await move(.2);await page.mouse.down();await move(.5);
  expect(await ink(.4)).toBe(255);
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
  await move(.8);await page.mouse.up();
  expect(await ink(.4)).toBe(0);await expect(button('Undo')).toBeDisabled();
  await move(.2);await page.mouse.down();await move(.5);
  await page.mouse.down({button:'middle'});await page.mouse.up();
  await move(.85);await page.mouse.up({button:'middle'});
  expect(await ink(.4)).toBe(255);expect(await ink(.75)).toBe(0);
  await button('Undo').click();await expect(button('Undo')).toBeDisabled();
  await button('Redo').click();expect(await ink(.4)).toBe(255);
});
