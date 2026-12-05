import * as THREE from 'three';

export interface ViewmodelState {
  speed: number;
  grounded: boolean;
  sprinting: boolean;
  crouching: boolean;
  /** 0..1 progress through a reload, or null. */
  reload: number | null;
  /** Current look delta this frame, for weapon sway (radians). */
  lookDx: number;
  lookDy: number;
}

const box = (w: number, h: number, d: number, color: string, x: number, y: number, z: number) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
  m.position.set(x, y, z);
  return m;
};

/**
 * First-person weapon, drawn in its own scene and camera after the world so it never clips into
 * walls and is unaffected by the player's FOV setting. Purely cosmetic.
 */
export class Viewmodel {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(55, 1, 0.01, 10);
  private gun = new THREE.Group();
  private pivot = new THREE.Group();
  private flash: THREE.Mesh;
  private flashTimer = 0;
  private kick = 0;
  private kickYaw = 0;
  private bobPhase = 0;
  private bobAmount = 0;
  private sprintBlend = 0;
  private sway = new THREE.Vector2();
  private readonly muzzleLocal = new THREE.Vector3(0, 0.035, -0.62);

  constructor() {
    const dark = '#2b2f36';
    const metal = '#4a525c';
    const accent = '#3ee6c4';
    const grip = '#8a6a44';
    this.gun.add(
      box(0.07, 0.09, 0.46, metal, 0, 0, -0.18),
      box(0.03, 0.03, 0.2, dark, 0, 0.035, -0.5),
      box(0.05, 0.05, 0.06, dark, 0, 0.035, -0.6),
      box(0.05, 0.14, 0.07, dark, 0, -0.1, -0.2),
      box(0.05, 0.11, 0.05, grip, 0, -0.09, -0.02),
      box(0.06, 0.08, 0.16, dark, 0, -0.01, 0.12),
      box(0.04, 0.04, 0.1, dark, 0, 0.07, -0.16),
      box(0.075, 0.012, 0.3, accent, 0, 0.047, -0.2),
    );
    const flashGeo = new THREE.PlaneGeometry(0.07, 0.07);
    const flashMat = new THREE.MeshBasicMaterial({
      color: '#ffd36b',
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.flash = new THREE.Mesh(flashGeo, flashMat);
    this.flash.position.copy(this.muzzleLocal);
    this.flash.visible = false;
    const flash2 = this.flash.clone();
    flash2.rotation.y = Math.PI / 2;
    this.flash.add(flash2);
    flash2.position.set(0, 0, 0);
    this.gun.add(this.flash);
    this.pivot.add(this.gun);
    this.pivot.position.set(0.2, -0.19, -0.42);
    this.pivot.scale.setScalar(0.85);
    this.scene.add(this.pivot);
    this.scene.add(new THREE.HemisphereLight('#dfe9ff', '#3a3430', 1.6));
    const key = new THREE.DirectionalLight('#fff1d6', 1.6);
    key.position.set(-1, 2, 1);
    this.scene.add(key);
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  onShot(): void {
    this.kick = Math.min(1.4, this.kick + 1);
    this.kickYaw = (Math.random() - 0.5) * 0.6;
    this.flashTimer = 0.045;
    this.flash.rotation.z = Math.random() * Math.PI;
    this.flash.scale.setScalar(0.8 + Math.random() * 0.5);
  }

  update(dt: number, s: ViewmodelState): void {
    const moving = s.grounded ? Math.min(1, s.speed / 5.4) : 0;
    this.bobAmount += (moving - this.bobAmount) * Math.min(1, dt * 10);
    this.bobPhase += dt * (4 + s.speed * 1.4);
    this.sprintBlend += ((s.sprinting ? 1 : 0) - this.sprintBlend) * Math.min(1, dt * 10);
    this.kick *= Math.exp(-dt * 18);
    this.sway.x += (THREE.MathUtils.clamp(s.lookDx * 2, -0.06, 0.06) - this.sway.x) * Math.min(1, dt * 12);
    this.sway.y += (THREE.MathUtils.clamp(s.lookDy * 2, -0.06, 0.06) - this.sway.y) * Math.min(1, dt * 12);

    const bobX = Math.sin(this.bobPhase) * 0.012 * this.bobAmount;
    const bobY = -Math.abs(Math.cos(this.bobPhase)) * 0.014 * this.bobAmount;
    let reloadDip = 0;
    if (s.reload !== null) reloadDip = Math.sin(Math.min(1, s.reload) * Math.PI);

    this.gun.position.set(
      bobX + this.sway.x * 0.3 - this.sprintBlend * 0.06,
      bobY - this.sway.y * 0.3 - reloadDip * 0.12 - this.sprintBlend * 0.04 - (s.crouching ? 0.01 : 0),
      this.kick * 0.045,
    );
    this.gun.rotation.set(
      this.kick * 0.09 - reloadDip * 0.6 - this.sprintBlend * 0.35,
      this.kickYaw * this.kick * 0.05 + this.sprintBlend * 0.7 + this.sway.x,
      reloadDip * 0.5 + this.sprintBlend * 0.25,
    );

    this.flashTimer -= dt;
    this.flash.visible = this.flashTimer > 0;
  }

  /** Muzzle position projected into normalised device coordinates, for starting tracers. */
  muzzleNdc(out: THREE.Vector3): THREE.Vector3 {
    this.scene.updateMatrixWorld();
    return out.copy(this.muzzleLocal).applyMatrix4(this.gun.matrixWorld).project(this.camera);
  }

  dispose(): void {
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
  }
}
