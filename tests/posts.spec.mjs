import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('unsafe scale blocks only the affected STL, with a working scale suggestion',async({page})=>{
  await page.goto('/?message1=DUSK&message2=OPEN&font1=editorial&font2=editorial&smooth=true&spacing=20&printScale=125');
  await page.locator('#edit').click();
  await expect(page.getByRole('alert')).toContainText('125%');
  await expect(page.locator('#export')).toBeDisabled();
  await expect(page.locator('#proof-sheet')).toBeEnabled();
  await page.getByRole('button',{name:'Use 100% instead'}).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('#export')).toBeEnabled();
  await expect(page).not.toHaveURL(/printScale=/);
  const [file]=await Promise.all([page.waitForEvent('download'),page.locator('#export').click()]);
  expect(file.suggestedFilename()).toBe('dusk_open.stl');
});

test('attach one of two islands, reopen, undo and reject stale posts', async ({page},info) => {
  if(info.project.name==='mobile') await page.setViewportSize({width:320,height:640});
  const save = page.locator('#export');
  async function download() {
    await expect(save).toBeEnabled();
    const [file] = await Promise.all([page.waitForEvent('download'), save.click()]);
    return readFile(await file.path());
  }
  await page.goto('/?message1=ECHO+ECHO&message2=QUIT+QUIT&font1=editorial&font2=editorial&smooth=true&base=true');
  await page.locator('#edit').click();
  const count = page.locator('#print-floating');
  await expect(count).toHaveText('2');
  const original = await download();
  const preview = page.getByRole('button',{name:'Preview post for part 2'});
  await preview.press('Enter');
  await expect(page.getByRole('button',{name:'Keep post'})).toBeFocused();
  await expect(count).toHaveText('1');
  await expect(save).toBeDisabled();
  await expect(page.locator('#share')).toBeDisabled();
  await expect(page).not.toHaveURL(/posts=/);
  await expect(page.locator('.part-marker')).toHaveText('2');
  await page.locator('#print-check').screenshot({path:info.outputPath('post-preview.png')});
  await page.locator('#stage').screenshot({path:info.outputPath('selected.png')});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button',{name:'Cancel',exact:true})).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(preview).toBeFocused();
  await expect(count).toHaveText('2');
  expect((await download()).equals(original)).toBe(true);
  await preview.click();
  await page.getByText('Keep post').click();
  await expect(page.getByRole('button',{name:'Remove post from part 2'})).toBeFocused();
  await expect(count).toHaveText('1');
  const repaired = await download();
  expect(repaired.equals(original)).toBe(false);
  const link = page.url();
  await page.reload();
  await page.locator('#edit').click();
  expect((await download()).equals(repaired)).toBe(true);
  await page.getByRole('button',{name:'Remove post from part 2'}).click();
  await expect(preview).toBeFocused();
  await expect(count).toHaveText('2');
  expect((await download()).equals(original)).toBe(true);
  await page.goto(link.replace('ECHO+ECHO','ECHO'));
  await page.locator('#edit').click();
  await expect(page.getByRole('alert')).toContainText('no longer match');
  await expect(save).toBeDisabled();
  await page.getByText('Remove unmatched posts').click();
  await expect(save).toBeEnabled();
});
