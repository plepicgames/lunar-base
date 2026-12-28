// The survey chart behind the table: the ground of the Moon as contour lines, seen from above.
// One fragment shader on raw WebGL; no library.

export interface Chart {
  /** Fits the picture to the canvas as it is laid out now. */
  readonly resize: () => void;
  /** Draws one frame as the chart is `seconds` after its start. */
  readonly draw: (seconds: number) => void;
  /** The pool of moonlight glides to this point. Points are fractions of the window, y from the top. */
  readonly light: (x: number, y: number) => void;
  /** Your Base lies around this point and is this large, 0 to 1: the ground rises under it. */
  readonly plateau: (x: number, y: number, size: number) => void;
  /** Something was built at this point: a contour ring spreads from it once. */
  readonly ring: (x: number, y: number) => void;
  /** The shuttles arrive: their courses are plotted toward this point once. */
  readonly land: (x: number, y: number) => void;
  /** Frees what the chart holds on the graphics card. */
  readonly stop: () => void;
}

const vertex = `
#if __VERSION__ >= 300
in vec2 position;
out vec2 uv;
#else
attribute vec2 position;
varying vec2 uv;
#endif

void main() {
  uv = position * vec2(0.5, -0.5) + 0.5;
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

const fragment = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
#if __VERSION__ >= 300
in vec2 uv;
out vec4 result;
#else
varying vec2 uv;
#define result gl_FragColor
#endif
uniform mediump sampler2D grain;
uniform vec2 windowSize;
uniform float density;
uniform float time;
uniform vec2 light;
uniform vec4 base;
uniform vec3 rings[6];
uniform vec3 arrivals[3];

const vec3 silver = vec3(247.0, 244.0, 236.0) / 255.0;
const float tau = 6.2831853;

vec4 sampleCell(vec2 cell) {
  vec2 coord = (cell + 0.5) / 256.0;
#if __VERSION__ >= 300
  return texture(grain, coord);
#else
  return texture2D(grain, coord);
#endif
}

// Interpolate the main slopes at shader precision. Even tiny steps move a line.
vec4 hills(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = smoothstep(vec2(0.0), vec2(1.0), fract(p));
  return mix(
    mix(sampleCell(cell), sampleCell(cell + vec2(1.0, 0.0)), f.x),
    mix(sampleCell(cell + vec2(0.0, 1.0)), sampleCell(cell + vec2(1.0)), f.x),
    f.y
  ) - 0.5;
}

vec4 drift(vec2 p) {
  return sampleCell(floor(p) + smoothstep(vec2(0.0), vec2(1.0), fract(p))) - 0.5;
}

float terrain(vec2 p, float span) {
  float phase = time * tau / 150.0;
  vec2 blend = vec2(cos(phase), sin(phase));
  vec4 warp = drift(p / 175.0 + vec2(0.33, 0.57));
  vec2 bend = warp.xy * blend.x + warp.zw * blend.y;
  vec2 q = p + bend * 93.0;
  mat2 turn = mat2(0.8, 0.6, -0.6, 0.8);
  vec4 broad = hills(turn * q / vec2(290.0, 235.0) + 2.7);
  vec4 ridge = hills(turn * turn * q / 126.0 + 8.3);
  float h = dot(17.0 * broad.xy + 4.5 * ridge.zw, blend);
  h += 1.05 * dot(drift(q / 65.0 + 5.2).xy, blend);

  // Bend the rim with the surrounding hills. Keep a little relief on top.
  float radius = span * mix(0.08, 0.30, base.z);
  float d = length(p - base.xy * windowSize + bend * radius * 0.26);
  float shelf = base.w * (1.0 - smoothstep(0.62 * radius, 1.4 * radius, d));
  return h + shelf * (mix(2.4, 7.0, base.z) - 0.18 * h);
}

float sparkle(vec2 p) {
  vec2 cells = vec2(6.0, 5.0);
  vec2 cell = floor(uv * cells);
  vec4 seed = sampleCell(cell + 71.0);
  vec2 centre = (cell + 0.15 + seed.xy * 0.7) * windowSize / cells;
  vec2 delta = abs(p - centre) / (0.8 + 0.45 * seed.z);
  float pulse = 0.5 + 0.5 * cos(tau * (time / (6.0 + 8.0 * seed.w) + seed.z));
  float rays = max(delta.x, delta.y) + 4.0 * min(delta.x, delta.y);
  return (0.065 + 0.135 * pulse) * (1.0 - smoothstep(0.0, 5.5, rays))
       + 0.045 * pulse * (1.0 - smoothstep(0.0, 7.0, length(delta)));
}

float ripple(vec2 p, float span, vec3 ring) {
  float t = ring.z / 1.1;
  float d = length(p - ring.xy * windowSize) - span * 0.25 * t * (1.6 - 0.6 * t);
  float front = 1.0 - smoothstep(0.2, 1.9, abs(d));
  float echo = 1.0 - smoothstep(0.0, 1.5, abs(d + 8.0));
  return (front + 0.36 * echo) * (1.0 - smoothstep(0.38, 1.0, t));
}

// Follow a quadratic from the far edge. Correct the width on steep turns.
float course(vec2 delta, float reach, float offset, float bow) {
  float t = delta.x / reach;
  float y = t * (offset + bow * (1.0 - t));
  float slope = (offset + bow * (1.0 - 2.0 * t)) / reach;
  float d = abs(delta.y - y) * inversesqrt(1.0 + slope * slope);
  float dash = 1.0 - smoothstep(2.4, 3.6, abs(mod(delta.x, 11.0) - 5.5));
  return dash * (1.0 - smoothstep(0.1, 1.25, d));
}

float landing(vec2 p, vec3 arrival) {
  vec2 delta = p - arrival.xy * windowSize;
  vec2 target = arrival.xy;
  vec2 extent = windowSize;
  if (extent.y > extent.x) {
    delta = delta.yx;
    extent = extent.yx;
    target = target.yx;
  }
  float reach = max(target.x, 1.0 - target.x) * extent.x + 8.0;
  delta.x *= target.x < 0.5 ? 1.0 : -1.0;
  float head = reach * (1.0 - smoothstep(0.0, 1.6, arrival.z));
  float bow = (0.5 - target.y) * 0.6;
  float paths = course(delta, reach, (0.12 - target.y) * extent.y, (bow - 0.26) * extent.y)
              + course(delta, reach, (0.49 - target.y) * extent.y, (bow + 0.19) * extent.y)
              + course(delta, reach, (0.88 - target.y) * extent.y, (bow + 0.35) * extent.y);
  paths *= smoothstep(head, head + 5.0, delta.x);
  float blink = 1.0 - smoothstep(0.0, 0.32, abs(arrival.z - 1.6));
  paths += 1.7 * blink * (1.0 - smoothstep(0.0, 9.0, length(delta)));
  return paths * (1.0 - smoothstep(1.6, 2.4, arrival.z));
}

void main() {
  vec2 p = uv * windowSize;
  float span = min(windowSize.x, windowSize.y);
  float h = terrain(p, span);
  float pool = 1.0 - smoothstep(0.0, 0.36 * span, length(p - light * windowSize));
  float wave = 0.5 + 0.5 * cos(tau * (dot(uv, vec2(0.78, 0.32)) - time / 30.0));
  float wash = wave * wave * wave;
#ifdef DERIVATIVES
  float slope = length(vec2(dFdx(h), dFdy(h)));
  float pixel = max(0.001, max(0.72 * fwidth(h), slope * density));
  float relief = clamp((dFdx(h) + dFdy(h)) * 14.0, -1.0, 1.0);
#else
  float pixel = 0.036;
  float relief = sin(h * 0.55);
#endif
  float level = floor(h + 0.5);
  float indexLine = 1.0 - step(0.5, mod(level, 5.0));
  float ink = 1.0 - smoothstep(0.04, 1.06, abs(h - level) / pixel);
  float opacity = 0.15 + 0.09 * indexLine + 0.3 * pool + 0.12 * wash;
  float heightTint = smoothstep(-8.0, 8.0, h);
  vec3 ground = mix(vec3(11.0, 17.0, 48.0), vec3(21.0, 27.0, 58.0), heightTint) / 255.0;
  ground += silver * (pool * (0.075 + 0.06 * relief) + 0.02 * relief + wash * 0.02);
  vec3 colour = mix(ground, silver, max(ink * opacity, sparkle(p)));
  for (int i = 0; i < 6; i++) {
    if (rings[i].z >= 0.0) colour = mix(colour, silver, 0.36 * ripple(p, span, rings[i]));
  }
  vec3 cyan = mix(vec3(37.0, 168.0, 197.0) / 255.0, silver, 0.45);
  for (int i = 0; i < 3; i++) {
    if (arrivals[i].z >= 0.0) colour = mix(colour, cyan, min(0.55, 0.29 * landing(p, arrivals[i])));
  }
  result = vec4(colour, 1.0);
}
`;

function noisePixels() {
  const pixels = new Uint8Array(256 * 256 * 4);
  let seed = 0x5ca1ab1e;
  for (let i = 0; i < pixels.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    pixels[i] = seed >>> 24;
  }
  return pixels;
}

function glide(initial: number, duration: number) {
  let from = initial;
  let to = initial;
  let start = 0;
  function value(now: number) {
    const t = Math.max(0, Math.min(1, (now - start) / duration));
    return from + (to - from) * t * t * (3 - 2 * t);
  }
  return {
    value,
    move(target: number, now: number) {
      if (target === to) return;
      from = value(now);
      to = target;
      start = now;
    },
  };
}

function effects(capacity: number, duration: number) {
  const active: { x: number; y: number; start: number }[] = [];
  const data = new Float32Array(capacity * 3);
  return {
    add(x: number, y: number, start: number) {
      if (active.length < capacity) active.push({ x, y, start });
    },
    frame(now: number) {
      while (active[0] && now - active[0].start >= duration) active.shift();
      data.fill(-1);
      active.forEach(({ x, y, start }, i) => {
        data[i * 3] = x;
        data[i * 3 + 1] = y;
        data[i * 3 + 2] = now - start;
      });
      return data;
    },
  };
}

/** Starts the chart on `canvas`. Throws where the browser gives no WebGL. */
export function startChart(canvas: HTMLCanvasElement): Chart {
  const options: WebGLContextAttributes = { alpha: false, antialias: false, depth: false };
  const modern = canvas.getContext("webgl2", options);
  const gl = modern ?? canvas.getContext("webgl", options);
  if (!gl) throw new Error("The survey chart needs WebGL.");

  const version = modern ? "#version 300 es\n" : "";
  const extension = !modern && gl.getExtension("OES_standard_derivatives");
  const prefix = modern
    ? "#define DERIVATIVES\n"
    : extension
      ? "#extension GL_OES_standard_derivatives : enable\n#define DERIVATIVES\n"
      : "";

  const program = gl.createProgram();
  const vs = gl.createShader(gl.VERTEX_SHADER);
  const fs = gl.createShader(gl.FRAGMENT_SHADER);
  const buffer = gl.createBuffer();
  const texture = gl.createTexture();
  const bindProgram = (target: WebGLProgram | null) => {
    // biome-ignore lint/correctness/useHookAtTopLevel: This is the WebGL API.
    gl.useProgram(target);
  };
  const stop = () => {
    bindProgram(null);
    gl.deleteProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    gl.deleteBuffer(buffer);
    gl.deleteTexture(texture);
  };
  if (!program || !vs || !fs || !buffer || !texture) {
    stop();
    throw new Error("Could not allocate the survey chart.");
  }
  function compileShader(context: WebGLRenderingContext, shader: WebGLShader, source: string) {
    context.shaderSource(shader, source);
    context.compileShader(shader);
    if (!context.getShaderParameter(shader, context.COMPILE_STATUS)) {
      const log = context.getShaderInfoLog(shader);
      stop();
      throw new Error(`Survey shader failed to compile: ${log}`);
    }
  }
  compileShader(gl, vs, version + vertex);
  compileShader(gl, fs, version + prefix + fragment);
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program);
    stop();
    throw new Error(`Survey chart failed to link: ${log}`);
  }
  bindProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "position");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, noisePixels());

  const uniform = (name: string) => gl.getUniformLocation(program, name);
  gl.uniform1i(uniform("grain"), 0);
  const density = uniform("density");
  const dimensions = uniform("windowSize");
  const clock = uniform("time");
  const light = uniform("light");
  const base = uniform("base");
  const rings = uniform("rings[0]");
  const arrivals = uniform("arrivals[0]");

  const resize = () => {
    const scale = Math.min(window.devicePixelRatio, 1.25);
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform1f(density, scale);
    gl.uniform2f(dimensions, width, height);
  };
  resize();

  let now = 0;
  const lightX = glide(0.5, 1.2);
  const lightY = glide(0.42, 1.2);
  let centre: { x: ReturnType<typeof glide>; y: ReturnType<typeof glide> } | undefined;
  const size = glide(0, 1.5);
  const rise = glide(0, 1.5);
  const ripples = effects(6, 1.1);
  const landings = effects(3, 2.4);
  return {
    resize,
    light(x, y) {
      lightX.move(x, now);
      lightY.move(y, now);
    },
    plateau(x, y, amount) {
      centre ??= { x: glide(x, 0.6), y: glide(y, 0.6) };
      centre.x.move(x, now);
      centre.y.move(y, now);
      size.move(amount, now);
      rise.move(1, now);
    },
    ring(x, y) {
      ripples.add(x, y, now);
    },
    land(x, y) {
      landings.add(x, y, now);
    },
    draw(seconds) {
      now = seconds;
      gl.uniform1f(clock, now);
      gl.uniform2f(light, lightX.value(now), lightY.value(now));
      gl.uniform4f(
        base,
        centre?.x.value(now) ?? 0,
        centre?.y.value(now) ?? 0,
        size.value(now),
        rise.value(now),
      );
      gl.uniform3fv(rings, ripples.frame(now));
      gl.uniform3fv(arrivals, landings.frame(now));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    stop,
  };
}
