import { test, expect } from '@playwright/test';

test('Alt wheel keeps the ink under the pointer and respects gestures and browser modifiers', async ({page}) => {
  await page.goto('/');
  await page.locator('#edit').click();
  const button = name => page.getByRole('button',{name,exact:true});
  await button('Front artwork').click();
  const canvas = page.locator('canvas[data-tool]');
  const result = await canvas.evaluate(c => {
    const box = c.getBoundingClientRect();
    const clientX = Math.round(box.x + .24*box.width), clientY = Math.round(box.y + .66*box.height);
    const fire = overrides => !c.dispatchEvent(new WheelEvent('wheel', {
      clientX,clientY,altKey:true,deltaY:-120,bubbles:true,cancelable:true,...overrides,
    }));
    const ignored = [{altKey:false},{ctrlKey:true},{shiftKey:true},{metaKey:true},{deltaX:170},{cancelable:false}].map(fire);
    const focus = document.activeElement;
    const consume = fire({deltaMode:1,deltaY:-4});
    const zoomed = c.getBoundingClientRect();
    for(let i=0;i<12;i++) fire({});
    const cap = c.getBoundingClientRect().width / box.width;
    for(let i=0;i<12;i++) fire({deltaY:120});
    return {ignored,consume,cap,focus:focus===document.activeElement,scale:zoomed.width/box.width,
      x:(clientX-box.x)/box.width-(clientX-zoomed.x)/zoomed.width,
      y:(clientY-box.y)/box.height-(clientY-zoomed.y)/zoomed.height,
      fit:c.getBoundingClientRect().width/box.width};
  });
  expect(result.ignored).toEqual(Array(6).fill(false));
  expect(result.consume && result.focus).toBe(true);
  expect(result.scale).toBeCloseTo(Math.exp(.128),4);
  expect(result.cap).toBeCloseTo(8,4);expect(result.fit).toBeCloseTo(1,4);
  expect(result.x).toBeCloseTo(0,4);expect(result.y).toBeCloseTo(0,4);
  await expect(button('Undo')).toBeDisabled();
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x+box.width*.3,box.y+box.height*.5);
  await page.mouse.down();
  await canvas.dispatchEvent('wheel',{altKey:true,deltaY:-100,cancelable:true});
  await page.mouse.move(box.x+box.width*.7,box.y+box.height*.5);
  await page.mouse.up();
  expect((await canvas.boundingBox()).width).toBeCloseTo(box.width,3);
  await button('Undo').click();await expect(button('Undo')).toBeDisabled();
});
