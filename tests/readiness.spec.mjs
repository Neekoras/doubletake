import { test,expect } from '@playwright/test';

test('Smooth overhang advice follows the finished model even with Print Check closed',async({page})=>{
  await page.goto('/?message1=YES&message2=NO&smooth=true&target=0:15');await page.click('#edit');
  if (await page.locator('#print-check').evaluate(n=>n.open)) await page.click('#print-check > summary');
  await expect(page.locator('#preflight')).toContainText('Steep overhangs');
  await page.fill('#message1','');
  await expect(page.locator('#preflight')).toHaveCount(0);
});

test('a fitting but blocked lock offers an explicit mesh-safe correction',async({page})=>{
  await page.goto('/');await page.click('#edit');await page.fill('#message1','HARBOR');
  await page.click('#print-check > summary');await page.fill('#millimeters','160');await page.press('#millimeters','Enter');
  const proof=page.locator('#preflight');
  await expect(proof).toContainText('STL and 3MF unavailable');
  const suggestion=proof.getByRole('button',{name:'Use 159.99 mm width'});
  await expect(suggestion).toBeVisible();
  await expect(page.locator('#print-check')).toContainText('removes the lock and changes width to');
  await page.click('#print-check > summary');
  await expect(page.getByRole('button',{name:'Use 100% instead'})).toHaveCount(0);
  await expect(page.locator('#export')).toBeDisabled();
  await suggestion.click();
  await expect(proof.locator('h3')).toContainText('159.99 ×');
  await expect(page.locator('#export')).toBeEnabled();
  await expect(page.locator('#three-mf')).toBeEnabled();
});

test('shrink validation follows the bed, ignores price changes and drops stale replies',async({page})=>{
  await page.addInitScript(()=>{
    window.jobs=[];
    window.Worker=class extends Worker {
      postMessage(data,...rest) {
        if (data.bed && data.base) {
          window.jobs.push(this.onmessage);
          return;
        }
        super.postMessage(data,...rest);
      }
    };
  });
  await page.goto('/?message1=YES&message2=NO&smooth=true&target=0:550');await page.click('#edit');
  const proof=page.locator('#preflight');
  await expect(proof).toContainText('Checking nearby sizes');
  await proof.getByRole('button',{name:/Edit printer/}).click();
  const change=async(name,value)=>{
    const field=page.getByRole('spinbutton',{name});
    await field.fill(value);await field.press('Tab');
  };
  await change('Price (USD/kg)','45');
  await change('Bed width (mm)','170');
  await expect.poll(()=>page.evaluate(()=>window.jobs.length)).toBe(2);
  await page.evaluate(()=>window.jobs[0]({data:{fit:'fits'}}));
  await expect(proof).toContainText('Checking nearby sizes');
  await page.fill('#millimeters','60');await page.press('#millimeters','Enter');
  await expect(proof).toContainText('Fits the build volume');
  await page.evaluate(()=>window.jobs[1]({data:{fit:'oversize',over:[1,1,1],target:'0:170',mm:170,axis:0}}));
  await expect(proof.getByRole('button',{name:/Shrink/})).toHaveCount(0);
});

test('cancel releases a stuck PNG encoder immediately and ignores its late callback',async({page})=>{
  await page.addInitScript(()=>{
    const encode=HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob=function(callback,...args) {
      if (this.width!==1600) return encode.call(this,callback,...args);
      window.finishPNG=()=>new Promise(resolve=>encode.call(this,blob=>{callback(blob);resolve();},...args));
    };
  });
  await page.goto('/?message1=YES&message2=NO&target=0:60');await page.click('#edit');
  const files=[];page.on('download',file=>files.push(file.suggestedFilename()));
  for(const action of ['cancel','resize']) {
    await page.click('#proof-sheet');await page.waitForFunction(()=>!!window.finishPNG);
    if (action==='cancel') await page.getByText('Cancel proof sheet export').click();
    else { await page.fill('#millimeters','76');await page.press('#millimeters','Enter'); }
    await expect(page.locator('#export')).toBeEnabled();
    await expect(page.locator('#three-mf')).toBeEnabled();
    await expect(page.locator('#status')).toHaveText('proof sheet export canceled.');
    await page.evaluate(async()=>{await window.finishPNG();delete window.finishPNG;});
  }
  await Promise.all([page.waitForEvent('download'),page.click('#export')]);
  expect(files).toEqual(['yes_no.stl']);
});

test('camera and offset-clearing text edits retain the explicitly named print snapshot',async({page})=>{
  await page.addInitScript(()=>{
    window.Worker=class extends Worker {
      postMessage(data,...rest) {
        if (data.format) window.release=()=>super.postMessage(data,...rest);
        else super.postMessage(data,...rest);
      }
    };
  });
  await page.goto('/?message1=YES&message2=NO&offsets1=484&isCycling=true');await page.click('#edit');
  await page.click('#export');await page.click('#zoom-in');
  await page.getByText('Finish options',{exact:true}).click();
  await page.click('#material');await page.getByRole('option',{name:'Metal',exact:true}).click();
  await expect(page).toHaveURL(/material=Metal/);
  await expect(page).not.toHaveURL(/isCycling=true/);
  await expect(page).toHaveURL(/offsets1=484/);
  await page.fill('#message1','NEW');await expect(page).not.toHaveURL(/offsets1=/);
  await expect(page.locator('#status')).toHaveText('Preparing STL…');
  await expect(page.getByText(/as it was when you started/)).toContainText('yes_no.stl');
  const [file]=await Promise.all([page.waitForEvent('download'),page.evaluate(()=>window.release())]);
  expect(file.suggestedFilename()).toBe('yes_no.stl');
  await expect(page.locator('#status')).toBeEmpty();
  await expect(page.getByText(/as it was when you started/)).toHaveCount(0);
});

test('an unsafe size still exposes printer settings and explains why fit is insufficient',async({page})=>{
  await page.goto('/?message1=A&message2=Z&font1=editorial&font2=editorial&smooth=true&target=0:11');await page.click('#edit');
  const proof=page.locator('#preflight');
  await expect(proof).toContainText('STL and 3MF unavailable');
  if (await page.locator('#print-check').evaluate(n=>n.open)) await page.click('#print-check > summary');
  await proof.getByRole('button',{name:/Edit printer/}).click();
  await expect(page.locator('#printer-profile')).toBeFocused();
  await expect(page.locator('#export')).toBeDisabled();
});
