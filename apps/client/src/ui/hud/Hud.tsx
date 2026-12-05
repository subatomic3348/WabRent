import { useEffect, useState } from 'react';
import { removeKill, useHud, type KillFeedEntry } from '../../stores/hud';
import { useSettings } from '../../stores/settings';
import { Crosshair } from './Crosshair';
import { MatchEnd, Scoreboard, TeamScore } from './MatchHud';
import { BuyMenu } from './BuyMenu';
import { useNet } from '../../net/client';

function Health() {
  const health = useHud((s) => s.health);
  const max = useHud((s) => s.maxHealth);
  const armor = useHud((s) => s.armor);
  const money = useHud((s) => s.money);
  const segments = 10;
  const filled = Math.ceil((health / max) * segments);
  return (
    <div className={`hud-health ${health <= 30 ? 'low' : ''}`}>
      {money !== null && <span className="hud-money">¤ {money}</span>}
      <span className="hud-label">HP</span>
      <span className="hud-big">{health}</span>
      <span className="segments">
        {Array.from({ length: segments }, (_, i) => (
          <i key={i} className={i < filled ? 'on' : ''} />
        ))}
      </span>
      {armor > 0 && <span className="hud-armor">AR {armor}</span>}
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
      <Loadout />
    </div>
  );
}

function Loadout() {
  const loadout = useHud((s) => s.loadout);
  const hasBomb = useHud((s) => s.hasBomb);
  return (
    <ul className="loadout">
      {loadout.map((l) => (
        <li key={l.slot} className={l.active ? 'active' : ''}>
          <b>{l.slot}</b> {l.name}
        </li>
      ))}
      {hasBomb && <li className="bomb">BOMB · hold E on a site</li>}
    </ul>
  );
}

function ActionBar() {
  const action = useHud((s) => s.action);
  if (!action) return null;
  const elapsed = Math.max(0, performance.now() - action.start);
  return (
    <div className="action-bar">
      <span>{action.kind === 'plant' ? 'Planting the bomb' : 'Defusing'}</span>
      <div className="reload-track">
        <div
          key={action.start}
          className="reload-fill"
          style={{ animationDuration: `${action.duration}ms`, animationDelay: `-${elapsed}ms` }}
        />
      </div>
    </div>
  );
}

function ScopeOverlay() {
  const scoped = useHud((s) => s.scoped);
  if (!scoped) return null;
  return (
    <div className="scope">
      <i className="h" />
      <i className="v" />
    </div>
  );
}

function RoundBanner() {
  const banner = useHud((s) => s.banner);
  const [visible, setVisible] = useState<number | null>(null);
  useEffect(() => {
    if (!banner) return;
    setVisible(banner.seq);
    const t = setTimeout(() => setVisible(null), 3200);
    return () => clearTimeout(t);
  }, [banner]);
  if (!banner || visible !== banner.seq) return null;
  return (
    <div key={banner.seq} className={`round-banner ${banner.tone}`}>
      <h2>{banner.title}</h2>
      {banner.sub && <p>{banner.sub}</p>}
    </div>
  );
}

function BuyHint() {
  const canBuy = useHud((s) => s.canBuy);
  const phase = useHud((s) => (s.match?.mode === 'bomb' ? s.match.phase : null));
  const alive = useHud((s) => s.alive);
  if (phase !== 'buy' || !alive) return null;
  return <div className="buy-hint">{canBuy ? 'Press B to buy · movement unlocks when the round starts' : 'Waiting for the round to start'}</div>;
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
  const roundBased = useHud((s) => s.roundBased);
  const spectating = useHud((s) => s.spectating);
  const [, force] = useState(0);
  useEffect(() => {
    if (alive) return;
    const t = setInterval(() => force((x) => x + 1), 250);
    return () => clearInterval(t);
  }, [alive]);
  if (alive) return null;
  if (roundBased) {
    return (
      <div className="death-banner spectate">
        <h2>{cause ?? 'Eliminated'}</h2>
        <p>{spectating ? `Watching ${spectating} · click for the next teammate` : 'You are back next round'}</p>
      </div>
    );
  }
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
      <ScopeOverlay />
      <TeamScore />
      {online && <Scoreboard />}
      <MatchEnd online={online} />
      <div className="hud-center">
        <Crosshair />
        <HitMarker />
      </div>
      <RoundBanner />
      <BuyHint />
      <ActionBar />
      <KillFeed />
      <Health />
      <Ammo />
      <Fps online={online} />
      <DamageFlash />
      <DeathBanner />
      <BuyMenu />
    </div>
  );
}
