import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.ts';
import { loadEnv } from './env.ts';

const here = dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT ?? 2567);

const server = createApp({
  env: loadEnv(),
  clientDir: resolve(process.env.CLIENT_DIR ?? resolve(here, '../../client/dist')),
  trustProxy: Number(process.env.TRUST_PROXY ?? 0),
  latencyMs: Number(process.env.SIMULATE_LATENCY_MS ?? 0),
});
await server.listen(port);
console.log(`[superGMO] game server listening on :${port}`);
