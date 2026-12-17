import { surface } from './model.mjs';

const faceOrder = [0, 1, 2, 0, 2, 3];
const defaultColors = [0x8cc8d6, 0xd7eff8, 0x7a92ac].map(rgb);

function rgb(hex) {
  return [(hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255];
}

function lighting(normal, color) {
  const axis = normal.findIndex(Boolean);
  const shade = normal[axis] > 0 ? [0.73, 1, 1][axis] : [1, 0.52, 0.72][axis];
  if (!color) return defaultColors[axis].map(channel => channel * shade);
  return color.map(channel => (channel * 0.78 + 0.12) * shade);
}

function webGLRenderer(gl) {
  const program = gl.createProgram();
  const sources = [
    [gl.VERTEX_SHADER, `
      attribute vec3 position;
      attribute vec3 color;
      uniform vec3 right, up, depth;
      varying vec3 tint;
      void main() {
        gl_Position = vec4(dot(position, right), dot(position, up), dot(position, depth), 1.0);
        tint = color;
      }`],
    [gl.FRAGMENT_SHADER, `
      precision mediump float;
      varying vec3 tint;
      void main() { gl_FragColor = vec4(tint, 1.0); }`],
  ];
  for (const [type, source] of sources) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  for (const [name, offset] of [['position', 0], ['color', 12]]) {
    const index = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index, 3, gl.FLOAT, false, 24, offset);
  }
  const uniforms = ['right', 'up', 'depth'].map(name => gl.getUniformLocation(program, name));
  let count = 0;
  return {
    setFaces(faces) {
      count = faces.length * 6;
      const vertices = new Float32Array(count * 6);
      let offset = 0;
      for (const { corners, tint } of faces) {
        for (const index of faceOrder) {
          vertices.set(corners[index], offset);
          vertices.set(tint, offset + 3);
          offset += 6;
        }
      }
      gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    },
    draw(width, height, right, up, depth) {
      gl.viewport(0, 0, width, height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform3fv(uniforms[0], right);
      gl.uniform3fv(uniforms[1], up);
      gl.uniform3fv(uniforms[2], depth);
      gl.drawArrays(gl.TRIANGLES, 0, count);
    },
  };
}

function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function canvasRenderer(ctx) {
  let faces = [];
  return {
    setFaces(value) { faces = value; },
    draw(width, height, right, up, depth) {
      ctx.clearRect(0, 0, width, height);
      const visible = faces.filter(face => dot(face.normal, depth) < -0.000001);
      for (const face of visible) face.depth = dot(face.center, depth);
      visible.sort((a, b) => b.depth - a.depth);
      for (const { corners, css } of visible) {
        ctx.beginPath();
        for (const point of corners) ctx.lineTo((1 + dot(point, right)) * width / 2, (1 - dot(point, up)) * height / 2);
        ctx.closePath();
        ctx.fillStyle = ctx.strokeStyle = css;
        ctx.lineWidth = 0.6;
        ctx.stroke();
        ctx.fill();
      }
    },
  };
}

export function createRenderer(gpu, fallback) {
  const gl = gpu.getContext('webgl', { antialias: true });
  let renderer = gl && webGLRenderer(gl);
  let canvas = gpu;
  let faces = [];
  let size = [0, 7, 0];
  let camera = { yaw: 32, pitch: 19, zoom: 1 };

  function useFallback() {
    gpu.hidden = true;
    fallback.hidden = false;
    canvas = fallback;
    renderer = canvasRenderer(fallback.getContext('2d'));
    renderer.setFaces(faces);
  }
  if (!renderer) useFallback();
  gpu.addEventListener('webglcontextlost', () => {
    useFallback();
    draw(camera);
  });

  function draw(view) {
    camera = view;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
    const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const yaw = view.yaw * Math.PI / 180;
    const pitch = view.pitch * Math.PI / 180;
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    const rise = Math.sin(pitch), level = Math.cos(pitch);
    const [x, y, z] = size;
    const across = Math.abs(cos) * x + Math.abs(sin) * z;
    const away = Math.abs(sin) * x + Math.abs(cos) * z;
    const vertical = Math.abs(level) * y + Math.abs(rise) * away;
    const scale = view.zoom * Math.min(width * .76 / Math.max(across, 1), height * .66 / Math.max(vertical, y));
    const horizontal = scale * 2 / width;
    const up = scale * 2 / height;
    const depth = 1 / Math.hypot(x, y, z);
    renderer.draw(width, height, [cos * horizontal, 0, sin * horizontal],
      [sin * rise * up, level * up, -cos * rise * up], [sin * level * depth, -rise * depth, -cos * level * depth]);
  }

  return {
    setModel(model, hex) {
      size = model.edges.map(axis => axis.at(-1));
      const middle = size.map(axis => axis / 2);
      const color = hex && rgb(Number.parseInt(hex.slice(1), 16));
      faces = Array.from(surface(model), ({ normal, corners }) => {
        const tint = lighting(normal, color);
        const centered = corners.map(point => point.map((value, axis) => value - middle[axis]));
        return { normal, corners: centered, tint, center: centered[0].map((value, axis) => (value + centered[2][axis]) / 2),
          css: `rgb(${tint.map(channel => Math.round(channel * 255)).join(' ')})` };
      });
      renderer.setFaces(faces);
    },
    draw,
  };
}
