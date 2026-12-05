import { useUi } from '../../stores/ui';

/** Set by `pnpm build:offline`: a static build with no game server, so online play is hidden rather than faked. */
const OFFLINE = import.meta.env.VITE_OFFLINE === '1';

export function TitleScreen() {
  const setScreen = useUi((s) => s.setScreen);
  const setSettingsOpen = useUi((s) => s.setSettingsOpen);
  const error = useUi((s) => s.error);
  return (
    <div className="title-screen">
      <div className="title-bg" />
      <div className="title-content">
        <h1 className="logo">
          PIXEL<span>STRIKE</span>
        </h1>
        <p className="tagline">Tactical pixel shooter · Phase 3 build</p>
        <nav className="menu">
          {!OFFLINE && (
            <button className="btn btn-primary" onClick={() => setScreen('online')}>
              Play online
            </button>
          )}
          <button className={OFFLINE ? 'btn btn-primary' : 'btn'} onClick={() => setScreen('practice')}>
            Practice range
          </button>
          <button className="btn" onClick={() => setScreen('drill')}>
            Bomb drill (solo)
          </button>
          <button className="btn" onClick={() => setSettingsOpen(true)}>
            Settings
          </button>
        </nav>
        {error && <pre className="error-box">{error}</pre>}
        <p className="footnote">
          {OFFLINE
            ? 'Web demo: single-player practice and a solo bomb drill. Online play needs the hosted game server.'
            : 'Online: bomb rounds or Team Deathmatch in private rooms. Characters and the map creator arrive in later phases.'}
        </p>
      </div>
    </div>
  );
}
