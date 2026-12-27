import { AdditiveBlending, HalfFloatType, NoBlending, ShaderChunk, ShaderMaterial, Vector2, WebGLRenderTarget, type Texture, type WebGLRenderer } from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/**
 * What glows is marked in the alpha channel: above 1 = glowing. Additive sprites (shots, fire, sparks) push it there by themselves,
 * and this makes strong lamps do the same (the boss's core, drone eyes). A plain brightness limit would also blur sky and sunlit stone.
 */
export function installGlowMask(): void {
  ShaderChunk.opaque_fragment = ShaderChunk.opaque_fragment.replace('diffuseColor.a = 1.0;', /* glsl */`diffuseColor.a = 1.0;
#ifdef STANDARD
  diffuseColor.a += clamp(max(totalEmissiveRadiance.r, max(totalEmissiveRadiance.g, totalEmissiveRadiance.b)) - 0.9, 0.0, 1.0);
#endif`);
}

const LEVELS = 4;
const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const pass = (uniforms: Record<string, unknown>, body: string) => new ShaderMaterial({
  uniforms: Object.fromEntries(Object.entries({ tex: null, texel: new Vector2(), ...uniforms }).map(([k, value]) => [k, { value }])),
  vertexShader: VERTEX, fragmentShader: `uniform sampler2D tex; uniform vec2 texel; varying vec2 vUv;\n${body}`, depthTest: false, depthWrite: false, blending: NoBlending,
});

/** Blurs the marked pixels at a quarter of the size and below, and adds them before tone mapping. */
export class Glow {
  /** Read by the renderer: the result is in the write buffer. */
  readonly needsSwap = true;
  strength = 1;
  private readonly quad = new FullScreenQuad();
  private readonly levels = Array.from({ length: LEVELS }, () => new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false }));
  // Four bilinear reads cover the whole 4x4 block, so a thin bullet does not flicker as it crosses pixels.
  private readonly pick = pass({}, /* glsl */`
    vec3 lit(vec2 o) { vec4 c = texture2D(tex, vUv + o * texel); return min(c.rgb, vec3(4.0)) * clamp(c.a - 1.0, 0.0, 1.0); }
    void main() { gl_FragColor = vec4((lit(vec2(-1.0, -1.0)) + lit(vec2(1.0, -1.0)) + lit(vec2(-1.0, 1.0)) + lit(vec2(1.0, 1.0))) * 0.25, 1.0); }`);
  private readonly down = pass({}, /* glsl */`
    void main() {
      vec3 c = texture2D(tex, vUv).rgb * 4.0;
      for (int i = 0; i < 4; i++) c += texture2D(tex, vUv + vec2(i < 2 ? -1.0 : 1.0, i % 2 == 0 ? -1.0 : 1.0) * texel).rgb;
      gl_FragColor = vec4(c / 8.0, 1.0);
    }`);
  private readonly up = pass({}, /* glsl */`
    void main() {
      vec3 c = vec3(0.0);
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) c += texture2D(tex, vUv + vec2(x, y) * texel).rgb * float((2 - abs(x)) * (2 - abs(y)));
      gl_FragColor = vec4(c / 16.0, 1.0);
    }`);
  private readonly mix = pass({ glow: null, strength: 1 }, /* glsl */`
    uniform sampler2D glow; uniform float strength;
    void main() { gl_FragColor = vec4(texture2D(tex, vUv).rgb + texture2D(glow, vUv).rgb * strength, 1.0); }`);

  get materials(): ShaderMaterial[] { return [this.pick, this.down, this.up, this.mix]; }

  constructor() { this.up.blending = AdditiveBlending; }

  setSize(width: number, height: number): void { this.levels.forEach((t, i) => t.setSize(Math.max(1, width >> (i + 2)), Math.max(1, height >> (i + 2)))); }

  render(renderer: WebGLRenderer, write: WebGLRenderTarget, read: WebGLRenderTarget): void {
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    const draw = (m: ShaderMaterial, from: { texture: Texture; width: number; height: number }, to: WebGLRenderTarget) => {
      m.uniforms['tex']!.value = from.texture;
      (m.uniforms['texel']!.value as Vector2).set(1 / from.width, 1 / from.height);
      this.quad.material = m;
      renderer.setRenderTarget(to);
      this.quad.render(renderer);
    };
    const l = this.levels;
    draw(this.pick, read, l[0]!);
    for (let i = 1; i < LEVELS; i++) draw(this.down, l[i - 1]!, l[i]!);
    for (let i = LEVELS - 1; i > 0; i--) draw(this.up, l[i]!, l[i - 1]!);
    this.mix.uniforms['glow']!.value = l[0]!.texture;
    this.mix.uniforms['strength']!.value = this.strength;
    draw(this.mix, read, write);
    renderer.autoClear = autoClear;
  }

  dispose(): void { for (const t of this.levels) t.dispose(); for (const m of this.materials) m.dispose(); this.quad.dispose(); }
}
