import { DataTexture, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, MeshBasicMaterial, PlaneGeometry, Color, DynamicDrawUsage, RedFormat, type Scene } from 'three';
import type { Box } from '@sgmo/shared';

/** Area of the ground covered by the map, in world units. */
export const CONTACT_AREA = { x: -45, z: -53, w: 240, d: 90 } as const;

/** Darkening where scenery meets the ground, painted once from above. The ground reads it, so it follows every slope and costs one texture read. */
export class ContactMap {
  private readonly light: Float32Array;
  private readonly w: number;
  private readonly d: number;
  private readonly perUnit: number;
  constructor(perUnit: number) {
    this.perUnit = perUnit;
    this.w = CONTACT_AREA.w * perUnit;
    this.d = CONTACT_AREA.d * perUnit;
    this.light = new Float32Array(this.w * this.d).fill(1);
  }

  /** A box footprint (`round` = 0) or a disc (`halfW` = radius) that darkens the ground up to `reach` around it. */
  add(x: number, z: number, halfW: number, halfD: number, round: boolean, reach: number, strength: number): void {
    const k = this.perUnit;
    const x0 = Math.max(0, Math.floor((x - halfW - reach - CONTACT_AREA.x) * k)); const x1 = Math.min(this.w - 1, Math.ceil((x + halfW + reach - CONTACT_AREA.x) * k));
    const z0 = Math.max(0, Math.floor((z - halfD - reach - CONTACT_AREA.z) * k)); const z1 = Math.min(this.d - 1, Math.ceil((z + halfD + reach - CONTACT_AREA.z) * k));
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
      const dx = Math.abs((i + 0.5) / k + CONTACT_AREA.x - x); const dz = Math.abs((j + 0.5) / k + CONTACT_AREA.z - z);
      const away = round ? Math.max(0, Math.hypot(dx, dz) - halfW) : Math.hypot(Math.max(0, dx - halfW), Math.max(0, dz - halfD));
      if (away < reach) this.light[j * this.w + i]! *= 1 - strength * (1 - away / reach) ** 2;
    }
  }

  texture(): DataTexture {
    const data = new Uint8Array(this.light.length);
    for (let i = 0; i < data.length; i++) data[i] = this.light[i]! * 255;
    const t = new DataTexture(data, this.w, this.d, RedFormat);
    t.magFilter = LinearFilter;
    t.minFilter = LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    return t;
  }
}

const MAX = 48;

/** Soft dark spot under everything that moves. It stays on the floor (or on the box) below, so a jump reads as a jump. */
export class ContactSpots {
  strength = 0;
  private readonly mesh: InstancedMesh;
  private readonly boxes: readonly Box[];
  private readonly m = new Matrix4();
  private readonly c = new Color();
  private n = 0;

  constructor(scene: Scene, boxes: readonly Box[]) {
    this.boxes = boxes;
    const plane = new PlaneGeometry(2, 2);
    plane.rotateX(-Math.PI / 2);
    const material = new MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false });
    material.onBeforeCompile = (s) => {
      s.vertexShader = `varying vec2 vSpot;\n${s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = position.xz;')}`;
      // The instance colour carries the strength.
      s.fragmentShader = `varying vec2 vSpot;\n${s.fragmentShader.replace('#include <color_fragment>', `
        float spot = max(0.0, 1.0 - dot(vSpot, vSpot));
        diffuseColor = vec4(0.012, 0.02, 0.016, vColor.r * spot * spot);`)}`;
    };
    material.customProgramCacheKey = () => 'contact-spot';
    this.mesh = new InstancedMesh(plane, material, MAX);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.setColorAt(0, this.c);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1; // under the player rings
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  begin(): void { this.n = 0; }

  put(x: number, y: number, z: number, radius: number): void {
    if (this.strength <= 0 || this.n >= MAX) return;
    let floor = 0;
    for (const b of this.boxes) if (y > b.h - 0.2 && b.h > floor && Math.abs(x - b.x) < b.w / 2 && Math.abs(z - b.z) < b.d / 2) floor = b.h;
    const lift = Math.max(0, y - floor);
    const r = radius * (1 + lift * 0.25);
    this.mesh.setMatrixAt(this.n, this.m.makeScale(r, 1, r).setPosition(x, floor + 0.022, z));
    this.mesh.setColorAt(this.n, this.c.setScalar(Math.min(1, this.strength / (1 + lift * 0.9))));
    this.n++;
  }

  end(): void {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }
}
