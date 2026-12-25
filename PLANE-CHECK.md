# Compare the same move across slices

Open `top.html` from the extracted inspection kit in a browser. It works offline. Choose a layer, shelf and move type, then change the lower Z without moving the target. The preview cuts through the layer; the slicer reports its top. The orange dot marks the start in the first file. Coordinates are bed XY in millimetres. Compare **both endpoints**: two equally long moves may be in different places.

- **111, shelf 1, bridge:** Compare Z22.0 with Z21.8. `baseline` is the 59-rib edit. `plus12` and `plus13` each add one position to it. `only12` clears all others. Position 13 adds 32 hits at Z21.8 but still misses the end. The `two-shelves` control uses slicer supports on the plain model. Its extra plane Z22.096 is distinct from Z22.0. Check Z21.6 for its interface.
- **332, shelf 1, bridge:** Compare Z66.2 and Z65.8. Switch to shelf 2 to check a different region on the same layer. A rib under one does not establish coverage on the other.
- **380, whole layer:** The 53.451 mm internal bridge at Z76.0 has both ends backed at Z75.8 in the baseline. Only 320 of 1,001 samples overlap there. Length alone is not an unsupported span.
- **Front down:** Open `front.html`. At 332 the slice skips Z66.2 entirely. Z66.0 has extrusion, but zero hits on this bridge. Check the floating-part and bed-adhesion warnings in the slicer. See `pose-check.md` for the other orientations.

The report compares the longest bridge and overhang strokes by midpoint on each connected shelf, or across the whole layer when no shelf exists. Use the editor to inspect shorter strokes on detected shelves and the slicer elsewhere. These are XY projections, not physical contact or a prediction of how well a print will hold or release. See [PRINT-KIT.md](PRINT-KIT.md) for the exact controls and warnings.

## Make another report locally

Use the reference bed (220 × 220 × 250 mm, 11 mm clearance), 0.4 mm nozzle and fixed 0.2 mm layers. Disable removable supports and download **oriented 3MF** as `plain.3mf` for the geometry. Slice the variants separately without changing pose or centering. Use the same text G-code settings as in Print Check. Run from the project root with a new output name:

```sh
node scripts/compare-planes.mjs comparison.html plain.3mf 111,332,380 baseline.gcode edited.gcode
```

Use only your own unmodified Doubletake geometry export. Supply up to 12 layer numbers and eight distinctly named slices, at most 24 MiB each. The report contains file basenames, geometry and measurements, no printer commands. A contour warning or different coordinates mean you should check placement and line numbers before comparing. Dimensions cannot establish file identity.
