import { AdditiveBlending, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NormalBlending, PlaneGeometry, ShaderMaterial, type Scene } from 'three';

const NONE = new Color(0, 0, 0);

/** Soft shapes that face the camera, all in one draw call: round spots, streaks (stretched along a direction) and ragged puffs. */
export class Sprites {
  private readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly at: InstancedBufferAttribute;
  private readonly along: InstancedBufferAttribute;
  private readonly tint: InstancedBufferAttribute;
  private readonly max: number;
  private n = 0;

  constructor(scene: Scene, max: number, light: boolean) {
    this.max = max;
    const g = new InstancedBufferGeometry();
    const plane = new PlaneGeometry(2, 2);
    g.setIndex(plane.index);
    g.setAttribute('position', plane.getAttribute('position'));
    const make = (name: string) => { const a = new InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(DynamicDrawUsage); g.setAttribute(name, a); return a; };
    this.at = make('at'); this.along = make('along'); this.tint = make('tint');
    g.instanceCount = 0;
    const m = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: light ? AdditiveBlending : NormalBlending,
      uniforms: { uHalo: { value: 1 } },
      vertexShader: /* glsl */`
        attribute vec4 at, along, tint;
        varying vec4 vTint; varying vec2 vP; varying float vLong, vKind, vHeight;
        void main() {
          vec4 c = viewMatrix * vec4(at.xyz, 1.0);
          vec2 a = (mat3(viewMatrix) * along.xyz).xy;
          float len = length(a);
          vec2 dir = len > 1e-4 ? a / len : vec2(1.0, 0.0);
          vP = position.xy * vec2(1.0 + len / at.w, 1.0);
          vLong = len / at.w; vKind = along.w; vTint = tint;
          c.xy += (dir * vP.x + vec2(-dir.y, dir.x) * vP.y) * at.w;
          vHeight = (transpose(mat3(viewMatrix)) * (c.xyz - viewMatrix[3].xyz)).y;
          gl_Position = projectionMatrix * c;
        }`,
      fragmentShader: /* glsl */`
        varying vec4 vTint; varying vec2 vP; varying float vLong, vKind, vHeight;
        uniform float uHalo;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 4375.5); }
        float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y); }
        void main() {
          float d = length(vec2(max(abs(vP.x) - vLong, 0.0), vP.y));
          if (d > 1.0) discard;
          vec3 color = vTint.rgb; float a;
          if (vKind > 0.0) { // puff: ragged edge, and no straight cut where it meets the ground
            float n = noise(vP * 2.0 + vKind) * 0.55 + noise(vP * 5.0 - vKind) * 0.3 + noise(vP * 11.0 + vKind) * 0.15;
            a = smoothstep(0.95, 0.15, d + (n - 0.45) * 0.9 * (0.4 + d)) * smoothstep(0.0, 0.5, vHeight);
            color *= (0.25 + 1.4 * n) * (0.7 + 0.6 * fract(vKind));
          } else { // light: solid core as wide as -vKind, then a halo
            float core = smoothstep(-vKind, -vKind * 0.55, d);
            a = max(core, (1.0 - d) * (1.0 - d) * 0.6 * uHalo);
            color = mix(color, vec3(max(color.r, max(color.g, color.b))), core * 0.1);
          }
          gl_FragColor = vec4(color, min(a * vTint.a, 1.0));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = light ? 2 : 1;
    scene.add(this.mesh);
  }

  /** 0 = only the solid core. */
  set halo(v: number) { this.mesh.material.uniforms['uHalo']!.value = v; }

  begin(): void { this.n = 0; }

  /** `kind` < 0: light with a core that wide (0..1 of `radius`); > 0: puff, the number picks its shape. `ax..az`: half its length. */
  put(x: number, y: number, z: number, radius: number, color: Color, alpha: number, kind: number, ax = 0, ay = 0, az = 0): void {
    if (this.n >= this.max || radius <= 0 || alpha <= 0) return;
    this.at.setXYZW(this.n, x, y, z, radius);
    this.along.setXYZW(this.n, ax, ay, az, kind);
    this.tint.setXYZW(this.n, color.r, color.g, color.b, alpha);
    this.n++;
  }

  end(): void {
    // Never empty: drawing an invisible one keeps the shader ready, or the first shot would pause the game.
    if (this.n === 0) this.put(0, -50, 0, 0.001, NONE, 0.001, -1);
    this.mesh.geometry.instanceCount = this.n;
    for (const a of [this.at, this.along, this.tint]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 4); a.needsUpdate = this.n > 0; }
  }
}
