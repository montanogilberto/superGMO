import {
  CircleGeometry, Color, DirectionalLight, Fog, HemisphereLight, MathUtils, Mesh, MeshBasicMaterial, PMREMGenerator, REVISION, Scene, Vector3, type WebGLRenderer, type WebGLRenderTarget,
} from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { bakedSky } from './bakedSky';
import { installDepthFog } from './fog';
import type { Graphics } from './graphics';

/** Late afternoon: sun low behind the trees, to the left. The sky, the light and the shadows all use this one direction. */
const SUN_DIRECTION = new Vector3().setFromSphericalCoords(1, MathUtils.degToRad(90 - 38), MathUtils.degToRad(180 + 52));
const SUN_COLOR = 0xffc890;
const HAZE = 0x86ab9b;
/** Half size of the area with sun shadows. */
const SHADOW = { x: 26, y: 22 };

/** What an intensity of 1 means. The physical sky is far brighter than the rest of the scene, so it is scaled down. */
const LEVEL = { sun: 4.2, sky: 0.3, reflections: 0.24, fill: 1.3, fillAlone: 2.2 };

export interface Lighting { /** What the reflections were made from; `npm run bake:sky` saves it with them. */ key: string; apply(g: Graphics): void; follow(x: number): void; dispose(): void }

function makeSky(): Sky {
  const sky = new Sky();
  const { uniforms } = sky.material;
  uniforms.sunPosition!.value.copy(SUN_DIRECTION);
  uniforms.rayleigh!.value = 1.6;
  uniforms.mieCoefficient!.value = 0.006;
  uniforms.mieDirectionalG!.value = 0.8;
  uniforms.cloudCoverage!.value = 0.35;
  // The built-in sky has no brightness control of its own.
  uniforms.brightness = { value: 1 };
  sky.material.fragmentShader = `uniform float brightness;\n${sky.material.fragmentShader.replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb *= brightness;\n#include <tonemapping_fragment>')}`;
  return sky;
}

const BOUNCE = 0x4d5a2c;

/** Everything the reflections depend on. */
function skyKey(): string {
  const sky = makeSky();
  const settings: Record<string, unknown> = { three: REVISION, bounce: BOUNCE };
  for (const [name, { value }] of Object.entries(sky.material.uniforms)) {
    if (name === 'time' || name === 'brightness' || name === 'showSunDisc') continue; // do not change the reflections
    if (typeof value === 'number') settings[name] = value;
    else if (value instanceof Vector3) settings[name] = value.toArray().map((n) => +n.toFixed(5));
  }
  const key = JSON.stringify(settings);
  sky.dispose();
  return key;
}

/** The sky is photographed once into the environment map, without the sun disc: the directional light already is the sun. */
function makeEnvironment(renderer: WebGLRenderer): WebGLRenderTarget {
  const studio = new Scene();
  const studioSky = makeSky();
  studioSky.scale.setScalar(50);
  studioSky.material.uniforms.showSunDisc!.value = 0;
  const bounce = new Mesh(new CircleGeometry(60, 24), new MeshBasicMaterial({ color: BOUNCE }));
  bounce.rotation.x = -Math.PI / 2;
  bounce.position.y = -2;
  studio.add(studioSky, bounce);
  const pmrem = new PMREMGenerator(renderer);
  const environment = pmrem.fromScene(studio, 0, 0.1, 100);
  pmrem.dispose();
  studioSky.dispose();
  bounce.geometry.dispose();
  bounce.material.dispose();
  return environment;
}

export function buildLighting(scene: Scene, renderer: WebGLRenderer, g: Graphics, bothSides = false): Lighting {
  scene.background = new Color(HAZE);
  installDepthFog(SUN_DIRECTION, bothSides);
  const fog = new Fog(HAZE, 8.5, 1);

  const sky = makeSky();
  sky.scale.setScalar(200);
  scene.add(sky);

  const sun = new DirectionalLight(SUN_COLOR);
  sun.castShadow = g.shadowMap > 0;
  sun.shadow.mapSize.set(g.shadowMap, g.shadowMap);
  Object.assign(sun.shadow.camera, { left: -SHADOW.x, right: SHADOW.x, top: SHADOW.y, bottom: -SHADOW.y, near: 1, far: 90 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  const fill = new HemisphereLight(0xdcf2e6, 0x8a8058);
  scene.add(sun, sun.target, fill);

  const key = skyKey();
  const environment = bakedSky(renderer, key) ?? makeEnvironment(renderer);

  // The shadow area moves in whole shadow pixels, or the edges would crawl while the camera follows the players.
  const right = new Vector3(0, 1, 0).cross(SUN_DIRECTION).normalize();
  const up = SUN_DIRECTION.clone().cross(right);
  const snap = (v: number, pixel: number) => Math.round(v / pixel) * pixel - v;

  return {
    key,
    apply(g) {
      renderer.toneMappingExposure = g.exposure;
      sun.visible = g.sun.on;
      sun.intensity = LEVEL.sun * g.sun.intensity;
      sun.castShadow = g.shadowMap > 0 && g.shadows.on;
      sun.shadow.intensity = Math.min(1, g.shadows.intensity);
      sun.shadow.radius = g.shadowSoftness;
      scene.fog = g.fog.on && g.fog.intensity > 0 ? fog : null;
      fog.far = 24 / Math.max(0.01, g.fog.intensity);
      sky.visible = g.sky.on;
      sky.material.uniforms.brightness!.value = LEVEL.sky * g.sky.intensity;
      scene.environment = g.reflections.on ? environment.texture : null;
      scene.environmentIntensity = LEVEL.reflections * g.reflections.intensity;
      fill.intensity = g.reflections.on ? LEVEL.fill : LEVEL.fillAlone;
    },
    follow(x) {
      const at = sun.target.position.set(x, 0, 0);
      if (g.shadowMap > 0) {
        const dr = snap(at.dot(right), (2 * SHADOW.x) / g.shadowMap);
        const du = snap(at.dot(up), (2 * SHADOW.y) / g.shadowMap);
        at.addScaledVector(right, dr).addScaledVector(up, du);
      }
      sun.position.copy(SUN_DIRECTION).multiplyScalar(45).add(at);
      sky.position.x = x;
    },
    dispose() { environment.dispose(); sky.dispose(); sun.dispose(); },
  };
}
