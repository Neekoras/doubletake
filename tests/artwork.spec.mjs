import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { readSettings } from '../site/settings.mjs';
import { artworkURL, readArtwork } from '../site/artwork.mjs';
import { buildSculpture } from '../site/masks.mjs';
import { exportSTL } from '../site/model.mjs';

test('skip link, untouched edits and mode switches preserve shared silhouette bits', async ({ page, baseURL }) => {
  const original = artworkURL(new URL('/?message1=H', baseURL), [
    { kind: 'draw', mask: Array(42).fill('###....') },
    { kind: 'image', mask: Array(42).fill('.#.#') },
  ]);
  await page.goto(original.href);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.locator('#messages-heading')).toBeFocused();
  expect(new URL(page.url()).hash).toBe(original.hash);
  const action = name => page.getByRole('button', { name, exact: true });
  await action('Edit Front silhouette').click();
  await action('Fill').click();
  const pad = page.locator('.ink-paper canvas');
  const bounds = await pad.boundingBox();
  // Sample inside the first inked column of the centered 7:42 proof.
  const x = Math.round(bounds.width * .46), y = Math.round(bounds.height * .5);
  expect(await pad.evaluate(c => c.getContext('2d').getImageData(c.width * .46, c.height / 2, 1, 1).data[3])).toBe(255);
  await pad.click({ position: { x, y } });
  await expect(action('Undo')).toBeDisabled();
  await action('Use front').click();
  expect(new URL(page.url()).hash).toBe(original.hash);
  await action('Side text').click();
  await action('Side artwork').click();
  await action('Use side').click();
  expect(new URL(page.url()).hash).toBe(original.hash);
});

test('partial or over-budget art never exports an earlier solid', async ({ page, baseURL }) => {
  const gap = Array(42).fill('##'); gap[16] = '..';
  const checker = Array.from({ length: 42 }, (_, i) => (i % 2 ? '.#' : '#.').repeat(32));
  for (const [a,b,reason] of [[gap,Array(42).fill('##'), /Partial preview/], [checker,checker,/fine edges/]]) {
    const url = artworkURL(new URL('/?message1=W', baseURL), [{ kind:'draw', mask:a }, { kind:'image', mask:b }]);
    await page.goto(url.href);
    await page.locator('#edit').click();
    await expect(page.locator('.art-warning')).toHaveText(reason);
    await expect(page.locator('#export')).toBeDisabled();
    await page.getByRole('button', { name: 'Hello / World' }).click();
    await expect(page.locator('#export')).toBeEnabled();
    expect(new URL(page.url()).hash).toBe('');
  }
});

test('all nine pairings survive a fresh link and export exactly the selected solid', async ({ page }, info) => {
  test.setTimeout(170000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/?message1=H&message2=W');
  const image = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = c.height = 96;
    const ctx = c.getContext('2d'); ctx.fillRect(36, 10, 10, 70); ctx.fillRect(36, 70, 36, 10);
    return c.toDataURL().split(',')[1];
  });
  const action = name => page.getByRole('button', { name, exact: true });
  async function choose(name, kind) {
    if (kind === 'text') return;
    await action(`${name} artwork`).click();
    if (kind === 'draw') await line(page, page.locator('.ink-paper canvas'));
    else await page.locator('input[type=file]').setInputFiles({ name: 'L.png', mimeType: 'image/png', buffer: Buffer.from(image,'base64') });
    await action('Use ' + name.toLowerCase()).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  const kinds = ['text', 'draw', 'image'];
  for (const front of kinds) for (const side of kinds) await test.step(`${front}/${side}`, async () => {
    await page.goto('/?message1=H&message2=W&case=' + front + side);
    await page.locator('#edit').click();
    await choose('Front', front);
    await choose('Side', side);
    await expect(page.locator('#export')).toBeEnabled();
    const url = new URL(page.url());
    const art = readArtwork(url.hash);
    expect(art.map(item => item?.kind ?? 'text')).toEqual([front, side]);
    const { model, conflicts } = buildSculpture(readSettings(url.search), art.map(item => item?.mask), art.map(item => item?.aspect));
    expect(conflicts).toEqual([]);
    await page.reload();
    await page.locator('#edit').click();
    await expect(page.locator('#export')).toBeEnabled();
    if (front === 'draw' && side === 'image') await page.screenshot({ path: `../mixed-${info.project.name}.png`, fullPage: true });
    const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#export').click()]);
    const bytes = await readFile(await file.path());
    expect(bytes.equals(Buffer.from(exportSTL(model)))).toBe(true);
  });
  expect(errors).toEqual([]);
});

test('local photo cutout, failed replacement, crop and manual cleanup', async ({ page }, info) => {
  const requests = [];
  page.on('request', request => requests.push([request.method(), request.url()]));
  page.on('pageerror', error => console.error(error.message));
  await page.goto('/');
  await page.locator('#edit').click();
  await page.getByRole('button', { name: 'Side artwork' }).click();
  const picker = page.locator('input[type=file]');
  const input = await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = c.height = 180;
    const ctx = c.getContext('2d'); ctx.fillStyle = 'white'; ctx.fillRect(0, 0, 180, 180);
    ctx.fillStyle = 'black'; ctx.beginPath(); ctx.arc(90, 90, 70, 0, 2 * Math.PI); ctx.fill();
    return c.toDataURL().split(',')[1];
  });
  await picker.setInputFiles(process.env.INK_PHOTO || { name: 'circle.png', mimeType: 'image/png', buffer: Buffer.from(input, 'base64') });
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('status')).not.toContainText('Finding', { timeout: 30000 });
  await expect(dialog.getByRole('status')).toHaveText('Automatic cutout');
  const canvas = dialog.locator('canvas');
  const ink = () => canvas.evaluate(c => {
    const data = c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    let n = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 128) n++;
    return n;
  });
  const original = await ink();
  expect(original).toBeGreaterThan(10000);
  expect(original).toBeLessThan(500000);
  await page.screenshot({ path: `../photo-${info.project.name}.png` });
  const detail = dialog.getByRole('slider', { name: 'Detail' });
  await detail.press('End');
  await expect(detail).toHaveAttribute('aria-valuenow', '99');
  expect(await ink()).toBeGreaterThanOrEqual(original);
  await dialog.getByRole('button', { name: 'Undo' }).click();
  await expect(detail).toHaveAttribute('aria-valuenow', '50');
  expect(await ink()).toBe(original);
  await picker.setInputFiles({ name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('broken') });
  await expect(dialog.getByRole('status')).toContainText('Could not read');
  expect(await ink()).toBe(original);
  await dialog.getByRole('button', { name: 'Crop', exact: true }).click();
  const { x, y, width: w } = await canvas.boundingBox();
  await page.mouse.move(x + w * 0.25, y + w * 0.25);
  await page.mouse.down();
  await page.mouse.move(x + w * 0.75, y + w * 0.75);
  await page.mouse.up();
  const cropped = await ink();
  expect(cropped).toBeLessThan(original);
  await dialog.getByRole('button', { name: 'Eraser' }).click();
  await line(page, canvas);
  expect(await ink()).toBeLessThan(cropped);
  await dialog.getByRole('button', { name: 'Use side' }).click();
  await expect(page).toHaveURL(/#art=1\.t\.i/);
  expect(requests.filter(([method, url]) => method !== 'GET' || !url.startsWith(info.project.use.baseURL))).toEqual([]);
});

async function enter(page) {
  page.on('pageerror', error => console.error(error.message));
  await page.goto('/');
  await page.locator('#edit').click();
  await page.getByRole('button', { name: 'Front artwork', exact: true }).click();
  return page.locator('.ink-paper canvas');
}

test('one canvas restores sketches and photo tools across imports, undo and text switches', async ({ page }) => {
  const canvas = await enter(page);
  const button = name => page.getByRole('button', { name, exact: true });
  const pixels = () => canvas.evaluate(c => [100,384].map(x => c.getContext('2d').getImageData(x,384,1,1).data[3]));
  await canvas.click();
  expect(await pixels()).toEqual([0,255]);
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = c.height = 96;
    c.getContext('2d').fillRect(0,0,30,96);
    return c.toDataURL().split(',')[1];
  });
  await page.locator('input[type=file]').setInputFiles({name:'bar.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await expect(button('Invert')).toBeVisible();
  expect(await pixels()).toEqual([255,0]);
  await button('Undo').click();
  await expect(button('Invert')).toHaveCount(0);
  expect(await pixels()).toEqual([0,255]);
  await button('Redo').click();
  await canvas.click();
  expect(await pixels()).toEqual([255,255]);
  await button('Use front').click();
  expect(readArtwork(new URL(page.url()).hash)[0].kind).toBe('image');
  await button('Front text').click();
  await button('Front artwork').click();
  await expect(button('Show original photo')).toBeVisible();
  expect(await pixels()).toEqual([255,255]);
  await button('Start blank').click();
  expect(await pixels()).toEqual([0,0]);
  await button('Undo').click();
  expect(await pixels()).toEqual([255,255]);
  await button('Redo').click();
  await canvas.click();
  await button('Use front').click();
  expect(readArtwork(new URL(page.url()).hash)[0].kind).toBe('draw');
});

test('wide strokes keep their aspect ratio and damaged links do not substitute text', async ({ page }) => {
  const canvas = await enter(page);
  const { x,y,width } = await canvas.boundingBox();
  await page.mouse.move(x+width*.15,y+width*.5);
  await page.mouse.down();
  await page.mouse.move(x+width*.85,y+width*.5);
  await page.mouse.up();
  await page.getByRole('button', { name:'Use front' }).click();
  const url = new URL(page.url());
  const [item] = readArtwork(url.hash);
  expect(item.aspect).toBeGreaterThan(12);
  expect(item.aspect).toBeLessThan(13.5);
  await page.reload();
  await expect(page.locator('[data-angle="0"] strong')).toHaveText('Drawing');
  url.hash = url.hash.slice(0,-2) + '.';
  await page.goto(url.href);
  await page.reload();
  await page.locator('#edit').click();
  await expect(page.locator('.art-warning')).toContainText('Incomplete artwork link');
  await expect(page.locator('#export')).toBeDisabled();
  await expect(page.locator('#share')).toBeDisabled();
});

test('mirrored line and fill survive an interrupted drawing without changing the applied work', async ({ page }, info) => {
  const canvas = await enter(page);
  const action = name => page.getByRole('button', { name, exact: true });
  await action('Line').click();
  await action('Mirror strokes').click();
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x + box.width * .25, box.y + box.height * .2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * .25, box.y + box.height * .8);
  await page.mouse.up();
  const sample = () => canvas.evaluate(c => [.25,.5,.75].map(x => c.getContext('2d').getImageData(x*c.width,c.height/2,1,1).data[3]));
  expect(await sample()).toEqual([255,0,255]);
  await action('Fill').click();
  await canvas.click();
  expect(await sample()).toEqual([255,255,255]);
  await action('Undo').click();
  expect(await sample()).toEqual([255,0,255]);
  await page.reload();
  expect(new URL(page.url()).hash).toBe('');
  await page.locator('#edit').click();
  await action('Front artwork').click();
  await action('Resume sketch').click();
  expect(await sample()).toEqual([255,0,255]);
  await action('Use front').click();
  await action('Edit Front silhouette').click();
  await expect(action('Resume sketch')).toHaveCount(0);
  const original = page.viewportSize();
  for (const [width,height] of [[320,568],[390,844],[430,900],[1280,720]]) {
    await page.setViewportSize({ width,height });
    const dialog = page.getByRole('dialog');
    await expect.poll(() => dialog.evaluate(d => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: `../tools-${info.project.name}-${width}.png` });
  }
  await page.setViewportSize(original);
});

test('photo adjustments preserve brush, eraser and crop intent even on unchanged pixels', async ({ page }) => {
  await page.goto('/');
  await page.locator('#edit').click();
  await page.getByRole('button', { name:'Front artwork' }).click();
  const data = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = c.height = 768;
    const ctx = c.getContext('2d');
    [32,128,224].forEach((v,i) => {
      ctx.fillStyle = `rgb(${v},${v},${v})`; ctx.fillRect(64+i*213,64,213,640);
    });
    return c.toDataURL().split(',')[1];
  });
  await page.locator('input[type=file]').setInputFiles({ name:'bands.png',mimeType:'image/png',buffer:Buffer.from(data,'base64') });
  const button = name => page.getByRole('button', { name, exact:true });
  await button('Contrast').click();
  const c = page.locator('.ink-paper canvas');
  await c.scrollIntoViewIfNeeded();
  const b = await c.boundingBox();
  const pos = (x,y) => [b.x+x*b.width/768,b.y+y*b.height/768];
  await page.mouse.click(...pos(210,220));
  await button('Eraser').click();
  await page.mouse.click(...pos(550,380));
  await button('Crop').click();
  await page.mouse.move(...pos(100,120)); await page.mouse.down();
  await page.mouse.move(...pos(680,650)); await page.mouse.up();
  const values = () => c.evaluate(el => [[210,220],[550,380],[600,100],[600,250]].map(([x,y]) => el.getContext('2d').getImageData(x,y,1,1).data[3]));
  expect(await values()).toEqual([255,0,0,0]);
  await button('Invert').click();
  expect(await values()).toEqual([255,0,0,255]);
  await button('Fill').click();
  for (let i = 0; i < 12; i++) await page.mouse.click(...pos(600,250));
  await button('Undo').click();
  expect(await values()).toEqual([255,0,0,0]);
  await button('Redo').click();
  expect(await values()).toEqual([255,0,0,255]);
});

async function line(page, canvas) {
  const { x, y, width: w } = await canvas.boundingBox();
  await page.mouse.move(x + w * 0.2, y + w * 0.15);
  await page.mouse.down();
  await page.mouse.move(x + w * 0.7, y + w * 0.85, { steps: 18 });
  await page.mouse.up();
}

test('a pen takes over provisional touch ink and ignores late palm events', async ({page}) => {
  const canvas = await enter(page);
  const undo = page.getByRole('button', {name:'Undo',exact:true});
  for (const end of ['pointercancel','lostpointercapture','pointerup']) {
    const samples = await canvas.evaluate((c,end) => {
      c.setPointerCapture = () => {}; // Synthetic pointers have no capture target.
      const box = c.getBoundingClientRect(), ctx = c.getContext('2d');
      const alpha = y => ctx.getImageData(c.width/2,c.height*y,1,1).data[3];
      const send = (id,type,x) => c.dispatchEvent(new PointerEvent(type, {
        pointerId:id, pointerType:id===2?'pen':'touch', pressure:.8,
        clientX:box.left+x*box.width, clientY:box.top+(id === 2 ? .75 : .25)*box.height,
      }));
      const view = c.style.transform;
      send(1,'pointerdown',.5);send(1,'pointermove',.6);
      const palm = alpha(.25);
      send(2,'pointerdown',.2);send(2,'pointermove',.55);
      send(1,'pointermove',.1);send(1,'pointerup',.1);
      send(2,'pointermove',.8);send(2,end,.8);send(1,'lostpointercapture',.1);
      return [palm,alpha(.25),alpha(.75),view===c.style.transform];
    },end);
    expect(samples).toEqual([255,0,end==='pointerup'?255:0,true]);
    if(end==='pointerup') await undo.click();
    await expect(undo).toBeDisabled();
  }
});

test('touch pinch rolls back ink and stylus owns its stroke', async ({ page }) => {
  const canvas = await enter(page);
  await expect(canvas).toBeVisible();
  const result = await canvas.evaluate(c => {
    const box = c.getBoundingClientRect();
    // Synthetic pointer streams have no native capture target. Native capture
    // is exercised in the mouse test and the touch-driver test separately.
    c.setPointerCapture = () => {};
    function send(id, type, x, y, pointerType = 'touch', pressure = .5) {
      c.dispatchEvent(new PointerEvent('pointer' + type, { bubbles: true, pointerId: id, pointerType, pressure,
        clientX: box.x + x * box.width, clientY: box.y + y * box.height }));
    }
    const ctx = c.getContext('2d');
    const alpha = (x, y) => ctx.getImageData(x * c.width, y * c.height, 1, 1).data[3];
    send(1,'down',.25,.5); send(1,'move',.45,.5);
    const provisional = alpha(.25,.5);
    send(2,'down',.6,.5); send(2,'move',.9,.5);
    const zoom = c.style.transform;
    send(2,'up',.9,.5); send(1,'move',.4,.5); send(1,'up',.4,.5);
    const clean = !ctx.getImageData(0,0,c.width,c.height).data.some(Boolean);
    return { provisional, zoom, clean };
  });
  expect(result.provisional).toBe(255);
  expect(result.clean).toBe(true);
  expect(result.zoom).not.toContain('scale(1)');
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
  await page.getByRole('button', { name: 'Fit canvas' }).click();
  const samples = await canvas.evaluate(c => {
    const box = c.getBoundingClientRect();
    function pen(type, x, pressure) {
      c.dispatchEvent(new PointerEvent('pointer'+type, { pointerId: 3, pointerType: 'pen', pressure,
        clientX: box.left + x * box.width, clientY: box.top + box.height / 2 }));
    }
    pen('down',.2,.01); pen('cancel',.2,0);
    const ctx = c.getContext('2d');
    const clear = !ctx.getImageData(0,0,c.width,c.height).data.some(Boolean);
    pen('down',.2,.01);
    c.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 5, pointerType: 'touch' }));
    for (let i = 21; i <= 80; i++) pen('move',i/100, i<50 ? .01 : 1);
    pen('up',.8,0);
    const width = x => ctx.getImageData(x * c.width,0,1,c.height).data.filter((v,i) => i%4 === 3 && v>127).length;
    return { clear, thin: width(.3), thick: width(.7) };
  });
  expect(samples.clear).toBe(true);
  expect(samples.thin).toBeGreaterThan(0);
  expect(samples.thick).toBeGreaterThan(2 * samples.thin);
});

test('a touch tap creates one reversible dab', async ({ browser }) => {
  const page = await browser.newPage({ hasTouch: true, viewport: { width: 375, height: 780 }, reducedMotion: 'reduce' });
  try {
    const canvas = await enter(page);
    await canvas.tap();
    await expect(page.getByRole('button', { name: 'Use front' })).toBeEnabled();
    await page.getByRole('button', { name: 'Undo' }).tap();
    await expect(page.getByRole('button', { name: 'Use front' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
  } finally { await page.close(); }
});

test('freehand edits are reversible; a committed silhouette survives reload', async ({ page }, info) => {
  const canvas = await enter(page);
  await expect(canvas).toBeVisible();
  const action = name => page.getByRole('button', { name, exact: true });
  const pixels = () => canvas.evaluate(async c => {
    const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data))).join(',');
  });
  const empty = await pixels();
  await line(page, canvas);
  const full = await pixels();
  expect(empty === full).toBe(false);
  await action('Eraser').click();
  await line(page, canvas);
  expect(await pixels() === full).toBe(false);
  await action('Undo').click();
  expect(await pixels() === full).toBe(true);
  await action('Clear').click();
  expect(await pixels() === empty).toBe(true);
  await page.keyboard.press('Control+z');
  expect(await pixels() === full).toBe(true);
  await action('Redo').click();
  expect(await pixels() === empty).toBe(true);
  await action('Undo').click();
  await page.screenshot({ path: `../pad-${info.project.name}.png` });
  await action('Use front').click();
  await expect(page).toHaveURL(/#art=1\.d/);
  await expect(page.locator('#export')).toBeEnabled();
  await page.reload();
  await page.locator('#edit').click();
  await expect(action('Edit Front silhouette')).toBeVisible();
  await expect(page.locator('#export')).toBeEnabled();
});
