import * as THREE from 'three';
import { DEG, eyeHeight, parseMap, type MapData, type PlayerState, type SimEvent, type SimWorld } from '@pixelstrike/sim';
import { BUILTIN_MAPS, MATERIALS, PREFABS, resolveEnvironment, WEAPONS } from '@pixelstrike/content';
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
import { patchHud, pushKill, useHud, type Side } from '../stores/hud';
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
    this.scene.add(this.camera);

    this.input = new InputController(this.renderer.canvas, {
      getSensitivity: () => useSettings.getState().sensitivity,
      getInvertY: () => useSettings.getState().invertY,
      onLockChange: (locked) => patchHud({ pointerLocked: locked }),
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
    const def = WEAPONS.get(this.player.weapon.defId)!;
    useHud.setState({
      health: this.player.health,
      maxHealth: this.player.maxHealth,
      alive: true,
      deathCause: null,
      weaponName: def.name,
      ammo: this.player.weapon.ammo,
      magazine: def.magazine,
      reserve: this.player.weapon.reserve,
      reload: null,
      killFeed: [],
      match: null,
    });
  }

  start(): void {
    this.audio.resume();
    this.loop.start();
  }

  requestLock(): Promise<boolean> {
    this.audio.resume();
    return this.input.requestLock();
  }

  dispose(): void {
    this.loop.stop();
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

  /** Settings store horizontal FOV; Three.js cameras take vertical FOV. */
  private applyFov(): void {
    const h = useSettings.getState().fov * DEG;
    this.camera.fov = (2 * Math.atan(Math.tan(h / 2) / Math.max(0.1, this.camera.aspect))) / DEG;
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
        if (e.shooterId === me) {
          this.viewmodel.onShot();
          this.audio.gunshot();
          this.effects.tracer(this.muzzleWorld(), end);
        } else {
          this.audio.gunshot({ x: e.origin.x, z: e.origin.z });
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
            deathCause: cause,
            reload: null,
            respawnAt: performance.now() + this.world.rules.respawnSeconds * 1000,
          });
        }
        if (e.cause === 'weapon' && e.killerId) {
          const killer = this.describe(e.killerId);
          const victim = this.describe(e.playerId);
          pushKill({
            killer: killer.name,
            killerSide: killer.side,
            victim: victim.name,
            victimSide: victim.side,
            weapon: WEAPONS.get(this.player.weapon.defId)?.name ?? '',
            headshot: e.headshot,
          });
        }
        break;
      }
      case 'respawn':
        break;
    }
  }

  private syncHud(): void {
    const p = this.player;
    patchHud({
      health: Math.max(0, p.health),
      alive: p.alive,
      ammo: p.weapon.ammo,
      reserve: p.weapon.reserve,
      sprinting: p.sprinting,
    });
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
    this.camera.position.set(pos.x, this.smoothY + this.smoothEye, pos.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.set(this.input.pitch + recoilPitch * DEG, this.input.yaw - recoilYaw * DEG, 0);
    this.audio.setListener(pos.x, pos.z, this.input.yaw);

    const def = WEAPONS.get(p.weapon.defId)!;
    const reloading = p.weapon.reloadTimer > 0;
    this.viewmodel.update(dt, {
      speed: Math.hypot(p.vel.x, p.vel.z),
      grounded: p.grounded,
      sprinting: p.sprinting,
      crouching: p.crouching,
      reload: reloading ? 1 - p.weapon.reloadTimer / def.reloadTime : null,
      lookDx: this.input.yaw - this.lastYaw,
      lookDy: this.input.pitch - this.lastPitch,
    });
    this.viewmodel.scene.visible = p.alive;
    this.lastYaw = this.input.yaw;
    this.lastPitch = this.input.pitch;

    this.humanoids.update(this.humanoidStates(alpha), dt);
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
