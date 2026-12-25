import {test,expect} from '@playwright/test';
import {unzipSync,strFromU8} from 'fflate';
import {readFile} from 'node:fs/promises';

test('new Smooth project restores its exact layout in a fresh tab but standard export stays upright',async({page},info)=>{
  if (info.project.name==='mobile') await page.setViewportSize({width:320,height:620});
  await page.goto('/');await page.click('#edit');
  await page.fill('#message1','YES');await page.fill('#message2','NO');
  await page.click('#print-check > summary');
  await page.fill('#millimeters','140');await page.press('#millimeters','Enter');
  await expect(page.locator('.editor small')).toHaveText('Saved on this device');
  const study=page.locator('#layer-study');await study.locator('summary').click();
  await study.getByRole('checkbox').click();
  await study.getByText('Remove',{exact:true}).click();
  await study.getByRole('button',{name:/Remove rib 1 of/}).press('Enter');
  await expect(study).toContainText('Support edits are part of this project');
  await expect(page.locator('.editor small')).toHaveText('Saved on this device');
  const overlay=study.locator('[data-supports]');
  const edited=await overlay.getAttribute('d');
  await page.click('#printer summary');await page.fill('#printer-price','30');await page.press('#printer-price','Enter');
  await expect(overlay).toHaveAttribute('d',edited);
  await expect(page.locator('#three-mf')).toHaveAccessibleDescription(/omit supports/);
  await page.locator('#three-mf').scrollIntoViewIfNeeded();
  await page.locator('#standard-print-files').scrollIntoViewIfNeeded();
  await page.screenshot({path:info.outputPath('standard.png'),scale:'css'});
  async function facets(button,name) {
    const [file]=await Promise.all([page.waitForEvent('download'),button.click()]);
    await file.saveAs(info.outputPath(name+'.3mf'));
    return strFromU8(unzipSync(await readFile(await file.path()))['3D/3dmodel.model']).match(/<triangle /g).length;
  }
  const supported=await facets(study.getByText('Download supported 3MF'),'smooth');
  const plain=await facets(page.locator('#three-mf'),'upright');
  expect(supported-plain).toBe((edited.split('M').length-1)*12);
  const fresh=await page.context().newPage();
  await fresh.goto('/?message1=OTHER');await fresh.click('#edit');
  await fresh.getByText('My projects',{exact:true}).click();
  await fresh.locator('.project-row').filter({hasText:'YES'}).first().click();
  await expect(fresh.locator('#message2')).toHaveValue('NO');
  if (!await fresh.locator('#print-check').evaluate(el=>el.open)) await fresh.click('#print-check > summary');
  await expect(fresh.getByText(/Width locked at 140 mm/)).toBeVisible();
  await fresh.click('#layer-study > summary');
  await expect(fresh.locator('#layer-study').getByRole('checkbox')).toBeChecked();
  await expect(fresh.locator('#layer-study [data-supports]')).toHaveAttribute('d',edited);
  await expect(fresh.locator('#three-mf')).toContainText('upright only');
  await fresh.close();
});

test('edit individual ribs in both preview sizes and export just the selection',async({page},info)=>{
  const mobile=info.project.name==='mobile';
  if (mobile) await page.setViewportSize({width:320,height:620});
  await page.goto('/?message1=YES&message2=NO&smooth=false&target=0:198');await page.click('#edit');
  const study=page.locator('#layer-study');await study.locator('summary').click();
  await study.getByRole('button',{name:/Preview top down/}).click();
  await study.getByRole('checkbox').click();
  const active=study.locator('[data-supports]');await expect(active).toBeVisible();
  const auto=await active.getAttribute('d');
  const count=auto.split('M').length-1;
  async function pick(path) {
    await path.locator('xpath=ancestor::*[local-name()="svg"][1]').scrollIntoViewIfNeeded();
    const target=await path.evaluate(el=>{
      const [,x,y,w,d]=el.getAttribute('d').match(/^M([^,]+),([^h]+)h([^v]+)v([^h]+)/).map(Number);
      const p=new DOMPoint(x+w/2,y+d/2).matrixTransform(el.getScreenCTM());
      return [p.x,p.y];
    });
    if (mobile) await page.touchscreen.tap(...target);else await page.mouse.click(...target);
  }
  await study.getByRole('button',{name:'Remove',exact:true}).click();
  await study.getByRole('button',{name:'Zoom into supports'}).click();
  await pick(active);await expect(study.getByRole('button',{name:'Show whole layer'})).toBeVisible();
  await expect(active).toHaveAttribute('d',auto);
  await pick(active);await expect(study).toContainText(`${count-1} of ${count-1} ribs`);
  await study.getByRole('button',{name:'Show whole layer'}).click();
  await study.getByRole('button',{name:'Undo support edit'}).click();await expect(active).toHaveAttribute('d',auto);
  await study.getByRole('button',{name:'Clear',exact:true}).click();await expect(active).toHaveCount(0);
  await study.getByRole('button',{name:'Expand layer preview'}).click();
  const dialog=page.getByRole('dialog',{name:'Layer preview'});
  await pick(dialog.locator('.rib-guides'));await expect(dialog).toContainText('1 of 1 ribs');
  await dialog.getByRole('button',{name:/Add rib 1 of/}).press('Enter');
  await expect(dialog).toContainText('2 of 2 ribs');
  await dialog.getByRole('button',{name:'Restore automatic supports'}).click();
  await dialog.getByRole('button',{name:'Add',exact:true}).click();
  await pick(dialog.locator('.rib-guides'));await expect(dialog).toContainText(`${count+1} of ${count+1} ribs`);
  await dialog.screenshot({path:info.outputPath('edit-expanded.png'),scale:'css'});
  await page.keyboard.press('Escape');await expect(dialog).toBeHidden();
  await study.getByRole('button',{name:'Remove',exact:true}).click();await pick(active);
  await expect(study).toContainText(`${count} of ${count} ribs`);
  const edited=await active.getAttribute('d');expect(edited).not.toBe(auto);
  const [before]=await Promise.all([page.waitForEvent('download'),study.getByText('Download supported 3MF').click()]);
  const originalMesh=unzipSync(await readFile(await before.path()))['3D/3dmodel.model'];
  const originalEstimate=await study.getByText(/Solid ribs/).innerText();
  await page.click('#printer summary');
  await page.fill('#printer-price','28');await page.press('#printer-price','Enter');
  await expect(study.getByRole('combobox')).toContainText('Top down');
  await expect(active).toHaveAttribute('d',edited);
  await expect(study.getByRole('button',{name:'Undo support edit'})).toBeEnabled();
  await page.fill('#printer-infill','30');await page.press('#printer-infill','Enter');
  await page.fill('#printer-density','1.3');await page.press('#printer-density','Enter');
  await study.getByText('Orientation & layer preview').click();
  await expect(study.getByRole('checkbox')).toHaveCount(0);
  await study.getByText('Orientation & layer preview').click();
  await expect(active).toHaveAttribute('d',edited);
  await page.reload();await page.click('#edit');
  await study.locator('summary').click();
  await expect(active).toHaveAttribute('d',edited);
  await study.screenshot({path:info.outputPath('edit.png'),scale:'css'});
  await study.getByRole('slider').press('End');await expect(active).toHaveCount(0);
  const [file]=await Promise.all([page.waitForEvent('download'),study.getByText('Download supported 3MF').click()]);
  await file.saveAs(info.outputPath('manual.3mf'));
  const xml=strFromU8(unzipSync(await readFile(await file.path()))['3D/3dmodel.model']);
  expect(xml===strFromU8(originalMesh)).toBe(true);
  const points=[...xml.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"/g)].map(m=>m.slice(1).map(Number));
  const depth=Math.max(...points.map(p=>p[1]));
  let volume=0;
  for(let i=points.length-count*8;i<points.length;i+=8) {
    const block=points.slice(i,i+8);
    volume+=[0,1,2].reduce((v,k)=>v*(Math.max(...block.map(p=>p[k]))-Math.min(...block.map(p=>p[k]))),1);
  }
  const grams=volume*1.3/1000;
  expect(originalEstimate).toBe(`Solid ribs · ${(volume*.00124).toFixed(2)} g · $${(volume*.00124*.025).toFixed(2)}`);
  await expect(study).toContainText(`Solid ribs · ${grams.toFixed(2)} g · $${(grams*.028).toFixed(2)}`);
  expect(points.slice(-count*8).filter((_,i)=>i%8===0).map(([x,y])=>[x,depth-y])).toEqual([...edited.matchAll(/M([^,]+),([^h]+)h/g)].map(m=>m.slice(1).map(Number)));
  await study.getByRole('combobox').click();await page.getByRole('option',{name:/Upright/}).click();
  await expect(active).not.toHaveAttribute('d',edited);
  await study.getByRole('combobox').click();await page.getByRole('option',{name:/Top down/}).click();
  await expect(active).toHaveAttribute('d',edited);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
});

test('empty layouts survive reopening but stay isolated from other sizes',async({page})=>{
  await page.goto('/?message1=YES&message2=NO&smooth=false&target=0:198');await page.click('#edit');
  const study=page.locator('#layer-study');await study.locator('summary').click();
  await study.getByRole('checkbox').click();await study.getByText('Clear',{exact:true}).click();
  await expect(study).toContainText('0 of 0 ribs');
  await study.getByText('Orientation & layer preview').click();await expect(study.getByRole('checkbox')).toHaveCount(0);
  await study.getByText('Orientation & layer preview').click();await expect(study).toContainText('0 of 0 ribs');
  await expect(study.getByText(/Solid ribs/)).toHaveCount(0);
  for (const size of [120,130,140,150,160,170]) {
    await page.fill('#millimeters',String(size));await page.press('#millimeters','Enter');
    await expect(study).toContainText(`${size}.00 ×`);
    await expect(study.locator('[data-supports]')).toBeVisible();
    await study.getByRole('checkbox').click();await study.getByRole('checkbox').click();
  }
  await page.fill('#millimeters','198');await page.press('#millimeters','Enter');
  await expect(study).toContainText('0 of 0 ribs');
  await study.getByText('Restore automatic supports').click();await expect(study.locator('[data-supports]')).toBeVisible();
});

test('warn before replacing a seventh setup and keep the project notice with supports off',async({page})=>{
  await page.goto('/?message1=YES&message2=NO&smooth=false&target=0:198');await page.click('#edit');
  const study=page.locator('#layer-study');await study.locator('summary').click();
  const toggle=study.getByRole('checkbox');await toggle.click();
  const clear=study.getByText('Clear',{exact:true});await clear.click();
  await toggle.click();await expect(study).toContainText('Turn supports on to review your edits');
  await toggle.click();await expect(study).toContainText('0 of 0 ribs');
  for (const size of [120,130,140,150,160,170]) {
    await page.fill('#millimeters',String(size));await page.press('#millimeters','Enter');
    await expect(study).toContainText(`${size}.00 ×`);
    await expect(clear).toBeEnabled();
    if (size===170) await expect(study).toContainText('Editing here will replace the oldest one');
    else await expect(study).not.toContainText('Editing here will replace');
    await clear.click();
  }
  await expect(study).toContainText('oldest of 6 edited setups was replaced');
  await page.fill('#millimeters','198');await page.press('#millimeters','Enter');
  await expect(study.locator('[data-supports]')).toBeVisible();
  await expect(study).toContainText('Editing here will replace the oldest one');
});

test('tab storage failure is visible and does not block export',async({page})=>{
  await page.addInitScript(()=>Object.defineProperty(window,'sessionStorage',{get(){throw Error('Blocked');}}));
  await page.goto('/?message1=YES&message2=NO&smooth=false&target=0:198');await page.click('#edit');
  const study=page.locator('#layer-study');await study.locator('summary').click();
  await study.getByRole('checkbox').click();await study.getByText('Clear',{exact:true}).click();
  await expect(study.getByRole('alert')).toContainText('Tab recovery unavailable');
  await expect(page.locator('.editor small')).toHaveText('Saved on this device');
  await Promise.all([page.waitForEvent('download'),study.getByText('Download oriented 3MF').click()]);
});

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
