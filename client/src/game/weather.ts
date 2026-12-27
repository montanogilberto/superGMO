import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, NormalBlending, Points, ShaderMaterial, type Scene } from 'three';

/** Particles in the air around the camera: snow, ash, bubbles... Computed on the graphics card. */
export interface Weather {
  count: number; color: number;
  /** In world units. */
  size: number;
  /** Units per second. Up is positive. */
  velocity: [number, number, number];
  /** How far each one wanders. */
  sway: number;
  opacity?: number;
  /** Adds light instead of covering. */
  light?: boolean;
}

const AREA = { w: 60, h: 18, d: 34 };

export function buildWeather(scene: Scene, w: Weather, sparse: boolean): (time: number, x: number) => void {
  const n = sparse ? Math.ceil(w.count / 2) : w.count;
  const seeds = new Float32Array(n * 3).map(() => Math.random());
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(seeds, 3));
  const m = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: w.light ? AdditiveBlending : NormalBlending,
    uniforms: { uTime: { value: 0 }, uX: { value: 0 }, uColor: { value: new Color(w.color) }, uOpacity: { value: w.opacity ?? 0.8 } },
    vertexShader: /* glsl */`
      uniform float uTime, uX;
      varying float vFade;
      void main() {
        const vec3 area = vec3(${AREA.w.toFixed(1)}, ${AREA.h.toFixed(1)}, ${AREA.d.toFixed(1)});
        vec3 p = position * area + vec3(${w.velocity.map((v) => v.toFixed(3)).join(', ')}) * uTime;
        p += sin(uTime * vec3(0.7, 0.5, 0.9) + position.zxy * 40.0) * ${w.sway.toFixed(3)};
        p.x = mod(p.x - uX, area.x) - area.x * 0.5 + uX;
        p.y = mod(p.y, area.y);
        p.z = mod(p.z, area.z) - area.z * 0.72;
        vFade = smoothstep(0.0, 1.5, p.y) * smoothstep(area.y, area.y - 4.0, p.y);
        vec4 view = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = max(1.5, ${w.size.toFixed(3)} * (0.6 + position.x * 0.8) * projectionMatrix[1][1] * 500.0 / -view.z);
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uOpacity;
      varying float vFade;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(uColor, uOpacity * vFade * smoothstep(1.0, 0.3, d));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const points = new Points(geo, m);
  points.frustumCulled = false;
  points.renderOrder = 1;
  scene.add(points);
  return (time, x) => { m.uniforms['uTime']!.value = time; m.uniforms['uX']!.value = x; };
}
