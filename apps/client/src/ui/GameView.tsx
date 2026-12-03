import { useEffect, useRef } from 'react';
import { GameSession } from '../game/session';
import { useHud } from '../stores/hud';
import { useUi } from '../stores/ui';
import { Hud } from './hud/Hud';
import { PauseMenu } from './menus/PauseMenu';

/** Mounts the game canvas and owns the session's lifetime. The game loop itself runs outside React. */
export function GameView() {
  const ref = useRef<HTMLDivElement>(null);
  const locked = useHud((s) => s.pointerLocked);
  const settingsOpen = useUi((s) => s.settingsOpen);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let session: GameSession;
    try {
      session = new GameSession(el);
    } catch (err) {
      useUi.getState().setError(err instanceof Error ? err.message : String(err));
      useUi.getState().setScreen('title');
      return;
    }
    useUi.getState().setSession(session);
    session.start();
    // Development-only handle for debugging and automated browser checks.
    if (import.meta.env.DEV) (window as unknown as { __pixelstrike?: GameSession }).__pixelstrike = session;
    void session.requestLock();
    return () => {
      session.dispose();
      useUi.getState().setSession(null);
    };
  }, []);

  return (
    <div className="game-root">
      <div className="game-viewport" ref={ref} />
      <Hud />
      {!locked && !settingsOpen && <PauseMenu />}
    </div>
  );
}
