import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// PIXELSTRIKE uses its own ports so it doesn't clash with other projects on the common defaults (5173, 8080).
// Override with CLIENT_PORT / SERVER_PORT if these are taken.
const clientPort = Number(process.env.CLIENT_PORT ?? 5420);
const serverPort = Number(process.env.SERVER_PORT ?? 8420);

export default defineConfig({
  plugins: [react()],
  // Relative asset paths so the build also works from a sub-path (static hosts, the hosted practice page).
  base: './',
  server: {
    port: clientPort,
    // Fail loudly instead of silently moving to another port, so the URL in the README is always right.
    strictPort: true,
    // In development the game server runs separately; the client reaches it through this proxy.
    proxy: { '/ws': { target: `ws://localhost:${serverPort}`, ws: true } },
  },
  preview: { port: clientPort, strictPort: true },
  build: { target: 'es2022', sourcemap: true },
});
