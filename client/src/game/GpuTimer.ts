/** Average GPU time per frame, where the browser exposes it (mostly desktop Chrome). Off until something asks for it. */
export class GpuTimer {
  enabled = false;
  private readonly gl: WebGL2RenderingContext;
  private readonly ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private readonly pending: WebGLQuery[] = [];
  private samples: number[] = [];
  private active: WebGLQuery | null = null;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as typeof this.ext;
  }

  begin(): void {
    if (!this.enabled || !this.ext || this.pending.length > 8) return;
    this.active = this.gl.createQuery();
    if (this.active) this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, this.active);
  }

  end(): void {
    const { gl, ext } = this;
    if (!ext) return;
    if (this.active) { gl.endQuery(ext.TIME_ELAPSED_EXT); this.pending.push(this.active); this.active = null; }
    while (this.pending.length && gl.getQueryParameter(this.pending[0]!, gl.QUERY_RESULT_AVAILABLE)) {
      const q = this.pending.shift()!;
      if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) this.samples.push((gl.getQueryParameter(q, gl.QUERY_RESULT) as number) / 1e6);
      gl.deleteQuery(q);
    }
    if (this.samples.length > 240) this.samples = this.samples.slice(-120);
  }

  reset(): void { this.samples = []; }

  /** Median in milliseconds; null = not measured. */
  get ms(): number | null {
    if (this.samples.length < 10) return null;
    return [...this.samples].sort((a, b) => a - b)[this.samples.length >> 1]!;
  }
}
