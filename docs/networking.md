# Networking

The server is the only authority. Clients send inputs; the server simulates; clients predict their own player and
draw everyone else slightly in the past.

## Transport and messages

WebSocket (`/ws`), JSON, protocol version 1 (`packages/protocol`). Every client message is validated with Zod before
it touches game state, payloads are capped at 16 KB and each connection is limited to 240 messages per second.

| Direction | Message | When |
| --- | --- | --- |
| Client to server | `hello` (name, protocol version, optional resume token) | On connect |
| Client to server | `createRoom`, `joinRoom`, `leaveRoom`, `setTeam`, `updateSettings`, `startMatch` | Lobby actions |
| Client to server | `input` (seq, viewTick, movement keys, view angles, fire, reload) | Every client tick (60 Hz) |
| Client to server | `ping` (with the client's measured round trip) | Every second |
| Server to client | `welcome` (player id, resume token) | After hello |
| Server to client | `room` (code, host, phase, settings, players with team and ping) | Whenever the lobby changes |
| Server to client | `matchStart` (map, tick, settings) | Match begins or you rejoin one |
| Server to client | `snapshot` (tick, ack, your full state, other players, match score, events) | 30 Hz |
| Server to client | `error`, `pong`, `leftRoom` | As needed |

## Server tick (`apps/server/src/room.ts`)

1. Each connected player has an input queue (max 8; older inputs are dropped so lag cannot pile up).
2. Every tick the server takes one input per player. If none arrived, it repeats the last held keys
   (jump and reload are not repeated).
3. `stepWorld` from `packages/sim` advances the match. Movement is re-simulated from inputs, so speed hacks and
   teleports are impossible; fire rate, ammo, reload, damage, kills and score are all computed here.
4. The resulting positions are recorded in a 64-tick history for lag compensation.
5. Every second tick a snapshot goes to each player: their own full `PlayerState`, other players' positions and
   view angles (enemy health is never sent), the match state and the tick's events.

## Client (`apps/client/src/game/online-session.ts`)

- **Prediction.** Each client tick the input is sent with a sequence number and immediately applied to the local
  player with the same `stepPlayer` the server uses. Movement, ammo and recoil respond with no delay.
- **Reconciliation.** Each snapshot carries the last input the server processed (`ack`). The client copies the
  server's state for its player, replays every input after `ack`, and blends any small difference out over a few
  frames; errors over 2 m snap.
- **Interpolation.** Other players are drawn 100 ms behind an estimate of the server clock, blended between the two
  snapshots around that time.
- **Lag compensation.** Every input includes `viewTick`, the server tick the client was drawing other players at.
  When that player fires, the server rewinds every target to that tick (interpolated, capped at 200 ms in the past),
  traces the shot, then restores. Hits are judged by what the shooter saw.
- **Effects.** Your own muzzle flash, tracer and sound play instantly from prediction. Hit markers, damage, kills and
  the kill feed only come from the server.

## Rooms and disconnects

Rooms have a five-letter code, a host (passed on if the host leaves), settings, and up to 10 players. A dropped player
keeps their slot, team and score for 60 seconds. The client reconnects automatically with exponential backoff and
resumes with its token; if a match is running it is put straight back in.

## Testing

- `apps/server/test/multiplayer.test.ts`: real WebSocket clients against a live server: lobby, movement and acks,
  kills to the score limit, hits under 120 ms simulated latency, reconnect, malformed messages.
- `apps/server/test/lag-compensation.test.ts`: a shot at where the target was is a hit with rewind and a miss without.
- Manual: `FAKE_LAG_MS=150 pnpm dev:server` adds latency to every message.

## Next steps

Delta-compressed binary snapshots, interest management (do not send enemies that cannot be seen), a debug overlay
showing server versus predicted positions, an unreliable transport (WebTransport or WebRTC) if TCP stalls become a
problem, and regional servers.
