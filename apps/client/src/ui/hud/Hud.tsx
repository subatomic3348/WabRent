import { useEffect, useState } from 'react';
import { removeKill, useHud, type KillFeedEntry } from '../../stores/hud';
import { useSettings } from '../../stores/settings';
import { Crosshair } from './Crosshair';
import { MatchEnd, Scoreboard, TeamScore } from './MatchHud';
import { useNet } from '../../net/client';

function Health() {
  const health = useHud((s) => s.health);
  const max = useHud((s) => s.maxHealth);
  const segments = 10;
  const filled = Math.ceil((health / max) * segments);
  return (
    <div className={`hud-health ${health <= 30 ? 'low' : ''}`}>
      <span className="hud-label">HP</span>
      <span className="hud-big">{health}</span>
      <span className="segments">
        {Array.from({ length: segments }, (_, i) => (
          <i key={i} className={i < filled ? 'on' : ''} />
        ))}
      </span>
    </div>
  );
}

function ReloadBar() {
  const reload = useHud((s) => s.reload);
  if (!reload) return null;
  const elapsed = Math.max(0, performance.now() - reload.start);
  return (
    <div className="reload">
      <span>Reloading</span>
      <div className="reload-track">
        <div
          key={reload.start}
          className="reload-fill"
          style={{ animationDuration: `${reload.duration}ms`, animationDelay: `-${elapsed}ms` }}
        />
      </div>
    </div>
  );
}

function Ammo() {
  const ammo = useHud((s) => s.ammo);
  const reserve = useHud((s) => s.reserve);
  const mag = useHud((s) => s.magazine);
  const name = useHud((s) => s.weaponName);
  const sprinting = useHud((s) => s.sprinting);
  return (
    <div className={`hud-ammo ${ammo <= Math.ceil(mag * 0.2) ? 'low' : ''}`}>
      <ReloadBar />
      <div>
        <span className="hud-big">{ammo}</span>
        <span className="hud-reserve">/ {reserve}</span>
      </div>
      <div className="hud-weapon">
        {name}
        {sprinting && <em> · sprinting</em>}
        {ammo === 0 && reserve === 0 && <em> · out of ammo</em>}
      </div>
    </div>
  );
}

function HitMarker() {
  const marker = useHud((s) => s.hitMarker);
  if (marker.seq === 0) return null;
  return (
    <div key={marker.seq} className={`hitmarker ${marker.kind}`}>
      <i />
      <i />
      <i />
      <i />
    </div>
  );
}

function FeedItem({ entry }: { entry: KillFeedEntry }) {
  useEffect(() => {
    const t = setTimeout(() => removeKill(entry.id), 4000);
    return () => clearTimeout(t);
  }, [entry.id]);
  return (
    <li>
      <b className={entry.killerSide}>{entry.killer}</b>
      <span className="feed-weapon">[{entry.weapon}]</span>
      {entry.headshot && <span className="feed-head">HEADSHOT</span>}
      <b className={entry.victimSide}>{entry.victim}</b>
    </li>
  );
}

function KillFeed() {
  const feed = useHud((s) => s.killFeed);
  return (
    <ul className="killfeed">
      {feed.map((k) => (
        <FeedItem key={k.id} entry={k} />
      ))}
    </ul>
  );
}

function DamageFlash() {
  const n = useHud((s) => s.damageFlash);
  if (n === 0) return null;
  return <div key={n} className="damage-flash" />;
}

function DeathBanner() {
  const alive = useHud((s) => s.alive);
  const cause = useHud((s) => s.deathCause);
  const respawnAt = useHud((s) => s.respawnAt);
  const [, force] = useState(0);
  useEffect(() => {
    if (alive) return;
    const t = setInterval(() => force((x) => x + 1), 250);
    return () => clearInterval(t);
  }, [alive]);
  if (alive) return null;
  const secs = Math.max(0, Math.ceil((respawnAt - performance.now()) / 1000));
  return (
    <div className="death-banner">
      <h2>{cause ?? 'Eliminated'}</h2>
      <p>Respawning in {secs}</p>
    </div>
  );
}

function Fps({ online }: { online: boolean }) {
  const show = useSettings((s) => s.showFps);
  const fps = useHud((s) => s.fps);
  const rtt = useNet((s) => s.rtt);
  const status = useNet((s) => s.status);
  return (
    <div className="fps">
      {show && <span>{fps} FPS</span>}
      {online && show && <span> · {rtt} ms</span>}
      {online && status === 'reconnecting' && <span className="warn"> · connection lost, reconnecting…</span>}
    </div>
  );
}

export function Hud({ online = false }: { online?: boolean }) {
  return (
    <div className="hud">
      {online && <TeamScore />}
      {online && <Scoreboard />}
      {online && <MatchEnd />}
      <div className="hud-center">
        <Crosshair />
        <HitMarker />
      </div>
      <KillFeed />
      <Health />
      <Ammo />
      <Fps online={online} />
      <DamageFlash />
      <DeathBanner />
    </div>
  );
}
