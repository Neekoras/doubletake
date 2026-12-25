import { previewSurface, printRelief } from './model.mjs';
import { triangles } from './triangles.mjs';

const stride = 6;
const triangleOrder = [0, 1, 2];
const quadOrder = [0, 1, 2, 0, 2, 3];

// The editor uses Y-up, right-handed coordinates at two millimetres per unit.
// Keep that orientation (the front is +Z) and use metres for WebXR and glTF.
export function arMesh(model, factor) {
  if (!(factor > 0 && Number.isFinite(factor))) throw new RangeError('Invalid print scale');
  const faces = model.indices ? triangles(model) : Array.from(previewSurface(model));
  const vertices = new Float32Array((model.indices?.length ?? faces.length * 6) * stride);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  let offset = 0;
  for (const {corners, normal} of faces) {
    for (const index of (corners.length === 3 ? triangleOrder : quadOrder)) {
      vertices.set(corners[index], offset);
      for (let axis = 0; axis < 3; axis++) {
        min[axis] = Math.min(min[axis], vertices[offset + axis]);
        max[axis] = Math.max(max[axis], vertices[offset + axis]);
      }
      vertices.set(normal, offset + 3);
      offset += stride;
    }
  }
  if (!offset) throw new RangeError('Empty sculpture');

  const data = vertices.subarray(0, offset);
  const origin = [(min[0] + max[0]) / 2, min[1], (min[2] + max[2]) / 2];
  const metres = factor * 0.002;
  // Pixel's print mesh has tiny clearance cuts. Use its finished outer
  // dimensions with the merged preview faces, without exporting all subcells.
  const scale = min.map((low, axis) => {
    const span = max[axis] - low;
    return model.indices ? metres : metres * (span - 2 * printRelief) / span;
  });
  for (let i = 0; i < data.length; i += stride) {
    for (let axis = 0; axis < 3; axis++) data[i + axis] = (data[i + axis] - origin[axis]) * scale[axis];
  }
  return {
    data,
    min: min.map((value, axis) => Math.fround((value - origin[axis]) * scale[axis])),
    max: max.map((value, axis) => Math.fround((value - origin[axis]) * scale[axis])),
  };
}

function finishColor(finish) {
  const hex = /^#[\da-f]{6}$/i.test(finish?.color) ? finish.color : '#3257dc';
  return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
}

export function arGLB(mesh, finish) {
  const {data, min, max} = mesh;
  const count = data.length / stride;
  const linear = finishColor(finish).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const material = {
    baseColorFactor: [...linear, 1],
    metallicFactor: finish?.material === 'Metal' ? 0.7 : 0,
    roughnessFactor: {Metal: 0.3, Satin: 0.45}[finish?.material] ?? 0.85,
  };
  const json = new TextEncoder().encode(JSON.stringify({
    asset: {version: '2.0', generator: 'Doubletake'},
    scene: 0, scenes: [{nodes: [0]}], nodes: [{mesh: 0}],
    meshes: [{primitives: [{attributes: {POSITION: 0, NORMAL: 1}, material: 0}]}],
    materials: [{pbrMetallicRoughness: material}],
    buffers: [{byteLength: data.byteLength}],
    bufferViews: [{buffer: 0, byteLength: data.byteLength, byteStride: stride * 4, target: 34962}],
    accessors: [
      {bufferView: 0, componentType: 5126, count, type: 'VEC3', min, max},
      {bufferView: 0, byteOffset: 12, componentType: 5126, count, type: 'VEC3'},
    ],
  }));
  const paddedLength = Math.ceil(json.length / 4) * 4;
  const binOffset = 20 + paddedLength;
  const file = new ArrayBuffer(binOffset + 8 + data.byteLength);
  const header = new DataView(file);
  header.setUint32(0, 0x46546c67, true); // glTF
  header.setUint32(4, 2, true);
  header.setUint32(8, file.byteLength, true);
  header.setUint32(12, paddedLength, true);
  header.setUint32(16, 0x4e4f534a, true); // JSON
  new Uint8Array(file, 20, paddedLength).fill(32).set(json);
  header.setUint32(binOffset, data.byteLength, true);
  header.setUint32(binOffset + 4, 0x004e4942, true); // BIN
  for (let i = 0; i < data.length; i++) header.setFloat32(binOffset + 8 + i * 4, data[i], true);
  return file;
}

const vertexShader = `#version 300 es
  layout(location=0) in vec3 position;
  layout(location=1) in vec3 normal;
  uniform mat4 projection, view, placement;
  uniform float lift;
  out vec3 surfaceNormal;
  void main() {
    gl_Position = projection * view * placement * vec4(position + vec3(0., lift, 0.), 1.);
    surfaceNormal = normal;
  }`;

const fragmentShader = `#version 300 es
  precision mediump float;
  in vec3 surfaceNormal;
  uniform vec3 color, keyLight;
  uniform float shine;
  out vec4 pixel;
  void main() {
    float diffuse = dot(normalize(surfaceNormal), keyLight);
    float light = 0.74 + 0.38 * diffuse;
    pixel = vec4(color * light + vec3(shine * pow(max(diffuse, 0.), 5.)), 1.);
  }`;

function createScene(gl, mesh, finish) {
  const program = gl.createProgram();
  const buffer = gl.createBuffer();
  const dispose = () => {
    gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
  };
  try {
    for (const [type, source] of [[gl.VERTEX_SHADER, vertexShader], [gl.FRAGMENT_SHADER, fragmentShader]]) {
      const shader = gl.createShader(type);
      try {
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error('AR shader compilation failed');
        gl.attachShader(program, shader);
      } finally {
        gl.deleteShader(shader);
      }
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('AR shader link failed');

    const reticle = [];
    const corners = 32;
    const ringPoint = (radius, corner) => {
      const angle = corner / corners * Math.PI * 2;
      return [radius * Math.cos(angle), 0, -radius * Math.sin(angle), 0, 1, 0];
    };
    for (let i = 0; i < corners; i++) {
      const quad = [ringPoint(0.022, i), ringPoint(0.025, i), ringPoint(0.025, i + 1), ringPoint(0.022, i + 1)];
      for (const corner of quadOrder) reticle.push(...quad[corner]);
    }
    gl.useProgram(program);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.data.byteLength + reticle.length * 4, gl.STATIC_DRAW);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, mesh.data);
    gl.bufferSubData(gl.ARRAY_BUFFER, mesh.data.byteLength, new Float32Array(reticle));
    for (const attribute of [0, 1]) {
      gl.enableVertexAttribArray(attribute);
      gl.vertexAttribPointer(attribute, 3, gl.FLOAT, false, stride * 4, attribute * 12);
    }

    const uniforms = Object.fromEntries(['projection', 'view', 'placement', 'color', 'keyLight', 'shine', 'lift']
      .map(name => [name, gl.getUniformLocation(program, name)]));
    const count = mesh.data.length / stride;
    const color = finishColor(finish);
    const shine = {Metal: 0.3, Satin: 0.22}[finish?.material] ?? 0;
    const keyLight = {'Side light': [0.89, 0.34, 0.3], Overhead: [0.15, 0.97, -0.18]}[finish?.lighting] ?? [-0.46, 0.73, 0.5];
    gl.uniform3fv(uniforms.keyLight, keyLight);

    function drawAt(matrix, isReticle) {
      gl.uniformMatrix4fv(uniforms.placement, false, matrix);
      gl.uniform3fv(uniforms.color, isReticle ? [0.77, 0.89, 1] : color);
      gl.uniform1f(uniforms.shine, isReticle ? 0 : shine);
      gl.uniform1f(uniforms.lift, isReticle ? 0.002 : 0);
      gl.drawArrays(gl.TRIANGLES, isReticle ? count : 0, isReticle ? reticle.length / stride : count);
    }
    return {
      draw(layer, pose, placed, hit) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        for (const view of pose?.views ?? []) {
          const viewport = layer.getViewport(view);
          gl.viewport(viewport.x, viewport.y, viewport.width, viewport.height);
          gl.uniformMatrix4fv(uniforms.projection, false, view.projectionMatrix);
          gl.uniformMatrix4fv(uniforms.view, false, view.transform.inverse.matrix);
          if (placed) drawAt(placed, false);
          if (hit && !placed) drawAt(hit, true);
        }
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}

function tabletop(frame, source, space, viewer) {
  for (const result of frame.getHitTestResults(source)) {
    const surface = result.getPose(space)?.transform.matrix;
    // Hit-test +Y is the surface normal. Ignore walls and ceilings.
    if (!surface || surface[5] < 0.9) continue;
    const [x, y, z] = surface.subarray(12, 15);
    const yaw = Math.atan2(viewer.x - x, viewer.z - z);
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    // Translate to the hit, keep +Y vertical and turn +Z toward the viewer.
    return new Float32Array([cos, 0, -sin, 0, 0, 1, 0, 0, sin, 0, cos, 0, x, y, z, 1]);
  }
  return null;
}

function cancelHitTest(source) {
  try { source?.cancel(); }
  catch (error) {
    // The browser may remove the hit source as part of ending the session.
    if (error.name !== 'InvalidStateError') throw error;
  }
}

// Call directly from the button handler so requestSession has user activation.
export async function startAR({model, factor, finish, overlay, signal, onStatus, xr = navigator.xr}) {
  signal.throwIfAborted();
  const session = await xr.requestSession('immersive-ar', {
    requiredFeatures: ['local', 'hit-test'],
    optionalFeatures: ['dom-overlay'],
    domOverlay: {root: overlay},
  });
  let source, scene, canvas, frameId, hit, placed;
  let closed = false;
  let status;
  const report = next => {
    if (next === status) return;
    status = next;
    onStatus(next, !!session.domOverlayState);
  };
  const place = () => {
    if (!hit || placed) return;
    placed = hit;
    report('placed');
  };
  function close() {
    if (closed) return;
    closed = true;
    signal.removeEventListener('abort', stop);
    canvas?.removeEventListener('webglcontextlost', loseContext);
    session.removeEventListener('end', ended);
    session.removeEventListener('select', place);
    if (frameId != null) session.cancelAnimationFrame(frameId);
    cancelHitTest(source);
    scene?.dispose();
  }
  function ended() {
    close();
    report('ended');
  }
  async function stop() {
    if (closed) return;
    close();
    // The browser may already be ending the session.
    await session.end().catch(() => {});
  }
  function loseContext() {
    void stop();
    report('failed');
  }
  function checkActive() {
    signal.throwIfAborted();
    if (closed) throw new DOMException('AR session ended', 'AbortError');
  }
  session.addEventListener('end', ended, {once: true});
  signal.addEventListener('abort', stop, {once: true});
  try {
    checkActive();
    canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', {alpha: true, xrCompatible: true});
    if (!gl) throw new Error('WebGL2 unavailable');
    canvas.addEventListener('webglcontextlost', loseContext);
    await gl.makeXRCompatible();
    checkActive();
    const layer = new XRWebGLLayer(session, gl, {alpha: true});
    session.updateRenderState({baseLayer: layer, depthNear: 0.01, depthFar: 20});
    const [space, viewer] = await Promise.all([
      session.requestReferenceSpace('local'), session.requestReferenceSpace('viewer'),
    ]);
    checkActive();
    const hitSource = await session.requestHitTestSource({space: viewer, entityTypes: ['plane']});
    if (closed) cancelHitTest(hitSource);
    checkActive();
    source = hitSource;
    scene = createScene(gl, arMesh(model, factor), finish);

    function draw(_time, frame) {
      frameId = null;
      if (closed) return;
      try {
        const pose = frame.getViewerPose(space);
        if (!placed) {
          hit = pose && tabletop(frame, source, space, pose.transform.position);
          report(hit ? 'ready' : 'searching');
        }
        scene.draw(layer, pose, placed, hit);
        frameId = session.requestAnimationFrame(draw);
      } catch {
        loseContext();
      }
    }
    session.addEventListener('select', place);
    frameId = session.requestAnimationFrame(draw);
    report('searching');
  } catch (error) {
    await stop();
    throw error;
  }
}
