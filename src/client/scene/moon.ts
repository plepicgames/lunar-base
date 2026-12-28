import {
  Camera,
  Color,
  DataTexture,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  PlaneGeometry,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import type { Look } from "./looks.ts";

export interface Moon {
  /** Fits the picture to the canvas as it is laid out now. */
  readonly resize: () => void;
  /** Draws one frame as the scene is `seconds` after its start. */
  readonly draw: (seconds: number) => void;
  /** The Base on the ground has lights for this many Modules. A change comes in slowly. */
  readonly settle: (modules: number) => void;
  /** A shuttle comes down from the sky and lands by the Base. Calls may overlap. */
  readonly land: () => void;
  /** Frees what the scene holds on the graphics card. */
  readonly stop: () => void;
}

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

const SIDE = 512;
const MASK = SIDE - 1;

function index(x: number, y: number): number {
  return (x & MASK) + (y & MASK) * SIDE;
}

// Each octave wraps at the same seam. The finest one breaks up the slopes.
function hills(random: () => number): Float32Array {
  const heights = new Float32Array(SIDE * SIDE);
  for (let step = 128; step >= 1; step /= 2) {
    const count = SIDE / step;
    const knots = Float32Array.from(
      { length: count * count },
      () => (random() - 0.5) * 0.43 * step ** 0.82,
    );
    for (let y = 0; y < SIDE; y++) {
      const row = Math.floor(y / step) * count;
      const next = (row + count) % knots.length;
      const v = (y % step) / step;
      const t = v * v * (3 - 2 * v);
      for (let x = 0; x < SIDE; x++) {
        const a = Math.floor(x / step);
        const b = (a + 1) % count;
        const u = (x % step) / step;
        const s = u * u * (3 - 2 * u);
        const low = knots[row + a] * (1 - s) + knots[row + b] * s;
        const high = knots[next + a] * (1 - s) + knots[next + b] * s;
        heights[index(x, y)] += low * (1 - t) + high * t;
      }
    }
  }
  return heights;
}

function impact(heights: Float32Array, cx: number, cy: number, radius: number) {
  const reach = Math.ceil(1.6 * radius);
  for (let y = -reach; y <= reach; y++) {
    for (let x = -reach; x <= reach; x++) {
      const at = index(cx + x, cy + y);
      const distance = Math.sqrt(x * x + y * y) / radius;
      if (distance > 1.6) continue;
      // Leave a shallow floor and a steep inner wall under the lip.
      const bowl = Math.max(-0.134, Math.min(0, (distance * distance - 1) * 0.29));
      const lip = 0.055 * Math.exp(-(((distance - 1) / 0.19) ** 2));
      heights[at] += (bowl + lip) * radius;
    }
  }
}

// Sweep from the sunward edge twice so shadows cross the seam too.
// Store elevation, illumination, soft noise and grain in one texture.
function surface(look: Look): DataTexture {
  const random = seeded(look.seed);
  const heights = hills(random).map((h) => h * 0.32);
  const mist = hills(seeded(29));
  for (let i = 0; i < 1650; i++) {
    const radius = 1.1 + random() ** 6 * (i < 70 ? 28 : i < 400 ? 12 : 4);
    impact(heights, Math.floor(random() * SIDE), Math.floor(random() * SIDE), radius);
  }
  // Place a few larger impacts within the near field.
  const shift = look.craterOffset;
  impact(heights, shift - 54, 133, 26);
  impact(heights, shift + 68, 159, 36);
  impact(heights, shift + 12, 184, 15);
  impact(heights, shift + 21, 106, 10);
  const data = new Uint8ClampedArray(SIDE * SIDE * 4);
  const direction = Math.sign(look.slope);
  const slope = Math.abs(look.slope);
  for (let y = 0; y < SIDE; y++) {
    let crest = -Infinity;
    for (let i = 0; i < SIDE * 2; i++) {
      const x = -direction * i;
      const at = index(x, y);
      const h = heights[at];
      crest = Math.max(h, crest - slope);
      if (i < SIDE) continue;
      const dx = (heights[index(x + 1, y)] - heights[index(x - 1, y)]) * 0.5;
      const dy = (heights[index(x, y + 1)] - heights[index(x, y - 1)]) * 0.5;
      const direct = Math.max(0, slope - direction * dx) / Math.sqrt(1 + dx * dx + dy * dy);
      const shadow = Math.max(0, 1 - (crest - h) * 6);
      data[4 * at] = 128 + h * 4;
      data[4 * at + 1] = (255 * direct * shadow) / (0.37 + slope);
      data[4 * at + 2] = 128 + mist[at] * 6;
      data[4 * at + 3] = 255 * random();
    }
  }
  const map = new DataTexture(new Uint8Array(data.buffer), SIDE, SIDE);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

const GROUND_VERTEX = /* glsl */ `
  uniform sampler2D field;
  uniform float horizon;
  uniform float radius;
  uniform float span;
  uniform float aspect;
  uniform vec2 sway;
  varying vec2 patchUv;
  varying float depthRatio;

  void main(){
    // Project a paraboloid along the view. Spend more rows near the camera.
    float limb = sqrt(2.0 * radius);
    float nearZ = min(1.2, 0.2 * limb);
    float z = nearZ * pow(1.5 * limb / nearZ, uv.y);
    float x = (position.x * 1.04 * aspect + sway.x) * z;
    vec2 place = vec2(x,z);
    patchUv = place / span;
    float height = (textureLod(field, patchUv, 0.9).r - 0.502) * span * 0.125;
    float drop = dot(place, place) / (2.0 * radius);
    float y = horizon + sway.y + 2.0 / limb + (height - 1.0 - drop) / z;
    depthRatio = z / limb;
    gl_Position = vec4(position.x * 2.08, y * 2.0 - 1.0, depthRatio - 1.0, 1.0) * z;
  }
`;

const GROUND_FRAGMENT = /* glsl */ `
  uniform sampler2D field;
  uniform vec3 sunlight;
  uniform float radius;
  uniform float span;
  uniform vec3 sun;
  uniform vec3 shade;
  varying vec2 patchUv;
  varying float depthRatio;

  void main(){
    vec4 ground = texture2D(field, patchUv);
    vec4 dust = texture2D(field, patchUv * 8.0);
    float grit = texture2D(field, patchUv * 37.0).a;
    float rock = 0.65 + 0.65 * ground.b + 0.32 * (dust.b - 0.5);
    float detail = 0.67 + 0.78 * dust.g + 0.52 * (grit - 0.5);
    vec3 fill = shade * (0.22 + 1.2 * ground.r + 0.65 * dust.g + 0.34 * (grit - 0.5));
    float slope = texture2D(field, patchUv * 29.0).g;
    float incidence = dot(patchUv, vec2(sign(sun.x), -0.5)) * span / radius;
    float exposure = smoothstep(-0.49, 0.19, incidence);
    vec3 colour = fill + exposure * sunlight * ground.g * rock * detail * (0.76 + 0.64 * slope);
    colour *= 1.0 - 0.32 * smoothstep(0.1, 1.0, depthRatio);
    gl_FragColor = vec4(colour, 1.0);
    #include <colorspace_fragment>
  }
`;

const SKY_VERTEX = /* glsl */ `
  varying vec2 screenUv;
  void main(){
    screenUv = uv;
    gl_Position = vec4(position.xy * 2.0, 1.0, 1.0);
  }
`;

const SKY_FRAGMENT = /* glsl */ `
  uniform sampler2D field;
  uniform vec3 earth;
  uniform vec3 sun;
  uniform float aspect;
  uniform float pixel;
  uniform float time;
  uniform vec2 sway;
  varying vec2 screenUv;

  vec3 hashCell(vec2 cell){
    vec3 p = fract(cell.xyx * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yzx + 33.33);
    return fract((p.xxy + p.yzz) * p.zyx);
  }

  float stars(vec2 p, float scale, float size){
    vec2 grid = p * scale;
    vec3 star = hashCell(floor(grid));
    vec2 delta = fract(grid) - 0.1 - 0.8 * star.xy;
    float width = size * max(pixel, 0.00072) * scale;
    float d = dot(delta,delta) / (width * width);
    return star.z * star.z * (exp2(-d) + 0.025 * exp2(-0.15 * d));
  }

  float haze(vec2 p){
    return textureLod(field, p, 2.0).b;
  }

  vec3 sky(vec2 p){
    vec2 drift = p + vec2(time * 0.00046, 0.0);
    float dust = haze(drift * 0.8) + 0.45 * haze(drift * 3.0);
    float y = drift.y + 0.42 * drift.x - 0.23 + 0.17 * (dust - 0.7);
    float band = exp2(-y * y * 48.0) * dust * dust;
    vec3 space = vec3(0.0012, 0.0024, 0.009) + vec3(0.003,0.006,0.017) * (1.0-p.y);
    space += vec3(0.009,0.014,0.036) * band;
    float fine = stars(drift, 41.0, 0.44) * (0.06 + 0.12 * band);
    float bright = stars(drift, 11.0, 0.68);
    return space + vec3(0.67,0.8,1.0) * fine + vec3(0.89,0.92,1.0) * bright;
  }

  // Blend two projections on the sphere. Neither has a seam at the poles.
  float weather(vec3 p){
    return 0.55 * haze(p.xy + 0.37 * p.z) + 0.45 * haze(p.yz - 0.61 * p.x);
  }

  vec3 globe(vec2 p, float r){
    vec3 n = vec3(p, sqrt(max(0.0, 1.0 - r*r)));
    float angle = time * 0.009 + 0.7;
    vec3 q = n;
    q.xy = mat2(0.92, 0.392, -0.392, 0.92) * q.xy;
    q.xz = mat2(cos(angle), sin(angle), -sin(angle), cos(angle)) * q.xz;
    float relief = weather(q * 1.8);
    float land = weather(q * 0.39) + 0.31 * (relief - 0.5) + 0.13 * (weather(q*6.0)-0.5);
    vec3 sea = mix(vec3(0.004,0.032,0.16), vec3(0.018,0.17,0.41), smoothstep(0.31,0.52,land));
    vec3 soil = mix(vec3(0.055,0.14,0.125),vec3(0.46,0.34,0.2),smoothstep(0.38,0.71,relief));
    vec3 face = mix(sea,soil,smoothstep(0.474,0.494,land));
    face = mix(face,vec3(0.85),smoothstep(0.83,0.96,abs(q.y)+0.15*(relief-0.5)));

    vec3 wind = q * vec3(0.61,1.08,0.61);
    vec2 offset = q.xy - vec2(-0.2,0.35);
    float twist = 2.2 * exp(-8.0 * dot(offset,offset));
    wind.xy += (mat2(cos(twist),sin(twist),-sin(twist),cos(twist)) * offset - offset);
    wind.x += time * 0.0018;
    wind.y += 0.24 * weather(q * 0.8);
    float storm = weather(wind) + 0.51 * weather(wind*3.1) + 0.26 * weather(wind*9.0);
    float clouds = smoothstep(0.791,1.05,storm);
    face = mix(face,vec3(0.94,0.97,1.0),clouds);

    float light = dot(n,sun);
    float day = smoothstep(-0.19,0.27,light);
    float rim = pow(1.0 - n.z, 3.0);
    vec3 air = vec3(0.12,0.48,1.0);
    vec3 colour = face * (0.006 + day * (0.22 + 0.83 * max(light,0.0)));
    colour += vec3(0.002,0.005,0.016) + air * (0.06 * day + rim * (0.045 + 1.1 * day));
    return colour;
  }

  void main(){
    vec2 p = (screenUv - 0.5) * vec2(aspect,1.0) + vec2(sway.x,-sway.y);
    vec2 local = (p - earth.xy) / earth.z;
    float r = length(local);
    float aa = pixel / earth.z;
    vec3 colour = sky(p);
    float glow = max(0.0, r-1.0);
    float arc = smoothstep(-0.25,0.8,dot(local,sun.xy));
    colour += vec3(0.08,0.36,1.0) * arc * (0.42 * exp(-glow*52.0) + 0.045 * exp(-glow*5.0));
    if(r < 1.0 + aa){
      colour = mix(globe(local,r), colour, smoothstep(1.0-aa,1.0+aa,r));
    }
    gl_FragColor = vec4(colour,1.0);
    #include <colorspace_fragment>
  }
`;

// Local distances are pixels at a window height of 900. Up is positive.
const SITE_VERTEX = /* glsl */ `
  uniform float horizon;
  uniform float aspect;
  uniform vec2 sway;
  attribute vec4 bounds;
  attribute vec4 tint;
  attribute float shape;
  varying vec2 local;
  varying vec4 paint;
  varying float profile;

  void main(){
    local = position.xy * 2.0;
    paint = tint;
    profile = shape;
    vec2 offset = bounds.xy + local * bounds.zw;
    vec2 site = vec2(0.55, horizon - 0.041);
    vec2 scale = vec2(1.0 / aspect, 1.0);
    vec2 p = site + (offset / 900.0 + vec2(-sway.x, sway.y)) * scale;
    gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
  }
`;

const SITE_FRAGMENT = /* glsl */ `
  varying vec2 local;
  varying vec4 paint;
  varying float profile;

  void main(){
    float d = profile < 0.5 ? max(abs(local.x), abs(local.y)) : length(local);
    float edge = max(0.001, 0.5 * fwidth(d));
    float alpha = 1.0 - smoothstep(1.0 - edge, 1.0 + edge, d);
    if(profile > 1.5) alpha = pow(max(0.0, 1.0 - d * d), 3.0);
    gl_FragColor = vec4(paint.rgb, paint.a * alpha);
    #include <colorspace_fragment>
  }
`;

const BOX = 0;
const OVAL = 1;
const GLOW = 2;
const PAD = -117;
const DESCENT = 2.7;
const FADE = 0.65;

function ease(t: number) {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

// The two wings grow outwards. Smaller habitats sit along the near edge.
const lots = [
  [-23, 1, 9],
  [24, 2, 10],
  [2, -9, 7],
  [44, 0, 8],
  [-42, 3, 8],
  [-15, -10, 6],
  [18, -8, 6],
  [62, 3, 9],
  [34, -11, 7],
  [-32, -8, 7],
  [-58, 0, 6],
  [51, -9, 6],
  [80, 0, 7],
  [-48, -12, 6],
  [68, -8, 7],
  [94, 1, 5],
];

function settlement() {
  // One batch holds the Station, sixteen habitats and six flights.
  const geometry = new InstancedBufferGeometry();
  const plane = new PlaneGeometry();
  geometry.setIndex(plane.index);
  geometry.setAttribute("position", plane.getAttribute("position"));
  function attribute(name: string, size: number) {
    const data = new InstancedBufferAttribute(new Float32Array(384 * size), size);
    geometry.setAttribute(name, data.setUsage(DynamicDrawUsage));
    return data;
  }
  const bounds = attribute("bounds", 4);
  const tint = attribute("tint", 4);
  const shape = attribute("shape", 1);
  const colour = new Color();
  let count = 0;

  function mark(
    kind: number,
    x: number,
    y: number,
    rx: number,
    ry: number,
    hex: number,
    opacity: number,
  ) {
    colour.setHex(hex);
    bounds.setXYZW(count, x, y, rx, ry);
    tint.setXYZW(count, colour.r, colour.g, colour.b, opacity);
    shape.setX(count++, kind);
  }

  function habitat(x: number, y: number, r: number, level: number, station = false) {
    if (level <= 0) return;
    const light = station ? 0.62 : level;
    mark(OVAL, x - r * 0.6, y, r * 1.8, r * 0.26, 0x090c24, level * 0.8);
    mark(GLOW, x, y - 2, r * 2, r * 0.69, 0xffae42, light * 0.47);
    // Catch the low Sun along the right edge of the roof.
    mark(OVAL, x, y + r * 0.37, r, r * 0.77, 0xd7b4a1, level);
    mark(OVAL, x - 1, y + r * 0.32, r * 0.94, r * 0.72, 0x545372, level);
    mark(BOX, x, y + 1, r, r * 0.29, 0x191b36, level);
    mark(GLOW, x, y + 2, r * 1.7, r * 1.5, 0xff922c, light * 0.44);
    for (const side of [-1, 1]) {
      mark(BOX, x + side * r * 0.32, y + 2, r * 0.23, 1.35, 0xffdc79, light);
    }
  }

  function flight(lane: number, age: number) {
    const t = Math.min(1, age / DESCENT);
    const remaining = 1 - t;
    const height = 328 * remaining ** 2;
    const x = PAD + (lane + 0.5) * 10 + (lane * 52 - 94) * remaining ** 4;
    const y = height + 1;
    const visible = ease(age / 0.16) * ease((DESCENT + FADE - age) / 0.32);
    const thrust = visible * ease(remaining * 12);
    const plume = Math.min(height, 18 + 2 * Math.sin(age * 31));
    mark(GLOW, x, 0, 22, 5, 0xffbd66, thrust * ease(1 - height / 40));
    if (plume > 0) {
      mark(GLOW, x, y - plume / 2, 3, plume * 0.65, 0xffb450, thrust);
    }
    mark(BOX, x, y + 3, 5, 1, 0x9396ae, visible);
    mark(OVAL, x, y + 5, 3.4, 5, 0xcac9d3, visible);
    mark(BOX, x, y + 6, 2.8, 1, 0x204562, visible);
    mark(GLOW, x, y, 14, 14, 0x5bcaff, thrust * 0.65);
    mark(OVAL, x, y, 2.6, 2.6, 0xfff9db, thrust);
    const dust = (age - DESCENT) / FADE;
    if (dust >= 0) {
      const bloom = ease(dust * 6) * (1 - dust);
      mark(GLOW, x, 1, 15 + dust * 25, 6, 0xffd385, bloom);
      for (const side of [-1, 1]) {
        mark(
          GLOW,
          x + side * 22 * dust,
          13 * dust * (1 - dust),
          12,
          3 + dust * 6,
          0xe7c2ae,
          bloom * 0.7,
        );
      }
    }
  }

  const lights = lots.map(() => ({ from: 0, to: 0, since: 0 }));
  let now = 0;
  let initialized = false;
  // Camera sway stays in the shader. Only rebuild while something changes.
  let dirty = true;
  function brightness(light: (typeof lights)[number]) {
    return light.from + (light.to - light.from) * ease((now - light.since) / 1.5);
  }
  const flights = [0, -1, 1, -2, 2, -3].map((lane) => ({ lane, start: -Infinity }));
  function active(start: number) {
    return now - start < DESCENT + FADE;
  }

  return {
    geometry,
    settle(modules: number) {
      const n = Math.min(lots.length, Math.max(0, Math.floor(modules)));
      lights.forEach((light, i) => {
        const to = i < n ? 1 : 0;
        if (light.to === to) return;
        dirty = true;
        light.from = initialized ? brightness(light) : to;
        light.to = to;
        light.since = now;
      });
      initialized = true;
    },
    land() {
      const slot = flights.find((f) => !active(f.start));
      if (!slot) return;
      let start = now;
      for (const other of flights) start = Math.max(start, other.start + 0.05);
      slot.start = start;
      dirty = true;
    },
    draw(seconds: number) {
      now = seconds;
      if (!dirty) return;
      dirty =
        flights.some((f) => active(f.start)) ||
        lights.some((light) => light.from !== light.to && now - light.since < 1.5);
      count = 0;
      mark(OVAL, PAD, 0, 39, 5, 0x171730, 0.9);
      mark(OVAL, PAD, 1, 36, 3, 0x68617b, 0.85);
      for (const x of [PAD - 35, PAD + 35]) {
        mark(GLOW, x, 1, 7, 6, 0x25a8c5, 0.55);
        mark(OVAL, x, 1, 1.4, 1, 0x83efff, 0.95);
      }
      mark(BOX, -10, 13, 0.65, 12, 0xada7b8, 1);
      mark(GLOW, -10, 25, 6, 6, 0x25a8c5, 0.7);
      mark(OVAL, -10, 25, 1.25, 1.25, 0xb7f8ff, 1);
      habitat(0, 0, 13, 1, true);
      lots.forEach(([x, y, r], i) => habitat(x, y, r, brightness(lights[i])));
      for (const f of flights) {
        if (active(f.start) && now >= f.start) flight(f.lane, now - f.start);
      }
      geometry.instanceCount = count;
      bounds.needsUpdate = tint.needsUpdate = shape.needsUpdate = true;
    },
  };
}

export function startMoon(canvas: HTMLCanvasElement, look: Look): Moon {
  const renderer = new WebGLRenderer({ canvas, powerPreference: "low-power" });
  const scene = new Scene();
  const camera = new Camera();
  const map = surface(look);
  const { earth } = look;
  const sun = new Vector3(Math.sign(look.slope), 0.38, 0)
    .normalize()
    .multiplyScalar(Math.sqrt(1 - earth.phase ** 2));
  sun.z = earth.phase;
  const uniforms = {
    field: { value: map },
    aspect: { value: 1 },
    pixel: { value: 1 },
    horizon: { value: look.horizon },
    radius: { value: look.radius },
    span: { value: look.span },
    sunlight: { value: new Color(look.light) },
    shade: { value: new Color(look.shade) },
    sun: { value: sun },
    earth: { value: new Vector3() },
    time: { value: 0 },
    sway: { value: new Vector2() },
  };
  function layer(
    geometry: PlaneGeometry | InstancedBufferGeometry,
    vertexShader: string,
    fragmentShader: string,
  ) {
    const material = new ShaderMaterial({ uniforms, vertexShader, fragmentShader });
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  }
  // Draw the terrain first. Its depth hides the costlier sky fragments.
  const ground = layer(new PlaneGeometry(1, 1, 288, 176), GROUND_VERTEX, GROUND_FRAGMENT);
  const sky = layer(new PlaneGeometry(), SKY_VERTEX, SKY_FRAGMENT);
  sky.renderOrder = 1;
  const site = settlement();
  const buildings = layer(site.geometry, SITE_VERTEX, SITE_FRAGMENT);
  buildings.material.transparent = true;
  buildings.material.depthTest = buildings.material.depthWrite = false;

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(w, h, false);
    uniforms.aspect.value = w / h;
    uniforms.pixel.value = 1 / canvas.height;
    uniforms.earth.value.set(
      ((earth.x - 0.5) * w) / h,
      earth.y - 0.5,
      earth.size * Math.min(1, (1.3 * w) / h),
    );
  };
  resize();
  return {
    resize,
    draw(seconds) {
      uniforms.time.value = seconds;
      uniforms.sway.value.set(0.005 * Math.sin(seconds * 0.057), 0.002 * Math.sin(seconds * 0.081));
      site.draw(seconds);
      renderer.render(scene, camera);
    },
    settle: site.settle,
    land: site.land,
    stop() {
      for (const mesh of [ground, sky, buildings]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      map.dispose();
      renderer.dispose();
    },
  };
}
