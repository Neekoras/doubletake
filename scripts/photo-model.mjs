import { createHash, randomUUID } from 'node:crypto';
import { readFile, writeFile, link, unlink } from 'node:fs/promises';

// This is a build dependency, never a runtime request. Pin the original
// rembg U²-NetP release by digest even if the mirror changes.
const url = 'https://huggingface.co/edgetools/u2netp/resolve/main/u2netp.onnx';
const expected = '309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8';
const file = new URL('../site/u2netp.onnx', import.meta.url);
const cached = await readFile(file).catch(error => {
  if (error.code !== 'ENOENT') throw error;
});
async function download() {
  console.log('Fetching U²-NetP for local photo cutouts (4.6 MB)…');
  const response = await fetch(url, { signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error(`Photo model download failed: ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}
const bytes = cached ?? await download();
if (createHash('sha256').update(bytes).digest('hex') !== expected) throw new Error('Unexpected U²-NetP model. Check site/u2netp.onnx.');
if (!cached) {
  const temp = new URL(`.u2netp-${randomUUID()}.tmp`, file);
  await writeFile(temp, bytes, { flag: 'wx' });
  try {
    await link(temp, file);
  } catch (error) {
    if (error.code !== 'EEXIST' || !(await readFile(file)).equals(bytes)) throw error;
  } finally {
    await unlink(temp);
  }
}
