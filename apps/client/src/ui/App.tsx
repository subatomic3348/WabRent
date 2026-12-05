import { useEffect } from 'react';
import { useNet } from '../net/client';
import { useUi } from '../stores/ui';
import { GameView } from './GameView';
import { LobbyScreen } from './menus/LobbyScreen';
import { OnlineMenu } from './menus/OnlineMenu';
import { SettingsPanel } from './menus/SettingsPanel';
import { TitleScreen } from './menus/TitleScreen';

function Online() {
  const room = useNet((s) => s.room);
  const match = useNet((s) => s.match);
  const playerId = useNet((s) => s.playerId);
  if (room && match && playerId) return <GameView key={match.epoch} mode={{ kind: 'online', match, playerId }} />;
  if (room) return <LobbyScreen />;
  return <OnlineMenu />;
}

export function App() {
  const screen = useUi((s) => s.screen);
  const settingsOpen = useUi((s) => s.settingsOpen);
  useEffect(() => {
    // Invite links (?room=CODE) open the online menu with the code filled in.
    if (new URLSearchParams(location.search).get('room')) useUi.getState().setScreen('online');
  }, []);
  return (
    <div className="app">
      {screen === 'title' && <TitleScreen />}
      {screen === 'practice' && <GameView key="range" mode={{ kind: 'practice', practice: 'range' }} />}
      {screen === 'drill' && <GameView key="drill" mode={{ kind: 'practice', practice: 'bomb_drill' }} />}
      {screen === 'online' && <Online />}
      {settingsOpen && <SettingsPanel />}
    </div>
  );
}
