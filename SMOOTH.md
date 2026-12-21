# Smooth and Pixel

Fresh sessions start in Smooth. Choose the sculpture style above the two readings. Smooth links use `smooth=true`; earlier links keep Pixel. Both options use the existing fitted artwork format. The original photo and brush history stay local.

Smooth intersects two perpendicular extrusions in a local Manifold worker. The three proportional fonts use sampled TrueType outlines; Classic Blocks and artwork use filtered contours of the fitted grid. Detail discarded during fitting cannot be restored. The outer corners have a small chamfer. The two proofs come from the resulting mesh, as do part counts, dimensions, the optional flat base and binary STL. Check support and adhesion in a slicer. Grid repairs, unsupported-start checks and minimum-run suggestions require Pixel.

To regenerate `site/outlines.json`, install opentype.js 1.3.4 in a separate tools directory and run `NODE_PATH=/path/to/tools/node_modules node scripts/build-outlines.cjs /path/to/fonts > site/outlines.json` with the three OFL files listed in `scripts/build-font-masks.py`. Run `node --test` and `npx playwright test smooth.spec.mjs` for regression coverage.
