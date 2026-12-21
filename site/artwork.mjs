import { maskHeight, maskWidth } from './masks.mjs';
import { pigment, size } from './ink.mjs';

// Share the final binary silhouette only. The source photograph and editable
// pixels stay local. Use the fragment to avoid sending shapes to the server.
const digits = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
export function artworkURL(url, artwork) {
  const encoded = artwork.map((item, index) => {
    if (!item) return 't';
    // Text kept for switching back in this editor isn't part of the artwork.
    url.searchParams.delete(`message${index + 1}`);
    const { mask, kind } = item;
    const bits = mask.join('').replaceAll('#', '1').replaceAll('.', '0');
    let value = (kind === 'draw' ? 'd' : 'i') + digits[mask[0].length - 1];
    for (let i = 0; i < bits.length; i += 6) value += digits[parseInt(bits.slice(i, i + 6), 2)];
    const aspect = item.aspect ?? mask[0].length / maskHeight;
    return `${value}~${String(Math.round(aspect * 1e6)).padStart(9, '0')}`;
  });
  if (artwork.some(Boolean)) {
    url.searchParams.set('artwork', '1');
    url.hash = `art=1.${encoded.join('.')}.end`;
  } else {
    url.searchParams.delete('artwork');
    if (url.hash.startsWith('#art=')) url.hash = '';
  }
  return url;
}

export function readArtwork(hash, required = false) {
  if (!hash.startsWith('#art=')) return required ? null : [null, null];
  if (hash.length > 950 || !hash.startsWith('#art=1.') || !hash.endsWith('.end')) return null;
  const entries = hash.slice(7, -4).split('.');
  if (entries.length !== 2 || entries.every(entry => entry === 't')) return null;
  const artwork = entries.map(raw => {
    const [entry, ratio, ...extra] = raw.split('~');
    if (extra.length || !/^\d{9}$/.test(ratio)) return null;
    if (!/^[di][\w-]+$/.test(entry)) return null;
    const width = digits.indexOf(entry[1]) + 1;
    const aspect = Number(ratio) / 1e6;
    if (aspect * 7 / width < 0.1 || aspect * 7 / width > 84) return null;
    if (width > maskWidth || entry.length !== 2 + width * maskHeight / 6) return null;
    const pixels = [...entry.slice(2)].map(c => digits.indexOf(c).toString(2).padStart(6, '0')).join('');
    if (!pixels.includes('1')) return null;
    const mask = Array.from({ length: maskHeight }, (_, i) =>
      pixels.slice(i * width, (i + 1) * width).replaceAll('1', '#').replaceAll('0', '.'));
    return { kind: entry[0] === 'd' ? 'draw' : 'image', mask, aspect };
  });
  return entries.some((entry, i) => entry !== 't' && !artwork[i]) ? null : artwork;
}

// On very wide shapes several fitted rows share a raster pixel. Reserve one
// pixel per vertical ink or gap run, using the same boundaries in every column.
function snapRows(rows, ideal) {
  const n = rows.length;
  const starts = ideal.map(() => []), ends = ideal.map(() => []);
  for (let x = 0; x < rows[0].length; x++) {
    let start = 0;
    for (let y = 1; y <= n; y++) {
      if (y < n && rows[y][x] === rows[start][x]) continue;
      starts[y].push(start);
      ends[start].push(y);
      start = y;
    }
  }
  // Work backwards to leave room for later runs, then snap towards the
  // intended aspect without collapsing any run already encountered.
  const latest = ideal.slice();
  for (let y = n - 1; y >= 0; y--) {
    latest[y] = latest[y + 1];
    for (const end of ends[y]) latest[y] = Math.min(latest[y], latest[end] - 1);
  }
  if (latest[0] < ideal[0]) return null;
  const edges = [ideal[0]];
  for (let y = 1; y <= n; y++) {
    let low = edges[y - 1];
    for (const start of starts[y]) low = Math.max(low, edges[start] + 1);
    edges.push(Math.max(low, Math.min(ideal[y], latest[y])));
  }
  return edges;
}

export function restoreInk(mask, aspect = mask[0].length / maskHeight) {
  const sheet = document.createElement('canvas');
  sheet.width = sheet.height = size;
  const ctx = sheet.getContext('2d');
  ctx.fillStyle = pigment;
  const h = size * 0.9 / Math.max(1, aspect), w = h * aspect;
  const edge = (n, count, span) => Math.round((size - span) / 2 + span * n / count);
  const ideal = Array.from({length: maskHeight + 1}, (_, i) => edge(i, maskHeight, h));
  if (ideal[maskHeight] === ideal[0]) ideal[maskHeight]++;
  // If the texture cannot fit, prioritize empty separators between bands.
  const separator = mask.map(row => row.includes('#') ? '#' : '.');
  // A gap between disjoint left and right shapes need not be a complete
  // vertical run in any individual column. Include the union as a column.
  const exact = h >= maskHeight ? ideal : snapRows(mask.map((row,y) => row + separator[y]), ideal);
  const bands = exact ?? snapRows(separator, ideal);
  const protectedColumns = new Set();
  let fitted = bands;
  if (!exact && bands) {
    // Prioritize simple contours over texture. Keep one common grid even
    // when some columns alternate more often than there are output pixels.
    const budget = ideal[maskHeight] - ideal[0];
    const patterns = new Map();
    for (let x = 0; x < mask[0].length; x++) {
      const pattern = mask.map(row => row[x]).join('');
      if (!patterns.has(pattern)) patterns.set(pattern, {
        pattern, columns: [], runs: pattern.match(/#+|\.+/g).length, gap: /#\.+#/.test(pattern),
      });
      patterns.get(pattern).columns.push(x);
    }
    // An isolated mark survives pooling; a hole does not. Reserve holes
    // first, breaking ties by pattern so horizontal flips give the same grid.
    const ordered = [...patterns.values()].sort((a,b) => Number(b.gap) - Number(a.gap) ||
      a.runs - b.runs || (a.pattern < b.pattern ? -1 : a.pattern > b.pattern ? 1 : 0));
    let constraints = separator;
    for (const {columns,pattern,runs} of ordered) {
      if (runs > budget) continue;
      const candidate = constraints.map((row,y) => row + pattern[y]);
      const grid = snapRows(candidate, ideal);
      if (!grid) continue;
      constraints = candidate;
      fitted = grid;
      for (const x of columns) protectedColumns.add(x);
    }
  }
  const boundaries = fitted ?? ideal;
  let bandEnd = maskHeight;
  for (let y = maskHeight - 1; y >= 0; y--) {
    const line = mask[y];
    if (!line.includes('#')) {
      if (bands) bandEnd = y;
      continue;
    }
    // When the raster cannot represent every run, pool collapsed ink into
    // its own band. Never spill into a reserved separator or off the sheet.
    for (let x = 0; x < line.length; x++) {
      if (line[x] !== '#') continue;
      const pool = !exact && !protectedColumns.has(x);
      const top = pool ? Math.min(boundaries[y], boundaries[bandEnd] - 1) : boundaries[y];
      const height = Math.max(pool ? 1 : 0, boundaries[y+1] - top);
      const left = edge(x, line.length, w);
      ctx.fillRect(left, top, edge(x+1, line.length, w) - left, height);
    }
  }
  return ctx.getImageData(0, 0, size, size);
}
