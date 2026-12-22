# Smooth and Pixel

Print Check can preview a vertical post from a selected floating part to grounded material. A bounded search rejects collisions with unrelated parts and checks the resulting shell counts. A valid post is not guaranteed. The search supports up to 128 shells and 12 posts. Share links pin the chosen locations to the geometry; changing the geometry clears the posts. A mismatched link must be cleared before export.

Smooth checks rounded STL coordinates for zero-area facets and oppositely paired edges. New posts must pass at every preset. If an ordinary mesh fails, a small tolerance adjustment is tried with volume and component checks. Remaining failures block the affected STL sizes only. A closed surface does not guarantee that a fine detail will survive printing.

Fresh sessions start in Smooth. Choose the sculpture style above the two readings. Smooth links use `smooth=true`; earlier links keep Pixel. Both options use the existing fitted artwork format. The original photo and brush history stay local.

Smooth intersects two perpendicular extrusions in a local Manifold worker. The three proportional fonts use sampled TrueType outlines; Classic Blocks and artwork use filtered contours of the fitted grid. Detail discarded during fitting cannot be restored. The outer corners have a small chamfer. The two proofs come from the resulting mesh, as do part counts, dimensions, the optional flat base and binary STL. Check support and adhesion in a slicer. Grid repairs, unsupported-start checks and minimum-run suggestions require Pixel.

To regenerate `site/outlines.json`, install opentype.js 1.3.4 in a separate tools directory and run `NODE_PATH=/path/to/tools/node_modules node scripts/build-outlines.cjs /path/to/fonts > site/outlines.json` with the three OFL files listed in `scripts/build-font-masks.py`. Run `node --test` and `npx playwright test smooth.spec.mjs` for regression coverage.
