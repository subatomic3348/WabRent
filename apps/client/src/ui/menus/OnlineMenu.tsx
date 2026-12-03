import { useState } from 'react';
import { net, useNet } from '../../net/client';
import { useSettings } from '../../stores/settings';
import { useUi } from '../../stores/ui';

/** Name entry, then create a private room or join one by its five-letter code. */
export function OnlineMenu() {
  const status = useNet((s) => s.status);
  const error = useNet((s) => s.error);
  const savedName = useSettings((s) => s.playerName);
  const [name, setName] = useState(savedName);
  const [code, setCode] = useState(() => new URLSearchParams(location.search).get('room')?.toUpperCase() ?? '');
  const validName = name.trim().length >= 1 && name.trim().length <= 16;
  const busy = status === 'connecting' || status === 'reconnecting';

  const connectThen = (msg: Parameters<typeof net.send>[0]) => {
    const trimmed = name.trim();
    useSettings.getState().set({ playerName: trimmed });
    if (useNet.getState().status === 'online') {
      net.send(msg);
      return;
    }
    net.connect(trimmed);
    const unsub = useNet.subscribe((s) => {
      if (s.status === 'online') {
        unsub();
        net.send(msg);
      } else if (s.status === 'offline') unsub();
    });
  };

  return (
    <div className="title-screen">
      <div className="title-bg" />
      <div className="title-content">
        <h1 className="screen-title">Play online</h1>
        <label className="field">
          <span>Your name</span>
          <input value={name} maxLength={16} onChange={(e) => setName(e.target.value)} placeholder="Name (1-16 characters)" />
        </label>
        <nav className="menu">
          <button className="btn btn-primary" disabled={!validName || busy} onClick={() => connectThen({ t: 'createRoom', settings: {} })}>
            Create private room
          </button>
        </nav>
        <div className="join-row">
          <input
            className="code-input"
            value={code}
            maxLength={5}
            placeholder="CODE"
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
          />
          <button className="btn" disabled={!validName || code.length !== 5 || busy} onClick={() => connectThen({ t: 'joinRoom', code })}>
            Join room
          </button>
        </div>
        {busy && <p className="hint">Connecting to the server…</p>}
        {error && <p className="error-box">{error}</p>}
        <nav className="menu">
          <button
            className="btn btn-small"
            onClick={() => {
              net.disconnect();
              useUi.getState().setScreen('title');
            }}
          >
            Back
          </button>
        </nav>
      </div>
    </div>
  );
}
