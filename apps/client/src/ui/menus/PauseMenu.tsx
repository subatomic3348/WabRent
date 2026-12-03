import { useUi } from '../../stores/ui';
import { BINDINGS } from '../../engine/input';

const label = (code: string) => code.replace(/^Key/, '').replace(/Left$|Right$/, '').replace('Arrow', '');

const CONTROLS: [string, readonly string[]][] = [
  ['Move', ['KeyW', 'KeyA', 'KeyS', 'KeyD']],
  ['Jump', BINDINGS.jump],
  ['Sprint (no firing)', BINDINGS.sprint],
  ['Walk (silent)', BINDINGS.walk],
  ['Crouch', BINDINGS.crouch],
  ['Reload', BINDINGS.reload],
  ['Fire', ['Mouse 1']],
  ['Pause', ['Esc']],
];

export function PauseMenu() {
  const session = useUi((s) => s.session);
  const setSettingsOpen = useUi((s) => s.setSettingsOpen);
  const setScreen = useUi((s) => s.setScreen);
  return (
    <div className="overlay pause">
      <div className="panel">
        <h2>Test range</h2>
        <p className="hint">Click Resume to capture the mouse. Shoot the orange targets; they get back up after two seconds.</p>
        <nav className="menu">
          <button className="btn btn-primary" onClick={() => void session?.requestLock()}>
            Resume
          </button>
          <button className="btn" onClick={() => setSettingsOpen(true)}>
            Settings
          </button>
          <button className="btn" onClick={() => setScreen('title')}>
            Quit to title
          </button>
        </nav>
        <table className="controls">
          <tbody>
            {CONTROLS.map(([name, keys]) => (
              <tr key={name}>
                <td>{name}</td>
                <td>
                  {keys.map((k) => (
                    <kbd key={k}>{label(k)}</kbd>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
