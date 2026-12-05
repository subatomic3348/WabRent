import WebSocket from 'ws';
import { emptyInput, type PlayerInput } from '@pixelstrike/sim';
import { PROTOCOL_VERSION, type ClientMessage, type ServerMessage, type Snapshot } from '@pixelstrike/protocol';

/** A scripted protocol client: a real WebSocket, no browser. */
export class TestClient {
  messages: ServerMessage[] = [];
  latest: Snapshot | null = null;
  playerId = '';
  resume = '';
  seq = 0;
  private ws!: WebSocket;
  private waiters: { pred: (m: ServerMessage) => boolean; resolve: (m: ServerMessage) => void }[] = [];

  static async connect(port: number, name: string, resume?: string): Promise<TestClient> {
    const c = new TestClient();
    await c.open(port);
    c.send({ t: 'hello', v: PROTOCOL_VERSION, name, resume });
    const w = (await c.waitFor((m) => m.t === 'welcome')) as Extract<ServerMessage, { t: 'welcome' }>;
    c.playerId = w.playerId;
    c.resume = w.resume;
    return c;
  }

  private open(port: number): Promise<void> {
    this.ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    this.ws.on('message', (data) => {
      const msg = JSON.parse(data.toString()) as ServerMessage;
      this.messages.push(msg);
      if (msg.t === 'snapshot') this.latest = msg;
      this.waiters = this.waiters.filter((w) => {
        if (w.pred(msg)) {
          w.resolve(msg);
          return false;
        }
        return true;
      });
    });
    return new Promise((res, rej) => {
      this.ws.once('open', () => res());
      this.ws.once('error', rej);
    });
  }

  send(msg: ClientMessage | Record<string, unknown>): void {
    this.ws.send(JSON.stringify(msg));
  }

  sendRaw(text: string): void {
    this.ws.send(text);
  }

  input(patch: Partial<PlayerInput> = {}): void {
    const input = { ...emptyInput(this.latest?.you?.yaw ?? 0, this.latest?.you?.pitch ?? 0), ...patch };
    this.send({ t: 'input', seq: this.seq++, viewTick: this.latest?.tick ?? 0, input });
  }

  waitFor(pred: (m: ServerMessage) => boolean, timeoutMs = 5000): Promise<ServerMessage> {
    const existing = this.messages.find(pred);
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`timed out waiting for message; last: ${JSON.stringify(this.messages.at(-1))?.slice(0, 200)}`)), timeoutMs);
      this.waiters.push({ pred, resolve: (m) => (clearTimeout(timer), resolve(m)) });
    });
  }

  close(): void {
    this.ws.close();
  }
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
