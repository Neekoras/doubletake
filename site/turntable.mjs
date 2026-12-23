import { GIFEncoder, applyPalette, quantize } from 'gifenc';
import { backgrounds, createRenderer } from './renderer.mjs';

const size=480;
function canvas() {
  const c=document.createElement('canvas');
  c.width=c.height=size;
  return c;
}

// Keep one detached context and one frame at a time. Timing is independent
// of the screen refresh rate and the interactive camera.
let rig;
export async function turntable(model,finish) {
  if (!rig) {
    const gpu=canvas(),cpu=canvas();
    rig={gpu,cpu,renderer:createRenderer(gpu,cpu,true)};
  }
  const {gpu,cpu,renderer}=rig;
  const ctx=canvas().getContext('2d',{willReadFrequently:true});
  const gif=GIFEncoder();
  try {
    renderer.setColor(finish.color,finish);
    renderer.setModel(model);
    for (let i=0;i<32;i++) {
      const t=Math.PI*i/16;
      const camera={yaw:45*(1-Math.cos(t)),pitch:18*Math.sin(t)**2,zoom:1};
      function frame() {
        renderer.draw(camera);
        ctx.fillStyle=backgrounds[finish.environment ?? 'Paper'];
        ctx.fillRect(0,0,size,size);
        ctx.drawImage(gpu.hidden?cpu:gpu,0,0);
        return ctx.getImageData(0,0,size,size).data;
      }
      let data=frame();
      const empty=()=>!new Uint32Array(data.buffer).some((pixel,_,pixels)=>pixel!==pixels[0]);
      if(empty()) {
        renderer.useFallback();
        data=frame();
        if(empty()) throw new Error('Blank frame');
      }
      const palette=quantize(data,128);
      gif.writeFrame(applyPalette(data,palette),size,size,{palette,delay:i%16?60:1400,repeat:0});
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    gif.finish();
    return new Blob([gif.bytesView()],{type:'image/gif'});
  } finally { renderer.setModel(null); }
}
