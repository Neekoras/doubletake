import { backgrounds, createRenderer } from './renderer.mjs';
import { drawProjections } from './projections.mjs';
import { measurePrint } from './print-check.mjs';

function canvas(width,height) {
  const node=document.createElement('canvas');
  node.width=width;
  node.height=height;
  return node;
}

// Reuse a single detached depth buffer. Copy immediately, before the
// browser discards the WebGL drawing buffer. Canvas remains the fallback.
let gpu,hero,renderer;
function renderHero(model,color,finish) {
  gpu ??= canvas(1424,710);
  hero ??= canvas(1424,710);
  renderer ??= createRenderer(gpu,hero,true);
  const view={yaw:32,pitch:19,zoom:1.08};
  const ctx=hero.getContext('2d');
  function empty() {
    const pixels=ctx.getImageData(0,0,hero.width,hero.height).data;
    for (let i=3;i<pixels.length;i+=4) if (pixels[i]>100) return false;
    return true;
  }
  try {
    renderer.setModel(model);
    renderer.setColor(color,finish);
    renderer.draw(view);
    if (!gpu.hidden) {
      ctx.clearRect(0,0,hero.width,hero.height);
      ctx.drawImage(gpu,0,0);
      // Context loss can blank the buffer before the event is delivered.
      if (empty()) {
        renderer.useFallback();
        renderer.draw(view);
      }
    }
    if (gpu.hidden && empty()) throw Error('Empty rendering');
  } finally {
    renderer.setModel(null);
  }
  return hero;
}

function lightFinish(color) {
  if (!color) return false;
  const [r,g,b]=color.match(/[a-f\d]{2}/gi).map(hex=>{
    const channel=parseInt(hex,16)/255*.78+.12;
    return ((channel+.055)/1.055)**2.4;
  });
  return .2126*r+.7152*g+.0722*b>.28;
}

// Only the finished solid, print dimensions and public view labels enter
// the compositor. It never reads a photograph or the live viewer canvas.
export async function proofSheet({model,labels,color,scale,finish}) {
  await Promise.all([document.fonts.load('500 104px Newsreader'),document.fonts.load('600 40px "DM Sans"')]);
  const paper=canvas(1600,2000);
  const ctx=paper.getContext('2d',{alpha:false});
  const ink='#191b21', blue='#254acb', muted='#535969';
  ctx.fillStyle='#fafafb';
  ctx.fillRect(0,0,1600,2000);
  function text(label,x,y,size,fill=ink,align='left',max=1420) {
    ctx.font=`${size>80?'500':'600'} ${size}px ${size>80?'Newsreader':'"DM Sans"'}`;
    ctx.fillStyle=fill;
    ctx.textAlign=align;
    ctx.fillText(label,x,y,max);
  }
  function rule(y) {
    ctx.fillStyle='#c7cad4';
    ctx.fillRect(88,y,1424,2);
  }
  ctx.save();
  ctx.translate(85,55);
  ctx.scale(1.7,1.7);
  ctx.fillStyle=blue;
  ctx.fill(new Path2D('M2 4h10a14 14 0 0 1 0 28H2zm6 6v16h4a8 8 0 1 0 0-16z'),'evenodd');
  ctx.fill(new Path2D('M19 4a14 14 0 0 1 0 28q4-2 6-6a10 10 0 0 0 0-16q-2-4-6-6Z'));
  ctx.restore();
  text('Doubletake',158,101,44);
  text('Orthographic studies',1512,99,34,muted,'right');
  rule(148);
  text('Proof Sheet',88,277,104);
  text(model.indices?'Smooth':'Pixel',1512,270,38,muted,'right');

  const hero=renderHero(model,color,finish);
  if (lightFinish(color) || finish?.environment) {
    ctx.fillStyle=lightFinish(color) ? '#383d49' : backgrounds[finish.environment];
    ctx.fillRect(88,322,1424,710);
  }
  ctx.drawImage(hero,88,322);
  const proofs=[canvas(1424,272),canvas(1424,272)];
  drawProjections(model,proofs,[blue,ink]);
  for (let i=0;i<2;i++) {
    const top=1070+399*i;
    rule(top);
    text(i?'Side · 90°':'Front · 0°',88,top+60,38,i?ink:blue);
    text(labels[i],1512,top+60,36,muted,'right',1100);
    ctx.drawImage(proofs[i],88,top+90);
  }
  rule(1868);
  text('Two views, one solid.',88,1944,36);
  const bounds=model.indices ? [0,2,1].map(i=>model.edges[i][1]*2) : measurePrint(model).bounds;
  const dims=bounds.map(n=>(n*scale).toFixed(2));
  text(`${dims.join(' × ')} mm`,1512,1944,34,muted,'right');
  const blob=await new Promise(resolve=>paper.toBlob(resolve,'image/png'));
  if (!blob) throw Error('PNG unavailable');
  return blob;
}
