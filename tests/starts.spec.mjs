import {test,expect} from '@playwright/test';
import {artworkURL} from '../site/artwork.mjs';

test('Print Check distinguishes hanging tips from connected overhangs on a shared sculpture',async ({page,baseURL},info)=>{
  if(info.project.name==='mobile') await page.setViewportSize({width:320,height:568});
  for(const row of ['#.#','###']) {
    const mask=[...Array(39).fill('#..'),'###',row,'#..'];
    const url=artworkURL(new URL('/?message2=I&font1=classic&font2=classic&spacing=0',baseURL),[{kind:'image',mask},null]);
    await page.goto(url.href);await page.locator('#edit').click();
    const details=page.locator('#print-check');
    if(!await details.evaluate(d=>d.open)) await details.locator('summary').click();
    await expect(page.locator('#print-parts')).toHaveText('1');
    await expect(page.locator('#print-floating')).toHaveText('0');
    const note=page.locator('#print-starts');
    if(row==='#.#') {
      await expect(note).toContainText('1 region starts');
      await note.scrollIntoViewIfNeeded();
      await page.screenshot({path:info.outputPath('tip.jpg'),quality:82,scale:'css'});
    } else await expect(note).toHaveCount(0);
    await expect(page.locator('#export')).toBeEnabled();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  }
});
