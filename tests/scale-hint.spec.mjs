import { test, expect } from '@playwright/test';
import { artworkURL } from '../site/artwork.mjs';

test('scale hints use unrounded geometry and never resize a download automatically', async ({page,baseURL},info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({width:320,height:568});
  async function open(aspect) {
    const url = artworkURL(new URL('/',baseURL), [
      { kind:'draw', mask:Array(42).fill('#'), aspect },
      { kind:'image', mask:Array(42).fill('###'), aspect:.1 },
    ]);
    await page.goto('about:blank');await page.goto(url.href);
    await page.locator('#edit').click();await page.locator('#print-check summary').click();
    await expect(page.locator('#print-scale')).toContainText('100%');
    expect(new URL(page.url()).searchParams.has('printScale')).toBe(false);
  }
  const hint=page.locator('#scale-hint');
  await open(.02381);
  await expect(hint).toContainText('At 250%, the narrowest XY run is 0.433 mm');
  await page.locator('#print-check').screenshot({path:info.outputPath('scale-hint.jpg'),quality:90,scale:'css'});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  await page.locator('#print-scale').click();await page.getByRole('option',{name:'250%',exact:true}).click();
  await expect(page.locator('#xy-run')).toHaveText('0.433 mm');await expect(hint).toHaveCount(0);
  await open(.03998);
  await expect(page.locator('#xy-run')).toHaveText('<0.400 mm');await expect(hint).toContainText('At 125%');
  await open(.04);await expect(hint).toHaveCount(0);await expect(page.locator('#xy-run')).toHaveText('0.400 mm');
  await open(.014286);await expect(hint).toContainText('Even at 500%');
});
