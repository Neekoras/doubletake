import { estimatePrint, measurePrinterGeometry } from './printer.mjs';

let geometry;
self.onmessage = ({ data: { model, id, factor, profile } }) => {
  try {
    if (model) geometry = measurePrinterGeometry(model);
    self.postMessage({ id, estimate: estimatePrint(geometry, factor, profile) });
  } catch {
    self.postMessage({ id, error: true });
  }
};
