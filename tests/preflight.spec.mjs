import {test,expect} from '@playwright/test';

test('shrink skips sizes that collapse Smooth triangles',async({page})=>{
  await page.goto('/?message1=LAMPS&message2=FIR&smooth=true&target=0:550');await page.click('#edit');
  await page.locator('#printer summary').click();
  await page.getByRole('combobox',{name:'Printer profile'}).click();
  await page.getByRole('option',{name:'Compact FDM'}).click();
  await page.fill('#printer-clearance','0');await page.press('#printer-clearance','Enter');
  await page.getByRole('button',{name:'Shrink to 179.98 mm width'}).click();
  await expect(page.locator('#preflight')).toContainText('Fits the build volume');
  await expect(page.locator('#three-mf')).toBeEnabled();
  const [download]=await Promise.all([page.waitForEvent('download'),page.click('#export')]);
  expect(await download.failure()).toBeNull();
});

test('rotation changes advice without changing scale; bed-edge corrections match the estimate',async({page})=>{
  await page.goto('/?message1=YES&message2=NO&target=0:550');await page.click('#edit');
  await page.getByRole('button',{name:'Pixel',exact:true}).click();
  await page.locator('#printer summary').click();
  async function enter(name,value) {
    const input=page.getByRole('spinbutton',{name});
    await input.fill(value);await input.press('Tab');
  }
  await enter('Build height (mm)','2000');
  await enter('Edge clearance (mm)','0');
  await enter('Bed width (mm)','400');await enter('Bed depth (mm)','560');
  const proof=page.locator('#preflight');
  await expect(proof).toContainText('Rotate 90°');
  await expect(proof).toContainText('550.00 ×');
  await expect(proof.getByText(/Shrink/)).toHaveCount(0);
  await enter('Bed depth (mm)','400');await enter('Bed width (mm)','500.01');
  await proof.getByRole('button',{name:'Shrink to 500 mm width'}).click();
  await expect(proof).toContainText('Fits the build volume');
  await expect(page.locator('#printer')).toContainText('Fits as shown');
  await page.fill('#millimeters','500.01');await page.press('#millimeters','Enter');
  await expect(proof).toContainText('over by <0.01 mm');
  await expect(page.locator('#printer')).toContainText('Too large');
});

test('reserve support and brim space even when the bare model fits',async({page},info)=>{
  await page.goto('/?message1=YES&message2=NO&smooth=false&target=0:220');await page.click('#edit');
  const proof=page.locator('#preflight');
  await expect(proof).toContainText('11 mm per edge');
  await expect(proof).toContainText('220.00 ×');
  await proof.getByRole('button',{name:'Shrink to 198 mm width'}).click();
  await expect(proof).toContainText('198.00 ×');
  await proof.screenshot({path:info.outputPath('clearance.png'),scale:'css'});
  const [file]=await Promise.all([page.waitForEvent('download'),page.click('#three-mf')]);
  await file.saveAs(info.outputPath('yes-no.3mf'));
  await proof.getByRole('button',{name:/Edit printer/}).click();
  await page.fill('#printer-clearance','15');await page.press('#printer-clearance','Enter');
  await page.reload();await page.click('#edit');
  await expect(proof).toContainText('198.00 ×');
  await expect(proof.getByRole('button',{name:'Shrink to 190 mm width'})).toBeVisible();
});

test('oversize remains visible with Print Check closed, shrinks only by request, survives reload',async({page},info)=>{
  if(info.project.name==='mobile') await page.setViewportSize({width:320,height:620});
  await page.goto('/?message1=YES&message2=NO&target=0:550');
  await page.click('#edit');
  const proof=page.locator('#preflight');
  await expect(proof).toContainText('550.00 ×');
  await page.click('#print-check > summary');
  await expect(proof).toContainText('Too large');
  await expect(page.locator('#export')).toBeEnabled();
  await expect(page).toHaveURL(/target=0%3A550|target=0:550/);
  await proof.screenshot({path:info.outputPath('oversize.png'),scale:'css'});
  await proof.getByRole('button',{name:/Shrink/}).click();
  await expect(proof).toContainText('Fits the build volume');
  const sizes=await proof.locator('h3').innerText();
  expect(sizes).not.toContain('550.00');
  await page.reload();await page.click('#edit');
  await expect(proof.locator('h3')).toHaveText(sizes);
  await proof.getByRole('button',{name:'Edit size'}).click();
  await expect(page.locator('#millimeters')).toBeFocused();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
});

test('cancel and resize discard delayed print files before a fresh download',async({page})=>{
  await page.addInitScript(()=>{
    window.Worker=class extends Worker {
      postMessage(data,...args) {
        if(data.format && !window.releaseFiles) return;
        super.postMessage(data,...args);
      }
    };
  });
  await page.goto('/?message1=YES&message2=NO&target=0:60');await page.click('#edit');
  const files=[];page.on('download',d=>files.push(d.suggestedFilename()));
  await page.click('#export');await page.getByText('Cancel STL export').click();
  await expect(page.locator('#status')).toHaveText('STL export canceled.');
  await page.click('#three-mf');await page.fill('#millimeters','76');await page.press('#millimeters','Enter');
  await expect(page.locator('#status')).toHaveText('3MF export canceled.');
  await page.evaluate(()=>window.releaseFiles=true);
  const [file]=await Promise.all([page.waitForEvent('download'),page.click('#export')]);
  const {readFile}=await import('node:fs/promises');
  const bytes=await readFile(await file.path());
  let lo=Infinity,hi=-Infinity;
  for(let i=96;i<bytes.length;i+=50) for(const j of [0,12,24]) {
    const x=bytes.readFloatLE(i+j);lo=Math.min(lo,x);hi=Math.max(hi,x);
  }
  expect(hi-lo).toBeCloseTo(76,3);
  expect(files).toEqual(['yes_no.stl']);
});

test('inch input previews mm; switching units and invalid drafts do not silently change the lock',async({page})=>{
  await page.goto('/?message1=YES&message2=NO&target=0:60');await page.click('#edit');
  const units=page.getByRole('group',{name:'Size units'});
  await units.getByText('in',{exact:true}).click();
  await page.fill('#millimeters','0.01');
  expect(await page.locator('#millimeters').evaluate(input=>input.validity.rangeUnderflow)).toBe(true);
  await page.fill('#millimeters','2.5');
  await expect(page.locator('#size-note')).toContainText('63.50 mm');
  await expect(page.locator('#preflight h3')).toContainText('60.00 ×');
  await units.getByText('mm',{exact:true}).click();
  await expect(page.locator('#millimeters')).toHaveValue('63.5');
  await units.getByText('in',{exact:true}).click();
  await page.press('#millimeters','Enter');
  await expect(page.locator('#preflight h3')).toContainText('63.50 ×');
  await expect(units.getByText('in',{exact:true})).toHaveAttribute('aria-pressed','true');
  await page.fill('#millimeters','0');await page.press('#millimeters','Enter');
  await expect(page.locator('#preflight h3')).toContainText('63.50 ×');
  await page.fill('#message1','');
  await expect(page.locator('#preflight')).toHaveCount(0);
  await expect(page.locator('#ar-download')).toBeDisabled();
});

test('an applied artwork replacement cancels a pending same-name export',async({page})=>{
  await page.addInitScript(()=>{
    window.Worker=class extends Worker {
      postMessage(data,...rest) {
        if (data.format && !window.ready) return;
        super.postMessage(data,...rest);
      }
    };
  });
  await page.goto('/?message1=YES&message2=NO');await page.click('#edit');
  async function replace(width) {
    const png=await page.evaluate(w=>{
      const c=document.createElement('canvas');c.width=c.height=96;
      c.getContext('2d').fillRect(12,12,w,68);
      return c.toDataURL().split(',')[1];
    },width);
    await page.getByRole('button',{name:'Front artwork',exact:true}).click();
    await page.getByLabel('Choose photo').setInputFiles({name:'front.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
    await page.getByRole('button',{name:'Use front',exact:true}).click();
    await expect(page.locator('#preflight h3')).toBeVisible();
  }
  await replace(24);
  const before=new URL(page.url());
  await page.click('#export');await replace(62);
  expect(new URL(page.url()).search).toBe(before.search);
  expect(new URL(page.url()).hash).not.toBe(before.hash);
  await expect(page.locator('#status')).toHaveText('STL export canceled.');
  await page.evaluate(()=>window.ready=true);
  const [file]=await Promise.all([page.waitForEvent('download'),page.click('#export')]);
  expect(file.suggestedFilename()).toBe('image_no.stl');
});
