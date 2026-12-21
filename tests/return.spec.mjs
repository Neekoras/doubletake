import { test, expect } from '@playwright/test';

test('View sculpture returns focus without replacing history or the share link', async ({page,isMobile}, info) => {
  await page.setViewportSize({width:320,height:568});
  await page.goto('/?message1=SUN&message2=MOON');
  await page.goto('/?message1=YES&message2=NO' + (process.env.RETURN_ART ? `&artwork=1#art=${process.env.RETURN_ART}` : ''));
  const button = page.getByRole('button',{name:'View sculpture',exact:true});
  const stage = page.locator('#stage');
  const check = async () => {
    const before = page.url();
    const count = await page.evaluate(()=>history.length);
    await button.scrollIntoViewIfNeeded();
    await page.screenshot({path:info.outputPath('export.png')});
    if(isMobile) await button.tap(); else await button.press('Enter');
    await expect(stage).toBeFocused();
    await expect(stage).toBeInViewport({ratio:.99});
    await expect(page.locator('#edit')).toContainText('Edit sculpture');
    expect(page.url()).toBe(before);
    expect(await page.evaluate(()=>history.length)).toBe(count);
  };
  await page.locator('#edit').click();
  await check();
  await page.locator('#export').scrollIntoViewIfNeeded();
  await page.reload();
  await check();
  await page.setViewportSize({width:960,height:700});
  await expect(button).toBeHidden();
  await page.goBack();
  await expect(page).toHaveURL(/message1=SUN/);
});
