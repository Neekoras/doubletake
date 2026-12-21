import {test,expect} from '@playwright/test';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
test('compare nine fitted designs',async({page,baseURL},info)=>{
  test.setTimeout(180000);
  const records=JSON.parse(await readFile(new URL('./nine.json',import.meta.url)));
  for(const [i,entry] of records.entries()){
    for(const smooth of [false,true]){
      const url=new URL(entry.link);if(smooth)url.searchParams.set('smooth','true');
      await page.goto(baseURL+'/'+url.search+url.hash);
      await expect(page.locator('#export')).toBeEnabled({timeout:15000});
      const prefix=`${i}-${smooth?'smooth':'pixel'}`;
      for(const angle of [0,90]){
        const btn=page.locator(`[data-angle="${angle}"]`);
        await btn.click();await expect(btn).toHaveAttribute('aria-pressed','true');
        if([0,5].includes(i))await page.locator('#stage').screenshot({path:info.outputPath(`${prefix}-${angle}.png`)});
      }
      await page.locator('#edit').click();
      const [file]=await Promise.all([page.waitForEvent('download'),page.locator('#export').click()]);
      const bytes=await readFile(await file.path());
      const hash=createHash('sha256').update(bytes).digest('hex');
      expect(hash===entry.sha).toBe(!smooth);
      if(smooth)await writeFile(info.outputPath(`${prefix}.stl`),bytes);
      await file.delete();
    }
  }
});
