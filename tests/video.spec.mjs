import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

async function openVideo(page) {
  await page.goto('/?message1=YES&message2=NO');
  await page.locator('#edit').click();
  const section = page.locator('#video-export');
  await expect(page.locator('#gif + #video-export')).toHaveCount(1);
  await expect(section).not.toHaveAttribute('open', '');
  const summary = section.locator('summary');
  await summary.focus();
  await page.keyboard.press('Enter');
  await expect(section).toHaveAttribute('open', '');
  return { section, download: section.locator('#download-video'), status: section.getByRole('status') };
}

async function choose(page, label, option) {
  await page.getByRole('combobox', { name: label, exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

async function decode(page, bytes, format) {
  return page.evaluate(async ({ bytes, format }) => {
    const raw = Uint8Array.from(atob(bytes), char => char.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([raw], { type: `video/${format}` }));
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.playbackRate = .5;
    video.style.cssText = 'position:fixed;bottom:0;left:0;width:64px;height:36px';
    document.body.append(video);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 36;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const frames = await new Promise((resolve, reject) => {
        const samples = [];
        const timeout = setTimeout(() => reject(new Error('Video did not finish playing')), 20_000);
        video.onended = () => { clearTimeout(timeout); resolve(samples); };
        video.onerror = () => { clearTimeout(timeout); reject(video.error); };
        function sample(mediaTime) {
          ctx.drawImage(video, 0, 0, 64, 36);
          const pixels = ctx.getImageData(0, 0, 64, 36).data;
          let sculpture = 0, silhouette = '';
          for (let i = 0; i < pixels.length; i += 4) {
            const colored = pixels[i + 2] - pixels[i] > 40;
            if (colored) sculpture++;
            silhouette += colored ? '1' : '0';
          }
          samples.push({ time: mediaTime, corner: [...pixels.slice(0, 3)], sculpture, silhouette });
        }
        function frame(_, { mediaTime }) {
          sample(mediaTime);
          video.requestVideoFrameCallback(frame);
        }
        video.src = url;
        video.requestVideoFrameCallback(frame);
        video.play().catch(error => { clearTimeout(timeout); reject(error); });
      });
      return { width: video.videoWidth, height: video.videoHeight, duration: video.currentTime, frames };
    } finally {
      video.pause();
      video.remove();
      URL.revokeObjectURL(url);
    }
  }, { bytes: bytes.toString('base64'), format });
}

for (const forceWebM of [false, true]) {
  test(`downloads a playable 720p ${forceWebM ? 'WebM fallback' : 'preferred video'} with moving sculpture frames`, async ({ page }, info) => {
    if (info.project.name === 'mobile') await page.setViewportSize({ width: 320, height: 640 });
    if (forceWebM) await page.addInitScript(() => {
      if (!window.MediaRecorder) return;
      const Recorder = window.MediaRecorder;
      // Leave runtime support reporting intact; force failure when opening MP4.
      window.MediaRecorder = new Proxy(Recorder, {
        construct(target, [stream, options]) {
          if (options.mimeType.startsWith('video/mp4')) throw new Error('Test MP4 encoder failure');
          return new target(stream, options);
        },
      });
    });
    const { section, download, status } = await openVideo(page);
    const supported = await page.evaluate(() => ({
      mp4: typeof MediaRecorder === 'function' && ['video/mp4;codecs=avc1.42001f', 'video/mp4'].some(type => MediaRecorder.isTypeSupported(type)),
      webm: typeof MediaRecorder === 'function' && ['video/webm;codecs=vp8', 'video/webm;codecs=vp9', 'video/webm'].some(type => MediaRecorder.isTypeSupported(type)),
      capture: typeof HTMLCanvasElement.prototype.captureStream === 'function',
    }));
    if (!supported.capture || (!supported.mp4 && !supported.webm)) {
      await expect(section.getByText(/Video export is unavailable/)).toBeVisible();
      await expect(download).toHaveCount(0);
      return;
    }
    test.skip(forceWebM && !supported.webm, 'This browser has no WebM encoder');

    await choose(page, 'Background', 'Warm');
    if (!forceWebM) await choose(page, 'Camera motion', 'Full orbit');
    await choose(page, 'Duration', '4 seconds');
    await page.locator('[data-angle="90"]').click();
    await expect(page.locator('#view-label')).toHaveText('Side view');
    const before = page.url();
    await expect(download).toBeEnabled();
    await section.screenshot({ path: info.outputPath('video-controls.png') });
    const event = page.waitForEvent('download');
    await download.click();
    await expect(download).toHaveText('Cancel video export');
    await expect(section.getByRole('progressbar')).toHaveAttribute('value', /[1-9]/);
    const file = await event;
    const format = forceWebM || !supported.mp4 ? 'webm' : 'mp4';
    expect(file.suggestedFilename()).toBe(`doubletake-${forceWebM ? 'reveal' : 'orbit'}.${format}`);
    await expect(status).toHaveText(`${format === 'mp4' ? 'MP4' : 'WebM'} download started.`);
    await expect(page.locator('#view-label')).toHaveText('Side view');
    await expect(page).toHaveURL(before);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    const path = info.outputPath(file.suggestedFilename());
    await file.saveAs(path);
    const bytes = await readFile(path);
    if (format === 'mp4') expect(bytes.toString('ascii', 4, 8)).toBe('ftyp');
    else expect(bytes.subarray(0, 4).toString('hex')).toBe('1a45dfa3');
    const { width, height, duration, frames } = await decode(page, bytes, format);
    expect([width, height]).toEqual([1280, 720]);
    expect(duration).toBeGreaterThan(3.55);
    expect(duration).toBeLessThan(4.3);
    expect(frames[0].time).toBeLessThan(.4);
    expect(frames.at(-1).time).toBeGreaterThan(3);
    expect(new Set(frames.map(frame => frame.silhouette)).size).toBeGreaterThan(5);
    for (const frame of frames) {
      expect(frame.sculpture).toBeGreaterThan(20);
      frame.corner.forEach((channel, index) => expect(Math.abs(channel - [244, 233, 217][index])).toBeLessThan(16));
    }
  });
}

test('cancel and finish changes discard the recording; a new export succeeds', async ({ page }) => {
  const { section, download, status } = await openVideo(page);
  test.skip(!(await download.count()), 'This browser has no video encoder');
  await choose(page, 'Duration', '4 seconds');
  const downloaded = [];
  page.on('download', file => downloaded.push(file));
  await download.click();
  await expect(section.getByRole('progressbar')).toHaveAttribute('value', /[1-9]/);
  await page.keyboard.press('Enter');
  await expect(status).toHaveText('Video export canceled.');
  await expect(download).toBeFocused();
  // Wait in the page itself so driver scheduling cannot let a short recording
  // finish before the simulated edit reaches the browser.
  await download.evaluate(button => new Promise(resolve => {
    const section = button.closest('details');
    const observer = new MutationObserver(() => {
      if (!section.querySelector('progress')?.value) return;
      observer.disconnect();
      const input = document.getElementById('color');
      input.value = '#d83535';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      resolve();
    });
    observer.observe(section, { childList: true, subtree: true, attributeFilter: ['value'] });
    button.click();
  }));
  await expect(download).toHaveText('Download video');
  await expect(section.getByRole('progressbar')).toHaveCount(0);
  await Promise.all([page.waitForEvent('download'), download.click()]);
  expect(downloaded).toHaveLength(1);
  await expect(status).toContainText('download started');
});

test('an unfinished sculpture cannot start a recording', async ({ page }) => {
  const { download, status } = await openVideo(page);
  test.skip(!(await download.count()), 'This browser has no video encoder');
  await expect(download).toBeEnabled();
  await page.locator('#message1').fill('');
  await expect(download).toBeDisabled();
  await expect(status).toHaveText('A finished sculpture is needed to record video.');
  await page.locator('#message1').fill('YES');
  await expect(download).toBeEnabled();
});

test('unsupported browser keeps the GIF available', async ({ page }) => {
  await page.addInitScript(() => { window.MediaRecorder = undefined; });
  const { section, download } = await openVideo(page);
  await expect(section.getByText('Video export is unavailable in this browser. Try the GIF above.')).toBeVisible();
  await expect(download).toHaveCount(0);
  await expect(page.locator('#gif')).toBeEnabled();
});
