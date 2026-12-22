import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';

test('Pixel proof reports the relieved STL bounds with Print Check closed',async({page})=>{
  await page.addInitScript(()=>{
    const copy=CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage=function(source,...args){
      if (this.canvas.width===1424 && source.width===1424 && source.height===710) return;
      return copy.call(this,source,...args);
    };
    const draw=CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText=function(label,...args){
      if (this.canvas.width===1600 && label.endsWith(' mm')) window.footer=label;
      return draw.call(this,label,...args);
    };
  });
  await page.goto('/?message1=H&message2=W&font1=classic&font2=classic&printScale=300');
  await page.locator('#edit').click();
  await Promise.all([page.waitForEvent('download'),page.locator('#proof-sheet').click()]);
  expect(await page.evaluate(()=>window.footer)).toBe('41.52 × 41.52 × 41.52 mm');
});

test('proof PNG contains three real views and retries a failed encoder without moving the camera',async({page},info)=>{
  if (info.project.name==='mobile') await page.setViewportSize({width:320,height:640});
  await page.addInitScript(()=>{
    const original = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob=function(callback,...args) {
      if (this.width===1600 && !window.failedOnce) {
        window.failedOnce=true;
        return callback(null);
      }
      return original.call(this,callback,...args);
    };
  });
  await page.goto('/');
  await page.locator('#edit').click();
  await page.getByRole('button',{name:/Key to the City/}).click();
  const button=page.locator('#proof-sheet');
  await button.click();
  await expect(page.locator('#status')).toContainText('Could not create the proof sheet');
  for (const style of ['Smooth','Pixel']) {
    await page.getByRole('button',{name:style,exact:true}).click();
    await page.locator('[data-angle="90"]').click();
    await page.locator('#zoom-in').click();
    const before=page.url();
    const [file]=await Promise.all([page.waitForEvent('download'),button.click()]);
    expect(file.suggestedFilename()).toBe('doubletake-proof-sheet.png');
    const path=info.outputPath(style+'.png');
    await file.saveAs(path);
    await expect(page.locator('#view-label')).toHaveText('Side view');
    await expect(page).toHaveURL(before);
    const panels=await page.evaluate(async bytes=>{
      const image=new Image();
      image.src='data:image/png;base64,'+bytes;
      await image.decode();
      const node=document.createElement('canvas');
      node.width=image.width; node.height=image.height;
      const ctx=node.getContext('2d');ctx.drawImage(image,0,0);
      const counts=[[322,710],[1160,272],[1559,272]].map(([y,h])=>{
        const pixels=ctx.getImageData(88,y,1424,h).data;
        let dark=0;
        for (let i=0;i<pixels.length;i+=4) {
          if (pixels[i+3]!==255) return -1;
          if (pixels[i]<130) dark++;
        }
        return dark;
      });
      return [node.width,node.height,...counts];
    },(await readFile(path)).toString('base64'));
    expect(panels.slice(0,2)).toEqual([1600,2000]);
    for (const count of panels.slice(2)) expect(count).toBeGreaterThan(1000);
    expect(panels[3]).not.toBe(panels[4]);
  }
});
