import { size } from './ink.mjs';

// Only static geometry enters the image decoder. Never insert user markup in the page.
export async function vector(file,signal) {
  const invalid=()=>{throw Error('Choose a static SVG with basic shapes or outlined paths, without styles or links.');};
  if (file.size>1024*1024) throw Error('Choose an SVG under 1 MB.');
  const text=await file.text();
  signal.throwIfAborted();
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) invalid();
  const root=new DOMParser().parseFromString(text,'image/svg+xml').documentElement;
  const ns='http://www.w3.org/2000/svg';
  if (root.localName!=='svg' || root.namespaceURI!==ns || root.getElementsByTagName('*').length>3000) invalid();
  const attrs=new Set('xmlns xmlns:xlink version id viewBox width height transform d points x y x1 y1 x2 y2 r rx ry cx cy fill fill-rule fill-opacity stroke stroke-width stroke-linecap stroke-linejoin stroke-opacity stroke-miterlimit opacity preserveAspectRatio'.split(' '));
  for(const el of [root,...root.querySelectorAll('*')]) {
    if(el.namespaceURI!==ns || (el!==root && !/^(g|title|desc|path|circle|ellipse|line|rect|polyline|polygon)$/.test(el.localName))) invalid();
    for(const {name,value} of el.attributes) {
      if (!attrs.has(name) || /url|\\|\/\*/i.test(value)) invalid();
      if ((name==='fill'||name==='stroke') && !/^(#[\da-f]{3,8}|[a-z]+|rgba?\([\d., %]+\))$/i.test(value.trim())) invalid();
    }
    for(const node of el.childNodes) if(node.nodeType===7) invalid();
  }
  if(!root.hasAttribute('viewBox')) {
    const dims=['width','height'].map(k=>Number(root.getAttribute(k)?.replace(/px$/,'')));
    root.setAttribute('viewBox',`0 0 ${dims.join(' ')}`);
  }
  const {width,height}=root.viewBox.baseVal;
  if (!(width>0 && height>0 && Number.isFinite(width+height))) invalid();
  const canvas=document.createElement('canvas');
  const scale=size/Math.max(width,height);
  canvas.width=Math.max(1,Math.round(width*scale));
  canvas.height=Math.max(1,Math.round(height*scale));
  root.setAttribute('width',canvas.width);
  root.setAttribute('height',canvas.height);
  const image=new Image();
  image.src=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(root)],{type:'image/svg+xml'}));
  try {
    await image.decode();
    signal.throwIfAborted();
    const ctx=canvas.getContext('2d');
    ctx.drawImage(image,0,0);
    const original=ctx.getImageData(0,0,canvas.width,canvas.height);
    if(!original.data.some((v,i)=>i%4===3 && v>=128)) invalid();
    return {original,matte:original,method:'SVG silhouette'};
  } finally { URL.revokeObjectURL(image.src); }
}
