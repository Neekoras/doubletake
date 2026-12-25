import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bedFit} from '../site/printer.mjs';
import {exportBounds} from '../site/size.mjs';

test('edge allowance applies on both sides of XY, never Z, and cannot consume the bed',()=>{
  const profile={width:102,depth:142,height:90,clearance:11};
  assert.equal(bedFit([120,80,90],profile).fit,'rotate');
  assert.equal(bedFit([240,160,180],profile).target,'0:120');
  assert.deepEqual(bedFit([50,30,20],{...profile,width:22}),{fit:'oversize',noRoom:true,target:null});
});

test('fit checks the encoded edge and the orientation after rounding down',()=>{
  const model={edges:[[0,1.08],[0,1.08],[0,1.08]],cubes:[[0,0,0]]};
  const profile={width:500.01,depth:600,height:600};
  const atLock=(_,mm)=>exportBounds(model,mm/2);
  assert.ok(atLock(0,500.01)[0]>profile.width);
  assert.equal(bedFit([550,550,550],profile,atLock(0,550),atLock).target,'0:500');
  const result=bedFit([120,100,80],{width:80.001,depth:80.002,height:200});
  assert.equal(result.turn,true);
  assert.equal(result.rotateAfter,false);
});

test('bed check separates a quarter turn from a height failure and never resizes a fit',()=>{
  const profile={width:80,depth:120,height:90};
  assert.deepEqual(bedFit([80,120,90],profile),{fit:'fits'});
  assert.deepEqual(bedFit([120,80,90],profile),{fit:'rotate'});
  assert.equal(bedFit([80,120,90.001],profile).fit,'oversize');
});

test('suggested proportional lock fits after rounding even on asymmetric beds',()=>{
  for(const bounds of [[390.88,160,120],[75,62.3,991],[4,8,10],[22,430,203]]) {
    const profile={width:90,depth:180,height:135};
    const result=bedFit(bounds,profile);
    if(result.fit!=='oversize') { assert.equal(result.target,undefined); continue; }
    const [axis,mm]=result.target.split(':').map(Number);
    const scaled=bounds.map(n=>n*mm/bounds[axis]);
    assert.ok(mm<bounds[axis]);
    assert.notEqual(bedFit(scaled,profile).fit,'oversize');
    assert.equal(bedFit(bounds.map(n=>n*(mm+.01)/bounds[axis]),profile).fit,'oversize');
  }
});
