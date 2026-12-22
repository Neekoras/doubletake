import { test, expect } from '@playwright/test';

test('spacing drag reuses the warm worker and ignores an old callback on that worker',async({page})=>{
  await page.addInitScript(()=>{
    const Native=window.Worker;
    window.jobs=[];
    window.Worker=class extends Native {
      postMessage(data,...args) {
        if (data.settings) {
          if (!window.jobs.length) window.oldReply=this.onmessage;
          else if (window.jobs[0]===this) window.oldReply({data:null});
          window.jobs.push(this);
        }
        super.postMessage(data,...args);
      }
    };
  });
  await page.goto('/');
  await page.locator('#edit').click();
  await expect(page.locator('#export')).toBeEnabled();
  await page.getByText('Finish options',{exact:true}).click();
  const slider=page.locator('#spacing');
  await slider.scrollIntoViewIfNeeded();
  const {x,y,width,height}=await slider.boundingBox();
  await page.mouse.move(x+8,y+height/2);
  await page.mouse.down();
  await page.mouse.move(x+width*.65,y+height/2,{steps:12});
  await page.mouse.up();
  await expect(page).toHaveURL(/spacing=/);
  await expect(page.locator('#export')).toBeEnabled({timeout:15000});
  const counts=await page.evaluate(()=>[window.jobs.length,new Set(window.jobs).size]);
  expect(counts[0]).toBeGreaterThan(1);
  expect(counts[0]).toBeLessThan(12);
  expect(counts[1]).toBeLessThan(counts[0]);
});

test('Smooth keeps the last proof while editing but never downloads stale work', async ({page}) => {
  await page.addInitScript(() => {
    const Native = window.Worker;
    window.Worker = class extends Native {
      postMessage(data, ...args) {
        if (['LIGHT','DUSK'].includes(data?.settings?.message1)) {
          const callback = this.onmessage;
          window[data.settings.message1] = () => callback({data:null});
          return;
        }
        super.postMessage(data,...args);
      }
    };
  });
  await page.goto('/');
  await page.locator('#edit').click();
  const save = page.locator('#export'), input = page.locator('#message1');
  const proof = () => page.locator('[data-angle="0"] canvas').evaluate(c=>c.toDataURL());
  await expect(save).toBeEnabled();
  const original = await proof();
  await input.fill('LIGHT');
  await page.waitForFunction(()=>!!window.LIGHT);
  await expect(save).toBeDisabled();
  await expect(page.locator('#empty')).toBeHidden();
  expect(await proof()).toBe(original);
  await expect(page.locator('#stage')).toHaveAttribute('aria-busy','true');
  await input.evaluate(el => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'DUSK');
    el.dispatchEvent(new Event('input',{bubbles:true}));
    window.LIGHT();
  });
  await page.waitForFunction(()=>!!window.DUSK);
  expect(await proof()).toBe(original);
  await expect(page.locator('[data-angle="0"]')).toHaveAccessibleName('Show front YES');
  await page.evaluate(()=>window.DUSK());
  await expect(page.locator('#empty')).toContainText('Could not shape');
  await expect(page.locator('#empty')).toBeVisible();
  await expect(save).toBeDisabled();
  await input.fill('DAWN');
  await expect(save).toBeEnabled();
  await expect(page.locator('#stage')).toHaveAttribute('aria-busy','false');
  expect(await proof()).not.toBe(original);
});
