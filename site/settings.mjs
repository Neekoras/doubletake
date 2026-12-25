import { fonts } from './alphabet.mjs';

export const messageLimit = 64;
export const spacingLimit = 20;
export const finishes={material:['Clay','Satin','Metal'],lighting:['Studio','Side light','Overhead'],environment:['Paper','Warm','Slate']};
export const products=['Desk sign','Keychain','Ornament'];
const extras=['target','product','offsets1','offsets2','weight1','weight2',...Object.keys(finishes)];
export const printScales = [50, 75, 100, 125, 150, 200, 250, 300, 400, 500];

export function cleanMessage(value) {
  return value.replace(/[^a-zA-Z ]/g, '').toUpperCase().slice(0, messageLimit);
}

export function readSettings(search) {
  const params = new URLSearchParams(search);
  const options={};
  const target=params.get('target');
  if (/^[012]:\d{1,4}(\.\d{1,2})?$/.test(target) && +target.slice(2)>=1 && +target.slice(2)<=2000) options.target=target;
  if (params.get('smooth')==='true' && products.includes(params.get('product'))) options.product=params.get('product');
  for(const key of extras) {
    const value=params.get(key);
    if(key.startsWith('weight') && value==='true') options[key]=true;
    if(key.startsWith('offsets') && /^4[0-8]{1,63}$/.test(value)) options[key]=value;
    if(finishes[key]?.indexOf(value)>0) options[key]=value;
  }
  const color = params.get('color');
  const spacing = Number(params.get('spacing'));
  const font = name => Object.hasOwn(fonts, params.get(name)) ? params.get(name) : 'classic';
  return {
    ...options,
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
  for(const key of extras) url.searchParams.delete(key);
  for (const [key, value] of Object.entries(settings)) {
    if (key === 'font1' || key === 'font2') url.searchParams.set(key, value);
    else if (value === defaults[key]) url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  return url;
}
