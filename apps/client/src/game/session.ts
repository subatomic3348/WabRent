import * as THREE from 'three';
import {
  createWorld,
  DEG,
  eyeHeight,
  parseMap,
  spawnPlayer,
  stepWorld,
  type PlayerState,
  type SimEvent,
  type SimWorld,
} from '@pixelstrike/sim';
import {
  BUILTIN_MAPS,
  MATERIALS,
  PREFABS,
  resolveEnvironment,
  SIM_CONTENT,
  WEAPONS,
  HORNET_AR,
} from '@pixelstrike/content';
import { AudioEngine } from '../engine/audio';
import { InputController } from '../engine/input';
import { FixedLoop } from '../engine/loop';
import { PixelRenderer } from '../engine/renderer';
import { DummyViews } from '../render/dummies';
import { Effects } from '../render/effects';
import { EnvironmentView } from '../render/environment';
import { buildMapGroup, disposeGroup } from '../render/map-builder';
import { MaterialLibrary } from '../render/textures';
import { Viewmodel } from '../render/viewmodel';
import { patchHud, pushKill, useHud } from '../stores/hud';
import { useSettings } from '../stores/settings';

const LOCAL_ID = 'local';

interface Snapshot {
  pos: THREE.Vector3;
  recoilPitch: number;
  recoilYaw: number;
  eye: number;
}

/**
 * Client-side game session: owns one simulation world plus everything that presents it.
 * In Milestone 1 it steps the sim locally; in Phase 2 the same structure predicts the local
 * player and applies server snapshots instead.
 */
export class GameSession {
  readonly world: SimWorld;
  readonly player: PlayerState;
  private readonly renderer: PixelRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(75, 1, 0.05, 1000);
  readonly input: InputController;
  private readonly loop: FixedLoop;
  private readonly audio = new AudioEngine();
  private readonly materials = new MaterialLibrary(MATERIALS);
  private readonly mapGroup: THREE.Group;
  private readonly env: EnvironmentView;
  private readonly viewmodel = new Viewmodel();
  private readonly effects: Effects;
  private readonly dummies: DummyViews;
  private prev: Snapshot;
  private cur: Snapshot;
  private prevDummies = new Map<string, { x: number; y: number; z: number }>();
  private smoothEye = 1.62;
  private smoothY = 0;
  private lastYaw = 0;
  private lastPitch = 0;
  private fpsFrames = 0;
  private fpsTime = 0;
  private unsubscribe: (() => void)[] = [];
  private readonly tmp = new THREE.Vector3();

  constructor(container: HTMLElement, mapId = 'test_range') {
    const parsed = parseMap(BUILTIN_MAPS[mapId], {
      knownPrefabs: new Set(PREFABS.keys()),
      knownMaterials: new Set(MATERIALS.keys()),
    });
    if (!parsed.ok) throw new Error(`Map ${mapId} is invalid:\n${parsed.errors.join('\n')}`);
    this.world = createWorld({ map: parsed.map, content: SIM_CONTENT, seed: 1337 });
    this.player = spawnPlayer(this.world, LOCAL_ID, HORNET_AR.id);

    this.renderer = new PixelRenderer(container);
    this.renderer.onResize = (w, h) => {
      this.camera.aspect = w / h;
      this.applyFov();
      this.viewmodel.setAspect(w / h);
    };
    this.renderer.resize();

    this.mapGroup = buildMapGroup(parsed.map, PREFABS, this.materials);
    this.scene.add(this.mapGroup);
    this.env = new EnvironmentView(this.scene);
    this.effects = new Effects(this.scene);
    this.dummies = new DummyViews(this.scene);
    this.scene.add(this.camera);

    const settings = useSettings.getState();
    this.input = new InputController(this.renderer.canvas, {
      getSensitivity: () => useSettings.getState().sensitivity,
      getInvertY: () => useSettings.getState().invertY,
      onLockChange: (locked) => patchHud({ pointerLocked: locked }),
    });
    this.input.setView(this.player.yaw, this.player.pitch);
    this.applySettings(settings);
    this.unsubscribe.push(useSettings.subscribe((s) => this.applySettings(s)));

    this.cur = this.snapshot();
    this.prev = this.snapshot();
    this.smoothY = this.player.pos.y;
    this.loop = new FixedLoop(this.world.tickRate, () => this.tick(), (a, dt) => this.frame(a, dt));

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
    this.dummies.dispose();
    this.viewmodel.dispose();
    this.renderer.dispose();
  }

  private applySettings(s: ReturnType<typeof useSettings.getState>): void {
    this.renderer.setPixelSize(s.pixelSize);
    this.audio.setVolume(s.volume);
    this.applyFov();
    const map = this.world.map;
    const preset = s.atmosphere === 'map' ? map.environment.preset : s.atmosphere;
    const overrides = s.atmosphere === 'map' ? map.environment.overrides : {};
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

  private tick(): void {
    this.prev = this.cur;
    this.prevDummies.clear();
    for (const d of this.world.dummies) this.prevDummies.set(d.id, { ...d.pos });

    const input = this.input.sample();
    const wasAlive = this.player.alive;
    const events = stepWorld(this.world, new Map([[LOCAL_ID, input]]));
    if (!wasAlive && this.player.alive) this.input.setView(this.player.yaw, this.player.pitch);
    this.cur = this.snapshot();
    for (const e of events) this.handleEvent(e);
    this.syncHud();
  }

  private handleEvent(e: SimEvent): void {
    switch (e.type) {
      case 'shot': {
        if (e.shooterId !== LOCAL_ID) break;
        this.viewmodel.onShot();
        this.audio.gunshot();
        const end = new THREE.Vector3(e.end.x, e.end.y, e.end.z);
        this.effects.tracer(this.muzzleWorld(), end);
        if (e.hit === 'world') {
          this.effects.impact(end, e.normal ? new THREE.Vector3(e.normal.x, e.normal.y, e.normal.z) : null);
        }
        break;
      }
      case 'hit': {
        if (e.shooterId !== LOCAL_ID) break;
        const kind = e.killed ? 'kill' : e.zone === 'head' ? 'head' : 'hit';
        useHud.setState((s) => ({ hitMarker: { seq: s.hitMarker.seq + 1, kind } }));
        this.audio.hit(kind);
        this.dummies.hit(e.targetId);
        const d = this.world.dummies.find((x) => x.id === e.targetId);
        if (d) this.effects.impact(new THREE.Vector3(d.pos.x, d.pos.y + (e.zone === 'head' ? 1.64 : 1.1), d.pos.z), null, '#ff6b4a', 4);
        if (e.killed) {
          pushKill({
            killer: 'You',
            victim: 'Training dummy',
            weapon: WEAPONS.get(this.player.weapon.defId)?.name ?? '',
            headshot: e.zone === 'head',
          });
        }
        break;
      }
      case 'dryFire':
        this.audio.dryFire();
        break;
      case 'reloadStart':
        this.audio.reload(e.duration);
        useHud.setState({ reload: { start: performance.now(), duration: e.duration * 1000 } });
        break;
      case 'reloadEnd':
        useHud.setState({ reload: null });
        break;
      case 'footstep':
        this.audio.footstep();
        break;
      case 'jump':
        this.audio.jump();
        break;
      case 'land':
        this.audio.land(e.speed);
        break;
      case 'damage':
        if (e.playerId === LOCAL_ID) {
          this.audio.hurt();
          useHud.setState((s) => ({ damageFlash: s.damageFlash + 1 }));
        }
        break;
      case 'death':
        if (e.playerId === LOCAL_ID) {
          const cause = e.cause === 'fall' ? 'Fall damage' : e.cause === 'out_of_bounds' ? 'Fell out of the map' : 'Eliminated';
          useHud.setState({ deathCause: cause, reload: null, respawnAt: performance.now() + this.player.respawnTimer * 1000 });
        }
        break;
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
    this.viewmodel.muzzleNdc(this.tmp);
    // Re-project the viewmodel muzzle through the world camera at a short distance.
    this.camera.updateMatrixWorld();
    const ndc = this.tmp.clone();
    ndc.z = 0.5;
    const p = ndc.unproject(this.camera);
    const dir = p.sub(this.camera.position).normalize();
    return this.camera.position.clone().addScaledVector(dir, 0.6);
  }

  private frame(alpha: number, dt: number): void {
    const p = this.player;
    const pos = this.tmp.copy(this.prev.pos).lerp(this.cur.pos, alpha);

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

    this.dummies.update(this.prevDummies, this.world.dummies, alpha, dt);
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
