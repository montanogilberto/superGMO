import { AdditiveBlending, BoxGeometry, Color, CylinderGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, NormalBlending, PlaneGeometry, ShaderMaterial, Vector2, type Scene } from 'three';
import { pulseAt, type Hazard, type Level } from '@sgmo/shared';

/** How a world draws one of its hazards. The behaviour is in the shared rules; this is only the look. */
export interface HazardLook {
  /**
   * Ground: `liquid`, `flow` (arrows that move the way it pushes) or `plate` (where a pulse comes from).
   * What a pulse shoots up: `plume`, `press` or `beam`.
   */
  ground: 'liquid' | 'flow' | 'plate';
  rise?: 'plume' | 'press' | 'beam';
  dark: number; bright: number;
  opacity?: number;
  /** Size of the pattern: 1 = for a puddle, less = wider waves. */
  scale?: number;
  /** Shines by itself. */
  glow?: number;
}
export type HazardLooks = Record<string, HazardLook>;
const FALLBACK: HazardLook = { ground: 'plate', rise: 'plume', dark: 0x552200, bright: 0xff6a2a, glow: 1 };

const GROUND = { liquid: 0, flow: 1, plate: 2 } as const;
const NOISE = /* glsl */`
  float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 4375.5); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y); }`;

/** Animated ground cover with a ragged edge that stays inside the area that has the effect. */
export function groundCover(w: number, d: number, look: HazardLook, flow = new Vector2()): Mesh<PlaneGeometry, ShaderMaterial> {
  const geo = new PlaneGeometry(w, d);
  geo.rotateX(-Math.PI / 2);
  const m = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: NormalBlending,
    uniforms: { uTime: { value: 0 }, uHeat: { value: 0 }, uHalf: { value: new Vector2(w / 2, d / 2) }, uFlow: { value: flow }, uDark: { value: new Color(look.dark) }, uBright: { value: new Color(look.bright) }, uOpacity: { value: look.opacity ?? 1 }, uGlow: { value: look.glow ?? 0 } },
    vertexShader: 'varying vec2 vP; varying vec2 vW; void main() { vP = position.xz; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */`
      uniform float uTime, uHeat, uOpacity, uGlow; uniform vec2 uHalf, uFlow; uniform vec3 uDark, uBright;
      varying vec2 vP, vW;
      ${NOISE}
      void main() {
        const int kind = ${GROUND[look.ground]};
        float ragged = kind == 0 ? (noise(vW * 1.6) - 0.3) * 0.9 : 0.0;
        vec2 q = uHalf - abs(vP);
        float r = kind == 0 ? 0.9 : 0.15;
        float edge = min(q.x, q.y) > r ? min(q.x, q.y) : r - length(max(vec2(0.0), r - q));
        float a = smoothstep(0.0, 0.18, edge - ragged * 0.45);
        vec3 c;
        if (kind == 0) {
          vec2 p = vW * ${(0.9 * (look.scale ?? 1)).toFixed(3)} + uTime * vec2(0.13, 0.07);
          float n = noise(p + noise(p * 1.7 - uTime * 0.12) * 1.6) * 0.65 + noise(p * 3.1 - uTime * 0.2) * 0.35;
          float vein = smoothstep(0.12, 0.0, abs(n - 0.5));
          c = mix(uDark, uBright, clamp(n * n * 0.9 + vein * 0.55, 0.0, 1.0));
          c = mix(c, uBright, (1.0 - smoothstep(0.0, 0.5, edge)) * 0.35);
        } else if (kind == 1) {
          vec2 dir = normalize(uFlow + 1e-5);
          vec2 p = vec2(dot(vW, dir), dot(vW, vec2(-dir.y, dir.x)));
          float lane = abs(fract(p.y * 0.55) - 0.5) * 2.0;
          float v = fract((p.x - uTime * length(uFlow) + lane * 0.8) * 0.5);
          float arrow = smoothstep(0.08, 0.16, v) * smoothstep(0.42, 0.34, v) * smoothstep(0.95, 0.7, lane);
          c = mix(uDark, uBright, arrow);
          a *= uOpacity < 1.0 ? arrow * 0.9 + 0.12 : 1.0;
        } else {
          float rim = 1.0 - smoothstep(0.0, 0.16, edge);
          float stripes = step(0.5, fract((vP.x + vP.y) * 1.2));
          c = mix(uDark, uBright, rim * (0.45 + 0.55 * stripes) + uHeat * (0.35 + 0.65 * noise(vP * 3.0 + uTime * 3.0)));
          a *= 0.85;
        }
        gl_FragColor = vec4(c * (1.0 + uGlow), a * uOpacity * (1.0 + uGlow * 0.35));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(geo, m);
  mesh.renderOrder = -2; // under contact spots and player rings
  return mesh;
}

function plume(w: number, d: number, look: HazardLook): Mesh<CylinderGeometry, ShaderMaterial> {
  const geo = new CylinderGeometry(0.5, 0.38, 1, 20, 1, true);
  geo.translate(0, 0.5, 0);
  const m = new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, blending: (look.glow ?? 0) > 0 ? AdditiveBlending : NormalBlending,
    uniforms: { uTime: { value: 0 }, uPower: { value: 0 }, uDark: { value: new Color(look.dark) }, uBright: { value: new Color(look.bright) } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`
      uniform float uTime, uPower; uniform vec3 uDark, uBright; varying vec2 vUv;
      ${NOISE}
      void main() {
        float n = noise(vec2(vUv.x * 9.0, vUv.y * 3.0 - uTime * 7.0)) * 0.6 + noise(vec2(vUv.x * 20.0, vUv.y * 7.0 - uTime * 11.0)) * 0.4;
        float a = smoothstep(0.25, 0.7, n + (0.55 - vUv.y) * 0.7) * uPower;
        gl_FragColor = vec4(mix(uDark, uBright, n + 0.25 - vUv.y * 0.3) * 1.4, a * 0.85);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(geo, m);
  mesh.scale.set(w, 5, d);
  mesh.renderOrder = 1;
  return mesh;
}

/** Draws every hazard of a level, in step with the server's clock. */
export class HazardView {
  private readonly update_: ((tick: number, time: number) => void)[] = [];

  /** `onFire` is called once each time a pulse goes off. */
  constructor(scene: Scene, level: Level, looks: HazardLooks, onFire: (h: Extract<Hazard, { type: 'pulse' }>) => void) {
    for (const h of level.hazards) {
      const look = looks[h.look] ?? FALLBACK;
      const cover = groundCover(h.w, h.d, look, h.type === 'push' ? new Vector2(h.vx, h.vz) : undefined);
      cover.position.set(h.x, 0.018, h.z);
      scene.add(cover);
      const { uTime, uHeat } = cover.material.uniforms as { uTime: { value: number }; uHeat: { value: number } };
      if (h.type !== 'pulse') { this.update_.push((_tick, time) => { uTime.value = time; }); continue; }

      const rise = this.makeRise(h.w, h.d, look);
      rise.root.position.set(h.x, 0, h.z);
      scene.add(rise.root);
      let last = -1;
      this.update_.push((tick, time) => {
        const { stage, k, cycle } = pulseAt(h, tick);
        uTime.value = time;
        // Blinks faster and faster before it fires.
        uHeat.value = stage === 'active' ? 1 : stage === 'warn' ? 0.35 + 0.65 * Math.abs(Math.sin(k * k * 16)) : 0;
        rise.set(stage, k, time);
        if (stage === 'active' && cycle !== last) { if (last >= 0 || k < 0.3) onFire(h); last = cycle; }
      });
    }
  }

  private makeRise(w: number, d: number, look: HazardLook): { root: Group; set(stage: 'idle' | 'warn' | 'active', k: number, time: number): void } {
    const root = new Group();
    if (look.rise === 'press') {
      const steel = new MeshStandardMaterial({ color: look.dark, metalness: 0.6, roughness: 0.5, flatShading: true });
      const head = new Mesh(new BoxGeometry(w * 0.92, 1.1, d * 0.92), steel);
      const rod = new Mesh(new BoxGeometry(0.4, 1.6, 0.4), steel);
      const edge = new Mesh(new BoxGeometry(w * 0.94, 0.16, d * 0.94), new MeshStandardMaterial({ color: look.bright, flatShading: true }));
      rod.position.y = 1.3; edge.position.y = -0.5;
      head.add(rod, edge);
      head.castShadow = true;
      root.add(head);
      // Out of sight while it waits, or it would stand between the camera and the players.
      return { root, set: (stage, k) => { head.visible = stage !== 'idle' || k < 0.25; head.position.y = stage === 'active' ? 0.6 : stage === 'warn' ? 5 + Math.sin(k * 60) * 0.06 + (1 - Math.min(1, k * 3)) * 3 : 0.6 + k * 4 * 5; } };
    }
    if (look.rise === 'beam') {
      const beam = new Mesh(new BoxGeometry(w * 0.4, 2.4, d), new MeshStandardMaterial({ color: look.bright, emissive: look.bright, emissiveIntensity: 2.4, transparent: true, opacity: 0.75, depthWrite: false }));
      beam.position.y = 1.2;
      const post = new MeshStandardMaterial({ color: look.dark, metalness: 0.5, roughness: 0.5, flatShading: true });
      for (const s of [-1, 1]) { const p = new Mesh(new BoxGeometry(0.4, 2.7, 0.4), post); p.position.set(0, 1.35, s * (d / 2 + 0.15)); p.castShadow = true; root.add(p); }
      root.add(beam);
      return { root, set: (stage, k) => { beam.visible = stage === 'active' || (stage === 'warn' && Math.sin(k * 40) > 0.3); beam.scale.set(stage === 'active' ? 1 : 0.12, 1, 1); } };
    }
    const p = plume(w, d, look);
    root.add(p);
    return { root, set: (stage, k, time) => {
      p.visible = stage !== 'idle';
      p.material.uniforms['uTime']!.value = time;
      p.material.uniforms['uPower']!.value = stage === 'active' ? Math.min(1, k * 8) * Math.min(1, (1 - k) * 4) : 0.25 * k;
      p.scale.y = stage === 'active' ? 5 : 0.6 + k * 0.5;
    } };
  }

  update(tick: number, time: number): void { for (const u of this.update_) u(tick, time); }
}
