import type { Settings } from '../utils/settings';

/** Every visual effect can be switched off and scaled (1 = as designed). */
export interface Effect { on: boolean; intensity: number }

/** `hdr`, `antialias`, `pixelRatio`, `shadowMap` and `textureSize` are read once, when the engine starts. The rest can change while playing. */
export interface Graphics {
  /** Draw in high range and tone-map once at the end. Off: tone-map inside each material (cheaper, no post-processing). */
  hdr: boolean;
  antialias: boolean;
  pixelRatio: number;
  /** Shadow map size; 0 = no sun shadows, only contact shadows. */
  shadowMap: number;
  /** Fewer trees and plants. */
  sparse: boolean;
  exposure: number;
  sun: Effect;
  /** Physical sky. Off: plain background colour. */
  sky: Effect;
  /** Ambient light and reflections taken from the sky. Off: plain hemisphere light. */
  reflections: Effect;
  /** Texture colour on ground, wood, bark and stone. Off: flat colours. */
  grain: Effect;
  /** Fine relief that catches the light. */
  normals: Effect;
  /** Damp earth shines, dry earth does not. */
  roughness: Effect;
  /** Haze behind the path. */
  fog: Effect;
  /** Sun shadows; intensity = how dark (up to 1). */
  shadows: Effect;
  /** Width of the soft edge, in shadow map pixels. */
  shadowSoftness: number;
  /** Darkening where things touch the ground. */
  contact: Effect;
  /** Leafy treetops, bushes and ferns; intensity = how dense (up to 1). Off: bare shapes. */
  foliage: Effect;
  /** Grass, pebbles, twigs and fallen leaves; intensity = how many (up to 1). */
  props: Effect;
  /** Halo around shots, fire and lamps. The wide part needs `hdr`; without it only the soft edge is drawn. */
  glow: Effect;
  /** Fire and smoke; intensity = how much. Off: a flash and sparks. */
  explosions: Effect;
  /** Explosions light up what is around them. */
  flashLights: Effect;
  /** How many explosions can do so at once. Read once. */
  lamps: number;
  /** Brightness of an enemy when hit. */
  hitFlash: Effect;
  /** Side of the generated textures, in pixels. Read once. */
  textureSize: number;
}

const effect = (on = true, intensity = 1): Effect => ({ on, intensity });
const base = () => ({ exposure: 1, sun: effect(), sky: effect(), reflections: effect(), grain: effect(), normals: effect(), roughness: effect(), fog: effect(), shadows: effect(), shadowSoftness: 4, contact: effect(), foliage: effect(), props: effect(), glow: effect(), explosions: effect(), flashLights: effect(), lamps: 2, hitFlash: effect() });

const PRESETS: Record<Settings['quality'], () => Graphics> = {
  low: () => ({ ...base(), hdr: false, antialias: false, pixelRatio: 1.25, shadowMap: 0, sparse: true, textureSize: 256, normals: effect(false), roughness: effect(false), foliage: effect(true, 0.55), props: effect(true, 0.3), explosions: effect(true, 0.6), lamps: 0 }),
  medium: () => ({ ...base(), hdr: true, antialias: true, pixelRatio: 1.5, shadowMap: 1024, shadowSoftness: 2, foliage: effect(true, 0.8), props: effect(true, 0.65), lamps: 1, sparse: false, textureSize: 512 }),
  high: () => ({ ...base(), hdr: true, antialias: true, pixelRatio: 2, shadowMap: 2048, sparse: false, textureSize: 512 }),
};

export const textureSizeFor = (quality: Settings['quality']) => PRESETS[quality]().textureSize;

/** HDR needs float render targets. Nearly every WebGL 2 device has them; the rest get the cheaper path. */
function canRenderFloat(): boolean {
  const gl = document.createElement('canvas').getContext('webgl2');
  const ok = !!gl?.getExtension('EXT_color_buffer_float');
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return ok;
}

/** Set by the debug panel, because HDR cannot change while the engine runs. */
export const HDR_OFF_KEY = 'sgmo.debug.hdrOff';
export const debugPanelWanted = () => new URLSearchParams(location.search).has('debug');

export function graphicsFor(quality: Settings['quality']): Graphics {
  const g = PRESETS[quality]();
  if (g.hdr && (!canRenderFloat() || (debugPanelWanted() && localStorage.getItem(HDR_OFF_KEY)))) g.hdr = false;
  return g;
}
