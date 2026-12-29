import type { PerspectiveCamera } from 'three';
import { CAMERA } from '@sgmo/shared';

/** Frames every active player (and the boss, when the players leave room for it), within CAMERA limits. */
export class CameraRig {
  private x = 0;
  private z = 0;
  private dist: number = CAMERA.minDistance;
  private ready = false;
  private readonly cam: PerspectiveCamera;
  constructor(cam: PerspectiveCamera) { this.cam = cam; }

  update(targets: { x: number; z: number }[], boss: { x: number } | null, levelLength: number, dt: number, shake: number, minDistance: number = CAMERA.minDistance): void {
    if (targets.length > 0) {
      const xs = targets.map((t) => t.x);
      let lo = Math.min(...xs);
      let hi = Math.max(...xs);
      const tan = Math.tan((this.cam.fov * Math.PI) / 360) * this.cam.aspect;
      const max = Math.max(CAMERA.maxDistance, Math.min(48, (CAMERA.leash / 2 + CAMERA.margin) / tan)); // narrow (portrait) screens need more
      if (boss) {
        // Players come first: the boss only stretches the frame as far as the camera can back away.
        const room = Math.max(hi - lo, 2 * (max * tan - CAMERA.margin));
        if (boss.x > hi) hi = Math.min(boss.x, lo + room);
        else if (boss.x < lo) lo = Math.max(boss.x, hi - room);
      }
      // Looking slightly ahead leaves room to see what is coming.
      const ahead = boss ? 0 : targets.length === 1 ? 2.5 : 1;
      const cx = Math.min(levelLength - CAMERA.edgePadding, Math.max(CAMERA.edgePadding, (lo + hi) / 2 + ahead));
      const half = Math.max(hi - cx, cx - lo) + CAMERA.margin;
      const want = Math.min(max, Math.max(minDistance, half / tan));
      const cz = targets.reduce((a, t) => a + t.z, 0) / targets.length;
      const k = this.ready ? 1 - Math.exp(-CAMERA.smoothing * dt) : 1;
      this.ready = true;
      this.x += (cx - this.x) * k;
      this.z += (cz * 0.35 - this.z) * k;
      this.dist += (want - this.dist) * k;
    }
    const j = shake * shake * 0.45;
    this.cam.position.set(this.x + (Math.random() - 0.5) * j, 2 + this.dist * 0.42 + (Math.random() - 0.5) * j, this.z + this.dist * 0.92);
    this.cam.lookAt(this.x, 1.4, this.z - 0.5);
  }
  get centerX(): number { return this.x; }
}
