import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { createModel, exportSTL } from '../site/model.mjs';
import { inspectPrint, preparePrint } from '../site/print-check.mjs';

const pageErrors = new WeakMap();
test.beforeEach(async ({ page }) => {
  const errors = [];
  pageErrors.set(page, errors);
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
  });
  await page.goto('/?font1=classic&font2=classic');
});
test.afterEach(({ page }) => expect(pageErrors.get(page)).toEqual([]));

async function checkDownload(page, first, second, options) {
  const source = createModel(first, second, 0, options);
  const { model } = preparePrint(source, inspectPrint(source), options);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download STL' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe(`${first.toLowerCase()}_${second.toLowerCase()}.stl`);
  const actual = await readFile(await download.path());
  const expected = Buffer.from(exportSTL(model));
  assert.ok(actual.equals(expected), 'Downloaded STL matches the selected model byte for byte');
}

test('turn, repair and share a sculpture', async ({ page, browser }) => {
  const front = page.getByRole('button', { name: 'Show front GROW', exact: true });
  const side = page.getByRole('button', { name: 'Show side BLOOM', exact: true });
  await page.getByRole('button', { name: 'Grow / Bloom' }).click();
  await expect(page.locator('#print-floating')).toHaveText('1');
  await front.click();
  await expect(front).toHaveAttribute('aria-pressed', 'true');
  await side.click();
  await expect(side).toHaveAttribute('aria-pressed', 'true');
  const repair = page.getByRole('checkbox', { name: 'Remove redundant floating parts' });
  await repair.focus();
  await page.keyboard.press('Space');
  await expect(page.locator('#print-floating')).toHaveText('0');
  await expect(page.locator('#print-note')).toContainText('Both message silhouettes match');
  await checkDownload(page, 'GROW', 'BLOOM', { repair: true });
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async () => { throw new Error('Clipboard unavailable'); },
    } });
  });
  await page.getByRole('button', { name: 'Copy link' }).click();
  const sharedURL = await page.getByRole('textbox', { name: 'Copy this link' }).inputValue();
  const fresh = await browser.newPage();
  try {
    await fresh.goto(sharedURL);
    await expect(fresh.getByRole('checkbox', { name: 'Remove redundant floating parts' })).toBeChecked();
    await expect(fresh.locator('#print-floating')).toHaveText('0');
  } finally {
    await fresh.close();
  }
  await repair.uncheck();
  await expect(page.locator('#print-floating')).toHaveText('1');
});

test('base joins the example and the export reflects the selection', async ({ page, isMobile }) => {
  const example = page.getByRole('button', { name: 'Hello / World' });
  if (isMobile) await example.tap();
  else await example.click();
  await expect(page.locator('#print-parts')).toHaveText('5');
  await expect(page.locator('#bed-contact')).toHaveText('334.63 mm²');
  await expect(page.locator('#xy-run')).toHaveText('1.840 mm');
  await page.getByRole('checkbox', { name: 'Add a base to join grounded parts' }).check();
  await expect(page.locator('#bed-contact')).toHaveText('443.87 mm²');
  await expect(page.locator('#print-parts')).toHaveText('1');
  await checkDownload(page, 'HELLO', 'WORLD', { base: true });
  await page.getByRole('textbox', { name: 'Front message' }).fill('');
  await expect(page.locator('#print-empty')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download STL' })).toBeDisabled();
  await page.getByRole('textbox', { name: 'Front message' }).fill('hello');
  await expect(page.getByRole('button', { name: 'Download STL' })).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('Canvas fallback draws the floating overlay and responds to color and repair', async ({ page }) => {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...options) {
      return type === 'webgl' ? null : getContext.call(this, type, ...options);
    };
  });
  await page.reload();
  await page.getByRole('button', { name: 'Grow / Bloom' }).click();
  const canvas = page.locator('#fallback');
  await expect(canvas).toBeVisible();
  await page.getByText('Finish options', { exact: true }).click();
  await page.locator('#color').fill('#2266cc');
  const warmPixels = () => canvas.evaluate(element => {
    const pixels = element.getContext('2d').getImageData(0, 0, element.width, element.height).data;
    let count = 0;
    for (let index = 0; index < pixels.length; index += 4) {
      if (pixels[index] > pixels[index + 1] * 1.2 && pixels[index + 1] > pixels[index + 2] * 1.3 && pixels[index + 3] > 240) count++;
    }
    return count;
  });
  await expect.poll(warmPixels).toBeGreaterThan(0);
  await page.getByRole('checkbox', { name: 'Remove redundant floating parts' }).check();
  await expect.poll(warmPixels).toBe(0);
  await page.locator('#color').fill('#dd8822');
  await expect.poll(warmPixels).toBeGreaterThan(0);
});

test('choose a font per view, link both fonts, and export that geometry', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Edit sculpture' }).click();
  await page.getByRole('button', { name: 'Pixel', exact: true }).click();
  await page.locator('#message1').fill('H');
  await page.locator('#message2').fill('W');
  const front = page.getByRole('combobox', { name: 'Front font' });
  const side = page.getByRole('combobox', { name: 'Side font' });
  const selected = trigger => trigger.locator('[data-slot="select-value"]');
  async function choose(trigger, name) {
    await trigger.click();
    await page.getByRole('option', { name, exact: true }).click();
    await expect(selected(trigger)).toHaveText(name);
  }
  await expect(selected(front)).toHaveText('Grotesk Sans');
  await choose(front, 'Editorial Serif');
  await choose(side, 'Heavy Sans');
  await expect(selected(front)).toHaveText('Editorial Serif');
  await page.reload();
  await expect(selected(front)).toHaveText('Editorial Serif');
  await expect(selected(side)).toHaveText('Heavy Sans');
  await checkDownload(page, 'H', 'W', { font1: 'editorial', font2: 'heavy' });

  const link = page.getByRole('checkbox', { name: 'Use the same font on both sides' });
  await link.check();
  await expect(selected(side)).toHaveText('Editorial Serif');
  await choose(side, 'Grotesk Sans');
  await expect(selected(front)).toHaveText('Grotesk Sans');
  await link.uncheck();
  await choose(side, 'Heavy Sans');
  await expect(selected(front)).toHaveText('Grotesk Sans');
});

test('camera and spacing controls update the model and shared settings', async ({ page }) => {
  await page.getByRole('button', { name: 'Edit sculpture' }).click();
  const cycle = page.getByRole('switch', { name: 'Auto-turn' });
  await cycle.click();
  await expect(cycle).toBeChecked();
  await expect(page).toHaveURL(/isCycling=true/);
  const rotation = page.getByRole('slider', { name: 'Rotation' });
  await expect(page.locator('#rotation [data-slot="slider-track"]')).toBeVisible();
  await rotation.press('End');
  await expect(cycle).not.toBeChecked();
  await expect(page.locator('#angle')).toHaveText('359°');
  await page.getByText('Finish options', { exact: true }).click();
  const spacing = page.getByRole('slider', { name: 'Letter spacing' });
  await spacing.press('ArrowRight');
  await expect(page.locator('#spacing-value')).toHaveText('0.01');
  await expect(page).toHaveURL(/spacing=0.01/);
  await page.reload();
  await page.getByText('Finish options', { exact: true }).click();
  await expect(spacing).toHaveValue('0.01');
});

test('the gallery proofs follow the sculpture through edits and turns', async ({ page }) => {
  await page.goto('/');
  const front = page.locator('[data-angle="0"]');
  const side = page.locator('[data-angle="90"]');
  await expect(front).toHaveAccessibleName('Show front YES');
  await expect(side).toHaveAccessibleName('Show side NO');
  const proof = () => front.locator('canvas').evaluate(canvas => canvas.toDataURL());
  const yes = await proof();
  await page.getByRole('button', { name: 'SUN / MOON' }).click();
  await expect.poll(proof).not.toBe(yes);
  await side.click();
  await expect(page.locator('#stage canvas:visible')).toHaveAccessibleName('Side view: MOON');
  await page.locator('#edit').click();
  await page.locator('#message1').fill('DAY');
  await page.getByRole('button', { name: 'Back to gallery' }).click();
  await expect(front).toHaveAccessibleName('Show front DAY');
  await front.click();
  await expect(page.locator('#stage canvas:visible')).toHaveAccessibleName('Front view: DAY');
});

test('connect parts in both silhouettes and restore the operation from its URL', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Double / Take' }).click();
  await page.getByRole('button', { name: 'Pixel', exact: true }).click();
  await expect(page.locator('#print-floating')).toHaveText('4');
  const bridge = page.getByRole('checkbox', { name: 'Connect parts within the silhouettes' });
  await bridge.check();
  await expect(page.locator('#print-floating')).toHaveText('0');
  await expect(page.locator('#print-note')).toContainText('without changing either silhouette');
  await page.reload();
  await expect(bridge).toBeChecked();
  await expect(page.locator('#print-floating')).toHaveText('0');
  await checkDownload(page, 'DOUBLE', 'TAKE', { font1: 'grotesk', font2: 'grotesk', bridge: true });
});

test('reduced-motion reveal holds each reading until the next activation', async ({ page }) => {
  const reveal = page.locator('#reveal');
  await expect(reveal).toHaveText('Show front view');
  await reveal.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-angle="0"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#reveal-status')).toHaveText('Front reads H.');
  await expect(reveal).toHaveText('Show side view');
  await expect(reveal).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-angle="90"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#reveal-status')).toHaveText('Side reads W.');
  await expect(reveal).toHaveText('Show front view');
  await expect(page.getByRole('switch', { name: 'Auto-turn' })).not.toBeChecked();
});

test('the reveal reaches both readings and gives control back during the front hold', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const reveal = page.locator('#reveal');
  const front = page.locator('[data-angle="0"]');
  const side = page.locator('[data-angle="90"]');
  await reveal.click();
  await expect(front).toHaveAttribute('aria-pressed', 'true');
  await expect(side).toHaveAttribute('aria-pressed', 'true');
  await expect(reveal).toHaveText('Reveal both views');

  // Keep the 720 ms hold open while the browser driver focuses the slider.
  const start = new Date('2026-01-01T00:00:00Z');
  await page.clock.install({ time: start });
  await page.clock.pauseAt(new Date(start.getTime() + 10000));
  await reveal.click();
  await page.clock.runFor(650);
  await expect(front).toHaveAttribute('aria-pressed', 'true');
  const rotation = page.getByRole('slider', { name: 'Rotation' });
  await expect(rotation).toHaveValue('0');
  await rotation.press('ArrowRight');
  await page.clock.runFor(32);
  await expect(reveal).toHaveText('Reveal both views');
  await page.clock.runFor(850); // A stray hold timer would have begun the second leg by now.
  await expect(rotation).toHaveValue('1');
  await expect(side).toHaveAttribute('aria-pressed', 'false');
});

test('reveal fits a zoomed sculpture and announces the reading if motion is reduced mid-turn', async ({ page }) => {
  const side = page.locator('[data-angle="90"]');
  const canvas = page.locator('#stage canvas:visible');
  const reveal = page.locator('#reveal');
  await side.click();
  await expect(side).toHaveAttribute('aria-pressed', 'true');
  const fitted = await canvas.screenshot();
  const zoom = page.getByRole('button', { name: 'Zoom in' });
  await zoom.click();
  await zoom.click();
  await expect.poll(async () => (await canvas.screenshot()).equals(fitted)).toBe(false);

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(reveal).toHaveText('Reveal both views');
  await reveal.click();
  await expect(page.locator('#view-label')).toHaveText('Turning to side');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(side).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#reveal-status')).toHaveText('Side reads W.');
  await expect.poll(async () => (await canvas.screenshot()).equals(fitted)).toBe(true);
});

test('comparison follows live edited geometry and recovers from empty input', async ({ page }) => {
  const compare = page.locator('#projection-toggle');
  const panel = page.locator('#projection-panel');
  const front = page.locator('#projection-front');
  const side = page.locator('#projection-side');
  const bitmap = locator => locator.evaluate(canvas => canvas.toDataURL());
  await expect(panel).toBeHidden();
  await compare.click();
  await expect(compare).toHaveAttribute('aria-expanded', 'true');
  await expect(panel).toBeInViewport({ ratio: 0.95 });
  await expect(front).toBeVisible();
  await expect(side).toBeVisible();
  await expect(front).toHaveAccessibleName('Front silhouette: H');
  await expect(side).toHaveAccessibleName('Side silhouette: W');
  const originalWidth = await front.evaluate(canvas => canvas.width);
  await page.setViewportSize({ width: 320, height: 740 });
  await expect.poll(() => front.evaluate(canvas => canvas.width)).toBeLessThan(originalWidth);
  const initial = await bitmap(front);

  const input = page.getByRole('textbox', { name: 'Front message' });
  await input.fill('A B');
  await expect(front).toHaveAccessibleName('Front silhouette: A B');
  await expect.poll(() => bitmap(front)).not.toBe(initial);
  await input.fill('');
  await expect(page.locator('#projection-empty')).toBeVisible();
  await expect(front).toBeHidden();
  await expect(page.locator('#reveal')).toBeDisabled();
  await input.fill('HELLO');
  await expect(front).toHaveAccessibleName('Front silhouette: HELLO');
  await expect(front).toBeVisible();
  await compare.click();
  await expect(panel).toBeHidden();
  await expect(compare).toHaveAttribute('aria-expanded', 'false');
});
