import { test, expect } from '@playwright/test';

test('inverted pen erases for one gesture, including after a palm, without changing tools', async ({ page }) => {
  await page.goto('/');
  const action = name => page.getByRole('button',{name,exact:true});
  await page.locator('#edit').click();await action('Front artwork').click();
  const canvas = page.locator('canvas[data-tool]');
  await action('Fill').click();await canvas.click();await action('Line').click();
  const center = () => canvas.evaluate(c=>c.getContext('2d').getImageData(384,384,1,1).data[3]);
  expect(await center()).toBe(255);
  const gesture = (pointerType,button,buttons,end='pointerup',palm=false) => canvas.evaluate((c,args)=>{
    c.setPointerCapture = () => {};
    const r=c.getBoundingClientRect();
    const send = (id,type,x) => c.dispatchEvent(new PointerEvent(type,{
      pointerId:id,pointerType:id===1?'touch':args.pointerType,
      button:id===1?0:type==='pointermove'?-1:args.button,
      buttons:type==='pointerdown' ? (id===1 ? 1 : args.buttons) : 0,pressure:.8,
      shiftKey:args.buttons===32,
      clientX:r.left+r.width*x,clientY:r.top+r.height*(id===1 ? .25 : .5),
    }));
    const view=c.style.transform;
    if(args.palm) send(1,'pointerdown',.25);
    send(2,'pointerdown',.3);send(2,'pointermove',.5);
    const during=c.getContext('2d').getImageData(384,384,1,1).data[3];
    if(args.palm) send(1,'pointerup',.25);
    send(2,args.end,.7);
    return [during,c.style.transform===view];
  },{pointerType,button,buttons,end,palm});
  for (const [kind,button,buttons] of [['mouse',5,32],['pen',2,2],['mouse',2,2]]) {
    expect(await gesture(kind,button,buttons)).toEqual([255,true]);
  }
  for (const end of ['pointercancel','lostpointercapture','pointerup']) {
    expect(await gesture('pen',5,32,end,true)).toEqual([0,true]);
    expect(await center()).toBe(end==='pointerup'?0:255);
  }
  await expect(canvas).toHaveAttribute('data-tool','line');
  await action('Undo').click();expect(await center()).toBe(255);
  await action('Redo').click();expect(await center()).toBe(0);
  await gesture('pen',0,1);expect(await center()).toBe(255);
  await action('Brush').click();await action('Zoom in').click();
  expect(await gesture('pen',0,32)).toEqual([0,true]);
  expect(await center()).toBe(0);
  await action('Undo').click();expect(await center()).toBe(255);
  await action('Pan').click();
  expect(await gesture('pen',5,32)).toEqual([255,false]);
  expect(await center()).toBe(255);
});
