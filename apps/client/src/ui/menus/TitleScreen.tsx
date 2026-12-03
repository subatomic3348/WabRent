import { useUi } from '../../stores/ui';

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
        <p className="tagline">Tactical pixel shooter · Phase 2 build</p>
        <nav className="menu">
          <button className="btn btn-primary" onClick={() => setScreen('online')}>
            Play online
          </button>
          <button className="btn" onClick={() => setScreen('practice')}>
            Practice range
          </button>
          <button className="btn" onClick={() => setSettingsOpen(true)}>
            Settings
          </button>
        </nav>
        {error && <pre className="error-box">{error}</pre>}
        <p className="footnote">Online: Team Deathmatch in private rooms. Rounds, agents and the map creator arrive in later phases.</p>
      </div>
    </div>
  );
}
