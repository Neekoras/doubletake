// Run with opentype.js 1.3.4 and the same OFL sources as build-font-masks.py.
const ot = require('opentype.js');
const path = require('node:path');
const fonts = {};
for (const [key, file] of Object.entries({grotesk:'Barlow-Bold', editorial:'DMSerifText-Regular', heavy:'ArchivoBlack-Regular'})) {
  const font = ot.loadSync(path.join(process.argv[2], file + '.ttf'));
  fonts[key] = {};
  for (const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    const glyph = font.charToGlyph(letter);
    const {x1,y1,y2} = glyph.getBoundingBox();
    const paths = [];
    let contour, x, y;
    for (const p of glyph.path.commands) {
      if (p.type === 'Z') continue;
      if (p.type === 'M') paths.push(contour = []);
      if (p.type === 'C') throw Error('Expected quadratic TrueType outlines');
      if (p.type === 'Q') {
        const steps = Math.ceil(Math.sqrt(350 * Math.hypot(x - 2*p.x1 + p.x,y - 2*p.y1 + p.y)/(y2-y1)));
        for (let i = 1; i < steps; i++) {
          const t = i/steps, u = 1-t;
          contour.push([u*u*x + 2*u*t*p.x1 + t*t*p.x, u*u*y + 2*u*t*p.y1 + t*t*p.y]);
        }
      }
      contour.push([x=p.x,y=p.y]);
    }
    fonts[key][letter] = paths.map(loop => loop.map(([a,b]) => [Math.round(10000*(a-x1)/(y2-y1)), Math.round(10000*(b-y1)/(y2-y1))]));
  }
}
console.log(JSON.stringify(fonts));
