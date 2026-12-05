import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { WebSocketServer } from 'ws';
import { PROTOCOL_VERSION, RoomSettingsSchema, type ParsedClientMessage } from '@pixelstrike/protocol';
import { Connection } from './connection';
import { playableMaps, Room, type MapTable, type Member } from './room';
import { BUILTIN_MAPS } from '@pixelstrike/content';
import type { BombConfig } from '@pixelstrike/sim';

export interface GameServerOptions {
  port: number;
  host?: string;
  tickRate?: number;
  snapshotRate?: number;
  /** Adds this much round-trip latency to every message, for testing netcode. */
  fakeLagMs?: number;
  /** Serve the built client from this folder (production). */
  staticDir?: string;
  maxRooms?: number;
  /** Maps players can pick (id to raw map JSON). Defaults to the built-in maps. */
  maps?: MapTable;
  /** Overrides for bomb-mode timings and economy (tests use short rounds). */
  bombConfig?: Partial<BombConfig>;
  log?: (msg: string) => void;
}

export interface GameServer {
  port: number;
  rooms: Map<string, Room>;
  close: () => Promise<void>;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.map': 'application/json',
};

function serveStatic(dir: string, req: IncomingMessage, res: ServerResponse): void {
  const url = new URL(req.url ?? '/', 'http://x');
  const root = resolve(dir);
  let file = normalize(join(root, decodeURIComponent(url.pathname)));
  if (!file.startsWith(root)) {
    res.writeHead(403).end();
    return;
  }
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(root, 'index.html');
  if (!existsSync(file)) {
    res.writeHead(404).end('Not found');
    return;
  }
  res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
}

export function createGameServer(opts: GameServerOptions): Promise<GameServer> {
  const tickRate = opts.tickRate ?? 60;
  const snapshotRate = opts.snapshotRate ?? 30;
  const maxRooms = opts.maxRooms ?? 200;
  const maps = opts.maps ?? BUILTIN_MAPS;
  const log = opts.log ?? (() => {});
  const rooms = new Map<string, Room>();
  const resumeTokens = new Map<string, { playerId: string; name: string }>();
  const memberRoom = new Map<string, Room>();
  let nextId = 1;

  const http = createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, rooms: rooms.size }));
      return;
    }
    if (opts.staticDir && existsSync(opts.staticDir)) serveStatic(opts.staticDir, req, res);
    else res.writeHead(404).end('PIXELSTRIKE game server. WebSocket endpoint: /ws');
  });
  const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: 16 * 1024 });

  const newCode = () => {
    for (;;) {
      const bytes = randomBytes(5);
      const code = [...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
      if (!rooms.has(code)) return code;
    }
  };

  const fail = (conn: Connection, code: string, message: string) => conn.send({ t: 'error', code, message });

  const memberOf = (conn: Connection): { room: Room; member: Member } | null => {
    if (!conn.playerId) return null;
    const room = memberRoom.get(conn.playerId);
    const member = room?.members.get(conn.playerId);
    return room && member ? { room, member } : null;
  };

  const leave = (playerId: string) => {
    const room = memberRoom.get(playerId);
    if (!room) return;
    room.removeMember(playerId);
    memberRoom.delete(playerId);
    if (room.members.size === 0) rooms.delete(room.code);
  };

  const names = new Map<string, string>();

  const onMessage = (conn: Connection, msg: ParsedClientMessage) => {
    if (msg.t !== 'hello' && !conn.playerId) return fail(conn, 'not_ready', 'Send hello first');
    switch (msg.t) {
      case 'hello': {
        if (msg.v !== PROTOCOL_VERSION) return fail(conn, 'version', 'Client and server versions differ. Reload the page.');
        if (conn.playerId) return;
        const resumed = msg.resume ? resumeTokens.get(msg.resume) : undefined;
        if (resumed && msg.resume) {
          const room = memberRoom.get(resumed.playerId);
          const member = room?.members.get(resumed.playerId);
          conn.playerId = resumed.playerId;
          names.set(conn.playerId, resumed.name);
          conn.send({ t: 'welcome', playerId: resumed.playerId, resume: msg.resume, tickRate, v: PROTOCOL_VERSION });
          if (room && member && !member.conn) room.reconnect(member, conn);
          return;
        }
        const id = `p${nextId++}`;
        const token = randomUUID();
        resumeTokens.set(token, { playerId: id, name: msg.name });
        conn.playerId = id;
        names.set(id, msg.name);
        conn.send({ t: 'welcome', playerId: id, resume: token, tickRate, v: PROTOCOL_VERSION });
        return;
      }
      case 'createRoom': {
        if (memberRoom.has(conn.playerId!)) leave(conn.playerId!);
        if (rooms.size >= maxRooms) return fail(conn, 'full', 'The server is full. Try again later.');
        const settings = RoomSettingsSchema.parse(msg.settings);
        if (!playableMaps(maps, settings.mode).includes(settings.mapId)) {
          const fallback = playableMaps(maps, settings.mode)[0];
          if (!fallback) return fail(conn, 'bad_map', `No map supports ${settings.mode}`);
          settings.mapId = fallback;
        }
        const room = new Room(newCode(), settings, conn.playerId!, tickRate, snapshotRate, maps, opts.bombConfig);
        rooms.set(room.code, room);
        memberRoom.set(conn.playerId!, room);
        room.addMember(conn.playerId!, names.get(conn.playerId!) ?? 'Player', conn);
        log(`room ${room.code} created by ${conn.playerId}`);
        return;
      }
      case 'joinRoom': {
        const room = rooms.get(msg.code);
        if (!room) return fail(conn, 'no_room', `No room with code ${msg.code}`);
        const current = memberRoom.get(conn.playerId!);
        if (current === room) return;
        if (room.members.size >= room.settings.maxPlayers) return fail(conn, 'room_full', 'That room is full');
        if (current) leave(conn.playerId!);
        memberRoom.set(conn.playerId!, room);
        room.addMember(conn.playerId!, names.get(conn.playerId!) ?? 'Player', conn);
        return;
      }
      case 'leaveRoom':
        leave(conn.playerId!);
        conn.send({ t: 'leftRoom' });
        return;
      case 'ping': {
        const at = memberOf(conn);
        if (at && msg.rtt !== undefined) at.member.ping = Math.round(msg.rtt);
        conn.send({ t: 'pong', id: msg.id, time: msg.time, tick: at?.room.world?.tick ?? 0 });
        return;
      }
    }
    const at = memberOf(conn);
    if (!at) return fail(conn, 'no_room', 'Join a room first');
    const { room, member } = at;
    let err: string | null = null;
    switch (msg.t) {
      case 'setTeam':
        err = room.setTeam(member, msg.team);
        break;
      case 'updateSettings':
        err = room.updateSettings(member, msg.settings);
        break;
      case 'startMatch':
        err = room.start(member);
        if (!err) log(`room ${room.code} match started with ${room.connectedCount} players`);
        break;
      case 'buy':
        err = room.buy(member, msg.itemId);
        break;
      case 'input':
        room.queueInput(member, msg.seq, msg.viewTick, msg.input);
        break;
    }
    if (err) fail(conn, 'rejected', err);
  };

  const onClose = (conn: Connection) => {
    const at = memberOf(conn);
    if (at && at.member.conn === conn) at.room.disconnect(at.member);
  };

  wss.on('connection', (ws) => {
    new Connection(ws, opts.fakeLagMs ?? 0, onMessage, onClose);
  });

  // Fixed-rate loop for every room. Runs as many ticks as are due so timer jitter doesn't slow the game.
  const step = 1000 / tickRate;
  let last = performance.now();
  let acc = 0;
  const loop = setInterval(() => {
    const now = performance.now();
    acc += Math.min(250, now - last);
    last = now;
    while (acc >= step) {
      acc -= step;
      for (const room of rooms.values()) if (room.phase === 'match') room.tick();
    }
  }, Math.max(1, Math.floor(step / 2)));
  const sweeper = setInterval(() => {
    const now = Date.now();
    for (const room of [...rooms.values()]) {
      for (const id of room.sweep(now)) memberRoom.delete(id);
      if (room.members.size === 0) {
        rooms.delete(room.code);
        log(`room ${room.code} closed`);
      }
    }
  }, 5000);

  return new Promise((resolvePromise) => {
    http.listen(opts.port, opts.host ?? '0.0.0.0', () => {
      const addr = http.address();
      const port = typeof addr === 'object' && addr ? addr.port : opts.port;
      resolvePromise({
        port,
        rooms,
        close: () =>
          new Promise<void>((done) => {
            clearInterval(loop);
            clearInterval(sweeper);
            for (const c of wss.clients) c.terminate();
            wss.close();
            http.close(() => done());
          }),
      });
    });
  });
}
