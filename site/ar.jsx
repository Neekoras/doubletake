import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Box, Download } from 'lucide-react';
import { Button } from './components/ui/button.jsx';
import { arGLB, arMesh, startAR } from './ar.mjs';

const instructions = {
  searching: 'Move your device slowly and aim at a tabletop.',
  ready: 'Tap the camera view to place the sculpture.',
  placed: 'Walk around the sculpture to see both readings.',
};
const idle = {phase: 'idle', overlay: false, note: ''};

export function ARPreview({model, factor, finish}) {
  const [supported, setSupported] = useState(null);
  const [state, setState] = useState(idle);
  const overlay = useRef(null);
  const active = useRef(null);
  const {color, material, lighting} = finish ?? {};
  const available = !!model && Number.isFinite(factor) && factor > 0;

  useEffect(() => {
    let mounted = true;
    async function detect() {
      let supported = false;
      try {
        supported = window.isSecureContext && !!window.XRWebGLLayer &&
          !!await navigator.xr?.isSessionSupported('immersive-ar');
      } catch { /* No available immersive session. */ }
      if (mounted) setSupported(supported);
    }
    void detect();
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    setState(idle);
    const end = () => {
      active.current?.abort();
      active.current = null;
    };
    const leave = () => { end(); setState(idle); };
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      end();
    };
  }, [model, factor, color, material, lighting]);

  useEffect(() => {
    const root = overlay.current;
    const keepExitFromPlacing = event => {
      if (event.target.closest?.('#ar-exit')) event.preventDefault();
    };
    root.addEventListener('beforexrselect', keepExitFromPlacing);
    return () => root.removeEventListener('beforexrselect', keepExitFromPlacing);
  }, []);

  async function open() {
    if (!available || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setState({phase: 'opening', overlay: false, note: 'Opening camera AR…'});
    try {
      await startAR({model, factor, finish, overlay: overlay.current, signal: controller.signal,
        onStatus(phase, hasOverlay) {
          if (active.current !== controller) return;
          if (phase === 'ended' || phase === 'failed') {
            active.current = null;
            setState({...idle, note: phase === 'ended' ? 'AR closed.' : 'AR stopped. Try again or download the 3D model.'});
          } else {
            setState({phase, overlay: hasOverlay, note: instructions[phase]});
          }
        },
      });
    } catch (error) {
      if (active.current !== controller) return;
      active.current = null;
      const denied = ['NotAllowedError', 'SecurityError'].includes(error?.name);
      const note = denied ? 'Camera AR was denied. Check permissions or download the 3D model.' :
        error?.name === 'NotSupportedError' ? 'Tabletop AR is unavailable here. Download the 3D model instead.' :
          'Could not start AR. Try again or download the 3D model.';
      setState({...idle, note});
    }
  }

  function exit() {
    active.current?.abort();
    active.current = null;
    setState({...idle, note: 'AR closed.'});
  }

  function download() {
    if (!available) return;
    try {
      const bytes = arGLB(arMesh(model, factor), finish);
      const url = URL.createObjectURL(new Blob([bytes], {type: 'model/gltf-binary'}));
      try {
        const link = document.createElement('a');
        link.href = url;
        link.download = 'doubletake-actual-size.glb';
        link.click();
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 30000);
      }
    } catch {
      setState({...idle, note: 'Could not create the 3D model. Try again.'});
    }
  }

  const help = !available ? 'Finish the sculpture to preview it at print size.' :
    supported === false ? 'Camera AR is unavailable here. Open the actual-size GLB in a compatible 3D viewer.' :
      'Aim at a tabletop and tap the ring to place at print size.';
  const busy = state.phase !== 'idle';
  return <section aria-label="Actual-size preview" className="mt-3 flex flex-col gap-2">
    <div className="flex flex-wrap gap-2">
      {supported && <Button id="ar-start" className="grow" variant="outline" disabled={!available || busy}
        aria-describedby="ar-help" onClick={open}><Box data-icon="inline-start" />View at actual size · AR</Button>}
      <Button id="ar-download" className="grow" variant="outline" disabled={!available || busy}
        aria-describedby="ar-help" onClick={download}><Download data-icon="inline-start" />Download 3D model · GLB</Button>
    </div>
    <p id="ar-help" className="text-xs leading-relaxed text-muted-foreground">{help}</p>
    <p role="status" className="text-xs leading-relaxed text-muted-foreground empty:hidden">{state.note}</p>
    {createPortal(<div ref={overlay} hidden={!state.overlay} className="pointer-events-none fixed inset-0">
      <div className="absolute inset-x-3 bottom-3 mx-auto flex max-w-sm flex-wrap items-center justify-between gap-2 rounded-lg bg-background p-3 text-foreground">
        <p role="status" className="text-sm">{state.note}</p>
        <Button id="ar-exit" className="pointer-events-auto" variant="outline" onClick={exit}>Exit AR</Button>
      </div>
    </div>, document.body)}
  </section>;
}
