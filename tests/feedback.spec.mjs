import { test, expect } from '@playwright/test';

test('copy feedback follows the latest request and does not return after editing back', async ({page}) => {
  await page.addInitScript(() => {
    window.copies = [];
    Object.defineProperty(navigator, 'clipboard', {value: {
      writeText: url => new Promise((resolve,reject) => window.copies.push({url,resolve,reject}))
    }});
  });
  await page.goto('/?message1=DAY&message2=NIGHT');
  await page.locator('#edit').click();
  const share = page.locator('#share'), status = page.locator('#status');
  const input = page.locator('#message1'), field = page.locator('#share-url');
  const settle = (i, action) => page.evaluate(([index,key]) => window.copies[index][key](), [i,action]);
  await share.click(); await settle(0,'resolve');
  await expect(status).toHaveText('Link copied.');
  await input.fill('SUN'); await expect(status).toBeEmpty();
  await share.click(); await input.fill('DAY'); await input.fill('SUN');
  await settle(1,'reject'); await expect(field).toHaveCount(0);
  await share.click(); await share.click();
  await settle(3,'reject'); await expect(field).toHaveValue(await page.evaluate(()=>window.copies[3].url));
  await settle(2,'resolve'); await expect(status).toBeEmpty(); await expect(field).toBeVisible();
  await input.fill('SKY'); await input.fill('SUN'); await expect(field).toHaveCount(0);
  await page.evaluate(() => {
    const input = document.querySelector('#message1');
    for (const value of ['RAIN','SUN']) {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);
      input.dispatchEvent(new Event('input',{bubbles:true}));
      document.querySelector('#share').click();
    }
  });
  expect(await page.evaluate(()=>window.copies.slice(-2).map(c=>new URL(c.url).searchParams.get('message1')))).toEqual(['RAIN','SUN']);
  await settle(5,'resolve'); await expect(status).toHaveText('Link copied.');
  await settle(4,'reject'); await expect(field).toHaveCount(0);
});

test('editing while exporting keeps the worker lock but clears stale results', async ({page}) => {
  await page.addInitScript(() => {
    const Native = window.Worker;
    window.Worker = class extends Native {
      postMessage(...args) { window.finishExport = () => super.postMessage(...args); }
    };
  });
  await page.goto('/?message1=YES&message2=NO');await page.locator('#edit').click();
  const save=page.locator('#export'), status=page.locator('#status');
  await save.click(); await page.locator('#message1').fill('NEW');
  await expect(save).toBeDisabled(); await expect(status).toHaveText('Preparing STL…');
  const [file] = await Promise.all([page.waitForEvent('download'),page.evaluate(()=>window.finishExport())]);
  expect(file.suggestedFilename()).toBe('yes_no.stl');
  await expect(save).toBeEnabled(); await expect(status).toBeEmpty();
  await save.click();
  const [next] = await Promise.all([page.waitForEvent('download'),page.evaluate(()=>window.finishExport())]);
  expect(next.suggestedFilename()).toBe('new_no.stl');await expect(status).toHaveText('STL ready.');
  await save.click();
  await page.evaluate(() => {
    const input = document.querySelector('#message1');
    for (const value of ['OLD','NEW']) {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);
      input.dispatchEvent(new Event('input',{bubbles:true}));
    }
  });
  await Promise.all([page.waitForEvent('download'),page.evaluate(()=>window.finishExport())]);
  await expect(save).toBeEnabled(); await expect(status).toBeEmpty();
});
