import test from 'node:test';
import assert from 'node:assert/strict';
import {layoutKey,matchLayout,updateLayouts} from '../site/support-layouts.mjs';
import {writeProject,readProject} from '../site/portable.mjs';
import {readSettings} from '../site/settings.mjs';

const profile={nozzle:.4,layer:.2,width:220,depth:220,height:250,clearance:11};
const key=layoutKey(new Array(32).fill(42).join('.'),profile);
const design={settings:readSettings('message1=YES&message2=NO'),art:[null,null],drafts:[{},{}],posts:'',linked:false};

test('each pose keeps its own slots only when the signed transform is unchanged',()=>{
  const mesh=JSON.parse(key)[1];
  const saved={key,index:0,enabled:true,poses:{0:[2],1:[3]}};
  const poses=[{bounds:[90,90,60],fit:'fits'},{bounds:[190,100,60],fit:'fits'}];
  const lookup=(changes,options=poses)=>matchLayout([saved],mesh,{...profile,...changes},options).saved;
  assert.deepEqual(lookup({height:251}).poses,saved.poses);
  assert.equal(lookup({layer:.25}),undefined);
  assert.equal(lookup({nozzle:.6}),undefined);
  const rotated=[poses[0],{bounds:[100,190,60],fit:'rotate'}];
  const {saved:active,remaining}=matchLayout([saved],mesh,{...profile,width:175},rotated);
  assert.deepEqual(active.poses,{0:[2]});
  assert.deepEqual(remaining[0].poses,{1:[3]});
  const disabled=matchLayout([{...saved,index:1,enabled:false}],mesh,{...profile,width:175},rotated).saved;
  assert.equal(disabled.index,0);
  assert.equal(disabled.enabled,false);
  const mixed=updateLayouts(remaining,{...active,poses:{0:[5],1:[]}}).layouts;
  assert.deepEqual(matchLayout(mixed,mesh,profile,poses).saved.poses,{0:[5],1:[3]});
  assert.deepEqual(lookup({height:50},poses.map(p=>({...p,fit:'oversize'}))).poses,saved.poses);
});

test('portable layouts retain large ordered selections, explicit Clear and disabled poses outside the manifest',async()=>{
  const layout={key,index:1,enabled:false,poses:{0:[],1:Array.from({length:20000},(_,i)=>20000-i)}};
  const saved=updateLayouts([],layout).layouts;
  const file=writeProject({...design,layouts:saved});
  assert.ok(new DataView(await file.arrayBuffer()).getUint32(8)<4096);
  layout.poses[1]=[7];
  assert.equal(saved[0].poses[1].length,20000);
  assert.deepEqual((await readProject(file)).design.layouts,saved);
  await assert.rejects(readProject(file.slice(0,-1)));
  const bytes=new Uint8Array(await file.arrayBuffer());
  new DataView(bytes.buffer).setUint32(bytes.length-4,2);
  await assert.rejects(readProject(new Blob([bytes])),/Invalid support layout/);
});

test('preview preferences remain chronological without evicting edited setups',()=>{
  const edited={key,index:1,enabled:true,poses:{1:[4]}};
  let layouts=[edited];
  for (let width=221;width<=229;width++) {
    const preview={...edited,key:layoutKey(new Array(32).fill(42).join('.'),{...profile,width}),poses:{}};
    layouts=updateLayouts(layouts,preview).layouts;
    assert.deepEqual(layouts[0],preview);
  }
  assert.equal(layouts.length,7);
  assert.deepEqual(layouts.at(-1),edited);
});
