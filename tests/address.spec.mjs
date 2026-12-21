import { test, expect } from '@playwright/test';

test('history throttling preserves edits, sharing and export, then syncs only the latest address', async ({page}) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    const replace = history.replaceState.bind(history);
    history.replaceState = (...args) => {
      if (window.block === 'throw') throw new DOMException('Too frequent', 'SecurityError');
      if (!window.block) replace(...args);
    };
    Object.defineProperty(navigator,'clipboard',{value:{writeText: async url => { window.saved = url; }}});
  });
  await page.goto('/?message1=RAIN&message2=SUN');
  await page.locator('#edit').click();
  const field = page.locator('#message1'), notice = page.getByText(/address bar is out of date/);
  await page.evaluate(() => { window.block = 'throw'; });
  await field.fill('DAY');
  await expect(notice).toBeVisible();
  const [file] = await Promise.all([page.waitForEvent('download'),page.locator('#export').click()]);
  expect(file.suggestedFilename()).toBe('day_sun.stl');
  await page.evaluate(() => { window.block = 'ignore'; });
  await field.fill('SKY');
  await page.locator('#share').click();
  const saved = await page.evaluate(() => window.saved);
  expect(new URL(saved).searchParams.get('message1')).toBe('SKY');
  expect(new URL(page.url()).searchParams.get('message1')).toBe('RAIN');
  await page.evaluate(() => { window.block = false; });
  await expect(page).toHaveURL(saved, {timeout:8000});
  await expect(notice).toHaveCount(0);
  await page.evaluate(() => { window.block = 'throw'; });
  await field.fill('MOON');
  await expect(notice).toBeVisible();
  await page.evaluate(() => {
    window.block = false;
    history.pushState(null,'','/?message1=STAR&message2=SUN');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(field).toHaveValue('STAR');
  await expect(notice).toHaveCount(0);
  expect(errors).toEqual([]);
});
