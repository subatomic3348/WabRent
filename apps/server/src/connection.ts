import type { WebSocket } from 'ws';
import { encode, parseClientMessage, type ParsedClientMessage, type ServerMessage } from '@pixelstrike/protocol';

const MAX_MESSAGES_PER_SECOND = 240;

/** One browser connection: validated messages in, JSON out, with optional fake latency for testing. */
export class Connection {
  playerId: string | null = null;
  private windowStart = Date.now();
  private windowCount = 0;
  closed = false;

  constructor(
    private readonly ws: WebSocket,
    private readonly fakeLagMs: number,
    onMessage: (conn: Connection, msg: ParsedClientMessage) => void,
    onClose: (conn: Connection) => void,
  ) {
    ws.on('message', (data) => {
      const now = Date.now();
      if (now - this.windowStart > 1000) {
        this.windowStart = now;
        this.windowCount = 0;
      }
      if (++this.windowCount > MAX_MESSAGES_PER_SECOND) {
        this.send({ t: 'error', code: 'rate_limited', message: 'Too many messages' });
        ws.close(1008, 'rate limited');
        return;
      }
      const parsed = parseClientMessage(data.toString());
      if (!parsed.ok) {
        this.send({ t: 'error', code: 'bad_message', message: parsed.error });
        return;
      }
      const deliver = () => !this.closed && onMessage(this, parsed.msg);
      if (this.fakeLagMs > 0) setTimeout(deliver, this.fakeLagMs / 2);
      else deliver();
    });
    ws.on('close', () => {
      this.closed = true;
      onClose(this);
    });
    ws.on('error', () => ws.close());
  }

  send(msg: ServerMessage): void {
    this.sendRaw(encode(msg));
  }

  sendRaw(text: string): void {
    if (this.closed) return;
    const go = () => {
      if (this.ws.readyState === this.ws.OPEN) this.ws.send(text);
    };
    if (this.fakeLagMs > 0) setTimeout(go, this.fakeLagMs / 2);
    else go();
  }

  close(): void {
    this.ws.close();
  }
}
