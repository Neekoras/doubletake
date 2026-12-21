import { fonts } from './alphabet.mjs';

export const messageLimit = 64;
export const spacingLimit = 20;
export const printScales = [50, 75, 100, 125, 150, 200, 250, 300, 400, 500];

export function cleanMessage(value) {
  return value.replace(/[^a-zA-Z ]/g, '').toUpperCase().slice(0, messageLimit);
}

export function readSettings(search) {
  const params = new URLSearchParams(search);
  const color = params.get('color');
  const spacing = Number(params.get('spacing'));
  const font = name => Object.hasOwn(fonts, params.get(name)) ? params.get(name) : 'classic';
  return {
    smooth: params.get('smooth') === 'true',
    message1: cleanMessage(params.get('message1') ?? 'H').trim(),
    message2: cleanMessage(params.get('message2') ?? 'W').trim(),
    color: /^#[\da-f]{6}$/i.test(color) ? color.toLowerCase() : null,
    spacing: Number.isFinite(spacing) ? Math.round(Math.max(0, Math.min(spacingLimit, spacing)) * 100) / 100 : 0,
    isCycling: params.get('isCycling') === 'true',
    repair: params.get('repair') === 'true',
    base: params.get('base') === 'true',
    bridge: params.get('bridge') === 'true',
    printScale: printScales.find(percent => String(percent) === params.get('printScale')) ?? 100,
    font1: font('font1'),
    font2: font('font2'),
  };
}

export function settingsURL(href, settings) {
  const url = new URL(href);
  const defaults = readSettings('');
  for (const [key, value] of Object.entries(settings)) {
    if (key === 'font1' || key === 'font2') url.searchParams.set(key, value);
    else if (value === defaults[key]) url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  return url;
}
