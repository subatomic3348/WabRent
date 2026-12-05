import { net } from '../../net/client';
import { useUi } from '../../stores/ui';
import { BINDINGS } from '../../engine/input';

const label = (code: string) => code.replace(/^Key/, '').replace(/^Digit/, '').replace(/Left$|Right$/, '').replace('Arrow', '');

const CONTROLS: [string, readonly string[]][] = [
  ['Move', ['KeyW', 'KeyA', 'KeyS', 'KeyD']],
  ['Jump', BINDINGS.jump],
  ['Sprint (no firing)', BINDINGS.sprint],
  ['Walk (silent)', BINDINGS.walk],
  ['Crouch', BINDINGS.crouch],
  ['Reload', BINDINGS.reload],
  ['Fire', ['Mouse 1']],
  ['Scope (Kestrel)', ['Mouse 2']],
  ['Primary / sidearm', [...BINDINGS.slot1, ...BINDINGS.slot2]],
  ['Buy menu', BINDINGS.buyMenu],
  ['Plant / defuse (hold)', BINDINGS.use],
  ['Scoreboard (online)', ['Tab']],
  ['Pause', ['Esc']],
];

export function PauseMenu({ online, drill = false }: { online: boolean; drill?: boolean }) {
  const session = useUi((s) => s.session);
  const setSettingsOpen = useUi((s) => s.setSettingsOpen);
  const setScreen = useUi((s) => s.setScreen);
  return (
    <div className="overlay pause">
      <div className="panel">
        <h2>{online ? 'Match in progress' : drill ? 'Bomb drill' : 'Practice range'}</h2>
        <p className="hint">
          {online
            ? 'The match keeps running while this menu is open. Click Resume to capture the mouse.'
            : drill
              ? 'Solo bomb rounds on Saltworks: buy during the buy phase, carry the bomb to site A or B and hold E to plant. The round clock keeps running while paused.'
              : 'Click Resume to capture the mouse. Shoot the orange targets; they get back up after two seconds. Press B for any weapon, free.'}
        </p>
        <nav className="menu">
          <button className="btn btn-primary" onClick={() => void session?.requestLock()}>
            Resume
          </button>
          <button className="btn" onClick={() => setSettingsOpen(true)}>
            Settings
          </button>
          {online ? (
            <button className="btn" onClick={() => net.send({ t: 'leaveRoom' })}>
              Leave match
            </button>
          ) : (
            <button className="btn" onClick={() => setScreen('title')}>
              Quit to title
            </button>
          )}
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
