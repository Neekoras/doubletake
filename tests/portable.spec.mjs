import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { writeProject } from '../site/portable.mjs';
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
  const file = await fixture({art: [art, null], drafts: [{artwork: art}, {artwork: {kind: 'draw', mask, image: picture(19)}}]});
  await openLibrary(page, '?message1=OTHER&message2=NO');
  await upload(page, file.subarray(0, file.length - 1));
  await expect(page.getByText(/not a valid Doubletake project file/i)).toBeVisible();
  await upload(page, file);
  await saved(page);
  const exported = await download(page, 'Download current project');
  expect(exported.equals(file)).toBe(true);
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
