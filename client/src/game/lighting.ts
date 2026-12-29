import {
  BackSide, CircleGeometry, Color, DirectionalLight, Fog, HemisphereLight, MathUtils, Mesh, MeshBasicMaterial, PMREMGenerator, REVISION, Scene, ShaderMaterial, SphereGeometry, Vector3, type WebGLRenderer, type WebGLRenderTarget,
} from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { bakedSky } from './bakedSky';
import { installDepthFog } from './fog';
import type { Graphics } from './graphics';

/** The light of one world. The sky, the light and the shadows all use the same sun. */
export interface LightRig {
  /** `height` and `side` in degrees: 0 height = horizon; side 0 = behind the scenery, positive = from the left. */
  sun: { height: number; side: number; color: number; strength?: number };
  /** Colour of the distance. */
  haze: number;
  /** How quickly the distance fades: 1 = like the jungle, 0 = clear. */
  haziness?: number;
  /** Added to the haze towards the sun. */
  warmth?: readonly [number, number, number];
  sky: PhysicalSky | PaintedSky;
  /** Light from above and from below, for everything the sun does not reach. */
  fill: { above: number; below: number; strength?: number };
  /** Colour of the ground, as seen in reflections. */
  bounce: number;
  /** Its reflections come ready-made in sky.bin (`npm run bake:sky`). Only the jungle, the first world anyone sees. */
  baked?: boolean;
}
export interface PhysicalSky { type: 'physical'; rayleigh: number; clouds: number; brightness?: number }
export interface PaintedSky { type: 'painted'; top: number; middle: number; bottom: number; /** Colour and size of the sun or moon. */ disc?: { color: number; size: number }; stars?: number; /** Coloured clouds. */ nebula?: number }

const directionOf = ({ height, side }: LightRig['sun']) => new Vector3().setFromSphericalCoords(1, MathUtils.degToRad(90 - height), MathUtils.degToRad(180 + side));
/** Half size of the area with sun shadows. */
const SHADOW = { x: 26, y: 22 };

/** What an intensity of 1 means. */
const LEVEL = { sun: 4.2, sky: 0.3, reflections: 0.24, fill: 1.3, fillAlone: 2.2 };

export interface Lighting { readonly direction: Vector3; /** What the reflections were made from; `npm run bake:sky` saves it with them. */ key: string; apply(g: Graphics): void; follow(x: number): void; dispose(): void }

type SkyMesh = Mesh<Sky['geometry'], Sky['material']> | Mesh<SphereGeometry, ShaderMaterial>;

function physicalSky(o: PhysicalSky, sun: Vector3, reflection: boolean): Sky {
  const sky = new Sky();
  const { uniforms } = sky.material;
  uniforms.sunPosition!.value.copy(sun);
  uniforms.rayleigh!.value = o.rayleigh;
  uniforms.mieCoefficient!.value = 0.006;
  uniforms.mieDirectionalG!.value = 0.8;
  uniforms.cloudCoverage!.value = o.clouds;
  if (reflection) uniforms.showSunDisc!.value = 0;
  // The built-in sky has no brightness control of its own.
  uniforms.brightness = { value: 1 };
  sky.material.fragmentShader = `uniform float brightness;\n${sky.material.fragmentShader.replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb *= brightness;\n#include <tonemapping_fragment>')}`;
  return sky;
}

/** For places without a sky like ours: under water, in space, on other planets. */
function paintedSky(o: PaintedSky, sun: Vector3, reflection: boolean): Mesh<SphereGeometry, ShaderMaterial> {
  const m = new ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false,
    uniforms: {
      brightness: { value: 1 }, uSun: { value: sun }, uTop: { value: new Color(o.top) }, uMiddle: { value: new Color(o.middle) }, uBottom: { value: new Color(o.bottom) },
      uDisc: { value: new Color(o.disc?.color ?? 0) }, uSize: { value: reflection ? 0 : Math.cos(MathUtils.degToRad(o.disc?.size ?? 0)) }, uStars: { value: reflection ? 0 : o.stars ?? 0 }, uNebula: { value: new Color(o.nebula ?? 0) },
    },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w; }',
    fragmentShader: /* glsl */`
      uniform float brightness, uSize, uStars; uniform vec3 uSun, uTop, uMiddle, uBottom, uDisc, uNebula; varying vec3 vDir;
      float hash(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float noise(vec3 x) { vec3 i = floor(x), f = fract(x); f *= f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y), mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + 1.0), f.x), f.y), f.z); }
      void main() {
        vec3 d = normalize(vDir);
        vec3 c = d.y > 0.0 ? mix(uMiddle, uTop, pow(d.y, 0.6)) : mix(uMiddle, uBottom, pow(-d.y, 0.5));
        float n = noise(d * 3.0) * 0.6 + noise(d * 7.0) * 0.3 + noise(d * 15.0) * 0.1;
        c += uNebula * smoothstep(0.45, 0.85, n);
        vec3 cell = floor(d * 160.0); float s = hash(cell);
        vec3 q = fract(d * 160.0) - 0.5;
        c += uStars * step(0.988, s) * smoothstep(0.45, 0.0, length(q)) * (0.4 + 1.6 * fract(s * 517.0));
        float k = dot(d, normalize(uSun));
        if (uSize > 0.0) c = mix(c + uDisc * 0.35 * pow(max(0.0, k), 24.0), uDisc * (0.8 + 0.3 * noise(d * 20.0)), smoothstep(uSize - 0.002, uSize + 0.002, k));
        gl_FragColor = vec4(c * brightness, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return new Mesh(new SphereGeometry(0.5, 32, 20), m);
}
const makeSky = (o: LightRig['sky'], sun: Vector3, reflection = false): SkyMesh => (o.type === 'physical' ? physicalSky(o, sun, reflection) : paintedSky(o, sun, reflection));

/** Everything the reflections depend on. */
function skyKey(rig: LightRig, direction: Vector3): string {
  const sky = makeSky(rig.sky, direction);
  const settings: Record<string, unknown> = { three: REVISION, bounce: rig.bounce };
  for (const [name, { value }] of Object.entries(sky.material.uniforms as Record<string, { value: unknown }>)) {
    if (name === 'time' || name === 'brightness' || name === 'showSunDisc') continue; // do not change the reflections
    if (typeof value === 'number') settings[name] = value;
    else if (value instanceof Vector3) settings[name] = value.toArray().map((n) => +n.toFixed(5));
  }
  const key = JSON.stringify(settings);
  sky.geometry.dispose();
  sky.material.dispose();
  return key;
}

/** The sky is photographed once into the environment map, without the sun disc: the directional light already is the sun. */
function makeEnvironment(renderer: WebGLRenderer, rig: LightRig, direction: Vector3): WebGLRenderTarget {
  const studio = new Scene();
  const studioSky = makeSky(rig.sky, direction, true);
  studioSky.scale.setScalar(50);
  // Same amount of light as a physical sky gives.
  if (rig.sky.type === 'painted') studioSky.material.uniforms.brightness!.value = 3;
  const bounce = new Mesh(new CircleGeometry(60, 24), new MeshBasicMaterial({ color: rig.bounce }));
  bounce.rotation.x = -Math.PI / 2;
  bounce.position.y = -2;
  studio.add(studioSky, bounce);
  const pmrem = new PMREMGenerator(renderer);
  const environment = pmrem.fromScene(studio, 0, 0.1, 100);
  pmrem.dispose();
  studioSky.geometry.dispose();
  studioSky.material.dispose();
  bounce.geometry.dispose();
  bounce.material.dispose();
  return environment;
}

export function buildLighting(scene: Scene, renderer: WebGLRenderer, g: Graphics, rig: LightRig, bothSides: boolean): Lighting {
  const direction = directionOf(rig.sun);
  const haziness = rig.haziness ?? 1;
  // The physical sky is far brighter than the rest of the scene; a painted one already has its final colours.
  const skyLevel = rig.sky.type === 'physical' ? LEVEL.sky * (rig.sky.brightness ?? 1) : 1;
  scene.background = new Color(rig.haze);
  installDepthFog(direction, rig.warmth ?? [0.55, 0.38, 0.14], bothSides);
  const fog = new Fog(rig.haze, 8.5, 1);

  const sky = makeSky(rig.sky, direction);
  sky.scale.setScalar(200);
  scene.add(sky);

  const sun = new DirectionalLight(rig.sun.color);
  sun.castShadow = g.shadowMap > 0;
  sun.shadow.mapSize.set(g.shadowMap, g.shadowMap);
  Object.assign(sun.shadow.camera, { left: -SHADOW.x, right: SHADOW.x, top: SHADOW.y, bottom: -SHADOW.y, near: 1, far: 90 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  const fill = new HemisphereLight(rig.fill.above, rig.fill.below);
  scene.add(sun, sun.target, fill);

  const key = skyKey(rig, direction);
  const environment = (rig.baked ? bakedSky(renderer, key) : null) ?? makeEnvironment(renderer, rig, direction);

  // The shadow area moves in whole shadow pixels, or the edges would crawl while the camera follows the players.
  const right = new Vector3(0, 1, 0).cross(direction).normalize();
  const up = direction.clone().cross(right);
  const snap = (v: number, pixel: number) => Math.round(v / pixel) * pixel - v;

  return {
    direction, key,
    apply(g) {
      renderer.toneMappingExposure = g.exposure;
      sun.visible = g.sun.on;
      sun.intensity = LEVEL.sun * (rig.sun.strength ?? 1) * g.sun.intensity;
      sun.castShadow = g.shadowMap > 0 && g.shadows.on;
      sun.shadow.intensity = Math.min(1, g.shadows.intensity);
      sun.shadow.radius = g.shadowSoftness;
      scene.fog = g.fog.on && g.fog.intensity * haziness > 0 ? fog : null;
      fog.far = 24 / Math.max(0.01, g.fog.intensity * haziness);
      sky.visible = g.sky.on;
      sky.material.uniforms.brightness!.value = skyLevel * g.sky.intensity;
      scene.environment = g.reflections.on ? environment.texture : null;
      scene.environmentIntensity = LEVEL.reflections * g.reflections.intensity;
      fill.intensity = (g.reflections.on ? LEVEL.fill : LEVEL.fillAlone) * (rig.fill.strength ?? 1);
    },
    follow(x) {
      const at = sun.target.position.set(x, 0, 0);
      if (g.shadowMap > 0) {
        const dr = snap(at.dot(right), (2 * SHADOW.x) / g.shadowMap);
        const du = snap(at.dot(up), (2 * SHADOW.y) / g.shadowMap);
        at.addScaledVector(right, dr).addScaledVector(up, du);
      }
      sun.position.copy(direction).multiplyScalar(45).add(at);
      sky.position.x = x;
    },
    dispose() { environment.dispose(); sky.geometry.dispose(); sky.material.dispose(); sun.dispose(); },
  };
}
