import type { BombMatchState } from './bomb';
import type { TdmState } from './tdm';

/** Rules and score of the running match, by mode. Plain data, sent to clients in snapshots. */
export type MatchState = TdmState | BombMatchState;
