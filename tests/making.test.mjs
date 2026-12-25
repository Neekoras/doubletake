import { test } from 'node:test';
import assert from 'node:assert/strict';
import Module from 'manifold-3d';
import { smoothSolid } from '../site/smooth.mjs';
import { printSize } from '../site/size.mjs';
import { products,readSettings } from '../site/settings.mjs';
import { exportSTL } from '../site/model.mjs';
import { buildSculpture } from '../site/masks.mjs';
import { inspectPrint,preparePrint } from '../site/print-check.mjs';
import { threeMF } from '../site/three-mf.mjs';
import { unzipSync,strFromU8 } from 'fflate';

test('dense Pixel relief exports the entire model beyond half a million facets',()=>{
  const mask=Array.from({length:42},(_,i)=>i%2?'#'+'.'.repeat(26):'#'.repeat(27));
  const {model}=buildSculpture({},[mask,mask]);
  const print=preparePrint(model,inspectPrint(model),{});
  const {factor}=printSize(print.model,{target:'0:60'});
  const stl=exportSTL(print.model,factor);
  const count=new DataView(stl).getUint32(80,true);
  assert.ok(count>500000);
  const xml=strFromU8(unzipSync(new Uint8Array(threeMF(stl)))['3D/3dmodel.model']);
  assert.equal(xml.match(/<triangle /g).length,count);
  assert.ok(xml.endsWith('</model>'));
});

const api=await Module();api.setup();
test('Classic ridges stay closed after adding a plinth or loop',()=>{
  for(const [message1,message2] of [['LAMPS','FIR'],['KITES','LIGHT']]) for(const product of products) {
    const mesh=smoothSolid(api,{message1,message2,product,font1:'classic',font2:'classic',spacing:0},[null,null]);
    assert.equal(mesh.parts,1);
    assert.equal(mesh.invalidScales?.length??0,0,`${message1} · ${product}`);
    assert.equal(printSize(mesh,{target:'0:60'}).unsafeScale,false);
  }
});
for (const product of products) test(`${product}: connected, bed aligned and sized on each axis`,()=>{
  const mesh=smoothSolid(api,{product,message1:'YES',message2:'NO',font1:'grotesk',font2:'grotesk',spacing:0},[]);
  assert.equal(mesh.parts,1);
  assert.equal(mesh.floating,0);
  for(const axis of [0,1,2]) {
    const {factor,unsafeScale}=printSize(mesh,{target:`${axis}:60`});
    assert.equal(unsafeScale,false);
    const bytes=new DataView(exportSTL(mesh,factor));
    let min=Infinity,max=-Infinity,bed=Infinity;
    for(let p=96;p<bytes.byteLength;p+=50) for(let i=p;i<p+36;i+=12) {
      const n=bytes.getFloat32(i+4*axis,true);
      min=Math.min(min,n);max=Math.max(max,n);bed=Math.min(bed,bytes.getFloat32(i+8,true));
    }
    assert.equal(bed,0);assert.ok(Math.abs(max-min-60)<.0001);
  }
});
test('invalid dimension locks do not override legacy shares',()=>{
  for(const target of ['0:-1','3:10','2:Infinity','1:0','0:2001']) {
    const settings=readSettings(`?printScale=250&target=${target}`);
    assert.equal(settings.target,undefined);assert.equal(settings.printScale,250);
  }
});
