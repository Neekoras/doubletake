import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('STL scale survives a share, changes the actual download and resets with examples', async ({page},info) => {
  if(info.project.name==='mobile') await page.setViewportSize({width:320,height:568});
  await page.goto('/?message1=HELLO&message2=WORLD&keep=1');
  await page.locator('#edit').click();
  await page.locator('#print-check summary').click();
  const scale=page.locator('#print-scale');
  const measure=async()=> (await page.locator('#print-bounds').innerText()).match(/[\d.]+/g).map(Number);
  const download=async()=>{
    const [file]=await Promise.all([page.waitForEvent('download'),page.locator('#export').click()]);
    return readFile(await file.path());
  };
  const native=await download();
  const bounds=await measure();
  await scale.click();await page.getByRole('option',{name:'250%',exact:true}).click();
  await expect(page).toHaveURL(/printScale=250/);
  expect(new URL(page.url()).searchParams.get('keep')).toBe('1');
  await page.reload();await page.locator('#edit').click();
  await expect(scale).toContainText('250%');
  const scaled=await measure();
  scaled.forEach((n,i)=>expect(Math.abs(n-2.5*bounds[i])).toBeLessThan(.02));
  await scale.scrollIntoViewIfNeeded();
  await page.screenshot({path:info.outputPath('scale.png')});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  const enlarged=await download();
  expect(enlarged.length).toBe(native.length);
  let delta=0;
  for(let p=84;p<native.length;p+=50) for(let i=12;i<48;i+=4) {
    delta=Math.max(delta,Math.abs(native.readFloatLE(p+i)*2.5-enlarged.readFloatLE(p+i)));
  }
  expect(delta).toBeLessThan(1e-5);
  await page.getByRole('button',{name:'Hello / World',exact:true}).click();
  await expect(page).not.toHaveURL(/printScale/);
  expect((await download()).equals(native)).toBe(true);
});
