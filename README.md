# Doubletake

One sculpture, two letters. This first study shows **H** from the front and **W** from the side.

```sh
node --test
python3 -m http.server 4387 --bind 127.0.0.1 --directory site
```

Open <http://localhost:4387>. The browser draws the sculpture in SVG, with no package installation or build step.

Start with [`site/sculpture.mjs`](site/sculpture.mjs): each letter is a 7×7 mask. At each height, keep a cube only when both masks have a filled pixel along its respective axis. The tests project those cubes back onto both planes and compare the result with the original masks. The viewer merely positions a camera around those same cubes.

Inspired by [Silhouette Illusion](https://github.com/Omri-Shavit/SilhouetteIllusion), by Omri Shavit and Alexandru Munteanu.
