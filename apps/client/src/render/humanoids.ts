import * as THREE from 'three';

export type HumanoidPalette = 'dummy' | 'ally' | 'enemy';

/** Everything needed to draw one character this frame (already interpolated). */
export interface HumanoidState {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  crouching: boolean;
  alive: boolean;
  palette: HumanoidPalette;
  /** Name shown above allies. */
  label?: string;
  /** Draws the bomb pack on their back (only sent for teammates). */
  hasBomb?: boolean;
}

interface View {
  group: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  mats: THREE.MeshLambertMaterial[];
  palette: HumanoidPalette;
  label: THREE.Sprite | null;
  pack: THREE.Mesh;
  flash: number;
  fall: number;
  crouch: number;
}

/** Colours are chosen by relation to you, not by team, so enemies always read the same. */
const PALETTES: Record<HumanoidPalette, { suit: string; stripe: string; head: string; visor: string; legs: string }> = {
  dummy: { suit: '#e0782f', stripe: '#f4efe4', head: '#d8c8a8', visor: '#1b2733', legs: '#3b414a' },
  ally: { suit: '#2fb5a0', stripe: '#d9fff6', head: '#cfd8d6', visor: '#0f3a44', legs: '#2c3a40' },
  enemy: { suit: '#d8423a', stripe: '#ffd9a8', head: '#e2c8b0', visor: '#1e1012', legs: '#3a2b2e' },
};

/**
 * Blocky characters for practice targets and other players. Their parts line up with the sim's
 * humanoid hitboxes (head 1.48-1.8 m, body 0.86-1.48 m, legs below), so what you aim at is what you hit.
 */
export class HumanoidViews {
  private views = new Map<string, View>();
  private geos: THREE.BufferGeometry[] = [];

  constructor(private readonly scene: THREE.Scene) {}

  private part(view: View, parent: THREE.Group, size: [number, number, number], color: string, pos: [number, number, number]) {
    const geo = new THREE.BoxGeometry(...size);
    this.geos.push(geo);
    const mat = new THREE.MeshLambertMaterial({ color, emissive: '#ffffff', emissiveIntensity: 0 });
    view.mats.push(mat);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...pos);
    parent.add(m);
  }

  private create(s: HumanoidState): View {
    const c = PALETTES[s.palette];
    const group = new THREE.Group();
    const body = new THREE.Group();
    const head = new THREE.Group();
    head.position.y = 1.48;
    body.add(head);
    group.add(body);
    const packGeo = new THREE.BoxGeometry(0.34, 0.3, 0.14);
    this.geos.push(packGeo);
    const packMat = new THREE.MeshLambertMaterial({ color: '#d9a52b', emissive: '#ffffff', emissiveIntensity: 0 });
    const pack = new THREE.Mesh(packGeo, packMat);
    pack.position.set(0, 1.2, 0.22);
    pack.visible = false;
    body.add(pack);
    const view: View = { group, body, head, mats: [packMat], palette: s.palette, label: null, pack, flash: 0, fall: 0, crouch: 0 };
    this.part(view, body, [0.16, 0.86, 0.22], c.legs, [-0.1, 0.43, 0]);
    this.part(view, body, [0.16, 0.86, 0.22], c.legs, [0.1, 0.43, 0]);
    this.part(view, body, [0.5, 0.62, 0.3], c.suit, [0, 1.17, 0]);
    this.part(view, body, [0.52, 0.08, 0.32], c.stripe, [0, 1.3, 0]);
    this.part(view, body, [0.12, 0.5, 0.14], c.suit, [-0.31, 1.18, 0]);
    this.part(view, body, [0.12, 0.5, 0.14], c.suit, [0.31, 1.18, 0]);
    this.part(view, head, [0.3, 0.32, 0.3], c.head, [0, 0.16, 0]);
    this.part(view, head, [0.24, 0.08, 0.04], c.visor, [0, 0.19, -0.15]);
    if (s.label) {
      const canvas = document.createElement('canvas');
      canvas.width = 128;
      canvas.height = 32;
      const g = canvas.getContext('2d')!;
      g.font = 'bold 18px monospace';
      g.textAlign = 'center';
      g.fillStyle = 'rgba(0,0,0,0.6)';
      g.fillText(s.label, 65, 23);
      g.fillStyle = c.stripe;
      g.fillText(s.label, 64, 22);
      const tex = new THREE.CanvasTexture(canvas);
      tex.magFilter = THREE.NearestFilter;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
      sprite.scale.set(1.2, 0.3, 1);
      sprite.position.y = 2.15;
      sprite.renderOrder = 10;
      group.add(sprite);
      view.label = sprite;
    }
    this.scene.add(group);
    this.views.set(s.id, view);
    return view;
  }

  hit(id: string): void {
    const v = this.views.get(id);
    if (v) v.flash = 0.09;
  }

  private destroy(id: string, v: View): void {
    this.scene.remove(v.group);
    for (const m of v.mats) m.dispose();
    if (v.label) {
      v.label.material.map?.dispose();
      v.label.material.dispose();
    }
    this.views.delete(id);
  }

  update(states: readonly HumanoidState[], dt: number): void {
    const seen = new Set<string>();
    for (const s of states) {
      seen.add(s.id);
      let v = this.views.get(s.id);
      if (v && v.palette !== s.palette) {
        this.destroy(s.id, v);
        v = undefined;
      }
      v ??= this.create(s);
      v.group.position.set(s.x, s.y, s.z);
      v.group.rotation.y = s.yaw;
      v.head.rotation.x = s.pitch * 0.6;
      v.crouch += ((s.crouching ? 1 : 0) - v.crouch) * Math.min(1, dt * 16);
      v.body.scale.y = 1 - v.crouch * (1 - 1.2 / 1.8);
      v.fall += ((s.alive ? 0 : 1) - v.fall) * Math.min(1, dt * (s.alive ? 20 : 9));
      v.body.rotation.x = -v.fall * (Math.PI / 2);
      v.group.visible = s.alive || v.fall < 0.98;
      if (v.label) v.label.visible = s.alive;
      v.pack.visible = !!s.hasBomb && s.alive;
      v.flash = Math.max(0, v.flash - dt);
      for (const m of v.mats) m.emissiveIntensity = v.flash > 0 ? 0.9 : 0;
    }
    for (const [id, v] of this.views) if (!seen.has(id)) this.destroy(id, v);
  }

  dispose(): void {
    for (const [id, v] of [...this.views]) this.destroy(id, v);
    for (const g of this.geos) g.dispose();
  }
}
