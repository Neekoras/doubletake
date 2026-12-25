// Build an offline companion to PRINT-KIT.md from the original oriented
// Doubletake export and local slices. Never embed commands or file contents.
import {readFile,stat,writeFile} from 'node:fs/promises';
import {basename} from 'node:path';
import {pathToFileURL} from 'node:url';
import {unzipSync} from 'fflate';
import {comparePoses,section,sectionHeight} from '../site/orient.mjs';
import {shelves} from '../site/shelves.mjs';
import {supports} from '../site/supports.mjs';
import {fileLimit,prepareSlice} from '../site/slice-contact.mjs';
import {planeRows} from '../site/plane-rows.mjs';

const profile={width:220,depth:220,height:250,clearance:11,nozzle:.4,layer:.2};
const model='3D/3dmodel.model';
async function load(file) {
  if ((await stat(file)).size>fileLimit) throw Error('Maximum input size is 24 MiB');
  return readFile(file);
}

// Only the single, untransformed mesh written by site/three-mf.mjs.
export function mesh(bytes) {
  const entry=unzipSync(bytes,{filter:f=>f.name===model && f.originalSize<=fileLimit})[model];
  const xml=new TextDecoder().decode(entry);
  if (!xml.startsWith('<model unit="millimeter"') || !xml.endsWith('<build><item objectid="1"/></build></model>') ||
      xml.split('<mesh>').length!==2) throw Error('Use a plain Doubletake oriented 3MF');
  const vertices=Array.from(xml.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"\/>/g),m=>m.slice(1).map(Number));
  const points=[];
  for (const [,a,b,c] of xml.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"\/>/g)) {
    points.push(...vertices[a],...vertices[b],...vertices[c]);
  }
  if (!points.length || !points.every(Number.isFinite)) throw Error('Invalid Doubletake mesh');
  return new Float32Array(points);
}

export function planes(layer,moves) {
  // Never substitute the next available extrusion for an absent layer.
  const levels=new Set(moves.flatMap(m=>planeRows(layer,profile.layer,m.rows).map(row=>row.z)));
  return [...levels].sort((a,b)=>b-a);
}

export function sameStroke(a,b) {
  return a.type===b.type && a.z===b.z &&
    ((a.a===b.a && a.b===b.b && a.x===b.x && a.y===b.y) ||
     (a.a===b.x && a.b===b.y && a.x===b.a && a.y===b.b));
}

async function generate(output,source,numbers,...files) {
  const layers=numbers?.split(',').map(Number);
  if (!output?.endsWith('.html') || !files.length || files.length>8 || layers.length>12 ||
      new Set(files.map(f=>basename(f))).size!==files.length)
    throw Error('Usage: node scripts/compare-planes.mjs new.html plain.3mf 111,332,380 baseline.gcode [edit.gcode ...] (use distinct names)');
  const points=mesh(await load(source));
  const pose=comparePoses(points,profile).options.find(p=>p.label==='Upright');
  if (pose?.fit!=='fits') throw Error('Use an already oriented model that fits the reference bed');
  const ribs=[...supports(points,pose,profile)??[],...supports(points,pose,profile,true)??[]];
  const [w,d]=pose.bounds;
  const targets=layers.map(layer=>{
    if (!Number.isInteger(layer) || layer<2 || layer>pose.layers) throw Error('Invalid preview layer');
    const contour=[],height=sectionHeight(pose,layer,profile.layer);
    const path=section(points,pose,height,contour);
    const regions=shelves(points,pose,layer,profile);
    if (!regions || regions.length>12) throw Error('Too many shelves for this report');
    // Outside the shortcuts, check all midpoints on the layer (including
    // internal infill). Clockwise triangles use the same test as the editor.
    if (!regions.length) regions.push({path,tris:[[[0,0],[0,d],[w,d]],[[0,0],[w,d],[w,0]]]});
    return {layer,height,contour,regions};
  });
  // Read each once so the same file version backs every displayed layer.
  const inputs=[];
  for (const file of files) inputs.push({name:basename(file),text:(await load(file)).toString()});
  const views=[];
  for (const {layer,height,contour,regions} of targets) {
    for (const [i,shelf] of regions.entries()) {
      const results=[];
      for (const {name,text} of inputs) {
        const {matches,moves}=prepareSlice(text,{profile,pose,layer,contour,shelf,ribs})();
        results.push({name,matches,moves:moves.map(({choices,positions,...m})=>m)});
      }
      for (const type of new Set(results.flatMap(r=>r.moves.map(m=>m.type)))) {
        const rows=results.map(({name,matches,moves})=>({name,matches,move:moves.find(m=>m.type===type)}));
        const strokes=rows.map(r=>r.move).filter(Boolean);
        for (const r of rows) r.same=!!r.move && !!rows[0].move && sameStroke(r.move,rows[0].move);
        const label=shelf.z?`Shelf ${i+1}`:'Whole layer';
        views.push({label:`${layer} · ${label} · ${type}`,layer,height,z:shelf.z,path:shelf.path,levels:planes(layer,strokes),rows});
      }
      if (!results.some(r=>r.moves.length)) console.warn(`Layer ${layer}, region ${i+1}: no bridge or overhang moves`);
    }
  }
  if (!views.length) throw Error('No matching moves');
  const page=await readFile(new URL('planes.html',import.meta.url),'utf8');
  const data=JSON.stringify({w,d,views}).replaceAll('<','\\u003c');
  await writeFile(output,page.replace('/*DATA*/',()=>data),{flag:'wx'});
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) await generate(...process.argv.slice(2));
