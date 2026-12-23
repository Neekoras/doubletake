# Doubletake print trial

These are unprinted test pieces. Keep them upright, millimetres, 100% in your slicer. The YES / NO file already includes a base and 200% studio scale. Start with the control only. Note printer, material, slicer version, line width, temperatures and speeds alongside the results. A useful baseline is a 0.4 mm nozzle, 0.2 mm layers, two perimeters and your normal PLA profile.

1. Inspect the sliced paths. Check bed contact, missing walls, isolated starts and unsupported spans. `control` is a plain block. After cooling, compare its three dimensions with `measurements.csv` using calipers; investigate deviations over 0.3 mm before comparing the rest.
2. `thin-wall` is 0.54 mm wide. Compare perimeter generation at 100% and 200% in the slicer. Record line count, gaps and whether the wall survives removal. Log the second size separately with doubled target dimensions.
3. `neck` has a constriction between two blocks. Inspect the narrow layers and the underside of the upper block. Record missing paths and separation during normal handling. This is not a load test.
4. `bridge` spans two supports. Compare the toolpath and sag with `shelf`, a one-ended overhang. Use supports for the shelf and neck; inspect support contact and removal scars. Record overrides rather than treating the warnings as automatic slicer settings.
5. Preview the complete `sculpture` with supports enabled. Check for unsupported islands before printing. After removing supports, photograph the front and side square-on at mid-height, turning the base exactly 90°. Record legibility of YES / NO, broken joins, fused counters and measured dimensions. Keep results per printer/profile; a watertight mesh alone does not verify printability.
