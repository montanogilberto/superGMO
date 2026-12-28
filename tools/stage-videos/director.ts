/** Runs inside the game page: takes over its engine and draws one frame at a time. Bundled and injected by make.ts. */
import { SCENES, type Act, type Scene, type Stage } from './scenes.ts';

const FPS = 24;
const [W, H, BAR] = [1280, 720, 92];
const PICTURE = H - 2 * BAR;
const COLORS: Record<string, string> = { COMANDANTE: '#7fc4ff', GAEL: '#ff8a4c', GILBERTITO: '#6fd6ff' };
const DISPLAY = '"DIN Condensed"';
const TEXT = '"Avenir Next Condensed"';

// The engine is private TypeScript and three.js is inside its bundle, so both are reached through the live objects.
const e = (window as any).sgmoEngine;
let clock = 0;
let seed = 11;
let scene: Scene;
let done: Set<string>;
let used: Set<string>;
let beam: any;
let core: any;
let coreRing: any;
const out = Object.assign(document.createElement('canvas'), { width: W, height: H });
const g = out.getContext('2d')!;

function film(id: string): number {
  scene = SCENES.find((s) => s.id === id)!;
  done = new Set();
  // Stop the match and make everything repeatable.
  e.loop = () => {};
  cancelAnimationFrame(e.frame);
  e.resize.disconnect();
  performance.now = () => clock * 1000;
  Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const players = new Map<string, object>();
  const enemies = new Map<string, object>();
  for (const [name, kind] of Object.entries(scene.cast)) {
    const at = { x: 0, y: 0, z: 0, facing: 0 };
    if (kind === 'gael' || kind === 'gilbertito') players.set(name, { ...at, slot: kind === 'gael' ? 0 : 1, character: kind }); else enemies.set(name, { ...at, kind, hp: 1, maxHp: 1, anim: 'idle' });
  }
  // One extra of each prop whose geometry is borrowed for the beam and the core.
  enemies.set('_beam', { x: 0, y: 0, z: 0, facing: 0, kind: 'generator', hp: 1, maxHp: 1, anim: 'idle' });
  const state = { tick: 1, phase: 'story', zone: 0, zoneActive: false, players, enemies, mounts: new Map(), pickups: new Map([['_core', { kind: 'life', x: 0, y: 0, z: 0 }]]) };
  Object.getPrototypeOf(e).onState.call(e, state);
  e.onState = () => {};
  e.onFx = () => {};
  for (const n of e.players.values()) n.marker.root.visible = false;

  const spare = e.enemies.get('_beam').actor.root;
  beam = spare.children[1].clone();
  const Basic = e.pickups.get('_core').children[1].material.constructor;
  beam.material = new Basic({ color: 0xffa040, transparent: true, opacity: 0.4, depthWrite: false, fog: false });
  beam.material.color.multiplyScalar(2.2);
  beam.castShadow = false;
  const gem = e.pickups.get('_core');
  core = gem.children[0];
  core.children[0].material = core.children[0].material.clone();
  core.children[0].material.color.set(0x66f0ff);
  core.children[0].material.emissive.set(0x2fd8ff);
  core.children[0].material.emissiveIntensity = 2.4;
  coreRing = gem.children[1];
  coreRing.material.color.set(0x66f0ff);
  e.scene.add(beam, core, coreRing);
  e.scene.remove(gem);

  e.renderer.setPixelRatio(2);
  e.renderer.setSize(W, PICTURE);
  e.camera.aspect = W / PICTURE;
  return Math.round(scene.seconds * FPS);
}

const node = (name: string) => e.players.get(name) ?? e.enemies.get(name);
const stage: Stage = {
  put(name, x, z, facing, act: Act = {}) {
    used.add(name);
    const { root, animate } = node(name).actor;
    root.visible = true;
    root.position.set(x, act.y ?? 0, z);
    root.rotation.y = -facing;
    animate({ moving: false, crouch: false, prone: false, airborne: false, down: false, windup: false, attack: false, time: clock, ...act });
    if (act.tilt !== undefined) root.rotation.z = act.tilt;
    const kind = scene.cast[name];
    e.world.spots.put(x, act.y ?? 0, z, kind === 'boss' ? 3 : kind === 'generator' ? 2 : 0.72);
  },
  once(at, key, run) { if (clock + 1e-6 >= at && !done.has(key)) { done.add(key); run(); } },
  explode(x, y, z, size) { e.fx.explode(x, y, z, size); },
  wave(x, z) { e.fx.shockwave(x, z, 9, 16); },
  shoot(owner, from, to) {
    const d = to.map((v, i) => v - from[i]!);
    const far = Math.hypot(...d);
    const speed = owner < 0 ? 16 : 34;
    e.fx.addTracer({ t: 'shot', id: Math.floor(Math.random() * 1e9), owner, w: owner < 0 ? 'enemy' : 'rifle', x: from[0], y: from[1], z: from[2], vx: d[0]! / far * speed, vy: d[1]! / far * speed, vz: d[2]! / far * speed, ttl: far / speed });
  },
  shake(amount) { e.fx.shake = Math.max(e.fx.shake, amount); },
  beam(x, z, power) { beam.visible = true; beam.position.set(x, 23, z); beam.scale.set(0.3 * power, 20, 0.3 * power); },
  core(x, y, z, size) { for (const o of [core, coreRing]) { o.visible = true; o.position.set(x, y, z); o.scale.setScalar(size); } core.rotation.y = clock * 1.4; coreRing.scale.multiplyScalar(1.3); coreRing.rotation.set(Math.PI / 2 + Math.sin(clock) * 0.4, clock * 0.8, 0); },
};

const fade = (t: number, from: number, to: number, ease = 0.25) => Math.max(0, Math.min(1, (t - from) / ease, (to - t) / ease));
function write(text: string, x: number, y: number, font: string, color: string, spacing: number, align: CanvasTextAlign = 'left'): void {
  g.font = font; g.fillStyle = color; g.textAlign = align;
  (g as any).letterSpacing = `${spacing}px`;
  g.fillText(text, x + (align === 'center' ? spacing / 2 : 0), y);
}

/** `show` false: only moves everything on, without drawing. */
function frame(i: number, show = true): string {
  const t = i / FPS;
  clock = t;
  const index = scene.shots.findIndex((s) => t < s.until);
  const shot = scene.shots[index < 0 ? scene.shots.length - 1 : index]!;
  const start = index > 0 ? scene.shots[index - 1]!.until : 0;
  const k = Math.min(1, (t - start) / (shot.until - start));

  used = new Set();
  beam.visible = core.visible = coreRing.visible = false;
  e.world.spots.begin();
  shot.act?.(stage, k, t);
  e.world.spots.end();
  for (const map of [e.players, e.enemies]) for (const [name, n] of map) if (!used.has(name)) n.actor.root.visible = false;
  e.fx.update(1 / FPS, false);

  if (!show) return '';

  const { at, look, fov = 40 } = shot.camera(k, t);
  // A little drift, as if someone held the camera.
  const j = e.fx.shake ** 2 * 0.12;
  e.camera.fov = fov;
  e.camera.updateProjectionMatrix();
  e.camera.position.set(at[0] + Math.sin(t * 61) * j, at[1] + Math.sin(t * 0.9) * 0.015 + Math.sin(t * 73) * j, at[2] + Math.sin(t * 0.7) * 0.02);
  e.camera.lookAt(look[0], look[1] + Math.sin(t * 67) * j, look[2] + Math.sin(t * 59) * j);
  e.camera.updateMatrixWorld();
  e.world.update(i, t, 1 / FPS, look[0] * 0.7 + at[0] * 0.3);
  e.paint();

  g.globalAlpha = 1;
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  g.imageSmoothingQuality = 'high';
  g.filter = 'contrast(1.12) saturate(1.05) brightness(0.88)';
  g.drawImage(e.renderer.domElement, 0, BAR, W, PICTURE);
  g.filter = 'none';
  const edge = g.createRadialGradient(W / 2, H / 2, 260, W / 2, H / 2, 760);
  edge.addColorStop(0, 'rgba(4,10,20,0)'); edge.addColorStop(1, 'rgba(4,10,20,.72)');
  g.fillStyle = edge;
  g.fillRect(0, BAR, W, PICTURE);
  // Dip at the start, at the end and, briefly, on each cut.
  const dark = 1 - Math.min(1, t / 0.5, Math.max(0, scene.seconds - t - 1 / FPS) / 0.6);
  if (dark > 0) { g.fillStyle = `rgba(0,0,0,${dark})`; g.fillRect(0, BAR, W, PICTURE); }

  // Darker behind the words, so they read over any background.
  const words = Math.max(fade(t, scene.title.from, scene.title.to, 0.45), fade(t, scene.goal.from, scene.seconds - 0.1, 0.4));
  if (words > 0) {
    const veil = g.createLinearGradient(0, 400, 0, H - BAR);
    veil.addColorStop(0, 'rgba(4,10,20,0)'); veil.addColorStop(1, `rgba(4,10,20,${0.85 * words})`);
    g.fillStyle = veil;
    g.fillRect(0, 400, W, H - BAR - 400);
  }

  g.shadowColor = 'rgba(0,0,0,.75)'; g.shadowBlur = 16;
  const { title, goal } = scene;
  g.globalAlpha = fade(t, title.from, title.to, 0.45);
  if (g.globalAlpha > 0) {
    const slide = 14 * (1 - Math.min(1, (t - title.from) / 0.7)) ** 2;
    write(title.text, 86 - slide, 520, `84px ${DISPLAY}`, '#fff', 5);
    write(title.sub, 90 + slide, 556, `600 21px ${TEXT}`, '#ff8a4c', 4);
  }
  g.globalAlpha = fade(t, goal.from, scene.seconds - 0.1, 0.4);
  if (g.globalAlpha > 0) {
    write(goal.label, W / 2, 508, `600 21px ${TEXT}`, '#ff8a4c', 5, 'center');
    write(goal.text, W / 2, 584, `60px ${DISPLAY}`, '#fff', 3, 'center');
  }
  g.shadowBlur = 0;
  for (const l of scene.lines) {
    g.globalAlpha = fade(t, l.from, l.to, 0.15);
    if (g.globalAlpha === 0) continue;
    write(l.who, W / 2, 655, `600 16px ${TEXT}`, COLORS[l.who]!, 3, 'center');
    write(l.text, W / 2, 688, `500 28px ${TEXT}`, '#fff', 0.4, 'center');
  }
  g.globalAlpha = 1;
  return out.toDataURL('image/jpeg', 0.95);
}
Object.assign(window, { film, frame });
