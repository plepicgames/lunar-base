// The moon scene itself: the ground, the stars and Earth, drawn with three.js.
// This file and the library load only when the scene is shown (Scene.tsx). It
// says nothing about the game: it is the place where the table stands.

import {
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  Float32BufferAttribute,
  Group,
  MathUtils,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  PointsMaterial,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
} from "three";
import type { Look } from "./looks.ts";

export interface Moon {
  /** Fits the picture to the canvas as it is laid out now. */
  readonly resize: () => void;
  /** Draws one frame as the scene is `seconds` after its start. */
  readonly draw: (seconds: number) => void;
  /** Frees what the scene holds on the graphics card. */
  readonly stop: () => void;
}

/** A sharper picture costs a phone its battery and shows no more of a soft scene. */
const MOST_PIXELS = 1.5;
const FIELD_OF_VIEW = 44;
const GROUND = 240;
const GROUND_STEPS = 180;
const WIDE = 3;
const FAR = 2400;

/** The same scene every time: a generator with a fixed seed. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth noise between 0 and 1 over the plane, the same at the same place. */
function noise(x: number, z: number): number {
  const hash = (a: number, b: number) => {
    const value = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return value - Math.floor(value);
  };
  const [x0, z0] = [Math.floor(x), Math.floor(z)];
  const [fx, fz] = [x - x0, z - z0];
  const [sx, sz] = [fx * fx * (3 - 2 * fx), fz * fz * (3 - 2 * fz)];
  const near = MathUtils.lerp(hash(x0, z0), hash(x0 + 1, z0), sx);
  const far = MathUtils.lerp(hash(x0, z0 + 1), hash(x0 + 1, z0 + 1), sx);
  return MathUtils.lerp(near, far, sz);
}

function rolling(x: number, z: number): number {
  let [sum, size, scale] = [0, 1, 1];
  for (let octave = 0; octave < 4; octave += 1) {
    sum += noise(x * scale, z * scale) * size;
    size *= 0.5;
    scale *= 2.1;
  }
  return sum / 1.875;
}

interface Crater {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

/** A bowl with a raised rim. */
function dent({ x, z, radius }: Crater, atX: number, atZ: number): number {
  const from = Math.hypot(atX - x, atZ - z) / radius;
  if (from > 1.6) return 0;
  const bowl = from < 1 ? (from * from - 1) * 0.22 : 0;
  const rim = 0.09 * Math.exp(-(((from - 1) / 0.2) ** 2));
  return (bowl + rim) * radius;
}

function ground(look: Look): Mesh {
  const size = GROUND * look.reach;
  // Three times as wide as deep: the ground has no end at the sides of a wide window.
  const shape = new PlaneGeometry(size * WIDE, size, GROUND_STEPS * 2, GROUND_STEPS);
  shape.rotateX(-Math.PI / 2);
  const random = seeded(7);
  const craters: Crater[] = Array.from({ length: 110 }, () => ({
    x: (random() - 0.5) * size * WIDE,
    z: (random() - 0.5) * size,
    radius: (2 + random() ** 2 * 9) * look.reach,
  }));
  const places = shape.getAttribute("position") as BufferAttribute;
  const colours = new Float32Array(places.count * 3);
  const lit = new Color(look.ground);
  for (let at = 0; at < places.count; at += 1) {
    const [x, z] = [places.getX(at), places.getZ(at)];
    const wide = rolling((x * 0.018) / look.reach + 3, (z * 0.018) / look.reach + 9);
    let height =
      (wide - 0.5) * 7 * Math.sqrt(look.reach) + (rolling(x * 0.16, z * 0.16) - 0.5) * 0.7;
    for (const crater of craters) height += dent(crater, x, z);
    // The Moon is a ball: far ground sinks under the horizon.
    const away = Math.hypot(x, z + size / 2);
    places.setY(at, height - (away * away) / (2 * look.radius));
    // The dark plains: lower ground is darker.
    const tone = 0.72 + 0.28 * MathUtils.smoothstep(wide, 0.3, 0.62);
    colours.set([lit.r * tone, lit.g * tone, lit.b * tone], at * 3);
  }
  shape.setAttribute("color", new BufferAttribute(colours, 3));
  shape.computeVertexNormals();
  const mesh = new Mesh(shape, new MeshLambertMaterial({ vertexColors: true }));
  // The camera stands at its near edge and looks along -z.
  mesh.position.z = -size / 2;
  return mesh;
}

function stars(): Points {
  const random = seeded(23);
  const places: number[] = [];
  const colours: number[] = [];
  for (let star = 0; star < 1700; star += 1) {
    // Evenly over the half of the sky that the camera faces.
    const around = (random() - 0.5) * Math.PI * 1.5;
    const up = Math.asin(random() * 0.98 - 0.12);
    const far = FAR * 0.8;
    places.push(
      Math.sin(around) * Math.cos(up) * far,
      Math.sin(up) * far,
      -Math.cos(around) * Math.cos(up) * far,
    );
    // Most are faint; a few are bright, and some of those blue or warm.
    const bright = 0.25 + random() ** 4 * 0.75;
    const tint = random();
    colours.push(bright * (tint > 0.85 ? 1 : 0.86), bright * 0.9, bright * (tint < 0.2 ? 1 : 0.88));
  }
  const shape = new BufferGeometry();
  shape.setAttribute("position", new Float32BufferAttribute(places, 3));
  shape.setAttribute("color", new Float32BufferAttribute(colours, 3));
  const dots = new PointsMaterial({
    size: 1.7,
    sizeAttenuation: false,
    vertexColors: true,
    depthWrite: false,
  });
  return new Points(shape, dots);
}

const EARTH_VERTEX = /* glsl */ `
  varying vec3 vPlace;
  varying vec3 vNormalWorld;
  varying vec3 vToCamera;
  void main() {
    vPlace = position;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vNormalWorld = normalize(mat3(modelMatrix) * normal);
    vToCamera = normalize(cameraPosition - world.xyz);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const EARTH_FRAGMENT = /* glsl */ `
  uniform vec3 sun;
  uniform float clouds;
  varying vec3 vPlace;
  varying vec3 vNormalWorld;
  varying vec3 vToCamera;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float noise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x),
          mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x),
          mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
      f.z);
  }
  float layered(vec3 p) {
    float sum = 0.0;
    float size = 0.5;
    for (int octave = 0; octave < 5; octave++) {
      sum += noise(p) * size;
      p *= 2.03;
      size *= 0.5;
    }
    return sum;
  }

  void main() {
    vec3 at = normalize(vPlace);
    float land = smoothstep(0.5, 0.55, layered(at * 2.3 + 11.0));
    float height = layered(at * 6.0 + 4.0);
    vec3 sea = mix(vec3(0.02, 0.09, 0.30), vec3(0.05, 0.25, 0.52), height);
    vec3 soil = mix(vec3(0.10, 0.30, 0.12), vec3(0.45, 0.38, 0.22), smoothstep(0.35, 0.7, height));
    vec3 face = mix(sea, soil, land);
    face = mix(face, vec3(0.92), smoothstep(0.78, 0.9, abs(at.y) + height * 0.12));
    float cloud = smoothstep(0.5, 0.72, layered(at * 3.4 + vec3(clouds, 0.0, clouds * 0.6)));
    face = mix(face, vec3(1.0), cloud * 0.85);

    vec3 normal = normalize(vNormalWorld);
    float day = smoothstep(-0.12, 0.35, dot(normal, sun));
    float edge = pow(1.0 - max(dot(normal, vToCamera), 0.0), 2.6);
    vec3 air = vec3(0.30, 0.56, 1.0);
    vec3 colour = face * (0.012 + day) + air * edge * (0.08 + day * 0.9);
    gl_FragColor = vec4(colour, 1.0);
    #include <colorspace_fragment>
  }
`;

/** The direction to a point of the sky, from degrees right of the middle and over the horizon. */
function towards(right: number, up: number): Vector3 {
  const [around, over] = [MathUtils.degToRad(right), MathUtils.degToRad(up)];
  return new Vector3(
    Math.sin(around) * Math.cos(over),
    Math.sin(over),
    -Math.cos(around) * Math.cos(over),
  );
}

/** Starts the scene on `canvas`. Throws where the browser gives no WebGL. */
export function startMoon(canvas: HTMLCanvasElement, look: Look): Moon {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, MOST_PIXELS));
  renderer.setClearColor(0x050816);

  const scene = new Scene();
  const camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 0.5, FAR);
  // Looking up moves the horizon down the window.
  const half = Math.tan(MathUtils.degToRad(FIELD_OF_VIEW / 2));
  const pitch = Math.atan((0.5 - look.horizon) * 2 * half);
  // From high up the horizon lies under eye level: look down by that much first.
  const dip = Math.acos(look.radius / (look.radius + look.height));
  camera.position.set(0, look.height, 0);
  camera.rotation.x = pitch - dip;

  const sunWay = towards(look.sun.right, look.sun.up);
  const sunLight = new DirectionalLight(look.sun.colour, 2.6);
  sunLight.position.copy(sunWay);
  scene.add(sunLight, new AmbientLight(look.shade, 2.2), ground(look));

  const sky = new Group();
  sky.add(stars());
  scene.add(sky);

  const far = FAR * 0.6;
  const earthLook = new ShaderMaterial({
    uniforms: { sun: { value: sunWay }, clouds: { value: 0 } },
    vertexShader: EARTH_VERTEX,
    fragmentShader: EARTH_FRAGMENT,
  });
  const earth = new Mesh(
    new SphereGeometry(far * Math.tan(MathUtils.degToRad(look.earth.size)), 48, 32),
    earthLook,
  );
  earth.position
    .copy(towards(look.earth.right, look.earth.up + MathUtils.radToDeg(-dip)))
    .multiplyScalar(far)
    .add(camera.position);
  earth.rotation.z = MathUtils.degToRad(23);
  scene.add(earth);

  const resize = () => {
    const { clientWidth, clientHeight } = canvas;
    if (clientWidth === 0 || clientHeight === 0) return;
    renderer.setSize(clientWidth, clientHeight, false);
    camera.aspect = clientWidth / clientHeight;
    camera.updateProjectionMatrix();
  };
  resize();

  return {
    resize,
    draw: (seconds) => {
      // Everything is slow: the scene is a place, not a show.
      earth.rotation.y = seconds * 0.012;
      earthLook.uniforms["clouds"] = { value: seconds * 0.004 };
      sky.rotation.y = seconds * 0.0015;
      camera.position.x = Math.sin(seconds * 0.05) * 1.2 * look.reach;
      renderer.render(scene, camera);
    },
    stop: () => {
      scene.traverse((part) => {
        if (part instanceof Mesh || part instanceof Points) {
          (part.geometry as BufferGeometry).dispose();
          (part.material as MeshLambertMaterial).dispose();
        }
      });
      renderer.dispose();
    },
  };
}
