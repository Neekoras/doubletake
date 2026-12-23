import { readFile } from 'node:fs/promises';
import { devices, expect, test } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';

const design = '/?message1=YES&message2=NO&base=true';
const axes = ['Width', 'Depth', 'Height'];
const exactTolerance = 0.0002; // mm; allows Float32 serialization error.
const displayTolerance = 0.005 + exactTolerance; // UI rounds to hundredths of a millimeter.

const button = (page, name) => page.getByRole('button', { name, exact: true });

async function openEditor(page, url = design) {
  await page.goto(url);
  await page.locator('#edit').click();
  await openPrintCheck(page);
}

async function openPrintCheck(page) {
  const bounds = page.locator('#print-bounds');
  if ((await page.locator('#print-check').getAttribute('open')) === null) {
    await page.locator('#print-check > summary').click();
  }
  await expect(bounds).toBeVisible();
}

async function setSize(page, axis, mm) {
  const dimension = page.getByRole('combobox', { name: 'Dimension' });
  if ((await dimension.innerText()).trim() !== axes[axis]) {
    await dimension.click();
    await page.getByRole('option', { name: axes[axis], exact: true }).click();
  }
  await page.locator('#millimeters').fill(String(mm));
  await button(page, 'Set size').click();
  await expectLock(page, axis, mm);
}

async function expectLock(page, axis, mm) {
  await expect(page.getByText(`${axes[axis]} locked at ${mm} mm. Choose a preset to reset.`, { exact: true })).toBeVisible();
}

async function downloadBytes(page, control, extension) {
  await expect(control).toBeEnabled();
  const [download] = await Promise.all([page.waitForEvent('download'), control.click()]);
  expect(download.suggestedFilename()).toMatch(new RegExp(`\\.${extension}$`));
  return readFile(await download.path());
}

function measurePoints(count, readCoordinate) {
  expect(count).toBeGreaterThan(0);
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let vertex = 0; vertex < count; vertex++) {
    for (let axis = 0; axis < 3; axis++) {
      const coordinate = readCoordinate(vertex, axis);
      min[axis] = Math.min(min[axis], coordinate);
      max[axis] = Math.max(max[axis], coordinate);
    }
  }
  return { min, max };
}

function readStl(bytes) {
  // Binary STL is unitless; compare its raw coordinates to the known mm lock.
  const triangleCount = bytes.readUInt32LE(80);
  expect(bytes.length).toBe(84 + triangleCount * 50);
  const bounds = measurePoints(triangleCount * 3, (vertex, axis) => {
    const triangle = Math.floor(vertex / 3);
    const corner = vertex % 3;
    return bytes.readFloatLE(84 + triangle * 50 + 12 + corner * 12 + axis * 4);
  });
  return { bounds, triangleCount };
}

async function readThreeMf(page, bytes) {
  const files = unzipSync(bytes);
  expect(files['_rels/.rels']).toBeDefined();
  expect(files['3D/3dmodel.model']).toBeDefined();
  // Use the browser's XML parser for the OPC relationship and actual mesh.
  return page.evaluate(({ relationships, model }) => {
    const parser = new DOMParser();
    const rels = parser.parseFromString(relationships, 'application/xml');
    const xml = parser.parseFromString(model, 'application/xml');
    if (rels.querySelector('parsererror') || xml.querySelector('parsererror')) throw new Error('Invalid 3MF XML');
    const rel = rels.querySelector('Relationship[Type$="/3dmodel"]');
    if (rel?.getAttribute('Target') !== '/3D/3dmodel.model') throw new Error('Wrong 3MF model relationship');
    const items = xml.querySelectorAll('build > item');
    if (items.length !== 1 || items[0].hasAttribute('transform')) throw new Error('Expected one untransformed 3MF build item');
    const object = [...xml.querySelectorAll('resources > object')].find(node => node.id === items[0].getAttribute('objectid'));
    if (!object) throw new Error('Missing 3MF build object');
    const vertices = object.querySelectorAll('mesh > vertices > vertex');
    const triangles = object.querySelectorAll('mesh > triangles > triangle');
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    const coordinateNames = ['x', 'y', 'z'];
    const indexNames = ['v1', 'v2', 'v3'];
    const used = new Set();
    for (const triangle of triangles) {
      for (const attribute of indexNames) {
        const index = Number(triangle.getAttribute(attribute) ?? NaN);
        if (!Number.isInteger(index) || !vertices[index]) throw new Error('Invalid 3MF triangle vertex index');
        used.add(index);
      }
    }
    for (const index of used) {
      coordinateNames.forEach((attribute, axis) => {
        const value = Number(vertices[index].getAttribute(attribute) ?? NaN);
        if (!Number.isFinite(value)) throw new Error('Invalid 3MF vertex coordinate');
        min[axis] = Math.min(min[axis], value);
        max[axis] = Math.max(max[axis], value);
      });
    }
    return { bounds: { min, max }, unit: xml.documentElement.getAttribute('unit'), triangleCount: triangles.length };
  }, { relationships: strFromU8(files['_rels/.rels']), model: strFromU8(files['3D/3dmodel.model']) });
}

function readGlb(bytes) {
  expect(bytes.toString('ascii', 0, 4)).toBe('glTF');
  expect(bytes.readUInt32LE(4)).toBe(2);
  expect(bytes.readUInt32LE(8)).toBe(bytes.length);
  const binaryHeader = 20 + bytes.readUInt32LE(12);
  expect(bytes.toString('ascii', 16, 20)).toBe('JSON');
  expect(bytes.toString('ascii', binaryHeader + 4, binaryHeader + 8)).toBe('BIN\0');
  const start = binaryHeader + 8;
  const binaryLength = bytes.readUInt32LE(binaryHeader);
  expect(start + binaryLength).toBe(bytes.length);
  const document = JSON.parse(bytes.toString('utf8', 20, binaryHeader));
  const { nodes } = document.scenes[document.scene ?? 0];
  expect(nodes).toHaveLength(1);
  const node = document.nodes[nodes[0]];
  for (const attribute of ['matrix', 'translation', 'rotation', 'scale', 'children']) {
    expect(node[attribute], `untransformed GLB node: ${attribute}`).toBeUndefined();
  }
  const { primitives } = document.meshes[node.mesh];
  expect(primitives).toHaveLength(1);
  const [primitive] = primitives;
  expect(primitive.indices).toBeUndefined();
  expect(primitive.mode ?? 4).toBe(4);
  const accessor = document.accessors[primitive.attributes.POSITION];
  expect(accessor).toMatchObject({ componentType: 5126, type: 'VEC3' });
  expect(accessor.sparse).toBeUndefined();
  expect(accessor.count % 3).toBe(0);
  const view = document.bufferViews[accessor.bufferView];
  expect(view.buffer).toBe(0);
  const stride = view.byteStride ?? 12;
  const offset = accessor.byteOffset ?? 0;
  expect(offset + (accessor.count - 1) * stride + 12).toBeLessThanOrEqual(view.byteLength);
  expect((view.byteOffset ?? 0) + view.byteLength).toBeLessThanOrEqual(binaryLength);
  const first = start + (view.byteOffset ?? 0) + offset;
  // Read the interleaved BIN positions, then check that accessor metadata agrees.
  const actual = measurePoints(accessor.count, (vertex, axis) => bytes.readFloatLE(first + vertex * stride + axis * 4));
  for (const end of ['min', 'max']) {
    actual[end].forEach((value, axis) => expect(value).toBeCloseTo(accessor[end][axis], 8));
  }
  return actual;
}

async function verifyDownloads(page, axis, mm, info, stage = 'Text') {
  const labelText = `${stage}: ${axes[axis]} ${mm} mm`;
  return test.step(`${labelText} matches STL, 3MF and GLB`, async () => {
    const label = page.locator('#print-bounds');
    await expect(label).toBeVisible();
    const text = (await label.innerText()).trim();
    expect(text).toMatch(/^\d+\.\d{2} × \d+\.\d{2} × \d+\.\d{2} mm$/);
    const displayed = text.slice(0, -3).split(' × ').map(Number);
    expect(displayed[axis]).toBe(mm);

    const stl = readStl(await downloadBytes(page, page.locator('#export'), 'stl'));
    const threeMf = await readThreeMf(page, await downloadBytes(page, page.locator('#three-mf'), '3mf'));
    const glb = readGlb(await downloadBytes(page, page.locator('#ar-download'), 'glb'));
    expect(threeMf.unit).toBe('millimeter');
    expect(threeMf.triangleCount).toBe(stl.triangleCount);
    expect(stl.bounds.min[2]).toBeGreaterThanOrEqual(0);
    expect(threeMf.bounds.min[2]).toBeGreaterThanOrEqual(0);
    expect(glb.min[1]).toBe(0); // glTF is Y-up; the print files are Z-up.

    const size = ({ min, max }) => max.map((value, index) => value - min[index]);
    const stlMm = size(stl.bounds);
    const threeMfMm = size(threeMf.bounds);
    const [x, y, z] = size(glb);
    const glbM = [x, z, y]; // W, D, H; glTF coordinates are in meters.
    const measurements = { displayed, stlMm, threeMfMm, glbM };
    await info.attach(labelText, { body: JSON.stringify(measurements), contentType: 'application/json' });

    for (const [format, measured] of Object.entries({ STL: stlMm, '3MF': threeMfMm, GLB: glbM.map(m => m * 1000) })) {
      expect(Math.abs(measured[axis] - mm), `${format} honors the exact ${axes[axis].toLowerCase()} lock`).toBeLessThan(exactTolerance);
      measured.forEach((dimension, i) => {
        expect(dimension, `${format} ${axes[i]} is positive`).toBeGreaterThan(0);
        expect(Math.abs(dimension - displayed[i]), `${format} ${axes[i]} agrees with Print Check`).toBeLessThan(displayTolerance);
        expect(Math.abs(dimension - stlMm[i]), `${format} ${axes[i]} agrees with STL`).toBeLessThan(exactTolerance);
      });
    }
    return stlMm;
  });
}

function expectUniformScale(before, after, axis, mm) {
  const factor = mm / before[axis];
  after.forEach((dimension, i) => {
    expect(Math.abs(dimension - before[i] * factor), `${axes[i]} scales proportionally`).toBeLessThan(exactTolerance);
  });
}

test('Pixel downloads honor width, depth and height edits', async ({ page }, info) => {
  await openEditor(page);
  await button(page, 'Pixel').click();
  await expect(button(page, 'Pixel')).toHaveAttribute('aria-pressed', 'true');

  await setSize(page, 0, 63.27);
  const width = await verifyDownloads(page, 0, 63.27, info);
  await setSize(page, 1, 42.61);
  const depth = await verifyDownloads(page, 1, 42.61, info);
  expectUniformScale(width, depth, 1, 42.61);
  await setSize(page, 2, 54.83);
  const height = await verifyDownloads(page, 2, 54.83, info);
  expectUniformScale(depth, height, 2, 54.83);

  const size = page.locator('#millimeters');
  await size.fill('0');
  await button(page, 'Set size').click();
  expect(await size.evaluate(input => input.validity.rangeUnderflow)).toBe(true);
  await expectLock(page, 2, 54.83);
  await expect(page.locator('#print-bounds')).toContainText('× 54.83 mm');
});

test('Smooth and restored custom artwork export at the selected physical size', async ({ page, browser, isMobile }, info) => {
  test.setTimeout(90_000);
  await openEditor(page);
  await button(page, 'Smooth').click();
  await expect(button(page, 'Smooth')).toHaveAttribute('aria-pressed', 'true');
  await setSize(page, 0, 67.41);
  const width = await verifyDownloads(page, 0, 67.41, info);
  await setSize(page, 2, 71.39);
  const text = await verifyDownloads(page, 2, 71.39, info);
  expectUniformScale(width, text, 2, 71.39);

  await button(page, 'Front artwork').click();
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 72;
    canvas.height = 96;
    canvas.getContext('2d').fillRect(10, 11, 38, 68);
    return canvas.toDataURL().split(',')[1];
  });
  await page.getByLabel('Choose photo').setInputFiles({ name: 'size-fixture.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await button(page, 'Use front').click();
  await expect(button(page, 'Edit Front silhouette')).toBeVisible();
  await expectLock(page, 2, 71.39);
  const artwork = await verifyDownloads(page, 2, 71.39, info, 'Applied artwork');
  expect(Math.abs(artwork[0] - text[0])).toBeGreaterThan(1);

  await page.getByText('My projects', { exact: true }).click();
  const file = await downloadBytes(page, button(page, 'Download current project'), 'doubletake');
  const device = isMobile ? devices['Pixel 7'] : undefined;
  const fresh = await browser.newPage({ ...device, baseURL: new URL(page.url()).origin });
  try {
    await openEditor(fresh, '/?message1=OTHER&message2=FILE&base=true');
    await fresh.getByText('My projects', { exact: true }).click();
    await fresh.getByLabel('Choose Doubletake project').setInputFiles({ name: 'size-proof.doubletake', mimeType: 'application/octet-stream', buffer: file });
    await expect(fresh.getByText('Opened the imported project.')).toBeVisible();
    await expect(button(fresh, 'Edit Front silhouette')).toBeVisible();
    await expect(button(fresh, 'Smooth')).toHaveAttribute('aria-pressed', 'true');
    await openPrintCheck(fresh);
    await expectLock(fresh, 2, 71.39);
    const restored = await verifyDownloads(fresh, 2, 71.39, info, 'Restored artwork');
    restored.forEach((dimension, i) => expect(Math.abs(dimension - artwork[i])).toBeLessThan(exactTolerance));

    await setSize(fresh, 1, 52.19);
    const resized = await verifyDownloads(fresh, 1, 52.19, info, 'Restored artwork');
    expectUniformScale(restored, resized, 1, 52.19);
  } finally {
    await fresh.close();
  }
});
