import { pigment, sampleInk, size } from './ink.mjs';

// Only the ink leaves this module. Keep the most recent face available for
// the opposite reading in this tab, without installing it or serializing it.
let last, serial=0;
export function recentFont() { return last; }

// Canvas can silently substitute the same system font for both fallback
// families. Check the Unicode cmap instead (OpenType formats 4 and 12).
function coverage(bytes) {
  const file=new DataView(bytes);
  for (let i=0;i<file.getUint16(4);i++) {
    const entry=12+16*i;
    if (file.getUint32(entry)!==0x636d6170) continue; // cmap
    const map=new DataView(bytes,file.getUint32(entry+8),file.getUint32(entry+12));
    let bmp,full;
    for (let j=0;j<map.getUint16(2);j++) {
      const record=4+8*j, platform=map.getUint16(record), encoding=map.getUint16(record+2);
      if (platform!==0 && !(platform===3 && [1,10].includes(encoding))) continue;
      const offset=map.getUint32(record+4), format=map.getUint16(offset);
      if (format===4) bmp=offset;
      if (format===12) full=offset;
    }
    if (full!==undefined) {
      const count=map.getUint32(full+12);
      if (count>(map.byteLength-full-16)/12) break;
      return code=>{
        let lo=0,hi=count;
        while (lo<hi) {
          const mid=(lo+hi)>>>1, pos=full+16+12*mid, first=map.getUint32(pos);
          if (code<first) hi=mid;
          else if (code>map.getUint32(pos+4)) lo=mid+1;
          else return map.getUint32(pos+8)+code-first>0;
        }
        return false;
      };
    }
    if (bmp!==undefined) {
      const span=map.getUint16(bmp+6);
      return code=>{
        for (let p=bmp+14;p<bmp+14+span;p+=2) {
          if (code>map.getUint16(p)) continue;
          const first=map.getUint16(p+span+2);
          if (code<first) return false;
          const delta=map.getInt16(p+2*span+2), pos=p+3*span+2, offset=map.getUint16(pos);
          const glyph=offset?map.getUint16(pos+offset+2*(code-first)):code;
          return !!glyph && ((glyph+delta)&65535)!==0;
        }
        return false;
      };
    }
    break;
  }
  throw Error('Choose a font with a Unicode character map.');
}

export async function loadFont(file,signal) {
  if (!/\.(ttf|otf)$/i.test(file.name) || !file.size || file.size>8*1024*1024) {
    throw Error('Choose a TTF or OTF file up to 8 MB.');
  }
  const bytes=await file.arrayBuffer();
  signal.throwIfAborted();
  if (bytes.byteLength<12 || ![0x00010000,0x4f54544f,0x74727565].includes(new DataView(bytes).getUint32(0))) {
    throw Error('This file is not a TrueType or OpenType font.');
  }
  const supports=coverage(bytes);
  const face=new FontFace(`DoubletakeLocal${++serial}`,bytes);
  await face.load();
  signal.throwIfAborted();
  return last={face,name:file.name,supports};
}

export function fontInk({face,supports},message) {
  const text=message.trim();
  if (!text) throw Error('Enter a message to preview.');
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=size;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  document.fonts.add(face);
  try {
    const missing=[...text].some(char=>!supports(char.codePointAt(0)));
    if (missing) throw Error('Some characters are missing. Try different text or another font.');
    ctx.font=`200px ${face.family}`;
    const {actualBoundingBoxLeft:left,actualBoundingBoxRight:right,
      actualBoundingBoxAscent:top,actualBoundingBoxDescent:bottom}=ctx.measureText(text);
    const width=left+right, height=top+bottom;
    const scale=(size-48)/Math.max(width,height);
    if (!(width>0 && height>0 && Number.isFinite(scale))) throw Error('No visible lettering in this font.');
    if (height*scale<16) throw Error('Shorten the message to keep the letters legible.');
    ctx.translate(size/2,size/2);
    ctx.scale(scale,scale);
    ctx.fillStyle=pigment;
    ctx.fillText(text,(left-right)/2,(top-bottom)/2);
    const image=ctx.getImageData(0,0,size,size);
    const fitted=sampleInk(image,true);
    if (!fitted) throw Error('No visible lettering in this font.');
    return {kind:'draw',image,...fitted};
  } finally { document.fonts.delete(face); }
}
