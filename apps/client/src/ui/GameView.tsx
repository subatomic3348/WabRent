import { useEffect, useRef } from 'react';
import type { BaseSession } from '../game/base-session';
import { LocalSession, type PracticeKind } from '../game/local-session';
import { OnlineSession } from '../game/online-session';
import type { MatchInfo } from '../net/client';
import { useHud } from '../stores/hud';
import { useUi } from '../stores/ui';
import { Hud } from './hud/Hud';
import { PauseMenu } from './menus/PauseMenu';

export type GameMode = { kind: 'practice'; practice: PracticeKind } | { kind: 'online'; match: MatchInfo; playerId: string };

/** Mounts the game canvas and owns the session's lifetime. The game loop itself runs outside React. */
export function GameView({ mode }: { mode: GameMode }) {
  const ref = useRef<HTMLDivElement>(null);
  const locked = useHud((s) => s.pointerLocked);
  const settingsOpen = useUi((s) => s.settingsOpen);
  const buyOpen = useUi((s) => s.buyOpen);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let session: BaseSession;
    try {
      session = mode.kind === 'practice' ? new LocalSession(el, mode.practice) : new OnlineSession(el, mode.match, mode.playerId);
    } catch (err) {
      useUi.getState().setError(err instanceof Error ? err.message : String(err));
      useUi.getState().setScreen('title');
      return;
    }
    useUi.getState().setSession(session);
    session.start();
    void session.requestLock();
    // Development-only handle for debugging and automated browser checks.
    if (import.meta.env.DEV) (window as unknown as { __pixelstrike?: BaseSession }).__pixelstrike = session;
    return () => {
      session.dispose();
      useUi.getState().setSession(null);
      useHud.setState({ match: null, pointerLocked: false, scoped: false, banner: null });
      useUi.getState().setBuyOpen(false);
    };
  }, []);

  return (
    <div className="game-root">
      <div className="game-viewport" ref={ref} />
      <Hud online={mode.kind === 'online'} />
      {!locked && !settingsOpen && !buyOpen && <PauseMenu online={mode.kind === 'online'} drill={mode.kind === 'practice' && mode.practice === 'bomb_drill'} />}
    </div>
  );
}
