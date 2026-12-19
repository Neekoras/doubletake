# Doubletake

[Open Doubletake](https://shadow.neekoras.com/) to turn two messages into a 3D sculpture that reads differently from the front and side. The browser builds the mesh and exports an upright, millimeter-scale STL. Share links carry the messages, fonts, finish, and print options.

Select **Reveal both views** to fit the sculpture to the stage, line it up with the front message, and then turn 90° to reveal the side message. Drag the sculpture to orbit it yourself. With reduced motion, the reveal control jumps to one reading at a time. **Compare silhouettes** shows both orthographic projections side by side, drawn from the occupied cells of the current model, including the base if one has been added.

Choose a font independently for each view, or link the two font controls to use the front font on both and keep later changes in sync. The workbench opens in Grotesk Sans. Older settings links without font parameters still use Classic Blocks.

## Print Check

- [**M / W**, Classic Blocks](https://shadow.neekoras.com/?message1=M&font1=classic&font2=classic&repair=true): remove one redundant floating part to leave one solid part.
- [**HELLO / WORLD**, Classic Blocks](https://shadow.neekoras.com/?message1=HELLO&message2=WORLD&font1=classic&font2=classic&base=true): join five grounded parts with a base below the letters.
- [**DOUBLE / TAKE**, Grotesk Sans](https://shadow.neekoras.com/?message1=DOUBLE&message2=TAKE&font1=grotesk&font2=grotesk&bridge=true&base=true): connect all four floating parts inside the silhouettes, then join the six grounded parts with a base. The STL has one closed shell.
- [**DOUBLE / TAKE**, Editorial Serif and Heavy Sans](https://shadow.neekoras.com/?message1=DOUBLE&message2=TAKE&font1=editorial&font2=heavy&bridge=true&base=true): connect five of nine floating parts. Four remain and need support; the STL has five closed shells including the base and the parts it joins.

Print Check groups voxels that share a face and finds components with no path to the bed. Removal keeps at least one voxel on every occupied ray in both projections; it updates the ray counts after each removal. Connecting instead searches from grounded components for face-connected paths through cells allowed by both projections. Empty columns limit where a bridge can go. The base joins bed-contact cells below the letter area. Preview and export use the same prepared model.

Both `DOUBLE / TAKE` exports were independently checked for watertightness and winding and sliced in PrusaSlicer 2.7.2 with a 0.4 mm nozzle, 0.2 mm layers, 1.75 mm filament, and supports enabled. Physical printing has not been tested. To repeat the slicer check on a download:

```sh
prusa-slicer --export-gcode --nozzle-diameter 0.4 --layer-height 0.2 \
  --filament-diameter 1.75 --support-material double_take.stl
```

## Run locally

```sh
node --test
python3 -m http.server 4387 --bind 127.0.0.1 --directory site
```

Open <http://localhost:4387>. The site has no runtime dependencies or build step. It uses WebGL for the preview and falls back to Canvas 2D.

[`site/model.mjs`](site/model.mjs) intersects two extrusions of letter masks at a common cap height. When messages have different letter counts, the shorter message is split across the matching slots. Word spaces remain empty in their own projection. The WebGL preview merges coplanar faces with the same color. The STL keeps face-connected cells joined and adds small clearances at edge- and corner-only contacts. The tests verify the voxel projections and check the exported triangle mesh.

The 14-row Grotesk Sans, Editorial Serif, and Heavy Sans masks come from Barlow Bold, DM Serif Text, and Archivo Black. To regenerate them with Pillow and the three source fonts, run `python3 scripts/build-font-masks.py <font-directory> > site/font-masks.mjs`. See the [font licenses](site/font-licenses.txt). Classic Blocks uses the original seven-row alphabet.

Inspired by [Silhouette Illusion](https://github.com/Omri-Shavit/SilhouetteIllusion), by Omri Shavit and Alexandru Munteanu.

## Browser tests and benchmark

```sh
npm ci
npx playwright install chromium firefox webkit
npm run test:browser
```

The browser tests exercise the quarter-turn reveal and its interruption, reduced-motion navigation, live silhouette comparison, independent font controls, repair and base tools, a shared-link round trip, byte-checked downloads, mobile tap, and Canvas 2D rendering.

While the workbench server is running, use `npm run benchmark -- http://127.0.0.1:4387` to sample 64-character edits and Classic Blocks STL encoding in Chromium. To compare against the previous workbench (`e9a206a`), serve its `site/` directory on a second port and pass it as a second URL. The script reports input-handler time separately from time to the second animation-frame callback. The STL benchmark times encoding only and prints the output size and SHA-256 for comparison.

On the Grotesk Sans `DOUBLE / TAKE` model before print adjustments, merging coplanar faces reduces the WebGL preview from 3,414 voxel faces to 405 quads. Color edits update a WebGL uniform or the Canvas palette without rebuilding the geometry.

On Chromium 159 with software WebGL, median STL encoding time fell from 654 ms to 153 ms for 64 Ms against 64 Qs. Both builds produced the same 11,443,284 bytes and SHA-256. For the same workbench stress case, the 95th-percentile time from a text edit to the second animation-frame callback fell from 353 ms to 97 ms. These are local timings, not device-wide performance guarantees.
