import { useEffect, useState } from 'react';
import type { TeamId } from '@pixelstrike/sim';
import { useNet } from '../../net/client';
import { useHud, type BombHud } from '../../stores/hud';

const NAMES: Record<TeamId, string> = { attack: 'ATK', defend: 'DEF' };
const other = (t: TeamId): TeamId => (t === 'attack' ? 'defend' : 'attack');

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

const PHASE_LABEL: Record<BombHud['phase'], string> = {
  buy: 'Buy phase',
  live: '',
  planted: 'Bomb planted',
  roundEnd: 'Round over',
  ended: 'Match over',
};

/** Score bar: your team always on the left in teal, the enemy on the right in red. */
export function TeamScore() {
  const m = useHud((s) => s.match);
  if (!m) return null;
  const them = other(m.myTeam);
  const bomb = m.mode === 'bomb';
  return (
    <div className={`team-score ${bomb && m.phase === 'planted' ? 'planted' : ''}`}>
      <span className="score ally">
        {NAMES[m.myTeam]} <b>{m.scores[m.myTeam]}</b>
      </span>
      <span className="clock">
        {bomb && m.phase === 'planted' ? <span className="bomb-clock">BOMB {m.siteLabel}</span> : clock(m.secondsLeft)}
        <small>
          {bomb
            ? `${PHASE_LABEL[m.phase] || `Round ${m.round}`} · first to ${m.roundsToWin}`
            : `first to ${m.scoreLimit}`}
        </small>
      </span>
      <span className="score enemy">
        <b>{m.scores[them]}</b> {NAMES[them]}
      </span>
    </div>
  );
}

function useTabHeld(): boolean {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code !== 'Tab') return;
      e.preventDefault();
      setHeld(true);
    };
    const up = (e: KeyboardEvent) => e.code === 'Tab' && setHeld(false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);
  return held;
}

function Table() {
  const m = useHud((s) => s.match);
  const room = useNet((s) => s.room);
  const me = useNet((s) => s.playerId);
  if (!m || !room) return null;
  const teams: TeamId[] = [m.myTeam, other(m.myTeam)];
  const money = m.mode === 'bomb' ? m.money : null;
  return (
    <div className="scoreboard-teams">
      {teams.map((team) => {
        const rows = room.players
          .filter((p) => p.team === team)
          .map((p) => ({ ...p, stats: m.stats[p.id] ?? { kills: 0, deaths: 0, headshots: 0 } }))
          .sort((a, b) => b.stats.kills - a.stats.kills || a.stats.deaths - b.stats.deaths);
        return (
          <table key={team} className={team === m.myTeam ? 'ally' : 'enemy'}>
            <thead>
              <tr>
                <th>
                  {team === 'attack' ? 'Attackers' : 'Defenders'} · {m.scores[team]}
                </th>
                {money && <th>Credits</th>}
                <th>K</th>
                <th>D</th>
                <th>HS</th>
                <th>Ping</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={r.id === me ? 'me' : r.connected ? '' : 'away'}>
                  <td>{r.name}</td>
                  {money && <td>{money[r.id] !== undefined ? `¤${money[r.id]}` : '-'}</td>}
                  <td>{r.stats.kills}</td>
                  <td>{r.stats.deaths}</td>
                  <td>{r.stats.headshots}</td>
                  <td>{r.connected ? r.ping : '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        );
      })}
    </div>
  );
}

export function Scoreboard() {
  const held = useTabHeld();
  const ended = useHud((s) => s.match?.phase === 'ended');
  if (!held || ended) return null;
  return (
    <div className="scoreboard">
      <Table />
    </div>
  );
}

export function MatchEnd({ online }: { online: boolean }) {
  const m = useHud((s) => s.match);
  if (!m || m.phase !== 'ended') return null;
  const won = m.winner === m.myTeam;
  const draw = m.winner === 'draw';
  const title = draw ? 'Draw' : won ? 'Victory' : 'Defeat';
  return (
    <div className={`match-end ${won ? 'win' : draw ? 'draw' : 'loss'}`}>
      <h1>{title}</h1>
      <p>
        {m.scores[m.myTeam]} : {m.scores[other(m.myTeam)]}
        {online ? ' · back to the lobby in a few seconds' : ''}
      </p>
      {online && <Table />}
    </div>
  );
}
