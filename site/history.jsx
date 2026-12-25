import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Proof } from './pad.jsx';

export const versionLimit = 6;
export const historyByteLimit = 32 * 1024 * 1024;

const date = new Intl.DateTimeFormat(undefined, {month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'});
const labels = {
  message1: 'Front text', message2: 'Side text', font1: 'Front font', font2: 'Side font',
  offsets1: 'Front spacing', offsets2: 'Side spacing', weight1: 'Front weight', weight2: 'Side weight',
  smooth: 'Smooth shaping', repair: 'Remove floating parts', base: 'Flat base', bridge: 'Connect parts',
  isCycling: 'Auto-turn', printScale: 'Print scale', target: 'Target size',
  color: 'Color', product: 'Print template', material: 'Material', lighting: 'Lighting', environment: 'Background',
  linked: 'Same font both views', posts: 'Permanent posts', supports: 'Support setup',
};
const shown = (value,key) => typeof value === 'boolean' ? (value ? 'On' : 'Off') : (value ?? (key==='supports'?'Not recorded':'Default')) || 'Blank';

function VersionProof({ snapshot }) {
  return <div className="min-w-0 rounded-md border bg-background p-2">
    <time className="mb-2 block text-xs text-muted-foreground" dateTime={new Date(snapshot.updated).toISOString()}>
      {date.format(snapshot.updated)}
    </time>
    <div className="grid grid-cols-2 gap-1 text-center text-xs">
      {snapshot.previews.map((preview, index) => <div key={index} className="min-w-0">
        <p>{index ? 'Side' : 'Front'}</p>
        <div className="mt-1 flex min-h-10 items-center justify-center text-primary">
          {typeof preview === 'string' ? <span className="break-all font-semibold">{preview || 'Blank'}</span>
            : <div className="grid h-10 w-full place-items-center"><Proof {...preview}/></div>}
        </div>
      </div>)}
    </div>
  </div>;
}

export function History({ card, onRestore, disabled }) {
  const controls = useId();
  const versions = [card, ...(card.history ?? [])];
  const [first, setFirst] = useState('latest');
  const [second, setSecond] = useState(versions[1]?.version ?? 'latest');
  const left = versions.find(item => item.version === first) ?? card;
  const right = (second === 'latest' ? card : versions.find(item => item.version === second)) ?? versions[1] ?? card;
  const choices = versions.map((item, index) => ({value: item.version, label: index === 0 ? 'Latest' : `Previous ${index}`}));
  const changes = Object.entries(labels).filter(([key]) => left.summary?.[key] !== right.summary?.[key]);
  const placementChanged=left.summary?.ribPlacement!==right.summary?.ribPlacement;
  if (versions.length < 2) {
    return <p className="mt-2 text-sm text-muted-foreground">New autosaves will add checkpoints here.</p>;
  }
  return <section className="my-2 grid gap-2 border-t pt-2" aria-label="Version history">
    <div>
      <h3 className="break-words text-sm font-semibold">History for {card.name || card.title}</h3>
      <p className="text-sm text-muted-foreground">Compare saved proofs and settings. Up to {versionLimit} checkpoints stay on this device.</p>
    </div>
    <div className="grid grid-cols-2 gap-2">
      {[[left, setFirst, 'First version'], [right, setSecond, 'Compare with']].map(([item, set, label], index) =>
        <div key={label} className="grid min-w-0 gap-1">
          <span className="text-xs" id={`${controls}-${index}`}>{label}</span>
          <Select items={choices} value={item.version} onValueChange={version => set(version === card.version ? 'latest' : version)}>
            <SelectTrigger aria-labelledby={`${controls}-${index}`} className="w-full min-w-0"><SelectValue /></SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              <SelectGroup>{choices.map(choice => <SelectItem key={choice.value} value={choice.value}>{choice.label}</SelectItem>)}</SelectGroup>
            </SelectContent>
          </Select>
          <VersionProof snapshot={item} />
          {item !== card && <Button className="h-auto whitespace-normal px-1 py-1.5" size="sm" variant="outline" disabled={disabled}
            onClick={() => onRestore(item.version)} aria-label={index ? 'Restore comparison version' : 'Restore first version'}>Restore version</Button>}
        </div>)}
    </div>
    {left.summary && right.summary && (changes.length || placementChanged ? <ul className="grid gap-1 text-xs text-muted-foreground">
      {placementChanged && <li>Support layout changed</li>}
      {changes.map(([key, label]) => <li key={key} className="break-words">{label}: {shown(left.summary[key],key)} → {shown(right.summary[key],key)}</li>)}
    </ul> : <p className="text-xs text-muted-foreground">No changes in the listed settings.</p>)}
    <p className="text-xs text-muted-foreground">Restoring creates a new latest checkpoint and keeps the current one in history.</p>
  </section>;
}
