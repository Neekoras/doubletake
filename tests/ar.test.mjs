import assert from 'node:assert/strict';
import test from 'node:test';
import { arGLB, arMesh } from '../site/ar.mjs';
import { createModel, exportSTL } from '../site/model.mjs';
import { printSize } from '../site/size.mjs';

function stlBounds(model, factor) {
  const view = new DataView(exportSTL(model, factor));
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (let triangle = 84; triangle < view.byteLength; triangle += 50) {
    for (let vertex = triangle + 12; vertex < triangle + 48; vertex += 12) {
      const point = [view.getFloat32(vertex, true), view.getFloat32(vertex + 8, true), -view.getFloat32(vertex + 4, true)];
      point.forEach((n, axis) => {
        low[axis] = Math.min(low[axis], n);
        high[axis] = Math.max(high[axis], n);
      });
    }
  }
  return high.map((n, axis) => (n - low[axis]) / 1000);
}

const smooth = {
  edges: [[0, 3.1], [0, 2.2], [0, 1.3]],
  positions: new Float32Array([0, 0, 0, 3.1, 0, 0, 0, 2.2, 0, 0, 0, 1.3]),
  indices: new Uint32Array([0, 2, 1, 0, 3, 2, 0, 1, 3, 1, 2, 3]),
};

test('Smooth and Pixel AR use the print export dimensions and sit upright on Y=0', () => {
  const pixel = createModel('YES', 'NO');
  for (const [model, factor] of [[smooth, 2.35], [pixel, printSize(pixel, {target: '0:60'}).factor]]) {
    const mesh = arMesh(model, factor);
    assert.equal(mesh.min[1], 0);
    const expected = stlBounds(model, factor);
    for (let axis = 0; axis < 3; axis++) {
      assert.ok(Math.abs(mesh.max[axis] - mesh.min[axis] - expected[axis]) < 1e-7, `axis ${axis}`);
    }
    assert.equal(mesh.min[0], -mesh.max[0]);
    assert.equal(mesh.min[2], -mesh.max[2]);
  }
});

test('GLB encodes positions in meters, outward normals, and a linear-light finish', () => {
  const mesh = arMesh(smooth, 2.35);
  const bytes = arGLB(mesh, {color: '#8080ff', material: 'Metal'});
  const view = new DataView(bytes);
  assert.equal(view.getUint32(0, true), 0x46546c67);
  assert.equal(view.getUint32(4, true), 2);
  assert.equal(view.getUint32(8, true), bytes.byteLength);
  assert.equal(view.getUint32(16, true), 0x4e4f534a);
  const jsonLength = view.getUint32(12, true);
  const gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, jsonLength)));
  const binOffset = 20 + jsonLength;
  assert.equal(binOffset % 4, 0);
  assert.equal(view.getUint32(binOffset, true), mesh.data.byteLength);
  assert.equal(view.getUint32(binOffset + 4, true), 0x004e4942);
  assert.deepEqual(gltf.accessors[0].min, mesh.min);
  assert.deepEqual(gltf.accessors[0].max, mesh.max);
  assert.equal(gltf.accessors[1].byteOffset, 12);
  assert.equal(gltf.bufferViews[0].byteStride, 24);
  assert.equal(gltf.accessors[0].count, 12);
  for (let i = 0; i < mesh.data.length; i++) assert.equal(view.getFloat32(binOffset + 8 + i * 4, true), mesh.data[i]);
  const bounds = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (let i = 0; i < mesh.data.length; i += 6) {
    for (let axis = 0; axis < 3; axis++) {
      bounds[0][axis] = Math.min(bounds[0][axis], mesh.data[i + axis]);
      bounds[1][axis] = Math.max(bounds[1][axis], mesh.data[i + axis]);
    }
    assert.ok(Math.abs(Math.hypot(...mesh.data.subarray(i + 3, i + 6)) - 1) < 1e-7);
  }
  assert.deepEqual(bounds, [mesh.min, mesh.max]);
  assert.deepEqual([...mesh.data.subarray(3, 6)], [0, 0, -1]);
  const material = gltf.materials[0].pbrMetallicRoughness;
  assert.equal(material.metallicFactor, 0.7);
  assert.deepEqual(material.baseColorFactor, [0.21586050011389923, 0.21586050011389923, 1, 1]);
});

test('invalid scales and empty inputs cannot produce a GLB', () => {
  for (const invalid of [0, NaN, Infinity, -1]) assert.throws(() => arMesh(smooth, invalid), /Invalid print scale/);
  assert.throws(() => arMesh({cubes: [], edges: [[0], [0], [0]]}, 1), /Empty sculpture/);
});
