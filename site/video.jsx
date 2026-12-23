import { useLayoutEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { backgrounds } from './renderer.mjs';
import { renderVideo, videoFormat } from './video.mjs';

const backgroundOptions = Object.keys(backgrounds).map(value => ({ value, label: value }));
const motionOptions = [{ value: 'reveal', label: 'Front ↔ Side' }, { value: 'orbit', label: 'Full orbit' }];
const durationOptions = [4, 6, 10].map(value => ({ value, label: `${value} seconds` }));
const formatLabels = { mp4: 'MP4', webm: 'WebM' };

function Option({ id, label, items, value, onChange, disabled }) {
  return <Field className="gap-1" data-disabled={disabled || undefined}>
    <FieldLabel htmlFor={id}>{label}</FieldLabel>
    <Select items={items} value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger id={id}><SelectValue /></SelectTrigger>
      <SelectContent><SelectGroup>{items.map(item =>
        <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>
      )}</SelectGroup></SelectContent>
    </Select>
  </Field>;
}

export function Video({ model, finish }) {
  const [preferredFormat] = useState(videoFormat);
  const [backgroundChoice, setBackground] = useState(null);
  const [motion, setMotion] = useState('reveal');
  const [seconds, setSeconds] = useState(6);
  const [attempt, setAttempt] = useState(null);
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState('');
  const job = useRef(null);
  const { color, material, lighting, environment = 'Paper' } = finish;
  const background = backgroundChoice ?? environment;

  // Geometry or finish changes make an in-flight result stale. Clear it before
  // a recorder completion event can download an earlier version.
  useLayoutEffect(() => {
    setMessage('');
    setAttempt(null);
    return () => {
      job.current?.abort();
      job.current = null;
    };
  }, [model, color, material, lighting, background, motion, seconds]);

  async function save() {
    if (job.current) {
      job.current.abort();
      return;
    }
    if (!model || !preferredFormat) return;
    const controller = new AbortController();
    job.current = controller;
    setMessage('');
    setProgress(0);
    setAttempt(preferredFormat);
    try {
      const { blob, format } = await renderVideo(model, { color, material, lighting }, {
        background, motion, seconds, signal: controller.signal, onProgress: setProgress, onFormat: setAttempt,
      });
      if (controller.signal.aborted || job.current !== controller) return;
      const url = URL.createObjectURL(blob);
      try {
        const link = document.createElement('a');
        link.href = url;
        link.download = `doubletake-${motion}.${format}`;
        link.click();
        setMessage(`${formatLabels[format]} download started.`);
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 30_000);
      }
    } catch (error) {
      if (job.current === controller) setMessage(controller.signal.aborted ? 'Video export canceled.' : error.message);
    } finally {
      if (job.current === controller) {
        job.current = null;
        setAttempt(null);
      }
    }
  }

  const busy = !!attempt;
  return <details id="video-export" className="mt-2">
    <summary>Video export · HD</summary>
    <FieldGroup className="gap-2 pb-2">
      <FieldDescription>{preferredFormat ? 'Silent 720p video. Keep this tab visible while recording.' : 'Video export is unavailable in this browser. Try the GIF above.'}</FieldDescription>
      {preferredFormat && <>
        <FieldGroup className="grid grid-cols-2 gap-2">
          <Option id="video-background" label="Background" items={backgroundOptions} value={background} onChange={setBackground} disabled={busy} />
          <Option id="video-motion" label="Camera motion" items={motionOptions} value={motion} onChange={setMotion} disabled={busy} />
          <Option id="video-duration" label="Duration" items={durationOptions} value={seconds} onChange={setSeconds} disabled={busy} />
        </FieldGroup>
        <Button id="download-video" variant="outline" disabled={!model && !busy} onClick={save}>
          {!busy && <Download data-icon="inline-start" />}{busy ? 'Cancel video export' : 'Download video'}
        </Button>
        {busy && <progress className="h-2 w-full accent-primary" max="100" value={progress} aria-label="Video recording progress" />}
        <FieldDescription role="status">{busy ? `Recording ${formatLabels[attempt]}…` : message || (!model ? 'A finished sculpture is needed to record video.' : preferredFormat === 'mp4' ? 'MP4 when available, otherwise WebM.' : 'This browser records WebM video.')}</FieldDescription>
      </>}
    </FieldGroup>
  </details>;
}
