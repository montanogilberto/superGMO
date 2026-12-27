import { HalfFloatType, LinearMipmapLinearFilter, LinearSRGBColorSpace, WebGLCubeRenderTarget, type WebGLRenderer } from 'three';
import skyUrl from './sky.bin?url';

/**
 * The reflections of the sky, made once by `npm run bake:sky` and shipped as a file. Making them in the game needs shaders that take
 * a computer several seconds to build on its first visit, for a picture that never changes.
 * File: length of the key (uint32), key padded to 4 bytes, then RGB half floats for sizes 64, 32, 16, 8; six faces each.
 */
export const SKY_SIZE = 256;
/** Sizes 256 and 128 are only for mirror-like surfaces (roughness below 0.22), which the game does not have; they get a blurrier copy. */
export const FIRST_LEVEL = 2;
const LEVELS = 6;

/** Settings the file was made from, and its content. */
let baked: { key: string; data: Uint16Array } | null = null;

export async function loadSky(): Promise<void> {
  if (baked) return;
  try {
    const res = await fetch(skyUrl);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const file = await res.arrayBuffer();
    const n = new DataView(file).getUint32(0, true);
    baked = { key: new TextDecoder().decode(new Uint8Array(file, 4, n)).trimEnd(), data: new Uint16Array(file, 4 + n) };
  } catch (e) { console.warn('[game] sky file not available, making it here', e); }
}

/** Null if the file is missing or was made from other settings: then the caller makes the reflections itself. */
export function bakedSky(renderer: WebGLRenderer, key: string): WebGLCubeRenderTarget | null {
  if (!baked) return null;
  if (baked.key !== key) { console.warn('[game] the sky settings changed: run `npm run bake:sky` to keep the first load fast'); return null; }
  const target = new WebGLCubeRenderTarget(SKY_SIZE, { minFilter: LinearMipmapLinearFilter, generateMipmaps: false, type: HalfFloatType, colorSpace: LinearSRGBColorSpace, depthBuffer: false });
  for (let l = 0; l < LEVELS; l++) target.texture.mipmaps.push({ width: SKY_SIZE >> l, height: SKY_SIZE >> l } as never);
  Object.assign(target.texture, { isPMREMTexture: true });
  renderer.initRenderTarget(target);
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const { __webglTexture: texture } = renderer.properties.get(target.texture) as { __webglTexture: WebGLTexture };
  gl.bindTexture(gl.TEXTURE_CUBE_MAP, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  const { data } = baked;
  let start = 0;
  for (let l = 0; l < LEVELS; l++) {
    const size = SKY_SIZE >> l;
    const from = SKY_SIZE >> Math.max(l, FIRST_LEVEL);
    const step = size / from;
    const face = new Uint16Array(size * size * 4).fill(0x3c00); // alpha 1
    for (let f = 0; f < 6; f++) {
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const a = (y * size + x) * 4;
        const b = start + ((f * from + Math.floor(y / step)) * from + Math.floor(x / step)) * 3;
        face[a] = data[b]!; face[a + 1] = data[b + 1]!; face[a + 2] = data[b + 2]!;
      }
      gl.texSubImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, l, 0, 0, size, size, gl.RGBA, gl.HALF_FLOAT, face);
    }
    if (l >= FIRST_LEVEL) start += 6 * from * from * 3;
  }
  renderer.resetState();
  return target;
}
