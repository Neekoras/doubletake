import { test,expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { unzipSync,strFromU8 } from 'fflate';
import { readArtwork } from '../site/artwork.mjs';

async function download(page,selector) {
  const [file]=await Promise.all([page.waitForEvent('download'),page.click(selector)]);
  return readFile(await file.path());
}
async function start(page,url='/') {
  await page.goto(url);
  await page.click('#edit');
  if(!await page.locator('#print-check').evaluate(el=>el.open)) await page.click('#print-check summary');
  await expect(page.locator('#print-bounds')).toBeVisible();
}

test('template and proportional lock survive reload and produce identical indexed triangles',async({page},info)=>{
  await start(page);
  await page.click('#product');
  await page.getByRole('option',{name:'Keychain'}).click();
  await expect.poll(async()=> (await page.locator('#millimeters').boundingBox())?.width??0).toBeGreaterThan(75);
  await page.fill('#millimeters','60');
  await page.getByText('Set size',{exact:true}).click();
  await expect(page.locator('#print-bounds')).toHaveText(/^60\.00 ×/);
  await page.reload();await page.click('#edit');
  await expect(page.locator('#product')).toContainText('Keychain');
  await expect(page.locator('#print-bounds')).toHaveText(/^60\.00 ×/);
  await page.locator('#print-check').screenshot({path:info.outputPath('making.png')});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  const stl=await download(page,'#export');
  const archive=unzipSync(await download(page,'#three-mf'));
  expect(strFromU8(archive['_rels/.rels'])).toContain('/3D/3dmodel.model');
  const xml=strFromU8(archive['3D/3dmodel.model']);
  expect(xml).toContain('unit="millimeter"');
  const vertices=[...xml.matchAll(/<vertex x="(.+?)" y="(.+?)" z="(.+?)"\/>/g)].map(m=>m.slice(1).map(Number));
  const faces=[...xml.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"\/>/g)];
  expect(faces.length).toBe(stl.readUInt32LE(80));
  const x=vertices.map(p=>p[0]);
  expect(Math.max(...x)-Math.min(...x)).toBeCloseTo(60,4);
  const coords=faces.flatMap(m=>m.slice(1).flatMap(i=>vertices[i]));
  expect(coords.every((n,i)=>n===stl.readFloatLE(96+50*Math.floor(i/9)+4*(i%9)))).toBe(true);
  await page.click('#print-scale');await page.getByRole('option',{name:'100%',exact:true}).click();
  await expect(page).not.toHaveURL(/target=/);
});

test('reject collapsed custom size for both formats and recover',async({page})=>{
  await start(page,'/?message1=A&message2=Z&font1=editorial&font2=editorial&smooth=true&target=0:11');
  for(const selector of ['#export','#three-mf']) await expect(page.locator(selector)).toBeDisabled();
  await page.getByRole('button',{name:/Use 100%/}).click();
  await expect(page.locator('#three-mf')).toBeEnabled();
});

test('compare and explicitly apply a stronger Smooth design',async({page})=>{
  await start(page);
  const url=page.url();
  await page.getByText('Optimize for printing').click();
  await expect(page.getByText('Add a base',{exact:false}).first()).toBeVisible({timeout:15000});
  expect(page.url()).toBe(url);
  await page.getByText('Apply changes').click();
  await expect(page).toHaveURL(/base=true/);
  await expect(page.locator('#print-summary')).toHaveText('1 part');
});

test('outlined SVG keeps the hole and rejects external content locally',async({page})=>{
  await page.goto('/');await page.click('#edit');
  await page.getByRole('button',{name:'Front artwork'}).click();
  const requests=[];
  await page.route('https://example.invalid/**',r=>{requests.push(r.request().url());return r.abort();});
  const upload=body=>page.locator('input[type=file]').setInputFiles({name:'shape.svg',mimeType:'image/svg+xml',buffer:Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${body}</svg>`)});
  await upload('<image href="https://example.invalid/x"/>');
  await expect(page.getByText(/Choose a static SVG/)).toBeVisible();
  await upload('<g transform="translate(10 10)"><path fill-rule="evenodd" d="M0 0H80V80H0Z M20 20H60V60H20Z"/></g>');
  await expect(page.getByText('SVG silhouette')).toBeVisible();
  await page.getByText('Use front',{exact:true}).click();
  await expect(page).toHaveURL(/artwork/);
  const {mask}=readArtwork(new URL(page.url()).hash)[0];
  expect(mask[Math.floor(mask.length/2)]).toMatch(/^#+\.+#+$/);
  expect(requests).toEqual([]);
});
