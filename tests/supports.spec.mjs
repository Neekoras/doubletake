import {test,expect} from '@playwright/test';
import {unzipSync,strFromU8} from 'fflate';
import {readFile} from 'node:fs/promises';

test('removable ribs match the preview and only the supported export',async({page},info)=>{
  if (info.project.name==='mobile') await page.setViewportSize({width:320,height:620});
  await page.goto('/?message1=YES&message2=NO&smooth=false&target=0:198');await page.click('#edit');
  const study=page.locator('#layer-study');await study.locator('summary').click();
  await study.getByRole('button',{name:/Preview top down/}).click();
  const toggle=study.getByRole('checkbox',{name:'Automatic removable supports'});
  const overlay=study.locator('[data-supports]');
  await expect(overlay).toHaveCount(0);await toggle.click();
  await expect(overlay).toBeVisible();
  const first=await overlay.getAttribute('d');
  const count=first.split('M').length-1;
  expect(count).toBeGreaterThan(0);
  await study.screenshot({path:info.outputPath('ribs.png'),scale:'css'});
  await study.getByRole('button',{name:'Expand layer preview'}).click();
  const dialog=page.getByRole('dialog',{name:'Layer preview'});
  await dialog.getByRole('button',{name:'Next layer'}).click();
  await expect(dialog.getByRole('img')).toHaveAccessibleName(/Layer 2 from above/);
  await expect(dialog.locator('[data-supports]')).toHaveAttribute('d',first);
  expect(await dialog.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
  await dialog.screenshot({path:info.outputPath('expanded.png'),scale:'css'});
  await page.keyboard.press('Escape');await expect(dialog).toBeHidden();
  await expect(study).toContainText('Layer 2 of');
  await study.getByRole('button',{name:'Previous layer'}).click();
  await expect(study).toContainText('Layer 1 of');
  await study.getByRole('slider').press('End');
  await expect(study.getByText(`0 of ${count} ribs on this layer`)).toBeVisible();
  await expect(overlay).toHaveCount(0);
  async function download(name,key) {
    const [file]=await Promise.all([page.waitForEvent('download'),study.getByText(name).click()]);
    await file.saveAs(info.outputPath(key+'.3mf'));
    const xml=strFromU8(unzipSync(await readFile(await file.path()))['3D/3dmodel.model']);
    return {vertices:[...xml.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"/g)].map(m=>m.slice(1).map(Number)),faces:xml.match(/<triangle /g).length};
  }
  const full=await download('Download supported 3MF','supported');
  await toggle.click();
  const plain=await download('Download oriented 3MF','plain');
  expect(full.vertices.slice(0,plain.vertices.length)).toEqual(plain.vertices);
  expect(full.faces-plain.faces).toBe(12*count);
  const ribs=full.vertices.slice(plain.vertices.length);
  expect(ribs.length).toBe(8*count);
  for(let i=0;i<ribs.length;i+=8) {
    const [x,y,z]=ribs[i];
    expect(z).toBe(0);expect(first).toContain(`M${x},${Math.max(...plain.vertices.map(p=>p[1]))-y}h`);
    expect(ribs[i+4][2]).toBeGreaterThan(0);
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
});

test('Smooth supports refresh with orientation and profile changes',async({page})=>{
  await page.goto('/?message1=YES&message2=NO&smooth=true&target=0:130');await page.click('#edit');
  const study=page.locator('#layer-study');await study.locator('summary').click();
  await study.getByRole('checkbox').click();
  const overlay=study.locator('[data-supports]');await expect(overlay).toBeVisible();
  const original=await overlay.getAttribute('d');
  await study.getByRole('combobox').click();await page.getByRole('option',{name:/Left down/}).click();
  await expect(overlay).toBeVisible();await expect(overlay).not.toHaveAttribute('d',original);
  await page.locator('#printer summary').click();await page.fill('#printer-layer','0.25');await page.press('#printer-layer','Enter');
  await expect(study).toContainText('0.25 mm per layer');await expect(overlay).toBeVisible();
  await page.fill('#millimeters','100');await page.press('#millimeters','Enter');
  await expect(study).toContainText('100.00 ×');await expect(overlay).toBeVisible();
  await expect(overlay).not.toHaveAttribute('d',original);
  await study.getByRole('checkbox').click();await expect(overlay).toHaveCount(0);
});

test('self-supporting L/L stays model-only',async({page},info)=>{
  await page.goto('/?message1=L&message2=L&smooth=false&target=0:80');await page.click('#edit');
  const study=page.locator('#layer-study');await study.locator('summary').click();
  await study.getByRole('checkbox').click();
  await expect(study).toContainText('No steep overhangs found');
  await expect(study.locator('[data-supports]')).toHaveCount(0);
  const [file]=await Promise.all([page.waitForEvent('download'),study.getByText('Download oriented 3MF').click()]);
  expect(file.suggestedFilename()).toBe('doubletake-upright.3mf');
  await file.saveAs(info.outputPath('self.3mf'));
});

test('switching supports off cancels late geometry before a new export',async({page})=>{
  await page.addInitScript(()=>{
    window.Worker=class extends Worker {
      postMessage(data,...args) {
        if (data.save && data.supported) {window.releaseRibs=()=>super.postMessage(data,...args);return;}
        super.postMessage(data,...args);
      }
    };
  });
  const files=[];page.on('download',file=>files.push(file.suggestedFilename()));
  await page.goto('/?message1=YES&message2=NO&smooth=false&target=0:198');await page.click('#edit');
  const study=page.locator('#layer-study');await study.locator('summary').click();
  const toggle=study.getByRole('checkbox');await toggle.click();
  await study.getByText('Download supported 3MF').click();await toggle.click();
  await page.evaluate(()=>window.releaseRibs());
  await Promise.all([page.waitForEvent('download'),study.getByText('Download oriented 3MF').click()]);
  expect(files).toEqual(['doubletake-upright.3mf']);
});
