import { Camera, DoubleSide, BackSide, FrontSide, HalfFloatType, InstancedMesh, Mesh, MeshDepthMaterial, PlaneGeometry, WebGLRenderTarget, type BufferGeometry, type Material, type MeshStandardMaterial, type Scene, type WebGLRenderer } from 'three';

/**
 * On a computer's first visit the graphics driver builds every shader from scratch, which takes seconds. It can build several at once,
 * but only if all are requested together; three.js requests each when it is first drawn. These functions request them up front.
 * If one is missed (say, after a three.js update) nothing breaks: it is built when first drawn, with a short pause.
 */

/** Runs `request` as if drawing into an HDR buffer: the target is part of what makes a shader different. */
export function into<T>(renderer: WebGLRenderer, samples: number, request: () => T): T {
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples });
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  const result = request();
  renderer.setRenderTarget(before);
  target.dispose();
  return result;
}

/** Full-screen passes and other materials that are not in the scene. */
export function warmPasses(renderer: WebGLRenderer, materials: Material[], geometry: BufferGeometry = new PlaneGeometry().deleteAttribute('normal')): Promise<unknown> {
  return into(renderer, 0, () => Promise.all(materials.map((m) => renderer.compileAsync(new Mesh(geometry, m), new Camera()))));
}

/** The shadow pass draws every caster with a plain depth material of its own. Call the returned function after the first frame. */
export function warmShadows(renderer: WebGLRenderer, scene: Scene, camera: Camera): { ready: Promise<unknown>; done: () => void } {
  const twins = new Map<Material, Material>();
  const made: Material[] = [];
  const swapped: { mesh: Mesh; material: Material | Material[] }[] = [];
  scene.traverse((o) => {
    if (!(o instanceof Mesh) || !o.castShadow || Array.isArray(o.material)) return;
    const material = o.material as MeshStandardMaterial;
    // One each for instanced and plain meshes: they are different shaders.
    let twin = o instanceof InstancedMesh ? undefined : twins.get(material);
    if (!twin) {
      twin = new MeshDepthMaterial({ map: material.map ?? null, alphaTest: material.alphaToCoverage ? 0.5 : material.alphaTest, side: material.side === DoubleSide ? DoubleSide : material.side === FrontSide ? BackSide : FrontSide });
      made.push(twin);
      if (!(o instanceof InstancedMesh)) twins.set(material, twin);
    }
    swapped.push({ mesh: o, material });
    o.material = twin;
  });
  // Only the casters, but with the lights of the whole scene: their number is part of the shader.
  const casters = { traverse: (f: (o: Mesh) => void) => { for (const { mesh } of swapped) f(mesh); }, traverseVisible: () => {} } as unknown as Scene;
  const { fog } = scene;
  scene.fog = null; // the shadow pass has none
  const ready = into(renderer, 0, () => renderer.compileAsync(casters, camera, scene));
  scene.fog = fog;
  for (const { mesh, material } of swapped) mesh.material = material;
  return { ready, done: () => { for (const m of made) m.dispose(); } };
}

/** Resolves when the GPU has drawn everything asked so far. */
export async function gpuDone(gl: WebGL2RenderingContext): Promise<void> {
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!fence) return;
  gl.flush();
  while (!gl.isContextLost() && gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) await new Promise((r) => setTimeout(r, 10));
  gl.deleteSync(fence);
}
