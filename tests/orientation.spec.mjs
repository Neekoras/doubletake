import {test,expect} from '@playwright/test';
import {unzipSync,strFromU8} from 'fflate';
import {readFile} from 'node:fs/promises';

test('preview and download a recommended pose without changing the upright file',async({page},info)=>{
  await page.goto('/?message1=YES&message2=NO&smooth=false&target=0:198');
  await page.click('#edit');
  const study=page.locator('#layer-study');
  await study.locator('summary').click();
  const image=study.getByRole('img');
  await expect(image).toBeVisible();
  await expect(study).toContainText('Layer 1 of 383');
  const upright=await image.locator('path').getAttribute('d');
  await study.getByRole('button',{name:/Preview top down/}).click();
  await expect(image.locator('path')).not.toHaveAttribute('d',upright);
  await study.getByRole('slider').press('End');
  await expect(study.getByRole('img',{name:'Layer 383 from above'})).toBeVisible();
  await study.screenshot({path:info.outputPath('layers.png'),scale:'css'});
  const download=async (button,name)=>{
    const [file]=await Promise.all([page.waitForEvent('download'),button.click()]);
    await file.saveAs(info.outputPath(name));
    const xml=strFromU8(unzipSync(await readFile(await file.path()))['3D/3dmodel.model']);
    return [...xml.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"/g)].map(m=>m.slice(1).map(Number));
  };
  const rotated=await download(study.getByRole('button',{name:'Download oriented 3MF'}),'suggested.3mf');
  const original=await download(page.locator('#three-mf'),'upright.3mf');
  const top=Math.max(...original.map(p=>p[2]));
  expect(rotated.length).toBeGreaterThan(100);
  expect(rotated.map(p=>p[2])).toEqual(original.map(p=>top-p[2]));
  await study.getByRole('combobox').click();await page.getByRole('option',{name:'Left down'}).click();
  await expect(study).toContainText('Layer 1 of 990');
  await page.fill('#millimeters','550');await page.press('#millimeters','Enter');
  await expect(study).toContainText('No orientation fits');
  await expect(study.getByRole('button',{name:'Download oriented 3MF'})).toBeDisabled();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
});

test('Smooth sections follow printer layer height and clear on close',async({page})=>{
  await page.goto('/?message1=YES&message2=NO&smooth=true&target=2:50');await page.click('#edit');
  const study=page.locator('#layer-study');await study.locator('summary').click();
  await expect(study).toContainText('Layer 1 of 250');
  await study.getByRole('slider').press('ArrowRight');
  await expect(study.getByRole('img',{name:'Layer 2 from above'})).toBeVisible();
  await page.locator('#printer summary').click();await page.fill('#printer-layer','0.25');await page.press('#printer-layer','Enter');
  await expect(study).toContainText('Layer 1 of 200');
  await study.getByText('Orientation & print notes').click();
  await expect(study.getByText('Bed contact')).toBeVisible();
  await study.getByText('Orientation & layer preview').click();await expect(study.locator('svg')).toHaveCount(0);
});

test('a canceled oriented download cannot arrive after a new selection',async({page})=>{
  await page.addInitScript(()=>{
    window.Worker=class extends Worker {
      postMessage(data,...args) {
        if (data.save && !window.releasePose) {
          window.releasePose=()=>super.postMessage(data,...args);
          return;
        }
        super.postMessage(data,...args);
      }
    };
  });
  const names=[];page.on('download',file=>names.push(file.suggestedFilename()));
  await page.goto('/?message1=YES&message2=NO&smooth=false&target=0:198');await page.click('#edit');
  const study=page.locator('#layer-study');await study.locator('summary').click();
  await study.getByText('Download oriented 3MF').click();
  await study.getByText('Cancel oriented 3MF').click();
  await study.getByRole('button',{name:/Preview top down/}).click();
  await page.evaluate(()=>window.releasePose());
  await Promise.all([page.waitForEvent('download'),study.getByText('Download oriented 3MF').click()]);
  expect(names).toEqual(['doubletake-top-down.3mf']);
});
