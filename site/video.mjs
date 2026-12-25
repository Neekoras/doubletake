import { backgrounds, createRenderer } from './renderer.mjs';

const width = 1280;
const height = 720;
const fps = 30;
const codecs = [
  'video/mp4;codecs=avc1.42001f',
  'video/mp4',
  'video/webm;codecs=vp8',
  'video/webm;codecs=vp9',
  'video/webm',
];

function supportedCodecs() {
  if (typeof MediaRecorder !== 'function' || typeof MediaRecorder.isTypeSupported !== 'function' ||
      typeof HTMLCanvasElement.prototype.captureStream !== 'function') return [];
  return codecs.filter(type => MediaRecorder.isTypeSupported(type));
}

const formatOf = type => type?.match(/^video\/(mp4|webm)(?:;|$)/i)?.[1].toLowerCase();

export function videoFormat() {
  return formatOf(supportedCodecs()[0]);
}

function canvas(w, h) {
  const result = document.createElement('canvas');
  result.width = w;
  result.height = h;
  return result;
}

function camera(motion, progress) {
  if (motion === 'orbit') return { yaw: 360 * progress, pitch: 19, zoom: 1 };
  // Hold the front and side readings long enough to read before turning again.
  const forward = progress < .5;
  const half = forward ? progress : progress - .5;
  const phase = Math.min(1, Math.max(0, (half * 2 - .2) / .8));
  const turn = (1 - Math.cos(Math.PI * phase)) / 2;
  const eased = forward ? turn : 1 - turn;
  return { yaw: 90 * eased, pitch: 18 * Math.sin(Math.PI * eased) ** 2, zoom: 1 };
}

class EncoderError extends Error {}

function record(output, draw, mimeType, duration, signal, onProgress) {
  const stream = output.captureStream(fps);
  return new Promise((resolve, reject) => {
    let recorder, animation, deadline;
    let complete = false;
    const chunks = [];
    function done(error, result) {
      cancelAnimationFrame(animation);
      clearTimeout(deadline);
      signal.removeEventListener('abort', abort);
      document.removeEventListener('visibilitychange', visibility);
      if (recorder) {
        recorder.ondataavailable = recorder.onerror = recorder.onstop = null;
        if (recorder.state !== 'inactive') recorder.stop();
      }
      for (const track of stream.getTracks()) track.stop();
      if (error) reject(error);
      else resolve(result);
    }
    function abort() { done(signal.reason); }
    function visibility() {
      if (document.hidden) done(new Error('Keep this tab visible while recording.'));
    }

    try {
      recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 5_000_000 });
      recorder.ondataavailable = ({ data }) => { if (data.size) chunks.push(data); };
      recorder.onerror = () => done(new EncoderError('Video encoder failed.'));
      recorder.onstop = () => {
        const type = chunks[0]?.type || recorder.mimeType;
        const format = formatOf(type);
        if (!format || !chunks.length || recorder.state !== 'inactive' || !complete) {
          done(new EncoderError('Video encoder did not finish.'));
          return;
        }
        done(null, { blob: new Blob(chunks, { type }), format });
      };
      recorder.start();
    } catch {
      done(new EncoderError('Video encoder could not start.'));
      return;
    }

    const start = performance.now();
    const frameTime = 1000 / fps;
    let nextFrame = 0;
    let paintedFrames = 0;
    function tick(now) {
      const elapsed = now - start;
      try {
        if (elapsed >= duration) {
          if (paintedFrames < 4 || nextFrame < duration * .75) {
            done(new Error('Could not keep up with the recording. Try again or download the GIF.'));
            return;
          }
          complete = true;
          onProgress(100);
          recorder.stop();
          return;
        }
        if (elapsed >= nextFrame) {
          draw(elapsed < frameTime ? 0 : elapsed / duration);
          paintedFrames++;
          onProgress(Math.floor(elapsed / duration * 100));
          nextFrame = (Math.floor(elapsed / frameTime) + 1) * frameTime;
        }
      } catch (error) {
        done(error);
        return;
      }
      animation = requestAnimationFrame(tick);
    }
    signal.addEventListener('abort', abort, { once: true });
    document.addEventListener('visibilitychange', visibility);
    deadline = setTimeout(() => done(new EncoderError('Video encoder timed out.')), duration + 5000);
    animation = requestAnimationFrame(tick);
  });
}

export async function renderVideo(model, finish, { background, motion, seconds, signal, onProgress, onFormat }) {
  signal.throwIfAborted();
  if (document.hidden) throw new Error('Keep this tab visible while recording.');
  const candidates = supportedCodecs();
  if (!candidates.length) throw new Error('Video export is unavailable in this browser.');
  const gpu = canvas(width, height);
  const cpu = canvas(width, height);
  const renderer = createRenderer(gpu, cpu, true);
  const gl = gpu.hidden ? null : gpu.getContext('webgl');

  try {
    renderer.setColor(finish.color, finish);
    renderer.setModel(model);
    const output = canvas(width, height);
    const ctx = output.getContext('2d', { alpha: false });
    ctx.fillStyle = backgrounds[background];
    // Validate the initial frame and revalidate if the renderer switches to
    // Canvas. Reading pixels every frame would stall the WebGL render loop.
    const sample = canvas(64, 36).getContext('2d', { willReadFrequently: true });
    let checkedSource;
    function visible(source) {
      sample.clearRect(0, 0, 64, 36);
      sample.drawImage(source, 0, 0, 64, 36);
      return sample.getImageData(0, 0, 64, 36).data.some((value, index) => index % 4 === 3 && value > 160);
    }
    function draw(progress) {
      const view = camera(motion, progress);
      renderer.draw(view);
      if (!gpu.hidden && (gl?.isContextLost() || (checkedSource !== gpu && !visible(gpu)))) {
        renderer.useFallback();
        renderer.draw(view);
      }
      const source = gpu.hidden ? cpu : gpu;
      if (source !== checkedSource) {
        if (source === cpu && !visible(cpu)) throw new Error('Could not render the sculpture for video.');
        checkedSource = source;
      }
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(source, 0, 0);
    }

    for (const mimeType of candidates) {
      signal.throwIfAborted();
      onFormat(formatOf(mimeType));
      onProgress(0);
      draw(0);
      try {
        return await record(output, draw, mimeType, seconds * 1000, signal, onProgress);
      } catch (error) {
        if (!(error instanceof EncoderError)) throw error;
      }
    }
    throw new Error('Could not encode the video. Try again or download the GIF.');
  } finally {
    renderer.setModel(null);
  }
}
