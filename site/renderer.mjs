import { previewSurface, surface } from './model.mjs';
import { triangles } from './triangles.mjs';

const faceOrder = [0, 1, 2, 0, 2, 3];
// Light from above and toward -X / +Z. Faces keep their color as the solid turns.
const tints = [0x3257dc, 0x11216c, 0x2645b9, 0x182f94, 0x829fff, 0x496de5].map(rgb);
const shades = [0.94, 0.58, 0.75, 0.72, 1.08, 0.83];
const warningTints = [0xffbb63, 0xa66b36, 0xdb954f, 0xd08e4b, 0xffce88, 0xf3aa58].map(rgb);
const defaultStyles = tints.map(tint => cssColor(tint));
const warningStyles = warningTints.map(tint => cssColor(tint));
const shadowInk = rgb(0x252c43);
export const backgrounds = { Paper:'#fafafb', Warm:'#f4e9d9', Slate:'#c1cbd7' };

// Bake the key light and softbox reflection once per finish, not per frame.
function finishTint(normal, base, material, lighting) {
  const key = lighting==='Side light' ? [.89,.34,.3] : lighting==='Overhead' ? [.15,.97,-.18] : [-.46,.73,.5];
  const diffuse=dot(normal,key);
  const metal=material==='Metal';
  const reflection=metal ? .42*Math.exp(-35*(diffuse-.5)**2) : material==='Satin' ? .26*Math.max(0,diffuse)**5 : 0;
  return base.map(n=>Math.min(1,n*(.74+diffuse*(metal ? .62 : .42))+reflection));
}
const shadowCorners = [[-1, -1], [-1, 1], [1, 1], [1, -1]];

function rgb(hex) {
  return [(hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255];
}

function cssColor(tint, alpha = 1) {
  return `rgb(${tint.map(channel => Math.round(channel * 255)).join(' ')} / ${alpha})`;
}

function webGLRenderer(gl) {
  const program = gl.createProgram();
  const sources = [
    [gl.VERTEX_SHADER, `
      attribute vec3 position;
      attribute vec3 color;
      attribute float shade;
      uniform vec3 right, up, depth;
      uniform vec4 custom;
      uniform float shadowOpacity;
      varying vec3 tint;
      void main() {
        bool floorShadow = shade < 0.0;
        gl_Position = vec4(dot(position, right), dot(position, up), floorShadow ? 0.99 : dot(position, depth), 1.0);
        tint = floorShadow ? vec3(color.xy, -shadowOpacity) :
          shade > 0.0 ? mix(color, custom.rgb * shade, custom.a) : color;
      }`],
    [gl.FRAGMENT_SHADER, `
      precision mediump float;
      varying vec3 tint;
      void main() {
        if (tint.z < 0.0) {
          float alpha = (1.0 - smoothstep(0.0, 1.0, length(tint.xy))) * -tint.z;
          gl_FragColor = vec4(vec3(${shadowInk.join(', ')}) * alpha, alpha);
        } else {
          gl_FragColor = vec4(tint, 1.0);
        }
      }`],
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
  for (const [name, size, offset] of [['position', 3, 0], ['color', 3, 12], ['shade', 1, 24]]) {
    const index = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index, size, gl.FLOAT, false, 28, offset);
  }
  const uniforms = ['right', 'up', 'depth'].map(name => gl.getUniformLocation(program, name));
  const custom = gl.getUniformLocation(program, 'custom');
  const shadowOpacity = gl.getUniformLocation(program, 'shadowOpacity');
  let count = 0;
  return {
    setFaces(faces, shadow) {
      const order = faces[0]?.corners.length === 3 ? [0,1,2] : faceOrder;
      count = faces.length * order.length;
      const vertices = new Float32Array((count + (shadow ? 6 : 0)) * 7);
      let offset = 0;
      for (const { corners, tint, style, highlighted, light } of faces) {
        for (const index of order) {
          vertices.set(corners[index], offset);
          vertices.set(tint, offset + 3);
          vertices[offset + 6] = highlighted ? 0 : light ?? shades[style];
          offset += 7;
        }
      }
      if (shadow) {
        const [x, y, z, radiusX, radiusZ] = shadow;
        for (const index of faceOrder) {
          const [u, v] = shadowCorners[index];
          vertices.set([x + u * radiusX, y, z + v * radiusZ, u, v, 0, -1], offset);
          offset += 7;
        }
      }
      gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    },
    setColor(color) {
      if (color) gl.uniform4f(custom, ...color, 1);
      else gl.uniform4f(custom, 0, 0, 0, 0);
    },
    draw(width, height, right, up, depth, opacity) {
      gl.viewport(0, 0, width, height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform3fv(uniforms[0], right);
      gl.uniform3fv(uniforms[1], up);
      gl.uniform3fv(uniforms[2], depth);
      if (count && opacity > 0) {
        gl.uniform1f(shadowOpacity, opacity);
        gl.drawArrays(gl.TRIANGLES, count, 6);
      }
      gl.drawArrays(gl.TRIANGLES, 0, count);
    },
  };
}

function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function canvasRenderer(ctx) {
  let color;
  let faces = [];
  let shadow;
  let cssColors = [];
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  for (const [offset, alpha] of [[0, 1], [0.25, 0.844], [0.5, 0.5], [0.75, 0.156], [1, 0]]) {
    gradient.addColorStop(offset, cssColor(shadowInk, alpha));
  }

  function drawFlat(faces, width, height, right, up, depth) {
    if (!faces.length) return;
    const across = Math.abs(right[0]) > Math.abs(right[2]) ? 0 : 2;
    // Exactly aligned cells can overlap in depth. Keep the nearest tint, then
    // fill the joined cells together to avoid seams or expanded silhouettes.
    const nearest = new Map();
    for (const face of faces) {
      const key = `${face.center[across]},${face.center[1]}`;
      const seen = nearest.get(key);
      if (!seen || dot(face.center, depth) < dot(seen.center, depth)) nearest.set(key, face);
    }
    const solid = new Path2D();
    const warning = new Path2D();
    for (const { corners, highlighted } of nearest.values()) {
      const left = (1 + dot(corners[0], right)) * width / 2;
      const top = (1 - dot(corners[0], up)) * height / 2;
      const rightEdge = (1 + dot(corners[2], right)) * width / 2;
      const bottom = (1 - dot(corners[2], up)) * height / 2;
      const path = highlighted ? warning : solid;
      path.rect(Math.min(left, rightEdge), Math.min(top, bottom), Math.abs(rightEdge - left), Math.abs(bottom - top));
    }
    const { style } = faces[0];
    ctx.fillStyle = cssColors[style];
    ctx.fill(solid);
    ctx.fillStyle = warningStyles[style];
    ctx.fill(warning);
  }

  return {
    setFaces(value, floor) { faces = value; shadow = floor; },
    setColor(value) {
      color = value;
      cssColors = color ? shades.map(shade => cssColor(color.map(channel => channel * shade))) : defaultStyles;
    },
    draw(width, height, right, up, depth, opacity, flat) {
      ctx.clearRect(0, 0, width, height);
      if (shadow && opacity > 0) {
        const [x, y, z, radiusX, radiusZ] = shadow;
        const point = [x, y, z];
        ctx.save();
        ctx.setTransform(right[0] * radiusX * width / 2, -up[0] * radiusX * height / 2,
          right[2] * radiusZ * width / 2, -up[2] * radiusZ * height / 2,
          (1 + dot(point, right)) * width / 2, (1 - dot(point, up)) * height / 2);
        ctx.fillStyle = gradient;
        ctx.globalAlpha = opacity;
        ctx.fillRect(-1, -1, 2, 2);
        ctx.restore();
      }
      const visible = faces.filter(face => dot(face.normal, depth) < -0.000001);
      if (flat && !visible.some(face=>face.light)) {
        drawFlat(visible, width, height, right, up, depth);
        return;
      }
      for (const face of visible) face.depth = dot(face.center, depth);
      visible.sort((a, b) => b.depth - a.depth);
      const horizontal = right.map(value => value * width / 2);
      const vertical = up.map(value => -value * height / 2);
      const pad = horizontal.map((value, axis) => 0.65 / (Math.hypot(value, vertical[axis]) || 1));
      // Batch adjacent fills without changing the painter's order. Slight
      // overlap along each angled face closes seams without a second stroke.
      let paint;
      for (const { center, corners, style, highlighted, light, tint: base } of visible) {
        const tint = light ? cssColor(color ? color.map(n=>n*light) : base) : highlighted ? warningStyles[style] : cssColors[style];
        if (tint !== paint) {
          if (paint) ctx.fill();
          ctx.beginPath();
          ctx.fillStyle = paint = tint;
        }
        for (let index = 0; index < corners.length; index++) {
          const point = corners[index];
          const dx = point[0] + Math.sign(point[0] - center[0]) * pad[0];
          const dy = point[1] + Math.sign(point[1] - center[1]) * pad[1];
          const dz = point[2] + Math.sign(point[2] - center[2]) * pad[2];
          const x = width / 2 + dx * horizontal[0] + dy * horizontal[1] + dz * horizontal[2];
          const y = height / 2 + dx * vertical[0] + dy * vertical[1] + dz * vertical[2];
          if (index === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
      }
      if (paint) ctx.fill();
    },
  };
}

export function createRenderer(gpu, fallback, fixedSize=false) {
  const gl = gpu.getContext('webgl', { antialias: true });
  let renderer = gl && webGLRenderer(gl);
  let canvas = gpu;
  let material, lighting;
  let model, highlights;
  let color = null;
  let size = [0, 7, 0];
  let camera = { yaw: 32, pitch: 19, zoom: 1 };

  function useFallback() {
    if (canvas===fallback) return;
    gpu.hidden = true;
    fallback.hidden = false;
    canvas = fallback;
    renderer = canvasRenderer(fallback.getContext('2d'));
    if (model) updateFaces();
    renderer.setColor(material || lighting ? null : color);
  }
  if (!renderer) useFallback();
  gpu.addEventListener('webglcontextlost', () => {
    useFallback();
    draw(camera);
  });

  function draw(view, marker) {
    camera = view;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const width = fixedSize ? canvas.width : Math.max(1, Math.round(canvas.clientWidth * ratio));
    const height = fixedSize ? canvas.height : Math.max(1, Math.round(canvas.clientHeight * ratio));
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
    const scale = view.zoom * Math.min(width * .82 / Math.max(across, 1), height * .77 / Math.max(vertical, y));
    const horizontal = scale * 2 / width;
    const up = scale * 2 / height;
    const depth = 1 / Math.hypot(x, y, z);
    // Fade the floor at grazing angles and before a close crop turns it into a wash.
    const opacity = .21 * Math.min(1, Math.max(0, (rise - .025) * 4)) * Math.min(1, Math.max(0, 2.4 - view.zoom));
    renderer.draw(width, height, [cos * horizontal, 0, sin * horizontal],
      [sin * rise * up, level * up, -cos * rise * up], [sin * level * depth, -rise * depth, -cos * level * depth],
      opacity, !rise && Math.abs(sin * cos) < 1e-10);
    if (marker) {
      const [a,b,c] = marker.map((v,i)=>v-size[i]/2);
      return [50+50*horizontal*(cos*a+sin*c),50-50*up*(sin*rise*a+level*b-cos*rise*c)];
    }
  }

  function updateFaces() {
    size = model.edges.map(axis => axis.at(-1));
    const middle = size.map(axis => axis / 2);
    const mesher = model.indices ? triangles : canvas === gpu ? previewSurface : surface;
    const faces = Array.from(mesher(model, highlights), ({ normal, corners, highlighted }) => {
      const axis = normal.findIndex(Boolean);
      const style = axis + (normal[axis] > 0 ? 3 : 0);
      const tint = (highlighted ? warningTints : tints)[style];
      const centered = corners.map(point => [point[0] - middle[0], point[1] - middle[1], point[2] - middle[2]]);
      if (!highlighted && (material || lighting)) {
        const center=canvas===gpu ? undefined : normal.map((_,k)=>centered.reduce((sum,p)=>sum+p[k],0)/centered.length);
        return {normal,corners:centered,center,light:1,tint:finishTint(normal,color ?? tints[0],material,lighting)};
      }
      if (model.indices) {
        const light = .73 + .39 * (-.46*normal[0]+.73*normal[1]+.5*normal[2]);
        const center = canvas === gpu ? undefined : normal.map((_,k)=>(centered[0][k]+centered[1][k]+centered[2][k])/3);
        return {normal,corners:centered,center,light,tint:tints[0].map(n=>n*light)};
      }
      // Only the Canvas fallback depth-sorts faces by their center.
      const center = canvas === gpu ? undefined : centered[0].map((value, axis) => (value + centered[2][axis]) / 2);
      return { normal, corners: centered, tint, style, highlighted, center };
    });
    const [x, y, z] = size;
    const shadow = faces.length ? [y * .19, -y / 2, -y * .22, x * .68 + y * .14, z * .66 + y * .14] : null;
    renderer.setFaces(faces, shadow);
  }

  return {
    useFallback,
    setModel(nextModel, nextHighlights) {
      if (nextModel === model && nextHighlights === highlights) return;
      model = nextModel;
      highlights = nextHighlights;
      if (!model) return renderer.setFaces([],null);
      updateFaces();
    },
    setColor(hex, finish={}) {
      const changed=material || lighting || finish.material || finish.lighting;
      material=finish.material;
      lighting=finish.lighting;
      color = hex && rgb(Number.parseInt(hex.slice(1), 16)).map(channel => channel * 0.78 + 0.12);
      renderer.setColor(material || lighting ? null : color);
      if (changed && model) updateFaces();
    },
    draw,
  };
}
