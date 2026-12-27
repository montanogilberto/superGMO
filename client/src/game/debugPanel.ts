import GUI from 'three/addons/libs/lil-gui.module.min.js';
import type { GameEngine } from './GameEngine';
import { HDR_OFF_KEY, type Effect } from './graphics';

/** Tuning panel, only with `?debug`. Nothing here is saved except the HDR switch. */
export function openDebugPanel(game: GameEngine): () => void {
  const g = game.graphics;
  const gui = new GUI({ title: 'Graphics' });
  const apply = () => { game.applyGraphics(); game.gpu.reset(); };
  const add = (name: string, e: Effect) => { gui.add(e, 'on').name(name).onChange(apply); gui.add(e, 'intensity', 0, 3, 0.05).name('· intensity').onChange(apply); };
  gui.add(g, 'exposure', 0.2, 2, 0.02).onChange(apply);
  add('sun', g.sun);
  add('sky', g.sky);
  add('reflections', g.reflections);
  add('texture colour', g.grain);
  add('normal maps', g.normals);
  add('roughness', g.roughness);
  add('fog', g.fog);
  add('sun shadows', g.shadows);
  gui.add(g, 'shadowSoftness', 0, 12, 0.5).name('· softness').onChange(apply);
  add('contact shadows', g.contact);
  add('foliage', g.foliage);
  add('ground props', g.props);
  add('glow', g.glow);
  add('fire and smoke', g.explosions);
  if (g.lamps > 0) add('explosion light', g.flashLights);
  add('hit flash', g.hitFlash);
  gui.add({ hdr: g.hdr }, 'hdr').name('HDR (reloads)').onChange((on: boolean) => {
    if (on) localStorage.removeItem(HDR_OFF_KEY); else localStorage.setItem(HDR_OFF_KEY, '1');
    location.reload();
  });
  game.gpu.enabled = true;
  const cost = { gpu: '…' };
  const row = gui.add(cost, 'gpu').name('GPU ms').disable();
  const timer = setInterval(() => { cost.gpu = game.gpu.ms?.toFixed(2) ?? 'not available'; row.updateDisplay(); }, 500);
  return () => { clearInterval(timer); gui.destroy(); };
}
