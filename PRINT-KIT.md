# Doubletake print trial

These are unprinted test pieces. Keep them upright, millimetres, 100% in your slicer. The YES / NO file already includes a base and 200% studio scale. Start with the control only. Note printer, material, slicer version, line width, temperatures and speeds alongside the results. A useful baseline is a 0.4 mm nozzle, 0.2 mm layers, two perimeters and your normal PLA profile.

1. Inspect the sliced paths. Check bed contact, missing walls, isolated starts and unsupported spans. `control` is a plain block. After cooling, compare its three dimensions with `measurements.csv` using calipers; investigate deviations over 0.3 mm before comparing the rest.
2. `thin-wall` is 0.54 mm wide. Compare perimeter generation at 100% and 200% in the slicer. Record line count, gaps and whether the wall survives removal. Log the second size separately with doubled target dimensions.
3. `neck` has a constriction between two blocks. Inspect the narrow layers and the underside of the upper block. Record missing paths and separation during normal handling. This is not a load test.
4. `bridge` spans two supports. Compare the toolpath and sag with `shelf`, a one-ended overhang. Use supports for the shelf and neck; inspect support contact and removal scars. Record overrides rather than treating the warnings as automatic slicer settings.
5. Preview the complete `sculpture` with supports enabled. Check for unsupported islands before printing. After removing supports, photograph the front and side square-on at mid-height, turning the base exactly 90°. Record legibility of YES / NO, broken joins, fused counters and measured dimensions. Keep results per printer/profile; a watertight mesh alone does not verify printability.

## Breakaway rib trial

Run `node scripts/rib-trial.mjs rib-trial.3mf` with a new output filename. Keep the arch and two ribs together at 100%, upright. This 16 × 10.16 × 12.64 mm model uses the same rib planner as Doubletake. It tests the **short** ribs only, not the stability of the 66 mm ribs or the long spans below.

1. Slice locally with a 0.4 mm nozzle, 0.2 mm first and regular layers, PLA, 15% infill, three perimeters, no extra supports and a 5 mm brim. PrusaSlicer 2.7.2 estimated 1.48 g and 16 minutes. Check that both 0.90 × 9.60 mm rib footprints have paths from layer 1 through 54. Check where brim lines connect to the feet.
2. Inspect the rib tops at Z10.80, the gap at Z11.00 and the first bridge at Z11.20. It should span the two feet above the ribs. A path in the preview does not guarantee adhesion.
3. For a physical trial, record any lifted corners, wobble or loose strands. After cooling, note whether the brim separates, whether each rib comes free without damaging the arch, and whether the underside sags or shows fused spots. Stop there if adhesion or removal fails. This piece has been sliced, not printed.

For a matched control run `node scripts/rib-trial.mjs arch-only.3mf --arch-only`. Slice separately at the same bed position. Hold the material, temperatures, cooling, brim and bed condition constant. Record each arch’s underside sag, loose strands, brim cleanup and damage separately. The control was estimated at 1.27 g / 12m 39s vs 1.48 g / 15m 41s with ribs. Both had the same bridge paths with both ends backed by the feet. The ribbed brim connected the feet and ribs; even the control’s brim lines nearly touch. Don’t attribute a difference in first-layer adhesion solely to the ribs.

## Locating warnings on the full model

Open `/?message1=YES&message2=NO&smooth=false&target=0:198`, choose **Top down**, enable ribs, then **Remove** and press Enter on the first rib at layer 1. Export the 59-rib 3MF. For a control, turn ribs off and export the oriented model. Use the trial settings above with a 220 × 220 mm bed, centered at (110, 110), 11 mm reserved per edge, and no skirt. These observations apply to that setup only. The viewer samples layer midpoints; G-code Z below is the layer top.

| Preview layer | G-code Z (mm) | What to inspect in PrusaSlicer 2.7.2 |
| ---: | ---: | --- |
| 1 | 0.2 | Confirm all 59 footprints, particularly the three narrow 66 mm ribs near bed X156, 160 and 164, Y149–158. Check for brim connections. |
| 56 | 11.2 | An 18.69 mm bridge move crosses air on the preceding layer. Look two layers down for rib paths. |
| 111 | 22.2 | Follow the 40.78 mm line at Y80.57. Some ribs line up at Z21.8, but neither end overlaps a path at Z22.0. |
| 167, 222 | 33.4, 44.4 | Check both ends: the longest bridge moves (21.94 and 10.89 mm) each overlap the preceding layer at only one end. |
| 332 | 66.4 | **Inspect first.** A 51.83 mm bridge from X141.54 to 89.71 at Y157.91 and a nearby overhang perimeter at Y159.05 have no footprint overlap at Z66.2. The tall ribs lie elsewhere. Lower model material blocks bed-only ribs under this shelf. Compare the plain control with slicer supports allowed to start on the model. |
| 380 | 76.0 | A longer 53.45 mm internal bridge crosses infill with both ends backed. It is not a 53.45 mm open span. Inspect internal layers as well as the numbered shortcuts. |

The slicer reports warnings for the object, not coordinates. The table gives inspection targets from positive-extrusion moves and nominal bead widths, not exact warning origins. Same-layer paths, air gaps and cooling also matter. At printer heights 249, 250 and 251 mm, all 7,039 expected rib/layer pairs had paths. Removing the three tallest ribs (at layer 313) eliminated **Thin fragile part** in this comparison but left **Floating bridge anchors**, **Loose extrusions** and **Long bridging extrusions**, also present on the plain model. Removing ribs to clear a warning does not fix the bridge.

### Compare a sliced file

1. In **Orientation & layer preview**, use **332**. The striped L-shaped shelf at Z66.295 (X88.34–142.71, Y138.06–159.28) has no reachable bed positions. **Next shelf** shows the separate stepped area with three selected ribs and two spare positions. They do not back the L. On **111**, the large T at Z22.098 has 11 of 22 positions in use. Inspect the circled proposal before adding it. The indicated gap is mesh underside minus rib top, not a measured separation in a print.
2. Export the baseline, then try **Next rib position** from proposal 12 to 13 and **Add this rib**. **Undo support edit** returns to 59. To keep the change, add it again, wait for **Saved on this device**, reopen from **My projects**, return to **111** and export again. Use separate filenames. Sixty ribs here are not the original automatic 60: one was removed and a different one was added.
3. Slice each separately, centered, unscaled, on the same rectangular bed, matching nozzle and uniform first and regular layers. Use PrusaSlicer text G-code (tested with 2.7.2 generic RepRap, millimeters, absolute XYZ and E, linear moves, feature and width comments and configuration footer). Binary files, relative extrusion, arcs, macros, variable model layers and unusual start/end programs may not be readable. Keep the printer’s own settings for any actual print. This comparison is local and read-only, for files up to 24 MiB. Use the slicer directly for unsupported files or very dense paths.
4. Open **Compare sliced paths** on the target shelf and choose the matching file. Confirm orientation, placement and edits yourself. Dimensions, outer contours and first-layer footprints are cross-checks, not file identity. The report lists bridge infill and overhang perimeter moves whose midpoints fall on the highlighted triangles at the requested layer top. Pick a line number to check shorter moves and follow the start/end XY in the slicer. Other paths, including ones that only partly cross the shelf, can be missed.
5. Each row compares 1,001 evenly spaced points including both ends against nominal bead widths at a lower extrusion Z. **Any** includes model and rib paths as well as generated supports; **Support** counts only the slicer’s support roles. A hit means the distance to another path is at most half the sum of their widths. Check the immediately preceding model layer separately from deeper paths. These are not coverage percentages of the whole shelf, unsupported lengths, physical contact or guarantees of removal.

For the 40.783 mm bridge on layer 111, the 59-rib file gave **335/1,001** hits at Z21.8, only the start at X63.996. Adding position 12 alone left that unchanged. Adding 13 instead gave **367/1,001**, still missing X23.213. Clearing and using only 12 gave **0/1,001**. All four gave zero at Z22.0. Check the perimeter separately: a rib can change it without changing bridge coverage.

Cycle through the positions without editing to compare the amber footprint with a move. The position count uses only non-support file paths with both endpoints inside that box on its top plane, within the three-layer comparison range. Position 13 accounted for 32 hits in the edited file. Unused positions normally show zero. This does not simulate adding a rib: export and re-slice to see the change.

### Isolate the high shelf in the slicer

On a copy of the plain oriented control, add a **support enforcer** box, not a solid part. With the model centered as above, use bed coordinates X87–144, Y137–161, Z65–67 mm (57 × 24 × 2 mm). Select supports **for support enforcers only**, allow starts on the model and keep the default 0.2 mm top contact distance. Compare against build-plate-only supports and automatic supports everywhere.

In this slice the enforcer placed support interface paths at Z65.8 under all 1,001 sampled points along each of the two layer-332 moves above. Bed-only supports missed the bridge. The 0.6 mm difference between G-code Z values is not the physical air gap. Inspect clearance and access for removal. This local test still missed the layer-111 bridge at Z21.6, where automatic supports everywhere gave projected coverage. Check the other shelves separately even if the slicer shows no warning.

For a second control, retain that enforcer and add X21–66, Y68–83, Z21–23 mm on the same plain model. This yielded 1,001/1,001 generated-support hits under the layer-111 bridge at Z21.6 while keeping both upper results. At Z22.0 and Z66.2 the corresponding bridges still had no hits. Inspect removal access on the lower model surfaces before considering either setup.

On that same T-shaped shelf, select the **24.985 mm** bridge at Y40.440. At Z21.6 only 98 samples overlapped any paths, including both ends, and **none** overlapped generated support. A fully covered move does not mean a fully covered shelf.
