import * as THREE from 'three';
import {
  bombsites,
  buyBlocker,
  DEG,
  eyeHeight,
  parseMap,
  shopIsFree,
  type MapData,
  type PlayerState,
  type RoundEndReason,
  type SimEvent,
  type SimWorld,
  type WeaponClass,
} from '@pixelstrike/sim';
import { BUILTIN_MAPS, MATERIALS, PREFABS, resolveEnvironment, SHOP, WEAPONS } from '@pixelstrike/content';
import { BombView } from '../render/bomb-view';
import { useUi } from '../stores/ui';
import { AudioEngine } from '../engine/audio';
import { InputController } from '../engine/input';
import { FixedLoop } from '../engine/loop';
import { PixelRenderer } from '../engine/renderer';
import { Effects } from '../render/effects';
import { EnvironmentView } from '../render/environment';
import { HumanoidViews, type HumanoidState } from '../render/humanoids';
import { buildMapGroup, disposeGroup } from '../render/map-builder';
import { MaterialLibrary } from '../render/textures';
import { Viewmodel } from '../render/viewmodel';
import { patchHud, pushKill, showBanner, useHud, type LoadoutSlot, type Side } from '../stores/hud';
import { useSettings } from '../stores/settings';
import type { PlayerInput } from '@pixelstrike/sim';

interface Snapshot {
  pos: THREE.Vector3;
  recoilPitch: number;
  recoilYaw: number;
  eye: number;
}

export function loadMap(mapId: string): MapData {
  const parsed = parseMap(BUILTIN_MAPS[mapId], {
    knownPrefabs: new Set(PREFABS.keys()),
    knownMaterials: new Set(MATERIALS.keys()),
  });
  if (!parsed.ok) throw new Error(`Map ${mapId} is invalid:\n${parsed.errors.join('\n')}`);
  return parsed.map;
}

/**
 * Presents a simulation world: camera, rendering, viewmodel, effects, audio and HUD.
 * Subclasses decide where the truth comes from: a local world (practice) or a server
 * with client-side prediction (online).
 */
export abstract class BaseSession {
  abstract readonly world: SimWorld;
  /** The player this client controls (predicted when online). */
  abstract readonly player: PlayerState;
  readonly input: InputController;
  protected readonly renderer: PixelRenderer;
  protected readonly scene = new THREE.Scene();
  protected readonly camera = new THREE.PerspectiveCamera(75, 1, 0.05, 1000);
  protected readonly audio = new AudioEngine();
  protected readonly effects: Effects;
  protected readonly humanoids: HumanoidViews;
  private readonly loop: FixedLoop;
  private readonly materials = new MaterialLibrary(MATERIALS);
  private readonly mapGroup: THREE.Group;
  private readonly env: EnvironmentView;
  private readonly viewmodel = new Viewmodel();
  private prev: Snapshot | null = null;
  private cur: Snapshot | null = null;
  /** Visual-only offset that hides small prediction corrections by blending them out over a few frames. */
  protected correction = new THREE.Vector3();
  private smoothEye = 1.62;
  private smoothY = 0;
  private lastYaw = 0;
  private lastPitch = 0;
  private fpsFrames = 0;
  private fpsTime = 0;
  private unsubscribe: (() => void)[] = [];
  private readonly tmp = new THREE.Vector3();
  private readonly bombView: BombView | null;
  private zoom = 1;
  private teleported = false;
  private actionTickTimer = 0;

  constructor(
    container: HTMLElement,
    protected readonly map: MapData,
    tickRate: number,
  ) {
    this.renderer = new PixelRenderer(container);
    this.renderer.onResize = (w, h) => {
      this.camera.aspect = w / h;
      this.applyFov();
      this.viewmodel.setAspect(w / h);
    };
    this.renderer.resize();
    this.mapGroup = buildMapGroup(map, PREFABS, this.materials);
    this.scene.add(this.mapGroup);
    this.env = new EnvironmentView(this.scene);
    this.effects = new Effects(this.scene);
    this.humanoids = new HumanoidViews(this.scene);
    const sites = bombsites({ map } as SimWorld);
    this.bombView = sites.length > 0 ? new BombView(this.scene, sites) : null;
    this.scene.add(this.camera);

    this.input = new InputController(this.renderer.canvas, {
      getSensitivity: () => useSettings.getState().sensitivity,
      getInvertY: () => useSettings.getState().invertY,
      onLockChange: (locked) => patchHud({ pointerLocked: locked }),
      onBuyMenu: () => this.openBuyMenu(),
    });
    this.applySettings(useSettings.getState());
    this.unsubscribe.push(useSettings.subscribe((s) => this.applySettings(s)));
    this.loop = new FixedLoop(tickRate, () => this.tick(), (a, dt) => this.frame(a, dt));
  }

  /** Call at the end of a subclass constructor, once `player` exists. */
  protected ready(): void {
    this.input.setView(this.player.yaw, this.player.pitch);
    this.cur = this.snapshot();
    this.prev = this.snapshot();
    this.smoothY = this.player.pos.y;
    useHud.setState({
      maxHealth: this.player.maxHealth,
      deathCause: null,
      reload: null,
      action: null,
      killFeed: [],
      match: null,
      banner: null,
      roundBased: !this.world.rules.respawn,
    });
    this.syncHud();
  }

  start(): void {
    this.audio.resume();
    this.loop.start();
  }

  requestLock(): Promise<boolean> {
    this.audio.resume();
    return this.input.requestLock();
  }

  /** Opens the buy menu (releasing the mouse) if buying is possible right now. */
  openBuyMenu(): void {
    if (!useHud.getState().canBuy) {
      this.audio.denied();
      return;
    }
    useUi.getState().setBuyOpen(true);
    if (document.pointerLockElement) document.exitPointerLock();
  }

  closeBuyMenu(): void {
    useUi.getState().setBuyOpen(false);
    void this.requestLock();
  }

  /** Asks the authority (local world or server) for an item. */
  abstract buy(itemId: string): void;

  /** Why the local player can't buy an item now, for greying out the menu. Null if they can. */
  buyBlocker(itemId: string): string | null {
    const item = SHOP.get(itemId);
    if (!item) return 'Unknown item';
    return buyBlocker(this.world, this.player, item);
  }

  dispose(): void {
    this.loop.stop();
    this.bombView?.dispose();
    for (const u of this.unsubscribe) u();
    this.input.dispose();
    this.audio.dispose();
    disposeGroup(this.mapGroup);
    this.materials.dispose();
    this.env.dispose();
    this.effects.dispose();
    this.humanoids.dispose();
    this.viewmodel.dispose();
    this.renderer.dispose();
  }

  /** Advance one fixed tick with this input; return the events to present. */
  protected abstract step(input: PlayerInput): SimEvent[];
  /** Characters to draw this frame (other players or practice targets), already interpolated. */
  protected abstract humanoidStates(alpha: number): HumanoidState[];
  /** Display name and relation for kill feed entries. */
  protected abstract describe(id: string): { name: string; side: Side };

  /** Weapon a player holds, for sounds and the kill feed. */
  protected weaponOf(id: string): string | null {
    return id === this.player.id ? this.player.weapon.defId : null;
  }

  /** Current tick of the authoritative clock (fractional online). */
  protected currentTick(): number {
    return this.world.tick;
  }

  /** While dead in a round-based mode: the teammate whose view to show. */
  protected spectateTarget(): HumanoidState | null {
    return null;
  }

  private lastShotTick = -1;
  private lastShooter = '';

  private weaponClass(id: string): WeaponClass {
    const w = this.weaponOf(id);
    return (w && WEAPONS.get(w)?.class) || 'rifle';
  }

  private tick(): void {
    const wasAlive = this.player.alive;
    const events = this.step(this.input.sample());
    this.prev = this.cur;
    this.cur = this.snapshot();
    if (!wasAlive && this.player.alive) {
      this.input.setView(this.player.yaw, this.player.pitch);
      this.prev = this.cur;
      this.correction.set(0, 0, 0);
    }
    for (const e of events) this.present(e);
    if (this.teleported) {
      this.teleported = false;
      this.input.setView(this.player.yaw, this.player.pitch);
      this.cur = this.snapshot();
      this.prev = this.cur;
      this.correction.set(0, 0, 0);
    }
    this.syncHud();
  }

  private applySettings(s: ReturnType<typeof useSettings.getState>): void {
    this.renderer.setPixelSize(s.pixelSize);
    this.audio.setVolume(s.volume);
    this.applyFov();
    const preset = s.atmosphere === 'map' ? this.map.environment.preset : s.atmosphere;
    const overrides = s.atmosphere === 'map' ? this.map.environment.overrides : {};
    this.env.apply(resolveEnvironment(preset, overrides));
  }

  /** Settings store horizontal FOV; Three.js cameras take vertical FOV. Scopes divide it by their zoom. */
  private applyFov(): void {
    const h = useSettings.getState().fov * DEG;
    this.camera.fov = (2 * Math.atan(Math.tan(h / 2) / this.zoom / Math.max(0.1, this.camera.aspect))) / DEG;
    this.camera.updateProjectionMatrix();
  }

  private snapshot(): Snapshot {
    const p = this.player;
    return {
      pos: new THREE.Vector3(p.pos.x, p.pos.y, p.pos.z),
      recoilPitch: p.weapon.recoilPitch,
      recoilYaw: p.weapon.recoilYaw,
      eye: eyeHeight(p, this.world.movement),
    };
  }

  /** Turns one simulation event into sound, effects and HUD changes. */
  protected present(e: SimEvent): void {
    const me = this.player.id;
    switch (e.type) {
      case 'shot': {
        const end = new THREE.Vector3(e.end.x, e.end.y, e.end.z);
        // Pellets of one shotgun blast arrive as several shots in the same tick: one sound.
        const first = this.lastShotTick !== this.world.tick || this.lastShooter !== e.shooterId;
        this.lastShotTick = this.world.tick;
        this.lastShooter = e.shooterId;
        if (e.shooterId === me) {
          if (first) this.viewmodel.onShot();
          if (first) this.audio.gunshot(undefined, this.weaponClass(me));
          this.effects.tracer(this.muzzleWorld(), end);
        } else {
          if (first) this.audio.gunshot({ x: e.origin.x, z: e.origin.z }, this.weaponClass(e.shooterId));
          const from = new THREE.Vector3(e.origin.x, e.origin.y - 0.15, e.origin.z);
          this.effects.tracer(from.lerp(end, 0.02), end);
        }
        if (e.hit === 'world') {
          this.effects.impact(end, e.normal ? new THREE.Vector3(e.normal.x, e.normal.y, e.normal.z) : null);
        }
        break;
      }
      case 'hit': {
        this.humanoids.hit(e.targetId);
        if (e.shooterId !== me) break;
        const kind = e.killed ? 'kill' : e.zone === 'head' ? 'head' : 'hit';
        useHud.setState((s) => ({ hitMarker: { seq: s.hitMarker.seq + 1, kind } }));
        this.audio.hit(kind);
        if (e.targetKind === 'dummy' && e.killed) {
          pushKill({
            killer: 'You',
            killerSide: 'self',
            victim: 'Training dummy',
            victimSide: 'enemy',
            weapon: WEAPONS.get(this.player.weapon.defId)?.name ?? '',
            headshot: e.zone === 'head',
          });
        }
        break;
      }
      case 'dryFire':
        if (e.playerId === me) this.audio.dryFire();
        break;
      case 'reloadStart':
        if (e.playerId !== me) break;
        this.audio.reload(e.duration);
        useHud.setState({ reload: { start: performance.now(), duration: e.duration * 1000 } });
        break;
      case 'reloadEnd':
        if (e.playerId === me) useHud.setState({ reload: null });
        break;
      case 'footstep':
        this.audio.footstep(e.playerId === me ? undefined : { x: e.pos.x, z: e.pos.z });
        break;
      case 'jump':
        if (e.playerId === me) this.audio.jump();
        break;
      case 'land':
        if (e.playerId === me) this.audio.land(e.speed);
        break;
      case 'damage':
        if (e.playerId === me) {
          this.audio.hurt();
          useHud.setState((s) => ({ damageFlash: s.damageFlash + 1 }));
        }
        break;
      case 'death': {
        if (e.playerId === me) {
          const cause =
            e.cause === 'fall'
              ? 'Fall damage'
              : e.cause === 'out_of_bounds'
                ? 'Fell out of the map'
                : e.killerId
                  ? `Eliminated by ${this.describe(e.killerId).name}`
                  : 'Eliminated';
          useHud.setState({
            deathCause: e.cause === 'bomb' ? 'Caught in the blast' : cause,
            reload: null,
            action: null,
            respawnAt: performance.now() + this.world.rules.respawnSeconds * 1000,
          });
        }
        if ((e.cause === 'weapon' && e.killerId) || e.cause === 'bomb') {
          const killer = e.killerId ? this.describe(e.killerId) : { name: 'Bomb', side: 'enemy' as Side };
          const victim = this.describe(e.playerId);
          const weapon = e.killerId ? this.weaponOf(e.killerId) : null;
          pushKill({
            killer: killer.name,
            killerSide: killer.side,
            victim: victim.name,
            victimSide: victim.side,
            weapon: e.cause === 'bomb' ? 'Explosion' : ((weapon && WEAPONS.get(weapon)?.name) ?? ''),
            headshot: e.headshot,
          });
        }
        break;
      }
      case 'respawn':
        break;
      case 'equip':
        if (e.playerId !== me) break;
        this.viewmodel.onEquip(WEAPONS.get(e.weaponId)?.equipTime ?? 0.5);
        this.audio.equip();
        useHud.setState({ reload: null });
        break;
      case 'buy':
        if (e.playerId === me) this.audio.buy();
        break;
      case 'actionStart':
        if (e.playerId !== me) break;
        useHud.setState({
          action: {
            kind: e.kind,
            start: performance.now(),
            duration: (this.player.action?.duration ?? (e.kind === 'plant' ? 4 : 7)) * 1000,
          },
        });
        break;
      case 'actionCancel':
        if (e.playerId === me) useHud.setState({ action: null });
        break;
      case 'bombPickup':
        if (e.playerId === me) {
          this.audio.bombPickup();
          showBanner('You have the bomb', 'Plant it on a site: hold E', 'neutral');
        }
        break;
      case 'bombDrop':
        break;
      case 'bombPlanted': {
        if (e.playerId === me) useHud.setState({ action: null });
        const good = this.player.team === 'attack';
        showBanner(`Bomb planted at ${e.siteLabel}`, good ? 'Defend it until it detonates' : 'Find it and defuse it: hold E', good ? 'good' : 'bad');
        this.audio.stinger(good);
        break;
      }
      case 'bombDefused':
        if (e.playerId === me) useHud.setState({ action: null });
        break;
      case 'bombExploded':
        this.bombView?.explode(e.pos);
        this.audio.explosion({ x: e.pos.x, z: e.pos.z });
        break;
      case 'roundStart':
        this.teleported = true;
        useHud.setState({ action: null, reload: null, deathCause: null });
        showBanner(`Round ${e.round}`, 'Buy phase: press B to buy', 'neutral');
        break;
      case 'buyEnd':
        if (useUi.getState().buyOpen) this.closeBuyMenu();
        break;
      case 'roundEnd': {
        const won = e.winner === this.player.team;
        showBanner(won ? 'Round won' : 'Round lost', REASONS[e.reason](e.winner), won ? 'good' : 'bad');
        this.audio.stinger(won);
        break;
      }
      case 'sidesSwapped':
        showBanner('Half time', `Sides swapped: you are now ${this.player.team === 'attack' ? 'attacking' : 'defending'}`, 'neutral');
        break;
    }
  }

  private loadoutKey = '';

  private syncHud(): void {
    const p = this.player;
    const def = WEAPONS.get(p.weapon.defId);
    const m = this.world.match;
    const anyItem = [...SHOP.keys()].some((id) => this.buyBlocker(id) === null);
    patchHud({
      health: Math.max(0, p.health),
      armor: p.armor,
      alive: p.alive,
      ammo: p.weapon.ammo,
      reserve: p.weapon.reserve,
      magazine: def?.magazine ?? 0,
      weaponName: def?.name ?? '',
      sprinting: p.sprinting,
      scoped: p.scoped,
      hasBomb: p.hasBomb,
      canBuy: p.alive && (m?.mode === 'bomb' ? m.phase === 'buy' && anyItem : m?.phase !== 'ended'),
      freeBuy: shopIsFree(this.world),
      money: m?.mode === 'bomb' ? (m.money[p.id] ?? 0) : null,
    });
    // The loadout list only changes on buy/switch, so compare a cheap key before touching React.
    const slots: LoadoutSlot[] = [p.weapon, p.holstered]
      .flatMap((w) => (w ? [w] : []))
      .map((w) => {
        const d = WEAPONS.get(w.defId);
        return { slot: d?.class === 'pistol' ? 2 : 1, name: d?.name ?? w.defId, active: w === p.weapon } as LoadoutSlot;
      })
      .sort((a, b) => a.slot - b.slot);
    const key = JSON.stringify(slots);
    if (key !== this.loadoutKey) {
      this.loadoutKey = key;
      useHud.setState({ loadout: slots });
    }
    if (!p.action && useHud.getState().action) useHud.setState({ action: null });
  }

  private muzzleWorld(): THREE.Vector3 {
    const ndc = this.viewmodel.muzzleNdc(new THREE.Vector3());
    this.camera.updateMatrixWorld();
    ndc.z = 0.5;
    const p = ndc.unproject(this.camera);
    const dir = p.sub(this.camera.position).normalize();
    return this.camera.position.clone().addScaledVector(dir, 0.6);
  }

  protected frame(alpha: number, dt: number): void {
    const p = this.player;
    if (!this.prev || !this.cur) return;
    this.correction.multiplyScalar(Math.exp(-dt * 12));
    const pos = this.tmp.copy(this.prev.pos).lerp(this.cur.pos, alpha).add(this.correction);

    // Smooth stair steps and crouch transitions so the camera never snaps.
    const stepUp = pos.y - this.smoothY;
    if (p.grounded && stepUp > 0 && stepUp < 0.6) this.smoothY += stepUp * Math.min(1, dt * 18);
    else this.smoothY = pos.y;
    this.smoothEye += (this.cur.eye - this.smoothEye) * Math.min(1, dt * 14);

    const recoilPitch = this.prev.recoilPitch + (this.cur.recoilPitch - this.prev.recoilPitch) * alpha;
    const recoilYaw = this.prev.recoilYaw + (this.cur.recoilYaw - this.prev.recoilYaw) * alpha;
    let humanoids = this.humanoidStates(alpha);
    const spec = p.alive ? null : this.spectateTarget();
    this.camera.rotation.order = 'YXZ';
    if (spec) {
      // Dead in a round-based mode: watch through a living teammate's eyes.
      const eye = spec.crouching ? this.world.movement.crouchEye : this.world.movement.standEye;
      this.camera.position.set(spec.x, spec.y + eye, spec.z);
      this.camera.rotation.set(spec.pitch, spec.yaw, 0);
      humanoids = humanoids.filter((h) => h.id !== spec.id);
    } else {
      this.camera.position.set(pos.x, this.smoothY + this.smoothEye, pos.z);
      this.camera.rotation.set(this.input.pitch + recoilPitch * DEG, this.input.yaw - recoilYaw * DEG, 0);
    }
    patchHud({ spectating: spec ? (spec.label ?? 'teammate') : null });
    this.audio.setListener(this.camera.position.x, this.camera.position.z, this.camera.rotation.y);

    const def = WEAPONS.get(p.weapon.defId)!;
    this.viewmodel.setWeapon(def.class);
    const zoom = p.scoped && def.scope ? def.scope.zoom : 1;
    if (zoom !== this.zoom) {
      this.zoom = zoom;
      this.applyFov();
    }
    if (p.action) {
      this.actionTickTimer -= dt;
      if (this.actionTickTimer <= 0) {
        this.actionTickTimer = 0.35;
        this.audio.actionTick();
      }
    }
    const m = this.world.match;
    if (this.bombView) {
      const bomb = m?.mode === 'bomb' ? m.bomb : null;
      const secondsLeft = m?.mode === 'bomb' && m.phase === 'planted' ? (m.phaseEndTick - this.currentTick()) / this.world.tickRate : 99;
      if (this.bombView.update(bomb, secondsLeft, dt) && bomb?.pos) {
        this.audio.bombBeep({ x: bomb.pos.x, z: bomb.pos.z }, secondsLeft < 10);
      }
    }
    const reloading = p.weapon.reloadTimer > 0;
    this.viewmodel.update(dt, {
      speed: Math.hypot(p.vel.x, p.vel.z),
      grounded: p.grounded,
      sprinting: p.sprinting,
      crouching: p.crouching,
      reload: reloading ? 1 - p.weapon.reloadTimer / def.reloadTime : null,
      scoped: p.scoped,
      lookDx: this.input.yaw - this.lastYaw,
      lookDy: this.input.pitch - this.lastPitch,
    });
    this.viewmodel.scene.visible = p.alive;
    this.lastYaw = this.input.yaw;
    this.lastPitch = this.input.pitch;

    this.humanoids.update(humanoids, dt);
    this.effects.update(dt);
    this.env.follow(this.camera);
    this.renderer.render(this.scene, this.camera, { scene: this.viewmodel.scene, camera: this.viewmodel.camera });

    this.fpsFrames++;
    this.fpsTime += dt;
    if (this.fpsTime >= 0.5) {
      patchHud({ fps: Math.round(this.fpsFrames / this.fpsTime) });
      this.fpsFrames = 0;
      this.fpsTime = 0;
    }
  }
}

const TEAM_NAMES = { attack: 'Attackers', defend: 'Defenders' } as const;
const REASONS: Record<RoundEndReason, (winner: 'attack' | 'defend') => string> = {
  elimination: (w) => `${TEAM_NAMES[w]} eliminated the other team`,
  time: () => 'Time ran out before the bomb was planted',
  detonated: () => 'The bomb detonated',
  defused: () => 'The bomb was defused',
};
