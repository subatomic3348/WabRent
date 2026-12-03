import { create } from 'zustand';
import {
  PROTOCOL_VERSION,
  type ClientMessage,
  type RoomInfo,
  type RoomSettings,
  type ServerMessage,
  type Snapshot,
} from '@pixelstrike/protocol';

export type NetStatus = 'offline' | 'connecting' | 'online' | 'reconnecting';

export interface MatchInfo {
  mapId: string;
  tick: number;
  tickRate: number;
  settings: RoomSettings;
  /** Bumps on every matchStart so a rejoin rebuilds the game session. */
  epoch: number;
}

interface NetState {
  status: NetStatus;
  playerId: string | null;
  room: RoomInfo | null;
  match: MatchInfo | null;
  error: string | null;
  rtt: number;
}

/** Connection and lobby state for React. Snapshots bypass this store and go straight to the game session. */
export const useNet = create<NetState>()(() => ({
  status: 'offline',
  playerId: null,
  room: null,
  match: null,
  error: null,
  rtt: 0,
}));

const RESUME_KEY = 'pixelstrike.resume';

function serverUrl(): string {
  const configured = import.meta.env.VITE_SERVER_URL as string | undefined;
  if (configured) return configured;
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${location.host}/ws`;
}

/**
 * One WebSocket to the game server for the whole app: lobby messages update `useNet`, snapshots
 * go to whichever game session is listening. Reconnects automatically and resumes the same slot.
 */
class NetClient {
  private ws: WebSocket | null = null;
  private name = 'Player';
  private wantOnline = false;
  private retry = 0;
  private pingTimer = 0;
  private pingId = 0;
  private snapshotListener: ((s: Snapshot) => void) | null = null;
  private backlog: Snapshot[] = [];
  private epoch = 0;

  connect(name: string): void {
    this.name = name;
    this.wantOnline = true;
    if (this.ws && this.ws.readyState <= WebSocket.OPEN) return;
    this.open(false);
  }

  disconnect(): void {
    this.wantOnline = false;
    this.ws?.close();
    this.ws = null;
    sessionStorage.removeItem(RESUME_KEY);
    useNet.setState({ status: 'offline', room: null, match: null, playerId: null });
  }

  send(msg: ClientMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  /** The game session registers here; snapshots that arrived before it are replayed. */
  onSnapshot(fn: ((s: Snapshot) => void) | null): void {
    this.snapshotListener = fn;
    if (fn) for (const s of this.backlog.splice(0)) fn(s);
  }

  private open(reconnecting: boolean): void {
    useNet.setState({ status: reconnecting ? 'reconnecting' : 'connecting', error: null });
    const ws = new WebSocket(serverUrl());
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      const resume = sessionStorage.getItem(RESUME_KEY) ?? undefined;
      this.send({ t: 'hello', v: PROTOCOL_VERSION, name: this.name, resume });
      clearInterval(this.pingTimer);
      this.pingTimer = window.setInterval(() => {
        this.send({ t: 'ping', id: ++this.pingId, time: performance.now(), rtt: useNet.getState().rtt });
      }, 1000);
    };
    ws.onmessage = (e) => this.handle(JSON.parse(String(e.data)) as ServerMessage);
    ws.onclose = () => {
      clearInterval(this.pingTimer);
      if (this.ws !== ws) return;
      this.ws = null;
      if (!this.wantOnline) return;
      if (this.retry >= 8) {
        useNet.setState({ status: 'offline', error: 'Lost connection to the server.', room: null, match: null });
        return;
      }
      useNet.setState({ status: 'reconnecting' });
      const delay = Math.min(5000, 500 * 2 ** this.retry++);
      setTimeout(() => this.wantOnline && this.open(true), delay);
    };
  }

  private handle(msg: ServerMessage): void {
    switch (msg.t) {
      case 'welcome':
        sessionStorage.setItem(RESUME_KEY, msg.resume);
        useNet.setState({ status: 'online', playerId: msg.playerId });
        break;
      case 'error':
        useNet.setState({ error: msg.message });
        break;
      case 'room': {
        const leftMatch = msg.room.phase === 'lobby';
        useNet.setState((s) => ({ room: msg.room, match: leftMatch ? null : s.match, error: null }));
        break;
      }
      case 'leftRoom':
        useNet.setState({ room: null, match: null });
        break;
      case 'matchStart':
        this.backlog = [];
        useNet.setState({
          match: { mapId: msg.mapId, tick: msg.tick, tickRate: msg.tickRate, settings: msg.settings, epoch: ++this.epoch },
        });
        break;
      case 'snapshot':
        if (this.snapshotListener) this.snapshotListener(msg);
        else {
          this.backlog.push(msg);
          if (this.backlog.length > 30) this.backlog.shift();
        }
        break;
      case 'pong': {
        const rtt = performance.now() - msg.time;
        useNet.setState((s) => ({ rtt: s.rtt ? Math.round(s.rtt * 0.7 + rtt * 0.3) : Math.round(rtt) }));
        break;
      }
    }
  }
}

export const net = new NetClient();
