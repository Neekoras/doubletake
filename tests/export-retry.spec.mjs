import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('lost, unreadable and truncated export replies release the worker and allow a real retry', async ({page}) => {
  await page.addInitScript(() => {
    const Native = window.Worker, later = window.setTimeout.bind(window);
    window.stopped = 0;
    window.setTimeout = (fn,ms,...args) => later(fn,ms===90000 ? 20 : ms,...args);
    window.Worker = class extends Native {
      postMessage(...args) {
        if (window.fault === 'silent') return;
        if (window.fault === 'unreadable') return this.dispatchEvent(new MessageEvent('messageerror'));
        if (window.fault === 'short') {
          const data = new ArrayBuffer(134);
          new DataView(data).setUint32(80,2,true);
          return this.dispatchEvent(new MessageEvent('message',{data}));
        }
        return super.postMessage(...args);
      }
      terminate() { window.stopped++; super.terminate(); }
    };
    window.restoreTimer = () => { window.setTimeout = later; };
  });
  const downloads=[];
  page.on('download',file=>downloads.push(file.suggestedFilename()));
  await page.goto('/?message1=H&message2=W');await page.locator('#edit').click();
  const save=page.locator('#export'), status=page.locator('#status');
  for(const [i,fault] of ['silent','unreadable','short'].entries()) {
    await page.evaluate(f=>{window.fault=f},fault);
    await save.click();await expect(save).toBeEnabled();
    await expect(status).toContainText('Could not create the STL');
    expect(await page.evaluate(()=>window.stopped)).toBe(i+1);
  }
  await page.evaluate(()=>{window.restoreTimer();window.fault=null});
  await page.locator('#message1').fill('I');
  const [file]=await Promise.all([page.waitForEvent('download'),save.click()]);
  const bytes=await readFile(await file.path());
  expect(bytes.length).toBe(84+50*bytes.readUInt32LE(80));
  expect(bytes.readUInt32LE(80)).toBeGreaterThan(0);
  await expect(status).toContainText('STL ready.');
  expect(downloads).toEqual(['i_w.stl']);
  expect(await page.evaluate(()=>window.stopped)).toBe(4);
});
