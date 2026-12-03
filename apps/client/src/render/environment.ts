import * as THREE from 'three';
import type { EnvironmentSettings } from '@pixelstrike/content';

/** Sky, fog and light for a map. Separate from geometry, so atmosphere can change without a rebuild. */
export class EnvironmentView {
  private sky: THREE.Mesh;
  private hemi: THREE.HemisphereLight;
  private sun: THREE.DirectionalLight;

  constructor(private readonly scene: THREE.Scene) {
    const geo = new THREE.SphereGeometry(400, 16, 12);
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
    this.sky = new THREE.Mesh(geo, mat);
    this.sky.renderOrder = -1;
    this.hemi = new THREE.HemisphereLight();
    this.sun = new THREE.DirectionalLight();
    scene.add(this.sky, this.hemi, this.sun, this.sun.target);
  }

  apply(env: EnvironmentSettings): void {
    const top = new THREE.Color(env.skyColor);
    const horizon = new THREE.Color(env.horizonColor);
    const pos = this.sky.geometry.getAttribute('position') as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const t = Math.max(0, pos.getY(i) / 400);
      // Banded blend gives a stepped, pixel-art sky gradient.
      c.copy(horizon).lerp(top, Math.round(Math.pow(t, 0.6) * 6) / 6);
      c.toArray(colors, i * 3);
    }
    this.sky.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.scene.background = horizon.clone();
    this.scene.fog = new THREE.FogExp2(new THREE.Color(env.fogColor), env.fogDensity);
    this.hemi.color.set(env.ambientColor);
    this.hemi.groundColor.set(env.groundColor);
    this.hemi.intensity = env.ambientIntensity;
    this.sun.color.set(env.sunColor);
    this.sun.intensity = env.sunIntensity;
    this.sun.position.set(...env.sunDirection).multiplyScalar(50);
  }

  /** Keeps the sky centred on the camera so it never gets closer. */
  follow(camera: THREE.Camera): void {
    this.sky.position.copy(camera.position);
  }

  dispose(): void {
    this.sky.geometry.dispose();
    (this.sky.material as THREE.Material).dispose();
  }
}
