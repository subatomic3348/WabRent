import { afterEach, describe, expect, it } from 'vitest';
import type { ServerMessage } from '@pixelstrike/protocol';
import { createGameServer, type GameServer } from '../src/server';
import { sleep, TestClient } from './client';

/** A flat arena with one spawn per team, 20 m apart, facing each other. */
const ARENA = {
  format: 'pixelstrike.map',
  version: 1,
  meta: { id: 'arena', name: 'Arena', modes: ['tdm'] },
  materials: ['concrete_wall'],
  brushes: [{ id: 'floor', shape: 'box', pos: [0, -0.5, 0], size: [60, 1, 60], mat: { all: 0 } }],
  markers: [
    { type: 'spawn', id: 'a', team: 'attack', pos: [0, 0, 10], yaw: 0 },
    { type: 'spawn', id: 'd', team: 'defend', pos: [0, 0, -10], yaw: 180 },
  ],
  environment: { preset: 'industrial-day' },
};

let server: GameServer | null = null;
const clients: TestClient[] = [];

afterEach(async () => {
  for (const c of clients.splice(0)) c.close();
  await server?.close();
  server = null;
});

async function setup(opts: { fakeLagMs?: number } = {}) {
  server = await createGameServer({ port: 0, maps: { arena: ARENA }, ...opts });
  const a = await TestClient.connect(server.port, 'Alpha');
  const b = await TestClient.connect(server.port, 'Bravo');
  clients.push(a, b);
  a.send({ t: 'createRoom', settings: { mode: 'tdm', mapId: 'arena', scoreLimit: 2 } });
  const room = (await a.waitFor((m) => m.t === 'room')) as Extract<ServerMessage, { t: 'room' }>;
  b.send({ t: 'joinRoom', code: room.room.code.toLowerCase() });
  await a.waitFor((m) => m.t === 'room' && m.room.players.length === 2);
  return { a, b, code: room.room.code };
}

/** Both clients send one input per tick; the shooter aims at the target's head from server state. */
async function shootUntil(a: TestClient, b: TestClient, done: () => boolean, maxMs = 8000) {
  const start = Date.now();
  while (!done() && Date.now() - start < maxMs) {
    const me = a.latest?.you;
    const target = a.latest?.players.find((p) => p.id === b.playerId);
    if (me && target && target.alive) {
      const eye = me.pos.y + 1.62;
      const dx = target.pos.x - me.pos.x;
      const dz = target.pos.z - me.pos.z;
      const yaw = Math.atan2(-dx, -dz);
      const pitch = Math.atan2(target.pos.y + 1.65 - eye, Math.hypot(dx, dz));
      a.input({ yaw, pitch, fire: true });
    } else {
      a.input();
    }
    b.input();
    await sleep(1000 / 60);
  }
}

describe('multiplayer', () => {
  it('runs a lobby: create, join by code, auto-balanced teams, host-only start', async () => {
    const { a, b } = await setup();
    const room = (await b.waitFor((m) => m.t === 'room' && m.room.players.length === 2)) as Extract<ServerMessage, { t: 'room' }>;
    const teams = room.room.players.map((p) => p.team).sort();
    expect(teams).toEqual(['attack', 'defend']);
    expect(room.room.hostId).toBe(a.playerId);

    b.send({ t: 'startMatch' });
    const err = await b.waitFor((m) => m.t === 'error');
    expect(err).toMatchObject({ code: 'rejected' });

    a.send({ t: 'startMatch' });
    await a.waitFor((m) => m.t === 'matchStart');
    await b.waitFor((m) => m.t === 'matchStart');
    const snap = await b.waitFor((m) => m.t === 'snapshot');
    expect(snap.t === 'snapshot' && snap.players.map((p) => p.id)).toEqual([a.playerId]);
  });

  it('moves players from their inputs and acknowledges them', async () => {
    const { a, b } = await setup();
    a.send({ t: 'startMatch' });
    await a.waitFor((m) => m.t === 'snapshot');
    const z0 = a.latest!.you!.pos.z;
    for (let i = 0; i < 40; i++) {
      a.input({ moveZ: 1 });
      b.input();
      await sleep(1000 / 60);
    }
    await sleep(150);
    expect(a.latest!.you!.pos.z).toBeLessThan(z0 - 1);
    expect(a.latest!.ack).toBe(a.seq - 1);
    // B sees A move too, and never sees A's health (enemy).
    const seenByB = b.latest!.players.find((p) => p.id === a.playerId)!;
    expect(seenByB.pos.z).toBeLessThan(z0 - 1);
    expect(seenByB.health).toBeNull();
  });

  it('resolves shots on the server, credits kills and ends the match at the score limit', async () => {
    const { a, b } = await setup();
    a.send({ t: 'startMatch' });
    await a.waitFor((m) => m.t === 'snapshot');
    await b.waitFor((m) => m.t === 'snapshot');
    await shootUntil(a, b, () => a.latest?.match?.phase === 'ended', 15000);

    const deaths = a.messages.flatMap((m) => (m.t === 'snapshot' ? m.events : [])).filter((e) => e.type === 'death');
    expect(deaths.length).toBe(2);
    expect(deaths[0]).toMatchObject({ playerId: b.playerId, killerId: a.playerId, cause: 'weapon' });
    const match = a.latest!.match!;
    expect(match.winner).toBe('attack');
    expect(match.scores.attack).toBe(2);
    expect(match.stats[a.playerId]!.kills).toBe(2);
    expect(match.stats[b.playerId]!.deaths).toBe(2);
  }, 20000);

  it('still registers hits with 120 ms of simulated latency', async () => {
    const { a, b } = await setup({ fakeLagMs: 120 });
    a.send({ t: 'startMatch' });
    await a.waitFor((m) => m.t === 'snapshot');
    await b.waitFor((m) => m.t === 'snapshot');
    const hit = () => a.messages.some((m) => m.t === 'snapshot' && m.events.some((e) => e.type === 'hit' && e.shooterId === a.playerId));
    await shootUntil(a, b, hit, 6000);
    expect(hit()).toBe(true);
  }, 10000);

  it('lets a disconnected player resume their slot', async () => {
    const { a, b, code } = await setup();
    a.send({ t: 'startMatch' });
    await b.waitFor((m) => m.t === 'snapshot');
    const token = b.resume;
    const id = b.playerId;
    b.close();
    await a.waitFor((m) => m.t === 'room' && m.room.players.some((p) => p.id === id && !p.connected));
    const b2 = await TestClient.connect(server!.port, 'Bravo', token);
    clients.push(b2);
    expect(b2.playerId).toBe(id);
    const room = await b2.waitFor((m) => m.t === 'room');
    expect(room.t === 'room' && room.room.code).toBe(code);
    await b2.waitFor((m) => m.t === 'matchStart');
    b2.input();
    const snap = await b2.waitFor((m) => m.t === 'snapshot' && m.you !== null);
    expect(snap.t === 'snapshot' && snap.you?.id).toBe(id);
  });

  it('rejects malformed and out-of-order messages without crashing', async () => {
    const { a } = await setup();
    a.sendRaw('not json');
    await a.waitFor((m) => m.t === 'error' && m.code === 'bad_message');
    a.send({ t: 'input', seq: 1, viewTick: 0, input: { moveX: 'fast' } } as Record<string, unknown>);
    a.send({ t: 'joinRoom', code: '12' });
    await sleep(100);
    expect(a.messages.filter((m) => m.t === 'error').length).toBeGreaterThanOrEqual(3);
    a.send({ t: 'startMatch' });
    await a.waitFor((m) => m.t === 'matchStart');
  });
});
