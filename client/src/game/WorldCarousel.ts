import { AmbientLight, Color, DirectionalLight, Group, Mesh, type Object3D, MeshStandardMaterial, PerspectiveCamera, Points, BufferGeometry, BufferAttribute, PointsMaterial, Raycaster, Scene, SRGBColorSpace, Vector2, WebGLRenderer, ACESFilmicToneMapping } from 'three';
import { WORLDS } from '@sgmo/shared';
import { DIORAMAS } from './dioramas';
import { bake, box, ring } from './shapes';

interface Island { root: Group; model: Group; lock: Group; solid: MeshStandardMaterial; glow: MeshStandardMaterial | null }

/** The ten worlds as small islands that turn in 3D. Only shows and reports taps; which one is chosen is decided outside. */
export class WorldCarousel {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(32, 1, 0.1, 80);
  private readonly islands: Island[];
  private readonly resize: ResizeObserver;
  private readonly host: HTMLElement;
  private readonly pick: (index: number) => void;
  /** Where the row is, and where it is going. */
  private at: number;
  private target: number;
  private frame = 0;
  private last = 0;
  private drag: { x: number; from: number; moved: boolean } | null = null;
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(host: HTMLElement, selected: number, pick: (index: number) => void) {
    this.host = host; this.pick = pick; this.at = this.target = selected;
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    host.append(this.renderer.domElement);
    const sun = new DirectionalLight(0xfff0d8, 3.4);
    sun.position.set(-4, 7, 6);
    const back = new DirectionalLight(0x7fb0ff, 1.6);
    back.position.set(5, 3, -5);
    this.scene.add(sun, back, new AmbientLight(0xbfd2e8, 1.2), this.dust());
    this.islands = WORLDS.map(({ id }) => this.island(DIORAMAS[id]()));
    const c = this.renderer.domElement;
    c.addEventListener('pointerdown', this.down);
    c.addEventListener('pointermove', this.move);
    c.addEventListener('pointerup', this.up);
    c.addEventListener('pointercancel', this.cancel);
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(host);
    this.fit();
    this.frame = requestAnimationFrame(this.loop);
  }

  private dust(): Points {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(600).map((_, i) => (Math.random() - 0.5) * [34, 14, 16][i % 3]! - (i % 3 === 2 ? 8 : 0)), 3));
    return new Points(g, new PointsMaterial({ color: 0xbfe0d0, size: 0.05, transparent: true, opacity: 0.6 }));
  }

  private island({ solid, glow }: ReturnType<(typeof DIORAMAS)['jungle']>): Island {
    const root = new Group(); const model = new Group(); const lock = new Group();
    const m = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85 });
    model.add(new Mesh(solid, m));
    let g: MeshStandardMaterial | null = null;
    if (glow) { g = new MeshStandardMaterial({ color: glow.color, emissive: glow.color, emissiveIntensity: 1.2 }); model.add(new Mesh(glow.geo, g)); }
    lock.add(new Mesh(bake(box(0.8, 0.62, 0.26, 0xffc24a, [0, 0, 0]), ring(0.27, 0.07, 0xe6eae4, [0, 0.33, 0], [0, 0, 0], Math.PI), box(0.1, 0.22, 0.28, 0x3a2a08)), new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.4, metalness: 0.3 })));
    lock.position.set(0, 1.1, 2.1);
    root.add(model, lock);
    this.scene.add(root);
    return { root, model, lock, solid: m, glow: g };
  }

  setSelected(index: number): void { this.target = index; }
  setUnlocked(unlocked: readonly boolean[]): void {
    this.islands.forEach((i, k) => {
      const open = unlocked[k] === true;
      i.lock.visible = !open;
      i.solid.color = new Color(open ? 0xffffff : 0x2c3a44);
      if (i.glow) i.glow.emissiveIntensity = open ? 1.2 : 0.08;
    });
  }

  private fit(): void {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.position.set(0, 3.4, w / h < 1 ? 13.5 : 11);
    this.camera.lookAt(0, 0.35, 0);
    this.camera.updateProjectionMatrix();
  }

  private readonly down = (e: PointerEvent): void => { this.drag = { x: e.clientX, from: this.at, moved: false }; this.renderer.domElement.setPointerCapture(e.pointerId); };
  private readonly move = (e: PointerEvent): void => {
    if (!this.drag) return;
    const dx = e.clientX - this.drag.x;
    if (Math.abs(dx) > 8) this.drag.moved = true;
    if (this.drag.moved) this.at = this.target = Math.max(-0.4, Math.min(this.islands.length - 0.6, this.drag.from - dx / 170));
  };
  private readonly up = (e: PointerEvent): void => {
    const d = this.drag;
    this.drag = null;
    if (!d) return;
    if (d.moved) { this.choose(Math.round(this.at)); return; }
    const r = this.renderer.domElement.getBoundingClientRect();
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), this.camera);
    const hit = ray.intersectObjects(this.islands.map((i) => i.root))[0]?.object;
    const index = this.islands.findIndex((i) => { let o: Object3D | null = hit ?? null; while (o && o !== i.root) o = o.parent; return o !== null; });
    if (index >= 0) this.choose(index);
  };
  private readonly cancel = (): void => { if (this.drag) { this.drag = null; this.choose(Math.round(this.at)); } };
  private choose(index: number): void { this.target = Math.max(0, Math.min(this.islands.length - 1, index)); this.pick(this.target); }

  private readonly loop = (now: number): void => {
    this.frame = requestAnimationFrame(this.loop);
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (!this.host.clientWidth) return;
    if (!this.drag) this.at += (this.target - this.at) * (1 - Math.exp(-7 * dt));
    const t = this.still ? 0 : now / 1000;
    this.islands.forEach((i, k) => {
      const d = k - this.at;
      i.root.visible = Math.abs(d) < 4.2;
      const near = Math.max(0, 1 - Math.abs(d));
      // On a wheel seen from outside: the chosen one comes forward.
      i.root.position.set(Math.sin(d * 0.52) * 7.4, near * 0.12 + Math.sin(t * 0.9 + k) * 0.06, -(Math.abs(d) ** 1.25) * 1.7);
      i.root.scale.setScalar(0.78 + near * 0.32);
      i.model.rotation.y = t * (0.12 + near * 0.16) + k;
      i.lock.rotation.y = Math.sin(t * 1.3 + k) * 0.35;
    });
    this.renderer.render(this.scene, this.camera);
  };

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.resize.disconnect();
    this.scene.traverse((o) => { if (o instanceof Mesh || o instanceof Points) { o.geometry.dispose(); (o.material as MeshStandardMaterial).dispose(); } });
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
