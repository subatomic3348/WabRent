import { useHud } from '../../stores/hud';
import { useSettings } from '../../stores/settings';

/** Drawn with plain divs in CSS pixels so it stays crisp regardless of the game's pixel size. */
export function Crosshair() {
  const c = useSettings((s) => s.crosshair);
  const scoped = useHud((s) => s.scoped);
  const alive = useHud((s) => s.alive);
  const outline = c.outline ? '0 0 0 1px rgba(0,0,0,0.85)' : 'none';
  const bar = (x: number, y: number, w: number, h: number) => (
    <i
      style={{
        left: x,
        top: y,
        width: w,
        height: h,
        background: c.color,
        boxShadow: outline,
      }}
    />
  );
  const t = c.thickness;
  const half = Math.floor(t / 2);
  if (scoped || !alive) return null;
  return (
    <div className="crosshair" aria-hidden>
      {c.size > 0 && (
        <>
          {bar(-half, -c.gap - c.size, t, c.size)}
          {bar(-half, c.gap + (t % 2), t, c.size)}
          {bar(-c.gap - c.size, -half, c.size, t)}
          {bar(c.gap + (t % 2), -half, c.size, t)}
        </>
      )}
      {c.dot && bar(-half, -half, t, t)}
    </div>
  );
}
