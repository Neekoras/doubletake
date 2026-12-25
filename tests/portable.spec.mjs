import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { readProject, writeProject } from '../site/portable.mjs';
import { readSettings } from '../site/settings.mjs';

const button = (page, name) => page.getByRole('button', {name, exact: true});
const picker = page => page.getByLabel('Choose Doubletake project');
const saved = page => expect(page.locator('.editor small')).toHaveText('Saved on this device');

async function openLibrary(page, search = '') {
  await page.goto(`/${search}`);
  await page.click('#edit');
  await page.getByText('My projects', {exact: true}).click();
}

const upload = (page, buffer) => picker(page).setInputFiles({name: 'fixture.doubletake', mimeType: 'application/octet-stream', buffer});

async function download(page, name) {
  const [file] = await Promise.all([page.waitForEvent('download'), button(page, name).click()]);
  expect(file.suggestedFilename()).toMatch(/\.doubletake$/);
  return readFile(await file.path());
}

async function fixture(overrides = {}) {
  const design = {settings: readSettings('message1=ARCHIVE&message2=FILE'), art: [null, null], drafts: [{}, {}], linked: true, posts: '', ...overrides};
  return Buffer.from(await writeProject(design, 'Proof file').arrayBuffer());
}

function editManifest(buffer, change) {
  const leading = Buffer.from(buffer.subarray(0, 12));
  const previousEnd = 12 + leading.readUInt32BE(8);
  const manifest = JSON.parse(buffer.subarray(12, previousEnd).toString());
  change(manifest);
  const header = Buffer.from(JSON.stringify(manifest));
  leading.writeUInt32BE(header.length, 8);
  return Buffer.concat([leading, header, buffer.subarray(previousEnd)]);
}

for (const scenario of ['a project','an example','a reloaded example','a reloaded example before preview','a stale example before preview']) test(`Save as new retains the initial support label for ${scenario}`,async({page})=>{
  const example=scenario!=='a project',stale=scenario.includes('stale');
  await openLibrary(page,'?message1=YES&message2=NO&smooth=false&target=0:198');
  const study=page.locator('#layer-study');
  if (example) {
    await button(page,'Echo / Quiet').click();
    if (!await page.locator('#print-check').evaluate(el=>el.open)) await page.click('#print-check > summary');
  }
  await study.locator('> summary').click();
  if (example) {
    await study.getByRole('combobox').click();await page.getByRole('option',{name:/Right down/}).click();
    await study.getByRole('checkbox').check();await button(study,'Clear').click();
    await expect(study).toContainText('0 of 0 ribs');
    if (stale) await page.evaluate(()=>{
      const key='doubletake.example-layouts.v1';
      const cached=JSON.parse(sessionStorage.getItem(key));
      cached.layouts[0].poses[3]=[299999];
      sessionStorage.setItem(key,JSON.stringify(cached));
    });
    if (scenario.includes('reloaded') || stale) {
      await page.reload();await page.click('#edit');
    }
    if (scenario==='a reloaded example') {
      if (!await page.locator('#print-check').evaluate(el=>el.open)) await page.click('#print-check > summary');
      await study.locator('> summary').click();await expect(study).toContainText('0 of 0 ribs');
    }
  } else {
    await study.getByRole('button',{name:/Preview top down/}).click();
    await study.getByRole('checkbox').check();await button(study,'Remove').click();
    await study.getByRole('button',{name:/Remove rib 1 of/}).press('Enter');await saved(page);
  }
  const library=page.getByText('My projects',{exact:true});
  if (!await picker(page).count()) await library.click();
  await button(page,'Save as new project').click();await saved(page);
  if (scenario.endsWith('before preview')) {
    await openLibrary(page,'?message1=OTHER');
    await page.locator('.project-row').filter({hasText:'ECHO'}).click();
    await expect(page.locator('#message1')).toHaveValue('ECHO');
  }
  if (!await page.locator('#print-check').evaluate(el=>el.open)) await page.click('#print-check > summary');
  if (!await study.evaluate(el=>el.open)) await study.locator('> summary').click();
  if (stale) {
    await expect(study.getByRole('alert')).toContainText('Saved ribs don’t match');
    await expect(button(study,'Download supported 3MF')).toBeDisabled();
  } else await expect(study).toContainText(example?'0 of 0 ribs':'59 of 59 ribs');
  if (example) await study.getByRole('checkbox').uncheck();
  else await button(study,'Clear').click();
  await saved(page);
  if (!await picker(page).count()) await library.click();
  await button(page,'History').first().click();
  await expect(page.getByRole('region',{name:'Version history'})).toContainText(example?
    `Right down, off → Right down, ${stale?'on':'0 ribs'}`:'Top down, 0 ribs → Top down, 59 ribs');
});

test('History compares actual rib sets and keeps counts on finish edits',async({page})=>{
  await openLibrary(page,'?message1=YES&message2=NO&smooth=false&target=0:198');
  const study=page.locator('#layer-study');
  await study.locator('> summary').click();
  await study.getByRole('button',{name:/Preview top down/}).click();
  await study.getByRole('checkbox').check();await button(study,'Remove').click();
  await study.getByRole('button',{name:/Remove rib 1 of/}).press('Enter');await saved(page);
  const {design}=await readProject(new Blob([await download(page,'Download current project')]));
  await page.getByText('Finish options',{exact:true}).click();await page.fill('#color','#2266cc');await saved(page);
  await button(page,'History').first().click();
  const history=page.getByRole('region',{name:'Version history'});
  await expect(history).toContainText('#2266cc');
  await expect.soft(history).not.toContainText('Support setup:');
  await page.click('#printer summary');await page.fill('#printer-layer','0.3');await page.press('#printer-layer','Enter');
  await expect(study).toContainText('0.3 mm per layer');
  await page.fill('#color','#dd8822');await saved(page);
  await expect(history).toContainText('#dd8822');
  await expect(history).toContainText('Support setup: Not recorded → Top down, 59 ribs');
  await page.fill('#printer-layer','0.2');await page.press('#printer-layer','Enter');
  await expect(study).toContainText('59 of 59 ribs');
  await page.fill('#color','#113355');await saved(page);
  await expect(history).toContainText('#113355');
  await history.getByRole('combobox',{name:'Compare with'}).click();
  await page.getByRole('option',{name:'Previous 1'}).click();
  await expect(history).toContainText('Support setup: Top down, 59 ribs → Not recorded');
  const first=[18,19,25,31,36,47,48,54,55,56],second=[11,12,18,34,35,38,49,51,56,59];
  const placements=[];
  for (const ids of [first,second,[...first].reverse()]) {
    design.layouts[0].poses[1]=ids;
    await upload(page,await fixture(design));await expect(page.getByText('Opened the imported project.')).toBeVisible();await saved(page);
    await expect(study).toContainText('10 of 10 ribs');
    placements.push(await page.evaluate(async()=>{
      const read=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
      const db=await read(indexedDB.open('doubletake-projects'));
      const cards=await read(db.transaction('cards').objectStore('cards').getAll());db.close();
      return cards.sort((a,b)=>b.updated-a.updated)[0].summary.ribPlacement;
    }));
  }
  expect.soft(placements[0]).not.toBe(placements[1]);
  expect(placements[0]).toBe(placements[2]);
});

test('History restores each edited size after a detour and a project reopen',async({page})=>{
  await openLibrary(page,'?message1=YES&message2=NO&smooth=false&target=0:198');
  const study=page.locator('#layer-study');await study.locator('> summary').click();
  await study.getByRole('button',{name:/Preview top down/}).click();await study.getByRole('checkbox').check();
  await button(study,'Remove').click();await study.getByRole('button',{name:/Remove rib 1 of/}).press('Enter');await saved(page);
  const resize=async width=>{
    await page.fill('#millimeters',width);await page.press('#millimeters','Enter');
    await expect(study).toContainText(width+'.00');await saved(page);
  };
  await resize('130');await resize('198');await expect(study).toContainText('59 of 59 ribs');
  await button(page,'History').first().click();
  const history=page.getByRole('region',{name:'Version history'});
  await expect(history).toContainText('Top down, 59 ribs → Not recorded');
  await resize('130');await button(study,'Clear').click();await saved(page);
  await openLibrary(page,'?target=0:198');await page.locator('.project-row').filter({hasText:'YES'}).click();
  await expect(page.locator('#message1')).toHaveValue('YES');await study.locator('> summary').click();
  await resize('198');await expect(study).toContainText('59 of 59 ribs');
  await page.getByText('My projects',{exact:true}).click();await button(page,'History').first().click();
  await expect(history).toContainText(/Top down, 59 ribs → .+, 0 ribs/);
});

test('History matches the active pose across equivalent beds and other printer previews',async({page})=>{
  await openLibrary(page,'?message1=YES&message2=NO&smooth=false&target=0:198');
  const study=page.locator('#layer-study');await study.locator('> summary').click();
  const top=study.getByRole('button',{name:/Preview top down/});
  await top.click();await study.getByRole('checkbox').check();await button(study,'Remove').click();
  await study.getByRole('button',{name:/Remove rib 1 of/}).press('Enter');await saved(page);
  await page.click('#printer summary');await page.getByText('Finish options',{exact:true}).click();
  const printer=async(field,value)=>{
    await page.fill('#printer-'+field,value);await page.press('#printer-'+field,'Enter');
  };
  await printer('height','251');await expect(study).toContainText('59 of 59 ribs');
  await page.fill('#color','#2266cc');await saved(page);await button(page,'History').first().click();
  const history=page.getByRole('region',{name:'Version history'});
  await expect(history).toContainText('#2266cc');await expect.soft(history).not.toContainText('Support setup:');
  await printer('layer','0.3');await expect(study).toContainText('0.3 mm per layer');
  await top.click();await study.getByRole('checkbox').check();await saved(page);
  await printer('layer','0.2');await expect(study).toContainText('59 of 59 ribs');
  await page.fill('#color','#113355');await saved(page);await expect(history).toContainText('#113355');
  await history.getByRole('combobox',{name:'Compare with'}).click();
  await page.getByRole('option',{name:'Previous 1'}).click();
  await expect(history).toContainText('Support setup: Top down, 59 ribs → Top down, on');
});

test('reopening a project carries counts through price changes but not a new layer height',async({page})=>{
  await openLibrary(page,'?message1=YES&message2=NO&smooth=false&target=0:198');
  const study=page.locator('#layer-study');
  await study.locator('> summary').click();
  await study.getByRole('button',{name:/Preview top down/}).click();
  await study.getByRole('checkbox').check();await button(study,'Clear').click();await saved(page);
  for (const [field,value,color] of [['price','40','#2266cc'],['layer','0.3','#dd8822'],['layer','0.2','#113355']]) {
    await openLibrary(page,'?target=0:198');
    await page.click('#printer summary');await page.fill('#printer-'+field,value);await page.press('#printer-'+field,'Enter');
    await page.locator('.project-row').filter({hasText:'YES'}).click();await expect(page.locator('#message1')).toHaveValue('YES');
    await page.getByText('Finish options',{exact:true}).click();await page.fill('#color',color);await saved(page);
    await page.getByText('My projects',{exact:true}).click();await button(page,'History').first().click();
    const history=page.getByRole('region',{name:'Version history'});
    await expect(history).toContainText(color);
    if (field==='price') await expect(history).not.toContainText('Support setup:');
    else if (value==='0.3') await expect(history).toContainText('Support setup: Not recorded → Top down, 0 ribs');
    else await expect(history).toContainText('Support setup: Top down, 0 ribs → Not recorded');
  }
});

test('restoring an older layout checks the active printer without changing the archived label',async({page})=>{
  await openLibrary(page,'?message1=YES&message2=NO&smooth=false&target=0:198');
  const study=page.locator('#layer-study');await study.locator('> summary').click();
  await study.getByRole('button',{name:/Preview top down/}).click();await study.getByRole('checkbox').check();
  await button(study,'Remove').click();await study.getByRole('button',{name:/Remove rib 1 of/}).press('Enter');await saved(page);
  await button(study,'Clear').click();await saved(page);
  await page.click('#printer summary');await page.fill('#printer-layer','0.3');await page.press('#printer-layer','Enter');
  await expect(study).toContainText('0.3 mm per layer');
  await button(page,'History').first().click();
  const history=page.getByRole('region',{name:'Version history'});
  await expect(history).toContainText('Top down, 0 ribs → Top down, 59 ribs');
  await button(page,'Restore comparison version').click();await saved(page);
  await expect(study).toContainText('Saved ribs aren’t applied for Top down');
  await expect(history).toContainText('Not recorded → Top down, 59 ribs');
  await page.fill('#printer-layer','0.2');await page.press('#printer-layer','Enter');
  await expect(study).toContainText('59 of 59 ribs');
});

test('History labels imported selections without claiming they apply to the current printer',async({page})=>{
  await openLibrary(page,'?message1=YES&message2=NO&smooth=false&target=0:198');
  const study=page.locator('#layer-study');
  await study.locator('> summary').click();
  await study.getByRole('button',{name:/Preview top down/}).click();
  await study.getByRole('checkbox').check();await button(study,'Remove').click();
  await study.getByRole('button',{name:/Remove rib 1 of/}).press('Enter');await saved(page);
  const {design}=await readProject(new Blob([await download(page,'Download current project')]));
  await page.click('#printer summary');await page.fill('#printer-layer','0.3');await page.press('#printer-layer','Enter');
  await expect(study).toContainText('0.3 mm per layer');
  await upload(page,await fixture(design));await expect(page.getByText('Opened the imported project.')).toBeVisible();await saved(page);
  await expect(study).toContainText('Saved ribs aren’t applied for Top down');
  await page.getByText('Finish options',{exact:true}).click();await page.fill('#color','#2266cc');await saved(page);
  await button(page,'History').first().click();
  const history=page.getByRole('region',{name:'Version history'});
  await expect(history).toContainText('Not recorded → Imported file: 59 saved ribs (check preview)');
  await expect(history).not.toContainText('Support layout changed');
});

for (const height of [250,251]) test(`matching imported ribs keep their neutral label on finish and Save as new at ${height} mm`,async({page})=>{
  await openLibrary(page,'?message1=YES&message2=NO&smooth=false&target=0:198');
  const study=page.locator('#layer-study');await study.locator('> summary').click();
  await study.getByRole('button',{name:/Preview top down/}).click();await study.getByRole('checkbox').check();
  await button(study,'Remove').click();await study.getByRole('button',{name:/Remove rib 1 of/}).press('Enter');await saved(page);
  await upload(page,await download(page,'Download current project'));
  await expect(page.getByText('Opened the imported project.')).toBeVisible();await saved(page);
  await expect(study).toContainText('59 of 59 ribs');
  if (height!==250) {
    await page.click('#printer summary');await page.fill('#printer-height',String(height));await page.press('#printer-height','Enter');
    await expect(study).toContainText('59 of 59 ribs');
  }
  await page.getByText('Finish options',{exact:true}).click();await page.fill('#color','#2266cc');await saved(page);
  await button(page,'History').first().click();const history=page.getByRole('region',{name:'Version history'});
  await expect(history).toContainText('#2266cc');await expect(history).not.toContainText('Support setup:');
  await button(page,'Save as new project').click();await saved(page);
  await expect(study).toContainText('59 of 59 ribs');await button(study,'Clear').click();await saved(page);
  if (!await picker(page).count()) await page.getByText('My projects',{exact:true}).click();
  await button(page,'History').first().click();
  await expect(history).toContainText('Top down, 0 ribs → Imported file: 59 saved ribs (check preview)');
});

test('History ignores setup recency after Clear and Undo',async({page})=>{
  await openLibrary(page,'?message1=YES&message2=NO&smooth=false&target=0:198');
  const study=page.locator('#layer-study');
  await study.locator('> summary').click();
  await study.getByRole('button',{name:/Preview top down/}).click();
  await study.getByRole('checkbox').check();await button(study,'Clear').click();await saved(page);
  const {design}=await readProject(new Blob([await download(page,'Download current project')]));
  const layout=design.layouts[0];layout.poses[1]=[0,1];
  const key=JSON.parse(layout.key);key[2].layer=.3;
  design.layouts.unshift({...layout,key:JSON.stringify(key),poses:{1:[]}});
  await upload(page,await fixture(design));await expect(page.getByText('Opened the imported project.')).toBeVisible();await saved(page);
  if (!await study.evaluate(el=>el.open)) await study.locator('> summary').click();
  await expect(study).toContainText('2 of 2 ribs');
  await button(study,'Clear').click();await saved(page);
  await button(study,'Undo support edit').click();await saved(page);await expect(study).toContainText('2 of 2 ribs');
  await button(page,'History').first().click();
  const history=page.getByRole('region',{name:'Version history'});
  await expect(history).toContainText('Support layout changed');
  await history.getByRole('combobox',{name:'Compare with'}).click();
  await page.getByRole('option',{name:'Previous 2'}).click();
  await expect(history).toContainText('Previous 2');
  await expect(history).toContainText('Imported file: 2 saved layouts (check preview)');
  await expect(history).not.toContainText('Support layout changed');
});

test('portable photo round trip retains editable pixels and a new project identity', async ({page}) => {
  await page.goto('/?message1=BEFORE&message2=NO');
  await page.click('#edit');
  await button(page, 'Front artwork').click();
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 72;
    canvas.height = 96;
    canvas.getContext('2d').fillRect(10, 11, 38, 68);
    return canvas.toDataURL().split(',')[1];
  });
  await page.getByLabel('Choose photo').setInputFiles({name: 'private.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64')});
  await button(page, 'Smooth edges').click();
  await page.getByRole('slider', {name: 'Detail'}).press('ArrowRight');
  const canvas = page.locator('[data-tool]');
  await canvas.click({position: {x: 12, y: 12}});
  const pixels = () => canvas.evaluate(node => [100, 260, 384, 608].map(x =>
    [...node.getContext('2d').getImageData(x, 384, 1, 1).data]));
  const before = await pixels();
  expect(before.some(pixel => pixel[3] === 255)).toBe(true);
  await button(page, 'Use front').click();
  await saved(page);
  const url = page.url();
  expect(new URL(url).hash).toMatch(/^#art=1\./);
  await page.getByText('My projects', {exact: true}).click();
  await button(page, 'Rename').click();
  await page.getByLabel('Project name').fill('Photo proof');
  await button(page, 'Save').click();
  await expect(button(page, 'Photo proof')).toBeVisible();
  const file = await download(page, 'Download');

  await openLibrary(page, '?message1=OTHER&message2=NO');
  const requests = [];
  page.on('request', request => requests.push(request));
  await upload(page, file);
  await expect(page.getByText('Opened the imported project.')).toBeVisible();
  await saved(page);
  await expect(page.locator('.project-row')).toHaveCount(2);
  await expect(page).toHaveURL(url);
  expect(requests.every(request => request.method() === 'GET' && new URL(request.url()).origin === new URL(url).origin)).toBe(true);

  await openLibrary(page, '?message1=REOPEN&message2=NO');
  await button(page, 'Photo proof').first().click();
  await button(page, 'Edit Front silhouette').click();
  await expect(button(page, 'Smooth edges')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('slider', {name: 'Detail'})).toHaveAttribute('aria-valuenow', '51');
  await expect(button(page, 'Show original photo')).toBeVisible();
  expect(await pixels()).toEqual(before);
  await page.keyboard.press('Escape');
  await button(page, 'Front text').click();
  await expect(page.locator('#message1')).toHaveValue('BEFORE');
  await button(page, 'Front artwork').click();
  await expect(button(page, 'Show original photo')).toBeVisible();
});

test('history compares bounded automatic checkpoints and restores without overwriting the current version', async ({page}, info) => {
  await openLibrary(page, '?message1=FIRST&message2=NO');
  for (const word of ['ALPHA', 'BETA', 'GAMMA', 'DELTA', 'EPSILON', 'ZETA', 'ETA']) {
    await page.locator('#message1').fill(word);
    await saved(page);
  }
  await button(page, 'History').click();
  const history = page.getByRole('region', {name: 'Version history'});
  const first = history.getByRole('combobox', {name: 'First version', exact: true});
  const compare = history.getByRole('combobox', {name: 'Compare with', exact: true});
  await expect(history.getByText('Front text: ETA → ZETA')).toBeVisible();
  await compare.click();
  await expect(page.getByRole('option')).toHaveCount(6);
  await page.getByRole('option', {name: 'Previous 5'}).click();
  await expect(history.getByText('Front text: ETA → BETA')).toBeVisible();
  await first.press('Enter');
  await page.getByRole('option', {name: 'Previous 3'}).click();
  await expect(history.getByText('Front text: DELTA → BETA')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await history.screenshot({path: info.outputPath('version-comparison.png')});
  await button(page, 'Restore comparison version').click();
  await expect(page.locator('#message1')).toHaveValue('BETA');
  await saved(page);

  await openLibrary(page, '?message1=REOPEN&message2=NO');
  await expect(page.locator('.project-row')).toHaveCount(1);
  await button(page, 'History').click();
  await expect(history.getByText('Front text: BETA → ETA')).toBeVisible();
  await button(page, 'Restore comparison version').click();
  await expect(page.locator('#message1')).toHaveValue('ETA');
  await saved(page);
});

test('invalid files and unmatched post recipes leave the current design untouched', async ({page}) => {
  await openLibrary(page, '?message1=SAFE&message2=NO');
  const file = await fixture();
  await upload(page, editManifest(file, manifest => { manifest.version = 2; }));
  await expect(page.getByText(/unsupported version/i)).toBeVisible();
  await upload(page, editManifest(file, manifest => { manifest.design.settings.spacing = 500; }));
  await expect(page.getByText(/not a valid Doubletake project file/i)).toBeVisible();
  await upload(page, Buffer.concat([file, Buffer.from([0])]));
  await expect(page.getByText(/not a valid Doubletake project file/i)).toBeVisible();
  const unmatched = await fixture({settings: readSettings('smooth=true&message1=ECHO+ECHO&message2=QUIT+QUIT&font1=editorial&font2=editorial&base=true'), posts: 'v1-zzz-zzz_0'});
  await upload(page, unmatched);
  await expect(page.getByText(/posts do not match/i)).toBeVisible();
  await expect(page.locator('#message1')).toHaveValue('SAFE');
  await expect(page.locator('.project-row')).toHaveCount(0);
});

test('partial post geometry and competing draft artwork cannot replace the editor', async ({page}) => {
  await openLibrary(page, '?message1=SAFE&message2=NO');
  const url = page.url();
  const front = {kind:'draw', mask:Array(42).fill('#')};
  const side = {kind:'draw', mask:Array(42).fill('##')};
  side.mask[23] = '..';
  const file = await fixture({settings:readSettings('smooth=true'), art:[front,side], posts:'v1-163323d-vw0tgv_0'});
  await upload(page,file);
  await expect(page.getByText(/require two complete silhouettes/)).toBeVisible();
  await upload(page,editManifest(file,({design})=>{
    design.posts='';
    design.drafts[0].artwork=side;
  }));
  await expect(page.getByText(/not a valid Doubletake project file/i)).toBeVisible();
  await expect(page).toHaveURL(url);
  await expect(page.locator('#message1')).toHaveValue('SAFE');
  await expect(page.locator('.project-row')).toHaveCount(0);
});

test('accepted posts are revalidated and retained when a saved file opens', async ({page}) => {
  await page.goto('/?smooth=true&message1=ECHO+ECHO&message2=QUIT+QUIT&font1=editorial&font2=editorial&base=true');
  await page.click('#edit');
  await button(page, 'Preview post for part 2').click();
  await button(page, 'Keep post').click();
  await saved(page);
  const recipe = new URL(page.url()).searchParams.get('posts');
  expect(recipe).toMatch(/^v1-/);
  await page.getByText('My projects', {exact: true}).click();
  const file = await download(page, 'Download current project');
  await openLibrary(page, '?message1=OTHER&message2=NO');
  await upload(page, file);
  await expect(page.getByText('Opened the imported project.')).toBeVisible();
  await saved(page);
  expect(new URL(page.url()).searchParams.get('posts')).toBe(recipe);
  await expect(page.locator('#print-floating')).toHaveText('1');
  await expect(page.locator('#export')).toBeEnabled();
});

test('corrected silhouettes, two drawing layers and an inactive draft survive a project file', async ({page}) => {
  const picture = (alpha) => {
    const data = new Uint8ClampedArray(768 * 768 * 4);
    data.set([50, 87, 220, alpha]);
    return {width: 768, height: 768, data};
  };
  const originalMask = Array(42).fill('#.');
  const mask = Array(42).fill('##');
  const art = {kind: 'draw', mask, originalMask, aspect: 0.05, corrected: true, image: picture(201), layers: [picture(67), picture(120)]};
  const design={art: [art, null], drafts: [{artwork: art}, {artwork: {kind: 'draw', mask, image: picture(19)}}]};
  const file = await fixture(design);
  await openLibrary(page, '?message1=OTHER&message2=NO');
  await upload(page, file.subarray(0, file.length - 1));
  await expect(page.getByText(/not a valid Doubletake project file/i)).toBeVisible();
  await upload(page, file);
  await saved(page);
  const exported = await download(page, 'Download current project');
  expect(exported.equals(file)).toBe(true);
  // Reload must get editable pixels from the saved version, not the URL mask.
  const profile={nozzle:0.4,layer:0.2,width:220,depth:220,height:250,clearance:11};
  design.layouts=[{key:JSON.stringify(['ribs1',Array(32).fill('1').join('.'),profile]),index:1,enabled:true,poses:{1:[]}}];
  const withLayout=await fixture(design);
  await upload(page,withLayout);await expect(page.getByText('Opened the imported project.')).toBeVisible();await saved(page);
  await expect(page.locator('.project-row')).toHaveCount(2);
  await page.reload();await page.click('#edit');await saved(page);
  await page.getByText('My projects',{exact:true}).click();
  expect((await download(page,'Download current project')).equals(withLayout)).toBe(true);
});

for (const change of ['finish order','address retry','throttled save','example return','reloaded example']) test(`named support reload after ${change} keeps its History`,async({page})=>{
  await openLibrary(page,'?message1=YES&message2=NO&smooth=false&target=0:198');
  const study=page.locator('#layer-study');await study.locator('> summary').click();
  await study.getByRole('button',{name:/Preview top down/}).click();await study.getByRole('checkbox').check();
  await button(study,'Remove').click();await study.getByRole('button',{name:/Remove rib 1 of/}).press('Enter');await saved(page);
  await button(page,'Rename').click();await page.getByLabel('Project name').fill('Rib proof');await button(page,'Save').click();
  await button(page,'Rib proof').click();await expect(page.locator('.project-row')).toBeHidden();
  await page.getByText('Finish options',{exact:true}).click();
  if (change==='finish order') {
    for (const [id,name] of [['lighting','Overhead'],['material','Satin']]) {
      await page.click('#'+id);await page.getByRole('option',{name,exact:true}).click();await saved(page);
    }
  } else if (change==='throttled save') {
    await page.evaluate(()=>{history.replaceState=()=>{throw new DOMException('Throttled','SecurityError');};});
    await page.fill('#color','#2266cc');await saved(page);await expect(page).not.toHaveURL(/2266cc/);
  } else if (change==='address retry') {
    await page.evaluate(()=>{
      const replace=history.replaceState.bind(history);
      history.replaceState=()=>{history.replaceState=replace;throw new DOMException('Throttled','SecurityError');};
    });
    await page.fill('#color','#2266cc');await saved(page);
    await expect(page).toHaveURL(/2266cc/);
  } else {
    await page.fill('#color','#2266cc');await button(page,'Echo / Quiet').click();await saved(page);
    if (change==='reloaded example') await page.reload();
    await button(page,'Return to my work').first().click();
    if (change==='reloaded example') await saved(page);
  }
  await page.reload();await page.click('#edit');await study.locator('> summary').click();
  if (change==='throttled save') await expect(page).toHaveURL(/2266cc/);
  await expect(study).toContainText('59 of 59 ribs');await button(study,'Clear').click();await saved(page);
  await page.getByText('My projects',{exact:true}).click();await expect(button(page,'Rib proof')).toBeVisible();
  await expect(page.locator('.project-row')).toHaveCount(1);await button(page,'History').click();
  await expect(page.getByRole('region',{name:'Version history'})).toContainText('Top down, 0 ribs → Top down, 59 ribs');
});

test('reload keeps the named support project and History; fresh navigation stays detached',async({page})=>{
  const url='?message1=YES&message2=NO&smooth=false&target=0:198';
  await openLibrary(page,url);
  const study=page.locator('#layer-study');await study.locator('> summary').click();
  await study.getByRole('button',{name:/Preview top down/}).click();await study.getByRole('checkbox').check();
  await button(study,'Remove').click();await study.getByRole('button',{name:/Remove rib 1 of/}).press('Enter');await saved(page);
  await button(page,'Rename').click();await page.getByLabel('Project name').fill('Rib proof');await button(page,'Save').click();
  await button(page,'Rib proof').click();await expect(page.locator('.project-row')).toBeHidden();
  await page.reload();await page.click('#edit');await study.locator('> summary').click();
  await expect(study).toContainText('59 of 59 ribs');await button(study,'Clear').click();await saved(page);
  await page.getByText('My projects',{exact:true}).click();await expect(button(page,'Rib proof')).toBeVisible();
  await expect(page.locator('.project-row')).toHaveCount(1);await button(page,'History').click();
  await expect(page.getByRole('region',{name:'Version history'})).toContainText('Top down, 0 ribs → Top down, 59 ribs');
  await openLibrary(page,url);await page.fill('#message1','NEW');await saved(page);
  await expect(page.locator('.project-row')).toHaveCount(2);await button(page,'Rib proof').click();
  await study.locator('> summary').click();await expect(study).toContainText('0 of 0 ribs');
});

test('reloading a stale support tab still forks instead of overwriting a newer project',async({page,context})=>{
  await openLibrary(page,'?message1=YES&message2=NO&smooth=false&target=0:198');
  const study=page.locator('#layer-study');await study.locator('> summary').click();
  await study.getByRole('button',{name:/Preview top down/}).click();await study.getByRole('checkbox').check();
  await button(study,'Remove').click();await study.getByRole('button',{name:/Remove rib 1 of/}).press('Enter');await saved(page);
  const other=await context.newPage();await openLibrary(other,'?message1=OTHER');
  await button(other,'YES / NO').click();await expect(other.locator('#message1')).toHaveValue('YES');
  await other.fill('#message1','NEW');await saved(other);await other.close();
  await page.reload();await page.click('#edit');await study.locator('> summary').click();
  await expect(study).toContainText('59 of 59 ribs');await button(study,'Clear').click();
  await expect(page.locator('.editor small')).toContainText('Project changed elsewhere');
  await page.getByText('My projects',{exact:true}).click();
  await expect(button(page,'NEW / NO')).toBeVisible();await expect(button(page,'YES / NO (copy)')).toBeVisible();
});

test('concurrent project edits fork without losing the original checkpoints', async ({page, context}) => {
  await openLibrary(page, '?message1=START&message2=NO');
  await page.locator('#message1').fill('ALPHA');
  await saved(page);
  const other = await context.newPage();
  await openLibrary(other, '?message1=OTHER&message2=NO');
  await button(other, 'ALPHA / NO').click();
  await expect(other.locator('#message1')).toHaveValue('ALPHA');

  await page.locator('#message1').fill('BRAVO');
  await saved(page);
  await other.locator('#message1').fill('CHARLIE');
  await expect(other.locator('.editor small')).toHaveText('Project changed elsewhere. Saved on this device as “CHARLIE / NO (copy)”.');
  await other.locator('#message1').fill('DELTA');
  await saved(other);
  await other.getByText('My projects', {exact: true}).click();
  await expect(button(other, 'CHARLIE / NO (copy)')).toBeVisible();
  const original = other.locator('.project-list > div').filter({has: button(other, 'BRAVO / NO')});
  await button(original, 'History').click();
  await expect(other.getByText('Front text: BRAVO → ALPHA')).toBeVisible();
  await other.close();
});

test('a stale import yields to newer edits, and storage denial still permits opening and downloading', async ({page}) => {
  await page.addInitScript(() => {
    const read = Blob.prototype.arrayBuffer;
    Blob.prototype.arrayBuffer = function () {
      if (!this.name?.endsWith('.doubletake') || !window.holdProject) return read.call(this);
      return new Promise(resolve => { window.releaseProject = () => resolve(read.call(this)); });
    };
    IDBFactory.prototype.open = () => { throw new DOMException('Blocked fixture', 'SecurityError'); };
  });
  await openLibrary(page, '?message1=SAFE&message2=NO');
  await page.evaluate(() => { window.holdProject = true; });
  const file = await fixture();
  await upload(page, file);
  await expect(page.getByText('Reading project on this device…')).toBeVisible();
  await page.locator('#message1').fill('NEWER');
  await page.evaluate(() => { window.holdProject = false; window.releaseProject(); });
  await expect(page.getByText(/editor changed/i)).toBeVisible();
  await expect(page.locator('#message1')).toHaveValue('NEWER');
  await expect(page.locator('.editor small')).toContainText('Could not save locally');
  await upload(page, file);
  await expect(page.locator('#message1')).toHaveValue('ARCHIVE');
  await expect(page.getByRole('checkbox', {name: /same font/i})).toBeChecked();
  await expect(page.locator('.editor small')).toContainText('Could not save locally');
  const exported = await download(page, 'Download current project');
  expect(exported.equals(file)).toBe(true);
});
