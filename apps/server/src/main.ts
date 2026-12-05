import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createGameServer } from './server';

const port = Number(process.env.SERVER_PORT ?? process.env.PORT ?? 8420);
const fakeLagMs = Number(process.env.FAKE_LAG_MS ?? 0);
const staticDir = process.env.STATIC_DIR ?? join(dirname(fileURLToPath(import.meta.url)), '../../client/dist');

const server = await createGameServer({ port, fakeLagMs, staticDir, log: (m) => console.log(`[server] ${m}`) });
console.log(`[server] PIXELSTRIKE listening on http://localhost:${server.port} (ws path /ws)`);
if (fakeLagMs) console.log(`[server] adding ${fakeLagMs} ms simulated round-trip latency`);

const shutdown = () => void server.close().then(() => process.exit(0));
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
