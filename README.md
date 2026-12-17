# Doubletake

Doubletake makes one sculpture that reads two different messages from perpendicular views. The opening **H / W** pair is ready to turn. Edit either message, orbit or zoom the sculpture, or use the Front and Side buttons, the rotation slider, and Auto-turn. Copy a link to share the messages, color, spacing, and auto-turn setting. Download STL to open a millimeter-scale model in a slicer; add a base to keep separate pieces together.

```sh
node --test
python3 -m http.server 4387 --bind 127.0.0.1 --directory site
```

Open <http://localhost:4387>. The site has no runtime dependencies or build step. It uses WebGL for the preview and falls back to Canvas 2D.

[`site/model.mjs`](site/model.mjs) intersects two extrusions of seven-row letter masks. When messages have different letter counts, the shorter message is split across the matching slots. Word spaces remain empty in their own projection. The STL keeps face-connected cells joined and adds small clearances at edge- and corner-only contacts. The tests verify both projections and check the exported triangle mesh.

Inspired by [Silhouette Illusion](https://github.com/Omri-Shavit/SilhouetteIllusion), by Omri Shavit and Alexandru Munteanu.
