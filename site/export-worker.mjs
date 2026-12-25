import { exportSTL } from './model.mjs';
import { threeMF } from './three-mf.mjs';

self.onmessage = ({ data }) => {
  try {
    const stl = exportSTL(data, data.factor);
    const bytes=data.format==='3MF'?threeMF(stl):stl;
    self.postMessage(bytes, [bytes]);
  } catch {
    self.postMessage(null);
  }
};
