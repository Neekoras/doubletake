import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog,DialogContent,DialogTitle,DialogDescription } from '@/components/ui/dialog';
import { Field,FieldLabel } from '@/components/ui/field';
import { Proof } from './pad.jsx';
import { messageLimit } from './settings.mjs';
import { fontInk,loadFont,recentFont } from './custom-font.mjs';

export function CustomFont({name,message,close,edit}) {
  const [font,setFont]=useState(recentFont);
  const [text,setText]=useState(message);
  const [preview,setPreview]=useState(null);
  const [status,setStatus]=useState('');
  const request=useRef(null);
  const picker=useRef(null);
  useEffect(()=>()=>request.current?.abort(),[]);
  useEffect(()=>{
    if (!font) return;
    const timer=setTimeout(()=>{
      try { setPreview(fontInk(font,text)); setStatus(''); }
      catch (error) { setStatus(error.message); }
    },100);
    return ()=>clearTimeout(timer);
  },[font,text]);
  async function choose(event) {
    const file=event.target.files[0];
    event.target.value='';
    if (!file) return;
    request.current?.abort();
    const controller=request.current=new AbortController();
    setFont(null); setPreview(null); setStatus('Reading font…');
    try { setFont(await loadFont(file,controller.signal)); }
    catch (error) {
      if (!controller.signal.aborted) setStatus(error instanceof DOMException?'Could not load this font. Try another file.':error.message);
    }
  }
  return <Dialog open onOpenChange={open=>{if(!open) close();}}>
    <DialogContent className="align-dialog grid-cols-[minmax(0,1fr)]">
      <DialogTitle>{name} · Custom font</DialogTitle>
      <DialogDescription>Use a local font to make editable ink. Only the fitted shape goes into shared links.</DialogDescription>
      <div className="flex min-w-0 items-center gap-3">
        <input ref={picker} hidden id="font-file" aria-label="Local font file" type="file" accept=".ttf,.otf" onChange={choose}/>
        <Button variant="outline" onClick={()=>picker.current.click()}>{font?'Change font':'Choose font'}</Button>
        <span className="truncate text-xs" title={font?.name}>{font?.name??'TTF or OTF · up to 8 MB'}</span>
      </div>
      <Field>
        <FieldLabel htmlFor="font-text">Lettering</FieldLabel>
        <Input id="font-text" value={text} maxLength={messageLimit} onChange={e=>{setText(e.target.value);setPreview(null);}}/>
      </Field>
      {preview && <div className="align-proof grid justify-items-center gap-1 text-xs">
        <Proof mask={preview.mask} aspect={preview.aspect}/>Fitted silhouette
      </div>}
      {status && <p role="status">{status}</p>}
      <Button disabled={!preview} onClick={()=>edit(preview)}>Edit as artwork</Button>
    </DialogContent>
  </Dialog>;
}
