import type { TeamId } from '../entities/player';

export interface PlayerStats {
  kills: number;
  deaths: number;
  headshots: number;
}

/** Team Deathmatch rules and score. Plain data so the server can send it in snapshots. */
export interface TdmState {
  mode: 'tdm';
  phase: 'live' | 'ended';
  scores: Record<TeamId, number>;
  scoreLimit: number;
  /** Match length in ticks. */
  timeLimit: number;
  startTick: number;
  endTick: number | null;
  winner: TeamId | 'draw' | null;
  stats: Record<string, PlayerStats>;
}

export interface TdmSettings {
  scoreLimit: number;
  timeLimitSeconds: number;
}

export function createTdm(settings: TdmSettings, tick: number, tickRate: number): TdmState {
  return {
    mode: 'tdm',
    phase: 'live',
    scores: { attack: 0, defend: 0 },
    scoreLimit: settings.scoreLimit,
    timeLimit: Math.round(settings.timeLimitSeconds * tickRate),
    startTick: tick,
    endTick: null,
    winner: null,
    stats: {},
  };
}

export function statsFor(m: { stats: Record<string, PlayerStats> }, id: string): PlayerStats {
  return (m.stats[id] ??= { kills: 0, deaths: 0, headshots: 0 });
}

export function ticksLeft(m: TdmState, tick: number): number {
  return Math.max(0, m.startTick + m.timeLimit - tick);
}

function finish(m: TdmState, tick: number): void {
  m.phase = 'ended';
  m.endTick = tick;
  const { attack, defend } = m.scores;
  m.winner = attack === defend ? 'draw' : attack > defend ? 'attack' : 'defend';
}

/** Credits a death. Suicides (falls) cost the victim a death but give nobody a point. */
export function recordDeath(
  m: TdmState,
  victimId: string,
  killer: { id: string; team: TeamId } | null,
  headshot: boolean,
  tick: number,
): void {
  if (m.phase !== 'live') return;
  statsFor(m, victimId).deaths += 1;
  if (killer && killer.id !== victimId) {
    const s = statsFor(m, killer.id);
    s.kills += 1;
    if (headshot) s.headshots += 1;
    m.scores[killer.team] += 1;
    if (m.scores[killer.team] >= m.scoreLimit) finish(m, tick);
  }
}

export function updateMatchClock(m: TdmState, tick: number): void {
  if (m.phase === 'live' && ticksLeft(m, tick) === 0) finish(m, tick);
}
