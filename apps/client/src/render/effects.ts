import * as THREE from 'three';

interface Tracer {
  line: THREE.Line;
  life: number;
}

interface Spark {
  mesh: THREE.Mesh;
  life: number;
  vel: THREE.Vector3;
}

const TRACER_LIFE = 0.06;
const SPARK_LIFE = 0.18;
const DECALS = 64;

/** Pooled bullet tracers, impact sparks and bullet holes. Nothing is allocated per shot. */
export class Effects {
  private tracers: Tracer[] = [];
  private sparks: Spark[] = [];
  private decals: THREE.Mesh[] = [];
  private decalIndex = 0;
  private tracerIndex = 0;
  private sparkIndex = 0;

  constructor(scene: THREE.Scene) {
    for (let i = 0; i < 24; i++) {
      const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
      const mat = new THREE.LineBasicMaterial({ color: '#ffe7a3', transparent: true, depthWrite: false });
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      line.visible = false;
      scene.add(line);
      this.tracers.push({ line, life: 0 });
    }
    const sparkGeo = new THREE.BoxGeometry(0.05, 0.05, 0.05);
    for (let i = 0; i < 48; i++) {
      const mesh = new THREE.Mesh(sparkGeo, new THREE.MeshBasicMaterial({ color: '#ffcf6b', transparent: true }));
      mesh.visible = false;
      scene.add(mesh);
      this.sparks.push({ mesh, life: 0, vel: new THREE.Vector3() });
    }
    const decalGeo = new THREE.PlaneGeometry(0.09, 0.09);
    const decalMat = new THREE.MeshBasicMaterial({
      color: '#161616',
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    for (let i = 0; i < DECALS; i++) {
      const mesh = new THREE.Mesh(decalGeo, decalMat);
      mesh.visible = false;
      scene.add(mesh);
      this.decals.push(mesh);
    }
  }

  tracer(from: THREE.Vector3, to: THREE.Vector3): void {
    const t = this.tracers[this.tracerIndex++ % this.tracers.length]!;
    const pos = t.line.geometry.getAttribute('position') as THREE.BufferAttribute;
    pos.setXYZ(0, from.x, from.y, from.z);
    pos.setXYZ(1, to.x, to.y, to.z);
    pos.needsUpdate = true;
    t.life = TRACER_LIFE;
    t.line.visible = true;
  }

  impact(point: THREE.Vector3, normal: THREE.Vector3 | null, color = '#ffcf6b', count = 5): void {
    for (let i = 0; i < count; i++) {
      const s = this.sparks[this.sparkIndex++ % this.sparks.length]!;
      s.mesh.position.copy(point);
      s.vel.set(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).multiplyScalar(3);
      if (normal) s.vel.addScaledVector(normal, 2.5);
      (s.mesh.material as THREE.MeshBasicMaterial).color.set(color);
      s.life = SPARK_LIFE;
      s.mesh.visible = true;
    }
    if (normal) {
      const d = this.decals[this.decalIndex++ % DECALS]!;
      d.position.copy(point).addScaledVector(normal, 0.005);
      d.lookAt(point.clone().add(normal));
      d.visible = true;
    }
  }

  update(dt: number): void {
    for (const t of this.tracers) {
      if (!t.line.visible) continue;
      t.life -= dt;
      (t.line.material as THREE.LineBasicMaterial).opacity = Math.max(0, t.life / TRACER_LIFE);
      if (t.life <= 0) t.line.visible = false;
    }
    for (const s of this.sparks) {
      if (!s.mesh.visible) continue;
      s.life -= dt;
      s.vel.y -= 9 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, s.life / SPARK_LIFE);
      if (s.life <= 0) s.mesh.visible = false;
    }
  }

  dispose(): void {
    for (const t of this.tracers) {
      t.line.geometry.dispose();
      (t.line.material as THREE.Material).dispose();
    }
    this.sparks[0]?.mesh.geometry.dispose();
    for (const s of this.sparks) (s.mesh.material as THREE.Material).dispose();
    this.decals[0]?.geometry.dispose();
    (this.decals[0]?.material as THREE.Material | undefined)?.dispose();
  }
}
