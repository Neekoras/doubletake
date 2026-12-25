# Doubletake

[Open the studio](https://shadow.neekoras.com/) · [Download the inspection kit](https://github.com/Neekoras/doubletake/releases/latest/download/shelf-inspection.zip) · [Try the slice optimizer](OPTIMIZE.md)

Each view defines an outline, not a picture pasted on a face. Imagine pushing the front outline straight back and the side outline straight across. The sculpture is the material they share. An image cutout, a drawing and a word all work the same way, so you can mix them in any of nine combinations. A detail at a height where the other view is blank has nothing to intersect.

Try **Key to the City** (image and drawing) or **Safe Passage** (two image cutouts). Turn 90° to see the second reading. **Return to my work** restores the previous design and in-memory editing tools. After a reload the same history entry can restore fitted outlines, but not the original photo or its editing history. A copied example link does not include the return checkpoint.

**Download proof sheet · PNG** saves a 1600 × 2000 portrait with an angled view, both finished silhouettes and scaled print dimensions. The image uses the accepted sculpture, not your camera position, source photos or unfinished edits.

New sculptures use [Smooth geometry](SMOOTH.md) for both preview and export. Choose **Pixel** for the original block style and grid-specific print repairs. Older links open in Pixel. Both styles support text, drawings and local photo cutouts independently on either side.

[Open Doubletake](https://shadow.neekoras.com/) to turn two messages into a 3D sculpture that reads differently from the front and side. The browser builds the mesh and exports an upright, millimeter-scale STL. Share links carry the messages, fonts, finish, and print options.

Select **Reveal both views** to fit the sculpture to the stage, line it up with the front message, and then turn 90° to reveal the side message. Drag the sculpture to orbit it yourself. With reduced motion, the reveal control jumps to one reading at a time. **Compare silhouettes** shows both orthographic projections side by side, drawn from the Smooth mesh or the occupied Pixel cells, including any added base.

The gallery opens on **YES / NO** in Grotesk Sans. Select either circular silhouette to turn directly to that reading. **Edit sculpture** brings the workbench into view. Choose a font independently for each view, or link the two font controls to use the front font on both and keep later changes in sync. Older settings links without font parameters still use Classic Blocks.

## Local projects and finishes

**Video export · HD** records a 720p reveal or orbit locally. Choose a background and 4, 6 or 10 seconds. Keep the tab visible while recording. The browser uses MP4 where available or WebM where supported. Editing the sculpture or its rendered finish cancels the recording. GIF is also available.

In **My projects**, use **Download current project** to move an editable `.doubletake` file to another browser. The file includes applied source photos and hidden artwork, so share a link instead if you only want to send silhouettes. **Import project** opens a new copy. **History** compares saved versions and restores one as a new head. Up to six checkpoints are kept locally, with a 32 MiB limit on archived pixels. History and unfinished strokes are not included in the file.

Open **Advanced** in Artwork for quadratic curves, rectangles, ellipses and grid snapping. Draw on either of two ink layers; apply the drawing to keep both layers in a project. Crop, transforms and Clear affect both. Links, ink PNGs and unfinished tab drafts use the flattened drawing. Photos keep their own editing controls.

In **Print Check**, configure up to three printer profiles in this browser. Nozzle size changes the fine-detail advice. Bed fit checks the current orientation and a quarter turn. Material weight, USD cost and extrusion time use the finished geometry, two walls, three top and bottom layers, your infill, and 40 mm/s. Allow separately for supports, travel, warm-up and waste; confirm in a slicer.

**Actual-size preview** uses the selected print dimensions. On a secure site with immersive WebXR and hit testing, aim at a flat tabletop and tap to place the model. Otherwise download the local GLB in metres for a compatible viewer. Pixel previews omit the tiny clearance cuts used for printing. Use STL or 3MF for fabrication.

Choose **Upload font…** in either font menu for a local TTF or OTF (up to 8 MB). Type your lettering, check the fitted silhouette and choose **Edit as artwork**. Confirm in the drawing pad to use it. The last font remains available to the other view in this tab. Projects preserve editable ink, not the font file or a typesetting layer. Switch to Text to return to your built-in lettering.

**My projects** autosaves edits in this browser using IndexedDB. Open a thumbnail to resume, or rename, duplicate or remove a project. Applied source photos, adjustments and hidden artwork stay on this device. Clearing site data removes them. Shared links reopen fitted shapes only. Opening a link starts a separate session; use My projects to edit the saved original. Examples are temporary: use Save as new project to keep one. Wait for the saved message before leaving.

Use **Original** to adjust reference opacity and trace from blank. **Smooth edges** filters small flecks and pinholes before manual edits. Transform artwork moves, rotates, flips or resizes the ink and photo together, with clipping at the paper boundary. The sculpture fits ink bounds; width adjustments change the proportions.

**Finish options** adds heavier strokes and horizontal letter placement after the first character. Condensed Sans and Wide Serif are width variants of existing faces. Message edits reset offsets. Material, lighting and background affect previews and local PNG/GIF renders only. Download reveal produces a looping 480 px GIF.

**Print Check** samples 64 horizontal sections with 80 rays in each direction. Thin sections use the second percentile of axial spans, not minimum wall thickness. The weak join heuristic flags a total area below one third of sections on either side. Overhang area includes bridges; Pixel estimates use pre-relief surfaces with a width allowance. These checks can miss individual features and disconnected parts. Run `node scripts/print-kit.mjs /tmp/doubletake-trial` with a fresh output directory for [physical test samples](PRINT-KIT.md).

## Drawing and photos

Hold **Alt** (Option on Mac) and scroll vertically over the canvas to zoom at the pointer. While zoomed in, drag with the middle mouse button to pan without switching tools. Ordinary scrolling and browser zoom keep their usual behavior. Use Fit canvas to reset.

**Download ink PNG** beside the editor title saves the last completed edit on a transparent 768 × 768 canvas. It excludes the original photo, unfinished gestures and fitted-only fixes. Reopening a shared link starts from the fitted shape. Importing a PNG through Artwork applies the current detail threshold to its transparency.

Even a small eraser mark in an otherwise solid cobalt PNG is enough to use its transparency instead of automatic cutout. Completely opaque images still go through automatic cutout.

In **Edit sculpture**, choose **Text** or **Artwork** independently for Front and Side. In Artwork, draw immediately or choose an image and draw over it. Importing replaces the canvas. **Start blank** switches from a photo to a fresh sketch. Undo restores the previous canvas in either case. **Use front** or **Use side** applies the shape.

Brush (B), Eraser (E), Line (L), Fill (F), Pan (H) and Crop (C) work on both sketches and photos. Mirror (M) reflects brush, eraser and line strokes. Use the brackets to adjust size. Undo and redo apply to whole gestures. A second finger pans and zooms instead of leaving a mark. An unfinished drawing can be resumed in the same browser tab when session storage is available.

Choose a **Round**, **Chisel** or **Diamond** tip beside Size. Drag Size to preview the tip at the current zoom. With Line selected, hold Shift to snap to 45° steps. With Brush selected, Shift-drag draws a straight line at any angle using the same tip. The eraser stays round.

The drawing proof follows long, fine strokes that would otherwise disappear beside thicker marks. Check the small fitted silhouette before applying: very short strokes, tight gaps and fine corners may still merge or disappear on the 42-row grid. Photos keep their separate coverage threshold.

To clean up a stray island in a drawing or photo, select **Fill** and Shift-click its ink. This removes the connected area in one undoable step. Ink that only touches diagonally stays separate. This uses the same half-opacity boundary as Fill, so faint antialiased edges can remain in a PNG. A normal tap still fills empty space.

Without a keyboard, select **Fill** and turn on **Remove ink**. Tap each unwanted area. Turn it off, switch tools or press F to return to ordinary filling. Mirror settings are kept for the next stroke.

On supported pens, flip to the eraser end to remove ink without switching tools. Flip back to keep drawing. Pan stays in navigation mode with either end.

Turn on **Original** to see the photo through the ink while you trace or erase. It follows zoom, pan and replacement history. The fitted proof and exported sculpture use only the ink.

In Artwork, choose, paste or drop a local image. Only the first file is used. Web links alone are not imported. Choose Cancel during import to keep editing the current silhouette without waiting for the cutout.

PNG, JPEG and WebP files up to 25 MB are processed locally. Transparent art uses its alpha; opaque photos use a local saliency model. Contrast mode is useful for dark logos on light backgrounds. Invert, adjust Detail or paint over missed edges. Adjustments retain your crop and brush marks. Automatic cutouts can miss fine features and ambiguous subjects. Share links contain the fitted binary artwork and proportions, not photo files, brush history or source pixels.

Switching a view to a drawing or photo leaves its previous text available until you reload. New links omit that hidden text. Switch back to Text before sharing if you want the words included. Existing links can still contain previous messages.

Artwork is fitted to 42 rows with up to 64 columns. Horizontal pitch follows the proportions of the ink, with a minimum width of one grid cell. A horizontal slice needs ink in both views or neither. Partial previews and inputs exceeding 90,000 cells or 36,000 exposed voxel faces before print processing cannot export. A closed mesh may have thin features; check it in your slicer.

The first `npm run dev` or `npm run build` fetches the 4.6 MB [U²-NetP ONNX model](https://huggingface.co/edgetools/u2netp) and verifies its SHA-256. Offline builds can prepopulate `site/u2netp.onnx` with the exact file pinned in `scripts/photo-model.mjs`. The built app serves its own model and WASM runtime. U²-NetP by Xuebin Qin et al. ([upstream](https://github.com/xuebinqin/U-2-Net)) is distributed under [Apache 2.0](site/u2net-license.txt); ONNX Runtime Web is distributed under [MIT](site/ort-license.txt).

### Fix height gaps

The starting column looks for nearby ink in both views while keeping existing center connections. You can move the suggestion before adding each cell. It checks nearby rows, not the connectivity of the whole sculpture.

If one view has ink at a height where the other is blank, select **Fix height gaps**. Place one cell in each highlighted row with the grid or slider. Review the fitted shapes before applying; Undo, Redo and closing the dialog leave the sculpture unchanged until **Apply fixes**. Shared links preserve corrected silhouettes. Editing the original pixels refits that view and replaces its corrections. Matching heights does not guarantee connected parts: use Print Check before exporting.

## Print Check

Beside the downloads, compare the finished width × depth × height with your local printer’s build volume. **Edit size** accepts millimetres or inches (1 in = 25.4 mm); **Set size** applies the displayed millimetre lock. A draft entry does not change downloads. For an oversized design, **Shrink** checks nearby hundredth-millimetre locks on the longest axis against the encoded dimensions and Smooth mesh validation. If none pass, enter a smaller size manually. A suggested quarter turn must be made in your slicer.

**Printer settings → Edge clearance** reserves 11 mm on each side for supports and brims by default. A 220 × 220 mm bed leaves 198 × 198 mm for a centered model, with full build height. Adjust this allowance per printer or set it to 0 for the whole bed. It does not generate supports, change existing sizes, or predict slicer toolpaths. Check your sliced footprint before printing.

**Print Check → Orientation & layer preview** compares six faces of the exported mesh, including a quarter turn when needed. The suggestion ranks fitting poses by projected steep overhangs, contact and build height. Scrub through horizontal sections at your profile’s layer height. Each view samples the middle of a layer, including the final partial layer. These are model contours, not sliced extrusion paths. **Download oriented 3MF** saves only that pose; normal exports and shared links stay upright. Recheck support placement, loose parts and adhesion in your slicer.

With supports enabled, choose **Add** and tap a dashed slot, or **Remove** and tap an amber rib. Each edit affects the full rib across all layers. Use the magnifier to zoom into a cluster, or focus the preview and use the arrow keys and Enter. **Clear** starts an empty manual layout. Each orientation has its own selection. Wait for **Saved on this device**, then reopen from **My projects**. Each project and its history retain up to six edited shape, size and printer combinations. Reopening restores the selection, not the entire Undo stack.

**Download current project** carries layouts to another browser in a version 2 `.doubletake` file. Older version 1 files open without layouts. Links omit layouts. Match the original nozzle and layer height. Each orientation recovers its ribs when the bed rotation matches. Oversized orientations can be previewed but not exported. Printer preferences remain local. Saved slots are checked against a new plan before export.

**History** labels imported ribs as saved in the file. Check the preview to see which ones apply. A bed size change that keeps the same orientation preserves that label. After reloading a customized example, you can use **Save as new project** directly. Doubletake checks the recovered selection before recording its rib count.

When upgrading a tab with earlier manual edits, reload the original design and choose **Recover earlier supports**. Repeat at each earlier size in the same tab. Only matching shapes and sizes are offered. Recovery preserves saved edits. If all six setups are full, extra edits stay pending in the tab. Restore automatic supports for every edited orientation in one setup to free a slot, then retry recovery. Older tab edits have no project ID, so opening a project or importing a file never adopts them automatically.

Changing material, density, price or infill keeps the current orientation, manual ribs and undo history. Browsing other sizes without editing ribs does not displace manual layouts. The main **Download STL** and **Download 3MF** buttons export the upright model alone. To keep the selected orientation and ribs, use **Print Check → Orientation & layer preview → Download supported 3MF**.

If the active printer settings prevent using the saved ribs for this orientation, **Download with automatic ribs** exports the automatic plan instead. Restore the indicated settings to use your edits. Inspect the layers just above the listed rib tops in your slicer. The preview lists up to five representative heights, not predicted toolpaths.

Use the numbered buttons below the layer slider to inspect areas near flat undersides, even with ribs off or cleared. Each number jumps to the first preview section above a horizontal downward face. Compare with the previous layer when available. Thin features can fall between sections. The preview groups faces by layer and shows up to five layers with the largest combined area. Check thin features, slopes, internal infill and actual bridge paths in your slicer. See [the rib trial](PRINT-KIT.md#breakaway-rib-trial) for a small test piece and the 198 mm example.

**Inspect a shelf.** Stripes mark one connected flat underside. Use **Next shelf** to check other patches on the same layer, then **Focus shelf**. XY ranges assume a centered model and a bed origin at the front left. With removable supports on, cycle through the circled positions. These project whole ribs up from below the gap; the layer count still describes the actual section. A position under a shelf may miss a bridge on it. **Add this rib** or **Remove this rib** changes the whole support. Use **Undo support edit** before closing, or wait for **Saved on this device** and reopen from **My projects**. The placement survives, not the inspection cursor or Undo stack.

**Compare sliced paths.** Export the reopened setup and slice it locally. At the same numbered layer and shelf, open **Compare sliced paths** and choose the text `.gcode` file. This reads the file on your device, never runs it, and does not save it in the project. Re-select a file after changing the shelf or rib selection. See [the comparison walkthrough](PRINT-KIT.md#compare-a-sliced-file) for supported settings, what the counts mean, and examples of a proposed rib that misses the bridge and another that adds partial coverage.

**Solid ribs** shows the additional weight and cost of all selected ribs across the entire print, using their solid volume and the printer profile’s density and price. Slicer extrusion settings and brims can change actual consumption.

Enable **Removable supports** in that panel to add amber breakaway ribs beneath steep overhangs reachable from the bed. Expand the preview for a closer look, then step through layers with the arrows. The preview and **Download supported 3MF** use the same ribs. Ribs are separate shells in the same object, with a nozzle-width side allowance and at least one layer of air above. Keep the object together, use the matching nozzle and fixed layer height (including the first layer), and inspect bridges, fragile ribs and remaining unsupported areas before printing. Internal spans and small details may need additional slicer supports. Release depends on material and printer tuning. Disable the option to export the model alone. Estimates exclude ribs.

STL has no unit metadata: import it in millimetres. 3MF declares millimetres; GLB and tabletop AR use metres. Changing scale cancels a pending STL, 3MF or proof sheet. You can also cancel before saving. Text-only edits can finish a previously requested print file under the original words.

**Set one dimension** locks width, depth or height (1–2000 mm, up to two decimals) and scales the other axes proportionally, including after edits. Choose a scale preset to release the lock. Both STL and 3MF use the same upright millimeter triangles. If rounding collapses Smooth geometry, choose a different size. 3MF is a single model without slicer settings or simulated finishes.

In **Smooth**, choose **Desk sign** for a broad plinth, **Keychain** for a side loop or **Ornament** for a rear loop. Check the scaled hole diameter, connections and both views before printing. Switching to Pixel removes the template. **Optimize for printing** compares a small set of base, stroke weight and spacing changes, favoring safe scaling, fewer floating and separate parts, then sampled thickness up to 0.8 mm. Review the estimates before applying. Remove pinned posts to compare alternatives.

**Artwork** accepts local SVG files up to 1 MB with a viewBox or pixel dimensions. Convert text to paths and use static shapes with presentation attributes and transparent backgrounds. Stylesheets, linked resources and scripts are unsupported. The editor rasterizes the silhouette; projects keep the editable raster and links keep the fitted mask.

Choose **Print and preview scale** to resize a download uniformly, including the clearances and any base. Width, depth and height measure the occupied solid in millimeters. Camera zoom does not affect the file. Shared links remember scale; choosing an example restores 100%. For a blocked Smooth lock that fits the bed, the editor checks nearby sizes up to 0.03 mm away on the same axis. Confirm the result in a slicer.

Both styles report connected parts and floating parts and can add a flat base. In **Echo / Quiet**, select the floating fragment in Print Check, preview its post and inspect both silhouettes before keeping it. Posts become permanent material in the STL. You can remove them individually in the studio. A post can change either reading. Use **Grow / Bloom** for Pixel grid repairs.

Try **Winter Square** for a two-part repair. Attach either floating lantern to the pavement, then the other. Each post becomes a lamp stand. Turn the tower sideways to see the fir tree. In **High Tide**, the posts become kite strings in front and hide inside the lighthouse from the side.

### Pixel measurements and repairs

For narrow runs, Print Check shows the smallest available scale that reaches the 0.4 mm reference, or explains when even 500% falls short. The hint uses the unrounded measurement. It never changes the selected scale or checks whether the enlarged model fits your printer.

**Bed contact** is the area of the STL touching the build plane, including any added base. **Narrowest XY run** measures the shortest continuous horizontal or depth span along a row of cells after edge clearance. These measurements describe the exported geometry, not adhesion or wall thickness. Use the slicer’s layer preview to check supports and details, especially for runs below the 0.4 mm reference nozzle size.

Even a single solid can have a downward tip that only joins the body higher up. Print Check flags each face-connected region in a horizontal grid slice above the bed with no overlap in the slice below. It uses the prepared model after print adjustments. This is not a simulation of slicer layers and does not detect every overhang.

- **Grow / Bloom**, Classic Blocks: compare the floating details before and after removing redundant material.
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
npm ci
npm test
npm run dev
```

Open <http://127.0.0.1:4387>. Vite builds the React workbench and camera controls with shadcn/ui (Base Nova) and Tailwind CSS. The sculpture uses WebGL and falls back to Canvas 2D. For a production preview, stop the dev server, run `npm run build`, then `npm run preview`. Wrangler builds and serves `dist/`.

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

With `npm run dev` running, use `npm run benchmark -- http://127.0.0.1:4387` to sample 64-character edits and Classic Blocks STL encoding in Chromium. The benchmark imports the unbundled model module. To compare against the previous workbench (`e9a206a`), serve its `site/` directory on a second port and pass it as a second URL. The script reports input-handler time separately from time to the second animation-frame callback. The STL benchmark times encoding only and prints the output size and SHA-256 for comparison.

On the Grotesk Sans `DOUBLE / TAKE` model before print adjustments, merging coplanar faces reduces the WebGL preview from 3,414 voxel faces to 405 quads. Color edits update a WebGL uniform or the Canvas palette without rebuilding the geometry.

On Chromium 159 with software WebGL, median STL encoding time fell from 654 ms to 153 ms for 64 Ms against 64 Qs. Both builds produced the same 11,443,284 bytes and SHA-256. For the same workbench stress case, the 95th-percentile time from a text edit to the second animation-frame callback fell from 353 ms to 97 ms. These are local timings, not device-wide performance guarantees.
