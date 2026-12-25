import { test, expect } from '@playwright/test';

async function openPrintCheck(page) {
  await page.locator('#edit').click();
  const check = page.locator('#print-check');
  if (!await check.evaluate(node => node.open)) await check.locator(':scope > summary').click();
  return page.getByRole('region', { name: 'Printer estimate' });
}

async function select(page, name, value) {
  await page.getByRole('combobox', { name, exact: true }).click();
  await page.getByRole('option', { name: value, exact: true }).click();
}

async function enter(page, name, value) {
  const input = page.getByRole('spinbutton', { name, exact: true });
  await input.fill(value);
  await input.press('Tab');
  return input;
}

test('printer estimates respond to scale, style and saved local profiles', async ({ page }, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/?message1=HELLO&message2=WORLD');
  const printer = await openPrintCheck(page);
  const grams = printer.locator('dt').filter({ hasText: /^Filament$/ }).locator('+ dd');
  await expect(grams).toContainText(' g');
  const original = parseFloat(await grams.innerText());
  await page.locator('#print-scale').click();
  await page.getByRole('option', { name: '250%', exact: true }).click();
  await expect.poll(async () => parseFloat(await grams.innerText())).toBeGreaterThan(original);
  const pixel = await grams.innerText();
  await page.getByRole('button', { name: 'Smooth', exact: true }).click();
  await expect(grams).toContainText(' g', { timeout: 20_000 });
  await expect(grams).not.toHaveText(pixel);

  await printer.getByText('Printer settings', { exact: true }).click();
  await select(page, 'Printer profile', 'Compact FDM');
  await select(page, 'Nozzle diameter', '0.25 mm');
  await select(page, 'Filament material', 'PETG');
  await expect(page.getByRole('spinbutton', { name: 'Density (g/cm³)' })).toHaveValue('1.27');
  await enter(page, 'Density (g/cm³)', '1.31');
  await enter(page, 'Price (USD/kg)', '0');
  await enter(page, 'Bed width (mm)', '4');
  await enter(page, 'Bed depth (mm)', '4');
  await expect(printer.getByText('Too large', { exact: true })).toBeVisible();
  await expect(printer.getByText('$0.00', { exact: true })).toBeVisible();
  const invalid = await enter(page, 'Infill (%)', '101');
  await expect(invalid).toHaveAttribute('aria-invalid', 'true');
  await expect(printer.getByRole('alert')).toContainText('Using 15');
  await enter(page, 'Infill (%)', '30');
  await expect(invalid).not.toHaveAttribute('aria-invalid', 'true');
  await expect(page).not.toHaveURL(/nozzle|PETG|compact/i);

  await page.reload();
  await openPrintCheck(page);
  await expect(printer.getByText('Compact FDM · PETG · 0.25 mm nozzle')).toBeVisible();
  await expect(printer.getByText('Too large', { exact: true })).toBeVisible();
  await printer.getByText('Printer settings', { exact: true }).click();
  await expect(page.getByRole('spinbutton', { name: 'Density (g/cm³)' })).toHaveValue('1.31');
  await expect(page.getByRole('spinbutton', { name: 'Infill (%)' })).toHaveValue('30');
  const profile = page.getByRole('combobox', { name: 'Printer profile' });
  await profile.press('Space');
  await expect(page.getByRole('option', { name: 'Standard FDM' })).toBeVisible();
  await page.keyboard.press('Home');
  await page.keyboard.press('Enter');
  await expect(printer.getByText('Standard FDM · PLA · 0.4 mm nozzle')).toBeVisible();
  await expect(profile).toBeFocused();
  await select(page, 'Printer profile', 'Compact FDM');
  await expect(printer.getByText('Compact FDM · PETG · 0.25 mm nozzle')).toBeVisible();
  await expect(printer.getByText('Too large', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await printer.scrollIntoViewIfNeeded();
  await printer.screenshot({ path: info.outputPath('printer.png') });
});

test('printer worker failure leaves STL available and the estimate can retry', async ({ page }) => {
  await page.addInitScript(() => {
    let failed = false;
    window.Worker = class extends Worker {
      constructor(url, options) {
        if (!failed && String(url).includes('printer-worker')) {
          failed = true;
          throw new Error('Test worker failure');
        }
        super(url, options);
      }
    };
  });
  await page.goto('/?message1=HELLO&message2=WORLD');
  const printer = await openPrintCheck(page);
  await expect(printer.getByText('Estimate unavailable. Check the model in your slicer.')).toBeVisible();
  await expect(page.locator('#export')).toBeEnabled();
  await printer.getByRole('button', { name: 'Retry estimate' }).click();
  await expect(printer.getByText('Extrusion time', { exact: true })).toBeVisible();
});
