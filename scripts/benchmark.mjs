import { cpus, arch, platform } from 'node:os';
import { chromium } from '@playwright/test';

const urls = process.argv.slice(2);
if (!urls.length) {
  process.exitCode = 1;
  console.error('Usage: npm run benchmark -- <workbench-url> [comparison-url]');
} else {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  try {
    console.log(`Chromium ${browser.version()} · ${platform()} ${arch()} · ${cpus()[0]?.model}`);
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    for (const address of urls) {
      const url = new URL(address);
      url.searchParams.set('message1', 'M'.repeat(64));
      url.searchParams.set('message2', 'Q'.repeat(64));
      await page.goto(url.href);
      await page.locator('#message1').evaluate(field => {
        if (field.value.length !== 64) throw new Error('Expected the 64-letter stress fixture to load');
      });
      const results = await page.evaluate(async () => {
        const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
        const percentile = (values, fraction) => {
          const sorted = [...values].sort((a, b) => a - b);
          return Number(sorted[Math.ceil(sorted.length * fraction) - 1].toFixed(2));
        };
        const results = [];
        for (const [id, values] of [
          ['color', ['#37679a', '#ac7724']],
          ['message1', ['M'.repeat(63) + 'W', 'M'.repeat(64)]],
        ]) {
          const field = document.getElementById(id);
          const handlers = [];
          const frames = [];
          for (let index = 0; index < 35; index++) {
            await frame();
            const start = performance.now();
            field.value = values[index % 2];
            field.dispatchEvent(new Event('input', { bubbles: true }));
            const handler = performance.now() - start;
            await frame();
            await frame();
            if (index >= 5) {
              handlers.push(handler);
              frames.push(performance.now() - start);
            }
          }
          results.push({
            input: id,
            handlerP50ms: percentile(handlers, .5),
            handlerP95ms: percentile(handlers, .95),
            twoFramesP95ms: percentile(frames, .95),
          });
        }
        return { renderer: document.getElementById('fallback').hidden ? 'WebGL' : 'Canvas 2D', results };
      });
      console.log(`${address} · ${results.renderer} · 30 samples per input after 5 warm-up edits`);
      console.table(results.results);

      const stl = await page.evaluate(async () => {
        const { createModel, exportSTL } = await import(new URL('./model.mjs', location.href).href);
        const model = createModel('M'.repeat(64), 'Q'.repeat(64));
        const times = [];
        let bytes;
        for (let index = 0; index < 7; index++) {
          const start = performance.now();
          bytes = exportSTL(model);
          if (index >= 2) times.push(performance.now() - start);
        }
        times.sort((a, b) => a - b);
        const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
        return {
          medianMs: Number(times[2].toFixed(2)),
          bytes: bytes.byteLength,
          sha256: Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join(''),
        };
      });
      console.log('Classic Blocks STL encoding · 5 samples after 2 warm-up exports', stl);
    }
  } finally {
    await browser.close();
  }
}
