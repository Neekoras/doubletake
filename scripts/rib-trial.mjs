import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {exportSTL} from '../site/model.mjs';
import {comparePoses,orientPoint,triangles} from '../site/orient.mjs';
import {supports} from '../site/supports.mjs';
import {threeMF} from '../site/three-mf.mjs';

// Small Pixel arch with the same first underside and rib section as the
// 198 mm YES / NO reference. The short span deliberately has two anchors.
const [file,option]=process.argv.slice(2);
if (!file?.endsWith('.3mf') || (option!==undefined && option!=='--arch-only') || process.argv.length>4)
  throw Error('Usage: node scripts/rib-trial.mjs new-file.3mf [--arch-only]');
const profile={width:220,depth:220,height:250,clearance:11,nozzle:.4,layer:.2};
const stl=exportSTL({edges:[[0,1.58,6.5,8.08],[0,5.525,6.4],[0,5.16]],
  cubes:[[0,0,0],[0,1,0],[1,1,0],[2,1,0],[2,0,0]]});
const points=triangles(stl);
const [pose]=comparePoses(points,profile).options;
const ribs=supports(points,pose,profile);
assert.deepEqual(pose.undersides,[56]);
assert.deepEqual(ribs.map(({w,d,h})=>[w,d,h]),[[.9,9.6,10.8],[.9,9.6,10.8]]);
await writeFile(file,new Uint8Array(threeMF(stl,p=>orientPoint(p,pose),option?[]:ribs)),{flag:'wx'});
