import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FieldDescription,FieldLabel } from '@/components/ui/field';
import { Select,SelectTrigger,SelectContent,SelectItem,SelectValue } from '@/components/ui/select';
import { products } from './settings.mjs';

const axes=['Width','Depth','Height'];
const items=['Sculpture',...products].map(label=>({label,value:label}));
export function Product({settings,update,factor}) {
  return <div className="grid gap-2 py-3">
    <FieldLabel htmlFor="product">Template</FieldLabel>
    <Select items={items} value={settings.product??'Sculpture'} onValueChange={v=>update('product',v==='Sculpture'?'':v)}>
      <SelectTrigger id="product"><SelectValue/></SelectTrigger>
      <SelectContent>{items.map(({label})=><SelectItem key={label} value={label}>{label}</SelectItem>)}</SelectContent>
    </Select>
    {settings.product && <FieldDescription>{settings.product==='Desk sign'?'Wide plinth':`${settings.product==='Keychain'?'Side':'Rear'} loop · ${(5*factor).toFixed(2)} mm opening`} · {(2.4*factor).toFixed(2)} mm base</FieldDescription>}
  </div>;
}

export function ExactSize({settings,update,bounds,factor}) {
  const [axis,setAxis]=useState(Number(settings.target?.[0]??0));
  const [value,setValue]=useState('');
  return <form className="grid gap-2 pb-3" onSubmit={event=>{
    event.preventDefault();
    update('target',`${axis}:${Number(value)}`);
    setValue('');
  }}>
    <FieldLabel htmlFor="millimeters">Set one dimension · mm</FieldLabel>
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2">
      <Select items={axes.map((label,value)=>({label,value}))} value={axis} onValueChange={v=>{setAxis(v);setValue('');}}>
        <SelectTrigger aria-label="Dimension"><SelectValue/></SelectTrigger>
        <SelectContent>{axes.map((label,i)=><SelectItem key={label} value={i}>{label}</SelectItem>)}</SelectContent>
      </Select>
      <Input id="millimeters" className="min-w-0 flex-1" type="number" required min="1" max="2000" step="0.01" value={value} placeholder={(bounds[axis]*factor).toFixed(2)} onChange={e=>setValue(e.target.value)}/>
      <Button variant="outline" type="submit">Set size</Button>
    </div>
    <FieldDescription>{settings.target?`${axes[settings.target[0]]} locked at ${settings.target.slice(2)} mm. Choose a preset to reset.`:'Scales all three dimensions together.'}</FieldDescription>
  </form>;
}

export function Optimize({settings,art,apply}) {
  const [state,setState]=useState(null);
  const running=state==='running';
  useEffect(()=>{
    if(!running) return;
    let worker;
    const fail=()=>setState('Could not compare designs. Try a simpler shape.');
    const timeout=setTimeout(fail,30000);
    try {
      worker=new Worker(new URL('./optimize-worker.mjs',import.meta.url),{type:'module'});
      worker.onerror=worker.onmessageerror=fail;
      worker.onmessage=({data})=>setState(data??'No improvement found at this size.');
      worker.postMessage({settings,art:art.map(a=>a && ({mask:a.mask,aspect:Math.round((a.aspect??a.mask[0].length/a.mask.length)*1e6)/1e6}))});
    } catch { fail(); }
    return ()=>{clearTimeout(timeout);worker?.terminate();};
  },[running]);
  const describe=c=>`${c.parts} ${c.parts===1?'part':'parts'}, ${c.floating} floating · ${c.thin.toFixed(2)} mm`;
  return <div className="grid gap-2 py-3">
    {!state?.best && <Button variant="outline" onClick={()=>setState(running?null:'running')}>{running?'Cancel comparison':'Optimize for printing'}</Button>}
    <div role="status" className="text-sm">{state?.best?<>
      <strong>{Object.entries(state.best.changes).map(([k,v])=>({base:'Add a base',weight1:'Thicken front',weight2:'Thicken side',spacing:`Spacing ${v}`})[k]).join(' · ')}</strong>
      <p>Now: {describe(state.before)}</p><p>Proposed: {describe(state.best)}</p>
      <FieldDescription>Thickness is a sampled estimate. Check both readings after applying.</FieldDescription>
      <div className="mt-2 flex gap-2"><Button onClick={()=>apply(state.best.changes)}>Apply changes</Button><Button variant="ghost" onClick={()=>setState(null)}>Dismiss</Button></div>
    </>:running?'Comparing connections and thickness…':state}</div>
  </div>;
}
