import { afterEach, describe, expect, it } from 'vitest';
import type { ServerMessage, Snapshot } from '@pixelstrike/protocol';
import { createGameServer, type GameServer } from '../src/server';
import { sleep, TestClient } from './client';

/** Two sites, one spawn per side, 20 m apart and facing each other. */
const YARD = {
  format: 'pixelstrike.map',
  version: 1,
  meta: { id: 'yard', name: 'Yard', modes: ['bomb'] },
  materials: ['concrete_wall'],
  brushes: [{ id: 'floor', shape: 'box', pos: [0, -0.5, 0], size: [80, 1, 80], mat: { all: 0 } }],
  markers: [
    { type: 'spawn', id: 'a', team: 'attack', pos: [0, 0, 10], yaw: 0 },
    { type: 'spawn', id: 'd', team: 'defend', pos: [0, 0, -10], yaw: 180 },
    { type: 'bombsite', id: 'sa', label: 'A', pos: [-25, 0, 0], size: [6, 3, 6] },
    { type: 'bombsite', id: 'sb', label: 'B', pos: [25, 0, 0], size: [6, 3, 6] },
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

const bombOf = (s: Snapshot | null) => (s?.match?.mode === 'bomb' ? s.match : null);

describe('bomb mode over the network', () => {
  it('runs buy phase, purchases, hidden enemy info and a round won by elimination', async () => {
    server = await createGameServer({
      port: 0,
      maps: { yard: YARD },
      bombConfig: { buySeconds: 1, roundSeconds: 30, roundEndSeconds: 1 },
    });
    const a = await TestClient.connect(server.port, 'Alpha');
    const d = await TestClient.connect(server.port, 'Delta');
    clients.push(a, d);
    a.send({ t: 'createRoom', settings: { mode: 'bomb', mapId: 'yard', roundsToWin: 1 } });
    const room = (await a.waitFor((m) => m.t === 'room')) as Extract<ServerMessage, { t: 'room' }>;
    d.send({ t: 'joinRoom', code: room.room.code });
    await a.waitFor((m) => m.t === 'room' && m.room.players.length === 2);
    a.send({ t: 'startMatch' });
    await a.waitFor((m) => m.t === 'matchStart');
    await d.waitFor((m) => m.t === 'matchStart');
    await a.waitFor((m) => m.t === 'snapshot' && m.match?.mode === 'bomb');

    // Buy phase: armour for the defender; attackers can't see defender credits or vice versa.
    d.send({ t: 'buy', itemId: 'vest_light' });
    a.send({ t: 'buy', itemId: 'kestrel_sniper' });
    await a.waitFor((m) => m.t === 'error' && /credits/i.test(m.message));
    await d.waitFor((m) => m.t === 'snapshot' && (m.you?.armor ?? 0) === 25);
    const dm = bombOf(d.latest)!;
    expect(dm.money[d.playerId]).toBe(400);
    expect(dm.money[a.playerId]).toBeUndefined();
    expect(bombOf(a.latest)!.money[d.playerId]).toBeUndefined();
    // Only the attacking team learns who carries the bomb.
    expect(a.latest!.you!.hasBomb).toBe(true);
    expect(bombOf(d.latest)!.bomb.carrierId).toBeNull();
    expect(d.latest!.players.find((p) => p.id === a.playerId)!.hasBomb).toBe(false);

    // Live: the defender shoots the attacker; one life, so the round (and match) ends.
    const start = Date.now();
    let n = 0;
    while (bombOf(d.latest)?.phase !== 'ended' && Date.now() - start < 15000) {
      const me = d.latest?.you;
      const target = d.latest?.players.find((p) => p.id === a.playerId);
      if (me && target?.alive && bombOf(d.latest)?.phase === 'live') {
        const dx = target.pos.x - me.pos.x;
        const dz = target.pos.z - me.pos.z;
        d.input({ yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(target.pos.y + 1.65 - (me.pos.y + 1.62), Math.hypot(dx, dz)), fire: n++ % 2 === 0 }); // semi-auto: tap
      } else {
        d.input();
      }
      a.input();
      await sleep(1000 / 60);
    }
    const m = bombOf(d.latest)!;
    expect(m.phase).toBe('ended');
    expect(m.lastRound).toEqual({ winner: 'defend', reason: 'elimination' });
    expect(m.winner).toBe('defend');
    expect(m.stats[d.playerId]!.kills).toBe(1);
  }, 25000);
});
