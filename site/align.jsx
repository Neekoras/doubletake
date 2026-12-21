import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Slider } from '@/components/ui/slider';
import { buildSculpture, maskHeight } from './masks.mjs';
import { Proof } from './pad.jsx';
import { gapColumn } from './gap-column.mjs';

const names = ['Front', 'Side'];

function Placement({ item, row, column, change }) {
  const width = item.mask[0].length;
  const path = item.mask.map((line, y) => Array.from(line.matchAll(/#+/g), match =>
    `M${match.index} ${y}h${match[0].length}v1H${match.index}Z`).join('')).join('');
  return <>
    <div className="align-map" aria-hidden="true"
      onClick={e => {
        if (!e.detail) return;
        const box = e.currentTarget.firstElementChild.getBoundingClientRect();
        change(Math.min(width - 1, Math.max(0, Math.floor((e.clientX - box.left) * width / box.width))));
      }}>
      <svg viewBox={`0 0 ${width} ${maskHeight}`} preserveAspectRatio="none" aria-hidden="true">
        <path d={path} fill="var(--accent)" />
        <rect y={row} width={width} height="1" fill="var(--floating)" opacity=".28" />
        <rect x={column} y={row} width="1" height="1" fill="var(--floating)" />
      </svg>
    </div>
    <span>Column {column + 1} of {width}</span>
    {width > 1 && <Slider min={0} max={width-1} value={column} onValueChange={change} thumbProps={{'aria-label':'Ink column'}} />}
  </>;
}

export function Alignment({ art, conflicts, apply, settings }) {
  const [open, setOpen] = useState(false);
  const [history, setHistory] = useState([art]);
  const [step, setStep] = useState(0);
  const [column, select] = useState(null);
  const gap = conflicts[step];
  const pair = history[step];
  const item = gap && pair[gap.empty];
  const error = !gap && buildSculpture(settings, pair.map(a => a?.mask), pair.map(a => a?.aspect)).error;
  const x = column ?? (item && gapColumn(pair, conflicts, step, settings));
  function move(index) { setStep(index); select(null); }
  function add() {
    const mask = item.mask.slice();
    const line = mask[gap.row];
    mask[gap.row] = line.slice(0,x) + '#' + line.slice(x+1);
    const next = pair.slice();
    next[gap.empty] = { ...item, mask, corrected: true, originalMask: item.originalMask ?? item.mask };
    setHistory([...history.slice(0,step+1), next]);
    move(step+1);
  }
  const missing = conflicts.find(({empty}) => !art[empty]);
  if (missing) return <Button variant="outline" onClick={() => document.getElementById(`message${missing.empty+1}`).focus()}>
    Enter {names[missing.empty].toLowerCase()} message
  </Button>;
  return <>
    <Button variant="outline" onClick={() => { setHistory([art]); move(0); setOpen(true); }}>Fix height gaps ({conflicts.length})</Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="align-dialog">
        <DialogTitle>Fix height gaps</DialogTitle>
        <DialogDescription>{gap ? 'Tap the grid or move the slider to place ink in the highlighted row.' : 'Review the fitted silhouettes before applying.'}</DialogDescription>
        <strong role="status">{gap ? `${names[gap.empty]} · Row ${gap.row+1} of ${maskHeight} · ${conflicts.length-step} left` : error || 'Both views now have ink at the same heights.'}</strong>
        {gap && <Placement item={item} row={gap.row} column={x} change={select} />}
        {!gap && <div className="grid grid-cols-2 gap-2">{pair.map((a,i) => <div key={i} className="align-proof">
          {names[i]}{a ? <Proof mask={a.mask} aspect={a.aspect} /> : <strong>{settings[`message${i+1}`]}</strong>}
        </div>)}</div>}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={!step} onClick={() => move(step-1)}>Undo</Button>
          <Button variant="outline" disabled={step+1 >= history.length} onClick={() => move(step+1)}>Redo</Button>
          {gap ? <Button onClick={add}>Add ink</Button> : <Button disabled={!!error} onClick={() => { setOpen(false); apply(pair); }}>Apply fixes</Button>}
        </div>
        <p>Editing the original pixels replaces these fixes. Reopened links contain only the corrected shape.</p>
      </DialogContent>
    </Dialog>
  </>;
}
