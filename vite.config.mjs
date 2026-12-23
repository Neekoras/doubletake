import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: 'site',
  base: './',
  plugins: [react(), tailwindcss(), {
    name: 'font-licenses',
    generateBundle() {
      for (const fileName of ['gifenc-license.txt','font-licenses.txt', 'fonts/dm-sans-OFL.txt', 'fonts/newsreader-OFL.txt', 'ort-license.txt', 'u2net-license.txt']) {
        const source = readFileSync(new URL(`./site/${fileName}`, import.meta.url));
        this.emitFile({ type: 'asset', fileName, source });
      }
    },
  }],
  resolve: { alias: { '@': fileURLToPath(new URL('./site', import.meta.url)) } },
  worker: { format: 'es' },
  build: { outDir: '../dist', emptyOutDir: true },
});
