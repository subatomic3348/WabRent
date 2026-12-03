import { useUi } from '../stores/ui';
import { GameView } from './GameView';
import { SettingsPanel } from './menus/SettingsPanel';
import { TitleScreen } from './menus/TitleScreen';

export function App() {
  const screen = useUi((s) => s.screen);
  const settingsOpen = useUi((s) => s.settingsOpen);
  return (
    <div className="app">
      {screen === 'title' ? <TitleScreen /> : <GameView />}
      {settingsOpen && <SettingsPanel />}
    </div>
  );
}
