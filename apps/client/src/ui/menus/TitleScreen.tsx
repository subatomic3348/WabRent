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
        <p className="tagline">Tactical pixel shooter · Milestone 1 build</p>
        <nav className="menu">
          <button className="btn btn-primary" onClick={() => setScreen('game')}>
            Play test range
          </button>
          <button className="btn" onClick={() => setSettingsOpen(true)}>
            Settings
          </button>
        </nav>
        {error && <pre className="error-box">{error}</pre>}
        <p className="footnote">Multiplayer, rounds, agents and the map creator arrive in later milestones.</p>
      </div>
    </div>
  );
}
