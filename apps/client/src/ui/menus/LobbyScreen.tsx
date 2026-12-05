import type { TeamId } from '@pixelstrike/sim';
import { useState } from 'react';
import { BUILTIN_MAPS } from '@pixelstrike/content';
import type { GameMode } from '@pixelstrike/protocol';
import { net, useNet } from '../../net/client';
import { useUi } from '../../stores/ui';

const TEAM_LABEL: Record<TeamId, string> = { attack: 'Attackers', defend: 'Defenders' };

/** Built-in maps that support a mode, from their metadata. */
function mapsFor(mode: GameMode): { id: string; name: string }[] {
  return Object.entries(BUILTIN_MAPS).flatMap(([id, raw]) => {
    const meta = (raw as { meta?: { name?: string; modes?: string[] } }).meta;
    return meta?.modes?.includes(mode) ? [{ id, name: meta.name ?? id }] : [];
  });
}

export function LobbyScreen() {
  const room = useNet((s) => s.room)!;
  const me = useNet((s) => s.playerId);
  const error = useNet((s) => s.error);
  const status = useNet((s) => s.status);
  const [copied, setCopied] = useState(false);
  const isHost = room.hostId === me;
  const mine = room.players.find((p) => p.id === me);
  const invite = `${location.origin}${location.pathname}?room=${room.code}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(invite);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="title-screen lobby">
      <div className="title-bg" />
      <div className="lobby-content">
        <header className="lobby-header">
          <div>
            <p className="hint">Room code</p>
            <h1 className="room-code">{room.code}</h1>
          </div>
          <button className="btn btn-small" onClick={copy}>
            {copied ? 'Copied' : 'Copy invite link'}
          </button>
        </header>
        <div className="teams">
          {(['attack', 'defend'] as const).map((team) => (
            <section key={team} className={`team team-${team}`}>
              <h2>{TEAM_LABEL[team]}</h2>
              <ul>
                {room.players
                  .filter((p) => p.team === team)
                  .map((p) => (
                    <li key={p.id} className={p.connected ? '' : 'away'}>
                      <span>
                        {p.name}
                        {p.id === me && ' (you)'}
                        {p.id === room.hostId && <em className="host-tag">host</em>}
                      </span>
                      <span className="ping">{p.connected ? `${p.ping} ms` : 'reconnecting'}</span>
                    </li>
                  ))}
              </ul>
              {mine && mine.team !== team && (
                <button className="btn btn-small" onClick={() => net.send({ t: 'setTeam', team })}>
                  Join {TEAM_LABEL[team]}
                </button>
              )}
            </section>
          ))}
        </div>
        <div className="lobby-settings">
          <label>
            Mode
            <select
              disabled={!isHost}
              value={room.settings.mode}
              onChange={(e) => net.send({ t: 'updateSettings', settings: { mode: e.target.value as GameMode } })}
            >
              <option value="bomb">Bomb (rounds)</option>
              <option value="tdm">Team Deathmatch</option>
            </select>
          </label>
          <label>
            Map
            <select
              disabled={!isHost}
              value={room.settings.mapId}
              onChange={(e) => net.send({ t: 'updateSettings', settings: { mapId: e.target.value } })}
            >
              {mapsFor(room.settings.mode).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          {room.settings.mode === 'bomb' ? (
            <label>
              Rounds to win
              <select
                disabled={!isHost}
                value={room.settings.roundsToWin}
                onChange={(e) => net.send({ t: 'updateSettings', settings: { roundsToWin: Number(e.target.value) } })}
              >
                {[3, 5, 8, 13].map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 13 ? '(full match)' : ''}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <>
              <label>
                Score limit
                <select
                  disabled={!isHost}
                  value={room.settings.scoreLimit}
                  onChange={(e) => net.send({ t: 'updateSettings', settings: { scoreLimit: Number(e.target.value) } })}
                >
                  {[5, 10, 20, 30, 50].map((n) => (
                    <option key={n} value={n}>
                      {n} kills
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Time limit
                <select
                  disabled={!isHost}
                  value={room.settings.timeLimitSeconds}
                  onChange={(e) => net.send({ t: 'updateSettings', settings: { timeLimitSeconds: Number(e.target.value) } })}
                >
                  {[180, 300, 600, 900].map((n) => (
                    <option key={n} value={n}>
                      {n / 60} min
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          <label>
            Players <b>{room.players.length} / {room.settings.maxPlayers}</b>
          </label>
        </div>
        {error && <p className="error-box">{error}</p>}
        {status === 'reconnecting' && <p className="hint">Connection lost, reconnecting…</p>}
        <nav className="lobby-actions">
          {isHost ? (
            <button className="btn btn-primary" onClick={() => net.send({ t: 'startMatch' })}>
              Start match
            </button>
          ) : (
            <p className="hint">Waiting for the host to start the match.</p>
          )}
          <button
            className="btn"
            onClick={() => {
              net.send({ t: 'leaveRoom' });
              useUi.getState().setScreen('online');
            }}
          >
            Leave room
          </button>
        </nav>
      </div>
    </div>
  );
}
