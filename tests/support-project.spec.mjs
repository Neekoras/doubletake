import {test,expect,devices} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {unzipSync} from 'fflate';
import {readProject,writeProject} from '../site/portable.mjs';
import {readSettings} from '../site/settings.mjs';

const design='?message1=YES&message2=NO&smooth=false&target=0:198';
const saved=page=>expect(page.locator('.editor small')).toHaveText('Saved on this device');
const button=(page,name)=>page.getByRole('button',{name,exact:true});
const library=page=>page.getByText('My projects',{exact:true}).click();
const mesh=bytes=>Buffer.from(unzipSync(bytes)['3D/3dmodel.model']);
async function start(page,url) {
  await page.goto(url);await page.click('#edit');
}
async function preview(page) {
  const study=page.locator('#layer-study');
  if (!await study.evaluate(el=>el.open)) await study.locator('> summary').click();
  await expect(study.getByRole('checkbox')).toBeVisible();
  return study;
}
async function manual(page) {
  await start(page,'/'+design);
  const study=await preview(page);
  await study.getByRole('button',{name:/Preview top down/}).click();
  await study.getByRole('checkbox').click();
  await button(study,'Remove').click();
  await study.getByRole('button',{name:/Remove rib 1 of 60/}).press('Enter');
  await expect(study).toContainText('59 of 59 ribs');await saved(page);
  return study;
}
async function download(page,name,path) {
  const [file]=await Promise.all([page.waitForEvent('download'),button(page,name).click()]);
  if (path) await file.saveAs(path);
  return readFile(await file.path());
}
async function upload(page,buffer) {
  await page.getByLabel('Choose Doubletake project').setInputFiles({name:'saved.doubletake',mimeType:'application/octet-stream',buffer});
  await expect(page.getByText('Opened the imported project.')).toBeVisible();await saved(page);
}

test('a coarse preview can miss an overhang between sections',async({page})=>{
  await start(page,'/?message1=L&message2=L&smooth=false&target=0:1');
  await page.click('#printer summary');await page.fill('#printer-layer','1');await page.press('#printer-layer','Enter');
  const study=await preview(page);
  await study.getByRole('combobox').click();await page.getByRole('option',{name:/Top down/}).click();
  await expect(study).toContainText('Thin features can fall between slices');
  await expect(study).toContainText('Compare slicer supports that can start on the model');
  await expect(study.getByRole('group',{name:'Inspect flat undersides'})).toHaveCount(0);
  await expect(button(study,'Download oriented 3MF')).toBeEnabled();
});

test('flat underside checks survive removing the highest ribs and switching to plain export',async({page},info)=>{
  const study=await manual(page);
  const slider=study.getByRole('slider');
  await slider.press('End');
  for (let i=0;i<7;i++) await slider.press('PageDown');
  for (let i=3;i;i--) await study.getByRole('button',{name:new RegExp(`Remove rib 1 of ${i}\\.`)}).press('Enter');
  await expect(study).toContainText('0 of 56 ribs');await saved(page);
  await study.screenshot({path:info.outputPath('edited.png'),scale:'css'});
  const jumps=study.getByRole('group',{name:'Inspect flat undersides'});
  await expect(jumps.getByRole('button')).toHaveText(['56','111','167','222','332']);
  await button(study,'Zoom into supports').click();
  await button(study,'Choose zoom center').press('Enter');
  await expect(button(study,'Show whole layer')).toBeVisible();
  await button(jumps,'332').click();
  await expect(button(study,'Zoom into supports')).toBeVisible();
  await expect(study).toContainText('Layer 332 of 383');
  await expect(study.getByRole('img',{name:'Layer 332 from above'})).toBeVisible();
  await study.screenshot({path:info.outputPath('underside.png'),scale:'css'});
  await button(study,'Previous layer').click();await expect(study).toContainText('Layer 331 of 383');
  await button(study,'Undo support edit').click();await expect(study).toContainText('0 of 57 ribs');
  const advice=study.getByText(/Inspect long bridges.*start on the model/);
  await expect(advice).toBeVisible();
  await button(study,'Clear').click();await expect(study).toContainText('0 of 0 ribs');
  await expect(advice).toBeVisible();
  await study.getByRole('checkbox').uncheck();await button(jumps,'111').press('Enter');
  await expect(advice).toBeVisible();
  await expect(study).toContainText('Layer 111 of 383');
  await expect(button(study,'Download oriented 3MF')).toBeEnabled();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
});

test('59 ribs survive close, fresh tab, clean browser transfer, repricing and real Undo',async({page,browser,baseURL,isMobile},info)=>{
  test.setTimeout(90000);
  const first=await manual(page);
  const path=await first.locator('[data-supports]').getAttribute('d');
  const before=mesh(await download(page,'Download supported 3MF'));
  expect(before.toString().match(/<triangle /g)).toHaveLength(5604);
  const sameDevice=await page.context().newPage();
  await page.close();
  await start(sameDevice,'/?message1=OTHER');await library(sameDevice);
  await sameDevice.locator('.project-row').filter({hasText:'YES'}).click();
  const reopened=await preview(sameDevice);
  await expect(reopened.locator('[data-supports]')).toHaveAttribute('d',path);
  await expect(reopened.getByRole('combobox')).toContainText('Top down');
  await library(sameDevice);
  const portable=await download(sameDevice,'Download current project',info.outputPath('edited.doubletake'));
  const fresh=await browser.newPage({baseURL,...(isMobile?devices['Pixel 7']:{})});
  try {
    if (isMobile) await fresh.setViewportSize({width:320,height:620});
    await start(fresh,'/');await library(fresh);
    await expect(fresh.locator('.project-row')).toHaveCount(0);
    await upload(fresh,portable);
    const restored=await preview(fresh);
    await expect(restored.locator('[data-supports]')).toHaveAttribute('d',path);
    await expect(restored).toContainText('66.00 mm high, 0.90 mm across');
    await button(restored,'Clear').click();await expect(restored).toContainText('0 of 0 ribs');
    await fresh.click('#printer summary');await fresh.fill('#printer-price','40');await fresh.press('#printer-price','Enter');
    await button(restored,'Undo support edit').click();
    await expect(restored.locator('[data-supports]')).toHaveAttribute('d',path);
    await expect(restored).toContainText('21.03 g · $0.84');
    await saved(fresh);
    await restored.screenshot({path:info.outputPath('restored.png'),scale:'css'});
    await restored.getByRole('slider').press('End');
    await expect(restored).toContainText('0 of 59 ribs');
    const after=mesh(await download(fresh,'Download supported 3MF',info.outputPath('restored.3mf')));
    expect(after.equals(before)).toBe(true);
    await restored.getByRole('checkbox').click();
    const plain=mesh(await download(fresh,'Download oriented 3MF',info.outputPath('plain.3mf')));
    expect(plain.toString().match(/<triangle /g)).toHaveLength(4896);
    expect(await fresh.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  } finally { await fresh.close(); }
});

test('same-mesh checkpoints, cleared selection and a legacy import remain independent',async({page})=>{
  const study=await manual(page);
  const path=await study.locator('[data-supports]').getAttribute('d');
  await button(study,'Clear').click();await saved(page);
  await library(page);
  const cleared=await download(page,'Download current project');
  const {design:old}=await readProject(new Blob([cleared]));
  expect(old.layouts[0].poses[1]).toEqual([]);
  await button(page,'History').click();
  await expect(page.getByRole('region',{name:'Version history'})).toContainText('Top down, 0 ribs → Top down, 59 ribs');
  await button(page,'Restore comparison version').click();await saved(page);
  await expect((await preview(page)).locator('[data-supports]')).toHaveAttribute('d',path);
  await expect(page.getByRole('region',{name:'Version history'})).toContainText('No changes in the listed settings.');
  const legacy={settings:readSettings(design),art:[null,null],drafts:[{},{}],linked:false,posts:''};
  const file=Buffer.from(await writeProject(legacy,'Earlier file').arrayBuffer());
  expect(JSON.parse(file.subarray(12).toString()).version).toBe(1);
  await upload(page,file);
  const plain=await preview(page);
  await expect(plain.getByRole('checkbox')).not.toBeChecked();
  await expect(plain.getByRole('combobox')).toContainText('Upright');
  await expect(plain.locator('[data-supports]')).toHaveCount(0);
  await expect(page.locator('.project-row')).toHaveCount(2);
  await page.locator('.project-row').filter({hasText:'YES / NO'}).click();
  await expect((await preview(page)).locator('[data-supports]')).toHaveAttribute('d',path);
  await library(page);await upload(page,cleared);
  await expect(await preview(page)).toContainText('0 of 0 ribs');
});

test('a stale slot cannot silently export automatic ribs',async({page})=>{
  const study=await manual(page);
  await library(page);
  const bytes=await download(page,'Download current project');
  bytes.writeUInt32BE(299999,bytes.length-4);
  await upload(page,bytes);
  await preview(page);
  await expect(study.getByRole('alert')).toContainText('Saved ribs don’t match');
  await expect(button(study,'Download supported 3MF')).toBeDisabled();
  await button(study,'Use automatic layout').click();await saved(page);
  await expect(study).toContainText('60 of 60 ribs');
  await expect(button(study,'Download supported 3MF')).toBeEnabled();
  await expect(button(study,'Undo support edit')).toBeDisabled();
});

test('equivalent bed limits preserve exported geometry and History distinguishes moved ribs',async({page})=>{
  const study=await manual(page);
  const path=await study.locator('[data-supports]').getAttribute('d');
  const original=mesh(await download(page,'Download supported 3MF'));
  await library(page);
  const {design:snapshot}=await readProject(new Blob([await download(page,'Download current project')]));
  const layout=snapshot.layouts[0];
  const key=JSON.parse(layout.key);key[2].height=251;layout.key=JSON.stringify(key);
  await upload(page,Buffer.from(await writeProject(snapshot).arrayBuffer()));
  await preview(page);
  await expect(study.locator('[data-supports]')).toHaveAttribute('d',path);
  expect(mesh(await download(page,'Download supported 3MF')).equals(original)).toBe(true);
  await button(study,'Undo support edit').click();await saved(page);
  await button(study,'Remove').click();
  await study.getByRole('button',{name:/Remove rib 1 of 60/}).press('ArrowRight');
  await study.getByRole('button',{name:/Remove rib 2 of 60/}).press('Enter');
  await expect(study).toContainText('59 of 59 ribs');await saved(page);
  await expect(study.locator('[data-supports]')).not.toHaveAttribute('d',path);
  await page.locator('.project-row').first().locator('..').getByRole('button',{name:'History',exact:true}).first().click();
  const history=page.getByRole('region',{name:'Version history'});
  await history.getByRole('combobox',{name:'Compare with'}).click();
  await page.getByRole('option',{name:'Previous 2'}).click();
  await expect(history).toContainText('Support layout changed');
  await button(page,'Restore comparison version').click();await saved(page);
  await expect((await preview(page)).locator('[data-supports]')).toHaveAttribute('d',path);
});

test('previewing an oversized pose on a shorter printer cannot strand Top down ribs',async({page,browser,baseURL,isMobile})=>{
  const study=await manual(page);
  const original=mesh(await download(page,'Download supported 3MF'));
  await page.click('#printer summary');await page.fill('#printer-height','150');await page.press('#printer-height','Enter');
  await expect(study).toContainText('59 of 59 ribs');
  await study.getByRole('combobox').click();await page.getByRole('option',{name:/Left down/}).click();
  await expect(study).toContainText('too large for the bed');await saved(page);
  await expect(study.getByRole('button',{name:/Download .*3MF/})).toBeDisabled();
  await library(page);const file=await download(page,'Download current project');
  const other=await browser.newPage({baseURL,...(isMobile?devices['Pixel 7']:{})});
  try {
    await start(other,'/');await library(other);await upload(other,file);
    const restored=await preview(other);
    await restored.getByRole('combobox').click();await other.getByRole('option',{name:/Top down/}).click();
    await expect(restored).toContainText('59 of 59 ribs');
    expect(mesh(await download(other,'Download supported 3MF')).equals(original)).toBe(true);
  } finally {await other.close();}
});

test('upgrade offers ownerless tab edits only on matching reload and only applies them by choice',async({page})=>{
  await manual(page);
  const original=mesh(await download(page,'Download supported 3MF'));
  await library(page);
  const {design:snapshot}=await readProject(new Blob([await download(page,'Download current project')]));
  const layout=snapshot.layouts[0];
  const [,meshId,profile]=JSON.parse(layout.key);
  layout.key=JSON.stringify([meshId,{...profile,price:50,material:'PLA',density:1.24,infill:15}]);
  await page.evaluate(old=>{
    sessionStorage.removeItem('doubletake.current-layouts.v1');
    const [mesh,profile]=JSON.parse(old.key);
    const earlier={...old,key:JSON.stringify([mesh,{...profile,price:25}]),index:2,enabled:false,poses:{1:[20],2:[1]}};
    const equivalent={...earlier,key:JSON.stringify([mesh,{...profile,height:251}]),poses:{1:[10]}};
    sessionStorage.setItem('doubletake.supports.v1',JSON.stringify([{key:'broken'},old,equivalent,earlier]));
  },layout);
  await page.reload();await page.click('#edit');const study=await preview(page);
  await expect(study.getByRole('checkbox')).not.toBeChecked();
  await study.getByRole('checkbox').check();await saved(page);
  await expect(button(study,'Recover earlier supports')).toBeVisible();
  await page.reload();await page.click('#edit');await preview(page);
  await button(study,'Recover earlier supports').click();await saved(page);
  await expect(study.getByRole('combobox')).toContainText('Upright');
  await expect(study.getByRole('checkbox')).toBeChecked();
  await library(page);
  const recovered=await readProject(new Blob([await download(page,'Download current project')]));
  expect(recovered.design.layouts[0].poses).toEqual({...layout.poses,2:[1]});
  await library(page);
  await study.getByRole('combobox').click();await page.getByRole('option',{name:/Top down/}).click();
  await expect(study).toContainText('59 of 59 ribs');
  expect(mesh(await download(page,'Download supported 3MF')).equals(original)).toBe(true);
  await page.reload();await page.click('#edit');await preview(page);
  await expect(study).toContainText('59 of 59 ribs');
  await expect(button(study,'Recover earlier supports')).toHaveCount(0);
  delete snapshot.layouts;
  await library(page);await upload(page,Buffer.from(await writeProject(snapshot).arrayBuffer()));
  await preview(page);await expect(study.getByRole('checkbox')).not.toBeChecked();
  await expect(button(study,'Recover earlier supports')).toHaveCount(0);
});

test('recovering a second size after reload keeps both edits in the project',async({page})=>{
  const study=await manual(page);
  await page.fill('#millimeters','130');await page.press('#millimeters','Enter');
  await expect(study).toContainText('130.00 ×');
  await study.getByRole('combobox').click();await page.getByRole('option',{name:/Top down/}).click();
  await study.getByRole('checkbox').check();await button(study,'Clear').click();await saved(page);
  await library(page);
  const {design:snapshot}=await readProject(new Blob([await download(page,'Download current project')]));
  expect(snapshot.layouts).toHaveLength(2);
  await start(page,'/'+design);
  await page.evaluate(layouts=>{
    sessionStorage.removeItem('doubletake.current-layouts.v1');
    sessionStorage.setItem('doubletake.supports.v1',JSON.stringify(layouts.map(item=>({...item,key:JSON.stringify(JSON.parse(item.key).slice(1))}))));
  },snapshot.layouts);
  await page.reload();await page.click('#edit');await preview(page);
  await button(study,'Recover earlier supports').click();await expect(study).toContainText('59 of 59 ribs');await saved(page);
  await library(page);
  const project=async()=> (await readProject(new Blob([await download(page,'Download current project')]))).design;
  expect((await project()).layouts).toEqual(snapshot.layouts.slice(1));
  await page.fill('#millimeters','130');await page.press('#millimeters','Enter');await saved(page);
  await expect(button(study,'Recover earlier supports')).toBeVisible();
  await page.reload();await page.click('#edit');await preview(page);
  await button(study,'Recover earlier supports').click();await expect(study).toContainText('0 of 0 ribs');await saved(page);
  await library(page);expect((await project()).layouts).toEqual(snapshot.layouts);
});

test('an equivalent legacy bed fills a missing pose without displacing a sixth setup',async({page})=>{
  const study=await manual(page);await library(page);
  const project=async()=> (await readProject(new Blob([await download(page,'Download current project')]))).design;
  const [layout]=(await project()).layouts;
  const [tag,meshId,profile]=JSON.parse(layout.key);
  const layouts=[profile.layer,.01,.02,.03,.04,.05].map(layer=>({
    key:JSON.stringify([tag,meshId,{...profile,layer}]),index:3,enabled:false,poses:{1:[]}
  }));
  const legacy={key:JSON.stringify([meshId,{...profile,height:251}]),index:2,enabled:true,poses:{1:[20],2:[1]}};
  await page.evaluate(({layouts,legacy,tag})=>{
    sessionStorage.setItem('doubletake.supports.v1',JSON.stringify([legacy]));
    const pending=[JSON.stringify([tag,...JSON.parse(legacy.key)])];
    sessionStorage.setItem('doubletake.current-layouts.v1',JSON.stringify({url:location.href,layouts,pending}));
  },{layouts,legacy,tag});
  await page.reload();await page.click('#edit');await preview(page);
  await expect(button(study,'Recover earlier supports')).toBeVisible();
  await expect(study).not.toContainText('Recovery will leave out');
  await button(study,'Recover earlier supports').click();await saved(page);await library(page);
  expect((await project()).layouts).toEqual([{...layouts[0],poses:{1:[],2:[1]}},...layouts.slice(1)]);
  // A superseded recovery must not refresh the oldest Clear's eviction age.
  layouts.push(layouts.shift());
  await page.evaluate(({layouts,legacy,tag})=>{
    const pending=[JSON.stringify([tag,...JSON.parse(legacy.key)])];
    sessionStorage.setItem('doubletake.supports.v1',JSON.stringify([{...legacy,poses:{1:[20]}}]));
    sessionStorage.setItem('doubletake.current-layouts.v1',JSON.stringify({url:location.href,layouts,pending}));
  },{layouts,legacy,tag});
  await page.reload();await page.click('#edit');await preview(page);
  await button(study,'Recover earlier supports').click();await saved(page);await library(page);
  expect((await project()).layouts).toEqual(layouts);
});

test('partial recovery at capacity preserves project edits and retries pending poses after reload',async({page})=>{
  const study=await manual(page);await library(page);
  const edits=async()=> (await readProject(new Blob([await download(page,'Download current project')]))).design.layouts.filter(l=>Object.keys(l.poses).length);
  const [layout]=await edits();
  const [tag,meshId,profile]=JSON.parse(layout.key);
  const layouts=[profile.layer,.1,.12,.14,.16,.18].map(layer=>({
    key:JSON.stringify([tag,meshId,{...profile,layer}]),index:1,enabled:true,poses:{1:[]}
  }));
  const legacy=[.2,.3].map(layer=>({key:JSON.stringify([meshId,{...profile,layer}]),index:2,enabled:true,poses:{2:[1]}}));
  await page.evaluate(({layouts,legacy,tag})=>{
    sessionStorage.setItem('doubletake.supports.v1',JSON.stringify(legacy));
    const pending=legacy.map(item=>JSON.stringify([tag,...JSON.parse(item.key)]));
    sessionStorage.setItem('doubletake.current-layouts.v1',JSON.stringify({url:location.href,layouts,pending}));
  },{layouts,legacy,tag});
  await page.reload();await page.click('#edit');await preview(page);
  const recover=button(study,'Recover earlier supports');
  await expect(study).toContainText('Extra edits stay in this tab');await recover.click();await saved(page);
  await expect(recover).toBeDisabled();await library(page);
  expect(await edits()).toEqual([{...layouts[0],poses:{1:[],2:[1]}},...layouts.slice(1)]);
  await button(page,'Duplicate').first().click();
  await page.locator('.project-row').filter({hasText:'(copy)'}).click();await preview(page);
  await expect(study).toContainText('0 of 0 ribs');await expect(recover).toHaveCount(0);
  await library(page);await page.locator('.project-row').nth(1).click();await preview(page);await expect(recover).toBeDisabled();
  // A tab with its project pointer missing must still leave the owner's offer alone.
  await page.evaluate(()=>sessionStorage.removeItem('doubletake.saved-project.v1'));
  await page.reload();await page.click('#edit');await preview(page);await expect(recover).toBeDisabled();
  await study.getByRole('checkbox').uncheck();await saved(page);await library(page);
  await expect(page.locator('.project-row')).toHaveCount(4);
  await page.locator('.project-row').first().click();await preview(page);
  await expect(study.getByRole('checkbox')).not.toBeChecked();await expect(recover).toHaveCount(0);
  await library(page);await page.locator('.project-row').nth(2).click();await preview(page);
  await expect(study.getByRole('checkbox')).toBeChecked();await expect(recover).toBeDisabled();
  await page.getByRole('button',{name:/Safe Passage/}).click();await expect(recover).toHaveCount(0);
  await page.reload();await page.getByRole('button',{name:'Return to my work'}).first().click();
  await page.click('#edit');await preview(page);await expect(recover).toBeDisabled();
  await page.click('#printer summary');await page.fill('#printer-layer','0.1');await page.press('#printer-layer','Enter');
  await expect(study).toContainText('0.1 mm per layer');await button(study,'Restore automatic supports').click();await saved(page);
  await recover.click();await saved(page);await expect(recover).toHaveCount(0);await library(page);
  const result=await edits();expect(result).toHaveLength(6);
  expect(result.find(l=>JSON.parse(l.key)[2].layer===.3)?.poses).toEqual({2:[1]});
  expect(result).toEqual(expect.arrayContaining(layouts.slice(2)));
});

test('previewing a split at five leaves a free slot and resizing drops the old count',async({page})=>{
  const study=await manual(page);await library(page);
  const project=async()=> (await readProject(new Blob([await download(page,'Download current project')]))).design;
  const snapshot=await project(),layout=snapshot.layouts[0];
  layout.index=2;layout.poses[2]=[0,1];
  for (const layer of [.01,.02,.03,.04]) {
    const key=JSON.parse(layout.key);key[2].layer=layer;
    snapshot.layouts.push({...layout,key:JSON.stringify(key)});
  }
  await upload(page,Buffer.from(await writeProject(snapshot).arrayBuffer()));await preview(page);
  await page.click('#printer summary');await page.fill('#printer-width','180');await page.press('#printer-width','Enter');
  await expect(study).toContainText('2 of 2 ribs');
  await study.getByRole('combobox').click();await page.getByRole('option',{name:/Right down/}).click();await saved(page);
  const edits=async()=> (await project()).layouts.filter(l=>Object.keys(l.poses).length);
  expect(await edits()).toEqual(snapshot.layouts);
  await page.fill('#millimeters','130');await page.press('#millimeters','Enter');await expect(study).toContainText('130.00');
  await button(study,'Clear').click();await saved(page);
  expect((await edits()).slice(1)).toEqual(snapshot.layouts);
  await page.fill('#millimeters','140');await page.press('#millimeters','Enter');await saved(page);
  await page.locator('.project-row').first().locator('..').getByRole('button',{name:'History',exact:true}).first().click();
  await expect(page.getByRole('region',{name:'Version history'})).toContainText(/Support setup: Not recorded → .+, 0 ribs/);
});

test('a partial bed rotation warns only when the selected pose needs another setup',async({page})=>{
  const study=await manual(page);await library(page);
  const project=async()=> (await readProject(new Blob([await download(page,'Download current project')]))).design;
  const snapshot=await project(),layout=snapshot.layouts[0];
  layout.index=2;layout.poses[2]=[0,1];layout.poses[3]=[];
  for (const height of [1,2,3,4,5]) {
    const key=JSON.parse(layout.key);key[2].layer=height/100;
    snapshot.layouts.push({...layout,key:JSON.stringify(key)});
  }
  await upload(page,Buffer.from(await writeProject(snapshot).arrayBuffer()));await preview(page);
  await expect(study).toContainText('2 of 2 ribs');
  await page.click('#printer summary');await page.fill('#printer-width','180');await page.press('#printer-width','Enter');
  const warning='Editing here will replace the oldest one';
  await expect(study).toContainText('2 of 2 ribs');await expect(study).not.toContainText(warning);
  await study.getByRole('combobox').click();await page.getByRole('option',{name:/Right down/}).click();
  await expect(study).toContainText('0 of 0 ribs');await saved(page);
  const {summary,history}=await page.evaluate(async()=>{
    const request=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
    const db=await request(indexedDB.open('doubletake-projects'));
    const cards=await request(db.transaction('cards').objectStore('cards').getAll());db.close();
    return cards.find(card=>card.summary.supports?.startsWith('Right down'));
  });
  expect(summary.supports).toBe('Right down, on');
  expect(summary.ribPlacement).toBe(history[0].summary.ribPlacement);
  await button(study,'Restore automatic supports').click();await saved(page);
  layout.poses={...layout.poses};delete layout.poses[3];
  expect((await project()).layouts.filter(l=>Object.keys(l.poses).length)).toEqual(snapshot.layouts);
  await button(study,'Undo support edit').click();await expect(study).toContainText('0 of 0 ribs');await saved(page);
  await expect(study).not.toContainText(warning);
  layout.poses[3]=[];
  expect((await project()).layouts.filter(l=>Object.keys(l.poses).length)).toEqual(snapshot.layouts);
  await study.getByRole('combobox').click();await page.getByRole('option',{name:/Top down/}).click();
  await expect(study).toContainText('Turned 90°');await expect(study).toContainText(warning);await saved(page);
  expect((await project()).layouts.filter(l=>Object.keys(l.poses).length)).toEqual(snapshot.layouts);
  await button(study,'Clear').click();await expect(study).toContainText('oldest of 6 edited setups was replaced');await saved(page);
  expect((await project()).layouts.map(l=>l.key)).not.toContain(snapshot.layouts.at(-1).key);
});

test('eviction reconciles visited and unvisited orientations with the reopened export',async({page})=>{
  const study=await manual(page);await library(page);
  const {design:snapshot}=await readProject(new Blob([await download(page,'Download current project')]));
  const layout=snapshot.layouts[0];layout.index=3;layout.poses[2]=[];layout.poses[3]=[];
  for (const layer of [.1,.12,.14,.16,.18]) {
    const key=JSON.parse(layout.key);key[2].layer=layer;
    snapshot.layouts.unshift({...layout,key:JSON.stringify(key)});
  }
  await upload(page,Buffer.from(await writeProject(snapshot).arrayBuffer()));await preview(page);
  await page.click('#printer summary');await page.fill('#printer-width','180');await page.press('#printer-width','Enter');
  await expect(study).toContainText('Saved ribs aren’t applied for Top down');
  const select=async name=>{
    await study.getByRole('combobox').click();await page.getByRole('option',{name}).click();
  };
  await expect(study.getByRole('combobox')).toContainText('Right down');await expect(study).toContainText('0 of 0 ribs');
  await select(/Top down/);await button(study,'Clear').click();await saved(page);
  await expect(study).toContainText('oldest of 6 edited setups was replaced');
  const exports=[];
  for (const pose of [/Right down/,/Left down/]) {
    await select(pose);await expect(button(study,'Undo support edit')).toBeDisabled();
    await expect(study.locator('[data-supports]')).toBeVisible();
    await expect(study).toContainText('automatic ribs instead of your saved edits');
    exports.push(mesh(await download(page,'Download with automatic ribs')));
  }
  await select(/Top down/);await expect(button(study,'Undo support edit')).toBeEnabled();
  await study.locator('> summary').click();await preview(page);
  for (const pose of [/Right down/,/Left down/]) {
    await select(pose);await expect(study.locator('[data-supports]')).toBeVisible();
    expect(mesh(await download(page,'Download with automatic ribs')).equals(exports.shift())).toBe(true);
  }
});

for (const scenario of ['immediately','after edits in a surviving setup','after another Undo frees the slot']) test(`Undo restores the evicted setup in order ${scenario}`,async({page})=>{
  const study=await manual(page);await library(page);
  const project=async()=> (await readProject(new Blob([await download(page,'Download current project')]))).design;
  const snapshot=await project(),layout=snapshot.layouts[0];
  const editSurvivor=scenario==='after edits in a surviving setup';
  const keepsSlot=scenario==='after another Undo frees the slot';
  layout.index=2;layout.poses[2]=[0,1];layout.poses[3]=[];
  for (const layer of [.1,.12,.14,.16,.18]) {
    const key=JSON.parse(layout.key);key[2].layer=layer;
    snapshot.layouts.unshift({...layout,key:JSON.stringify(key)});
  }
  if (editSurvivor) {
    // This setup can supply Right down, but not the newly rotated Top down.
    const key=JSON.parse(layout.key);key[2].height=251;
    snapshot.layouts[3]={...layout,key:JSON.stringify(key),poses:{3:[0,1]}};
  }
  await upload(page,Buffer.from(await writeProject(snapshot).arrayBuffer()));await preview(page);
  await page.click('#printer summary');await page.fill('#printer-width','180');await page.press('#printer-width','Enter');
  const select=async name=>{
    await study.getByRole('combobox').click();await page.getByRole('option',{name}).click();
  };
  const edits=async()=> (await project()).layouts.filter(item=>Object.keys(item.poses).length);
  const undo=button(study,'Undo support edit');
  const warning='Editing here will replace the oldest one';
  await expect(study).toContainText('2 of 2 ribs');
  const original=mesh(await download(page,'Download supported 3MF'));
  await select(/Top down/);await expect(study).toContainText(warning);
  await button(study,'Clear').click();await expect(study).toContainText('oldest of 6 edited setups was replaced');await saved(page);
  const [newSetup,...retained]=await edits();
  expect(retained).toEqual(snapshot.layouts.slice(0,-1));
  let surviving=retained;
  if (editSurvivor) {
    await select(/Right down/);await expect(study).toContainText('2 of 2 ribs');
    await button(study,'Clear').click();await select(/Top down/);
    surviving=[{...retained[3],poses:{3:[]}},...retained.filter((_,i)=>i!==3)];
  }
  if (keepsSlot) {
    await study.getByRole('button',{name:/Add rib 1 of/}).press('Enter');
    await expect(study).toContainText('1 of 1 ribs');
    await select(/Left down/);await button(study,'Clear').click();
    await select(/Top down/);await undo.click();
    await expect(study).toContainText('0 of 0 ribs');await saved(page);
    expect(await edits()).toEqual([{...newSetup,poses:{1:[],2:[]}},...retained]);
  }
  await undo.click();await expect(study).toContainText('43 of 43 ribs');await saved(page);
  await expect(undo).toBeDisabled();
  const pending='The replaced setup will return when an edited setup slot opens';
  if (keepsSlot) {
    await expect(study).toContainText(pending);
    expect(await edits()).toEqual([{...newSetup,poses:{2:[]}},...retained]);
    await select(/Left down/);await expect(study).toContainText('0 of 0 ribs');
    await undo.click();await expect(study).toContainText('2 of 2 ribs');await saved(page);
  }
  await expect(study).not.toContainText(pending);
  expect(await edits()).toEqual([...surviving,layout]);
  if (editSurvivor) {
    await select(/Right down/);await expect(study).toContainText('0 of 0 ribs');
    await expect(undo).toBeEnabled();
  }
  await select(/Left down/);await expect(study).toContainText('2 of 2 ribs');
  expect(mesh(await download(page,'Download supported 3MF')).equals(original)).toBe(true);
  await study.locator('> summary').click();await preview(page);
  await expect(study).toContainText('2 of 2 ribs');
  expect(mesh(await download(page,'Download supported 3MF')).equals(original)).toBe(true);
  await select(/Top down/);await expect(study).toContainText(warning);
  await button(study,'Clear').click();await saved(page);
  expect((await edits()).slice(1)).toEqual(surviving);
});

for (const scenario of ['with a return address','without a return address','before the history retry']) test(`support-only example edits survive reload ${scenario}`,async({page})=>{
  const broken=scenario!=='with a return address';
  await start(page,broken?'/?message1=YES&message2=NO&artwork=1':'/'+design);await button(page,'Echo / Quiet').click();
  if (!await page.locator('#print-check').evaluate(el=>el.open)) await page.click('#print-check > summary');
  const study=await preview(page);
  const throttled=scenario==='before the history retry';
  if (throttled) await page.evaluate(()=>{
    const replace=history.replaceState.bind(history);
    history.replaceState=()=>{
      history.replaceState=replace;
      // Keep the retry behind the reload even on a busy test machine.
      const schedule=window.setTimeout;
      window.setTimeout=(fn,delay,...args)=>{
        window.setTimeout=schedule;
        return schedule(fn,delay+60000,...args);
      };
      throw new DOMException('Throttled','SecurityError');
    };
  });
  await study.getByRole('combobox').click();await page.getByRole('option',{name:/Right down/}).click();
  await study.getByRole('checkbox').check();await button(study,'Clear').click();
  await expect(study).toContainText('0 of 0 ribs');
  expect(await page.evaluate(()=>history.state.doubletakeReturn.customized)).toBe(!throttled);
  await page.reload();await page.click('#edit');
  if (!await page.locator('#print-check').evaluate(el=>el.open)) await page.click('#print-check > summary');
  await preview(page);
  await expect(study).toContainText('0 of 0 ribs');
  let prompt;
  page.once('dialog',dialog=>{prompt=dialog.message();return dialog.dismiss();});
  await page.getByRole('button',{name:/Safe Passage/}).click();
  expect(prompt).toContain('Replace your edits');await expect(study).toContainText('0 of 0 ribs');
  if (broken) {
    expect(prompt).not.toContain('original work');
    page.once('dialog',dialog=>dialog.accept());
    await page.getByRole('button',{name:/Safe Passage/}).click();
    await expect(page.getByRole('button',{name:'Return to my work'})).toHaveCount(0);
  }
});

test('pending and fallback exports identify which ribs will print',async({page})=>{
  const study=await manual(page);
  await page.addInitScript(()=>{
    const post=Worker.prototype.postMessage;
    Worker.prototype.postMessage=function(message,...rest) {
      if (message.supported && !message.save && !window.releasePlan) {
        window.releasePlan=()=>post.call(this,message,...rest);
      } else post.call(this,message,...rest);
    };
  });
  await page.reload();await page.click('#edit');await preview(page);
  await expect(button(study,'Planning supports…')).toBeDisabled();
  await expect(study).not.toContainText('without ribs');
  await page.evaluate(()=>window.releasePlan());
  await expect(study).toContainText('59 of 59 ribs');
  await expect(study).toContainText('10.80, 21.80, 32.80, 43.80, 66.00 mm');
  const original=mesh(await download(page,'Download supported 3MF'));
  await page.click('#printer summary');await page.fill('#printer-layer','0.3');await page.press('#printer-layer','Enter');
  await expect(study).toContainText('0.3 mm per layer');
  await study.getByRole('button',{name:/Preview top down/}).click();
  await expect(study).toContainText('60 of 60 ribs');
  const automatic=mesh(await download(page,'Download with automatic ribs'));
  expect(automatic.toString().match(/<triangle /g)).toHaveLength(4896+60*12);
  await page.fill('#printer-layer','0.2');await page.press('#printer-layer','Enter');
  await expect(study).toContainText('59 of 59 ribs');
  expect(mesh(await download(page,'Download supported 3MF')).equals(original)).toBe(true);
});

test('a preview preference at another size keeps the saved layout warning',async({page})=>{
  const study=await manual(page);
  await page.fill('#millimeters','130');await page.press('#millimeters','Enter');
  await expect(study).toContainText('130.00');
  const warning='Other layouts are saved for a different shape or size';
  await expect(study).toContainText(warning);
  await study.getByRole('checkbox').uncheck();await saved(page);
  await study.locator('> summary').click();await preview(page);
  await expect(study).toContainText(warning);
  await study.getByRole('checkbox').check();await expect(study).toContainText(warning);
  await button(study,'Clear').click();await expect(study).not.toContainText(warning);
  await button(study,'Undo support edit').click();await expect(study).toContainText(warning);
  await page.fill('#millimeters','198');await page.press('#millimeters','Enter');
  await expect(study).toContainText('59 of 59 ribs');await expect(study).not.toContainText(warning);
});

test('a preview preference still explains how to recover another orientation',async({page})=>{
  const study=await manual(page);
  await page.click('#printer summary');await page.fill('#printer-layer','0.3');await page.press('#printer-layer','Enter');
  await expect(study).toContainText('0.3 mm per layer');
  await study.getByRole('checkbox').check();await saved(page);
  await page.reload();await page.click('#edit');await preview(page);
  await expect(study.getByRole('combobox')).toContainText('Upright');
  await expect(study).toContainText('Saved ribs aren’t applied for Top down');
  await expect(study).toContainText('0.2 mm layers');
});
