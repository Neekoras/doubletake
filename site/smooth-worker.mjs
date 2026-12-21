import Module from 'manifold-3d';
import binary from 'manifold-3d/manifold.wasm?url';
import { smoothSolid } from './smooth.mjs';

const engine = Module({ locateFile: () => new URL(binary,self.location.href).href }).then(api => {
  api.setup();
  return api;
});
self.onmessage = async ({data}) => {
  try {
    const api = await engine;
    const mesh = smoothSolid(api,data.settings,data.art);
    self.postMessage(mesh,[mesh.positions.buffer,mesh.indices.buffer]);
  } catch {
    self.postMessage(null);
  }
};
