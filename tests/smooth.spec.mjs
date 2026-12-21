import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('smooth gallery, legacy Pixel, rapid edits and reopened smooth STL agree', async ({page},info) => {
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const edit=page.locator('#edit'), save=page.locator('#export');
  const style=name=>page.getByRole('button',{name,exact:true});
  const ready=()=>expect(save).toBeEnabled({timeout:15000});
  async function download(){
    await ready();
    const [file]=await Promise.all([page.waitForEvent('download'),save.click()]);
    return readFile(await file.path());
  }
  await page.goto('/');await edit.click();await ready();
  await expect(style('Smooth')).toHaveAttribute('aria-pressed','true');
  await page.screenshot({path:info.outputPath('studio.jpg'),fullPage:true});
  const smooth=await download();
  await style('Pixel').click();
  const pixel=await download();
  expect(pixel.equals(smooth)).toBe(false);
  await page.reload();await edit.click();
  await expect(style('Pixel')).toHaveAttribute('aria-pressed','true');
  await style('Smooth').click();
  await page.locator('#message1').fill('RAIN');
  await page.locator('#message1').fill('SUN');
  await expect(page).toHaveURL(/smooth=true/);
  const changed=await download();
  expect(changed.equals(smooth)).toBe(false);
  await page.reload();await edit.click();
  expect((await download()).equals(changed)).toBe(true);
  expect(errors).toEqual([]);
});
