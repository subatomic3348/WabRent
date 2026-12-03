import * as THREE from 'three';
import type { DummyState } from '@pixelstrike/sim';

interface DummyView {
  group: THREE.Group;
  body: THREE.Group;
  mats: THREE.MeshLambertMaterial[];
  flash: number;
  fall: number;
}

const COLORS = { suit: '#e0782f', stripe: '#f4efe4', head: '#d8c8a8', visor: '#1b2733', legs: '#3b414a' };

/**
 * Blocky practice targets. The visible parts line up with the sim's humanoid hitboxes
 * (head 1.48-1.8 m, body 0.86-1.48 m, legs below), so what you aim at is what you hit.
 */
export class DummyViews {
  private views = new Map<string, DummyView>();
  private geos: THREE.BufferGeometry[] = [];

  constructor(private readonly scene: THREE.Scene) {}

  private part(view: DummyView, w: number, h: number, d: number, color: string, y: number, z = 0) {
    const geo = new THREE.BoxGeometry(w, h, d);
    this.geos.push(geo);
    const mat = new THREE.MeshLambertMaterial({ color, emissive: '#ffffff', emissiveIntensity: 0 });
    view.mats.push(mat);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(0, y, z);
    view.body.add(m);
  }

  private create(d: DummyState): DummyView {
    const group = new THREE.Group();
    const body = new THREE.Group();
    group.add(body);
    const view: DummyView = { group, body, mats: [], flash: 0, fall: 0 };
    this.part(view, 0.16, 0.86, 0.22, COLORS.legs, 0.43, 0);
    view.body.children[0]!.position.x = -0.1;
    this.part(view, 0.16, 0.86, 0.22, COLORS.legs, 0.43, 0);
    view.body.children[1]!.position.x = 0.1;
    this.part(view, 0.5, 0.62, 0.3, COLORS.suit, 1.17);
    this.part(view, 0.52, 0.08, 0.32, COLORS.stripe, 1.3);
    this.part(view, 0.3, 0.32, 0.3, COLORS.head, 1.64);
    this.part(view, 0.24, 0.08, 0.04, COLORS.visor, 1.67, 0.15);
    this.scene.add(group);
    this.views.set(d.id, view);
    return view;
  }

  hit(id: string): void {
    const v = this.views.get(id);
    if (v) v.flash = 0.09;
  }

  /** `prev` and `cur` are the dummy states of the last two ticks; alpha interpolates between them. */
  update(prev: ReadonlyMap<string, { x: number; y: number; z: number }>, cur: readonly DummyState[], alpha: number, dt: number) {
    for (const d of cur) {
      const v = this.views.get(d.id) ?? this.create(d);
      const p = prev.get(d.id) ?? d.pos;
      v.group.position.set(p.x + (d.pos.x - p.x) * alpha, p.y + (d.pos.y - p.y) * alpha, p.z + (d.pos.z - p.z) * alpha);
      v.group.rotation.y = d.yaw;
      v.fall += ((d.alive ? 0 : 1) - v.fall) * Math.min(1, dt * (d.alive ? 20 : 9));
      v.body.rotation.x = -v.fall * (Math.PI / 2);
      v.group.visible = d.alive || v.fall < 0.98;
      v.flash = Math.max(0, v.flash - dt);
      for (const m of v.mats) m.emissiveIntensity = v.flash > 0 ? 0.9 : 0;
    }
  }

  dispose(): void {
    for (const g of this.geos) g.dispose();
    for (const v of this.views.values()) {
      for (const m of v.mats) m.dispose();
      this.scene.remove(v.group);
    }
  }
}
