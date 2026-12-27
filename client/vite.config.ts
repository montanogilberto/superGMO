import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const server = process.env.GAME_SERVER ?? 'http://localhost:2567';

// In dev, Vite serves the page and forwards the game traffic, so the browser always sees one origin
// (same as production, where the game server also serves the built client).
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5174,
    proxy: {
      '/api': server,
      '/matchmake': server,
      // Room sockets: /<processId>/<roomId>
      '^/[\\w-]{9}/[\\w-]{9}(\\?.*)?$': { target: server, ws: true },
    },
  },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
});
