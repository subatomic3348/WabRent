import type { ReactNode } from 'react';
import { ENVIRONMENTS } from '@pixelstrike/content';
import { useSettings } from '../../stores/settings';
import { useUi } from '../../stores/ui';
import { Crosshair } from '../hud/Crosshair';

const SWATCHES = ['#3ee6c4', '#ffffff', '#ffd34d', '#ff4fd8', '#7cff4f', '#ff4d4d'];

function Row({ label, value, children }: { label: string; value?: ReactNode; children: ReactNode }) {
  return (
    <label className="setting-row">
      <span className="setting-label">{label}</span>
      <span className="setting-control">{children}</span>
      <span className="setting-value">{value}</span>
    </label>
  );
}

function Slider(props: { value: number; min: number; max: number; step: number; onChange: (v: number) => void }) {
  return (
    <input
      type="range"
      min={props.min}
      max={props.max}
      step={props.step}
      value={props.value}
      onChange={(e) => props.onChange(Number(e.target.value))}
    />
  );
}

export function SettingsPanel() {
  const s = useSettings();
  const close = () => useUi.getState().setSettingsOpen(false);
  const ch = s.crosshair;
  return (
    <div className="overlay settings" onKeyDown={(e) => e.key === 'Escape' && close()}>
      <div className="panel panel-wide">
        <header className="panel-header">
          <h2>Settings</h2>
          <button className="btn btn-small" onClick={close}>
            Close
          </button>
        </header>
        <div className="settings-grid">
          <section>
            <h3>Controls</h3>
            <Row label="Mouse sensitivity" value={s.sensitivity.toFixed(2)}>
              <Slider min={0.2} max={8} step={0.05} value={s.sensitivity} onChange={(v) => s.set({ sensitivity: v })} />
            </Row>
            <Row label="Invert vertical look">
              <input type="checkbox" checked={s.invertY} onChange={(e) => s.set({ invertY: e.target.checked })} />
            </Row>
            <h3>Video</h3>
            <Row label="Field of view" value={`${s.fov}°`}>
              <Slider min={70} max={120} step={1} value={s.fov} onChange={(v) => s.set({ fov: v })} />
            </Row>
            <Row label="Pixel size" value={`${s.pixelSize}x`}>
              <Slider min={1} max={6} step={1} value={s.pixelSize} onChange={(v) => s.set({ pixelSize: v })} />
            </Row>
            <Row label="Atmosphere">
              <select value={s.atmosphere} onChange={(e) => s.set({ atmosphere: e.target.value })}>
                <option value="map">Map default</option>
                {[...ENVIRONMENTS.keys()].map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
            </Row>
            <Row label="Show FPS">
              <input type="checkbox" checked={s.showFps} onChange={(e) => s.set({ showFps: e.target.checked })} />
            </Row>
            <h3>Audio</h3>
            <Row label="Master volume" value={`${Math.round(s.volume * 100)}%`}>
              <Slider min={0} max={1} step={0.05} value={s.volume} onChange={(v) => s.set({ volume: v })} />
            </Row>
          </section>
          <section>
            <h3>Crosshair</h3>
            <div className="crosshair-preview">
              <Crosshair />
            </div>
            <Row label="Colour">
              <span className="swatches">
                {SWATCHES.map((c) => (
                  <button
                    key={c}
                    className={`swatch ${ch.color === c ? 'active' : ''}`}
                    style={{ background: c }}
                    onClick={(e) => {
                      e.preventDefault();
                      s.setCrosshair({ color: c });
                    }}
                    aria-label={`Crosshair colour ${c}`}
                  />
                ))}
              </span>
            </Row>
            <Row label="Length" value={ch.size}>
              <Slider min={0} max={14} step={1} value={ch.size} onChange={(v) => s.setCrosshair({ size: v })} />
            </Row>
            <Row label="Gap" value={ch.gap}>
              <Slider min={0} max={12} step={1} value={ch.gap} onChange={(v) => s.setCrosshair({ gap: v })} />
            </Row>
            <Row label="Thickness" value={ch.thickness}>
              <Slider min={1} max={5} step={1} value={ch.thickness} onChange={(v) => s.setCrosshair({ thickness: v })} />
            </Row>
            <Row label="Centre dot">
              <input type="checkbox" checked={ch.dot} onChange={(e) => s.setCrosshair({ dot: e.target.checked })} />
            </Row>
            <Row label="Outline">
              <input type="checkbox" checked={ch.outline} onChange={(e) => s.setCrosshair({ outline: e.target.checked })} />
            </Row>
            <button className="btn btn-small reset" onClick={() => s.reset()}>
              Reset all to defaults
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
