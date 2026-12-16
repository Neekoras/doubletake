import { exportSTL } from './model.mjs';

self.onmessage = ({ data }) => {
  try {
    const bytes = exportSTL(data);
    self.postMessage(bytes, [bytes]);
  } catch {
    self.postMessage(null);
  }
};
