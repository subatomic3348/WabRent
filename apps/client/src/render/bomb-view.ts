import * as THREE from 'three';
import type { BombState, BombsiteMarker } from '@pixelstrike/sim';

const SITE_COLORS: Record<string, string> = { A: '#ff6a5c', B: '#3ee6c4' };

function labelSprite(text: string, color: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const g = canvas.getContext('2d')!;
  g.font = 'bold 44px monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = 'rgba(0,0,0,0.55)';
  g.fillText(text, 34, 35);
  g.fillStyle = color;
  g.fillText(text, 32, 33);
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sprite.scale.set(2.2, 2.2, 1);
  return sprite;
}

/**
 * Bomb-mode world objects: floating site letters, the bomb when it lies on the ground or is
 * planted (with a blinking light), and the explosion flash. Purely visual; state comes from the sim.
 */
export class BombView {
  private readonly group = new THREE.Group();
  private readonly bomb = new THREE.Group();
  private readonly light: THREE.Mesh;
  private readonly lightMat: THREE.MeshBasicMaterial;
  private readonly blast: THREE.Mesh;
  private blastLife = 0;
  private blink = 0;

  constructor(
    private readonly scene: THREE.Scene,
    sites: readonly BombsiteMarker[],
  ) {
    for (const s of sites) {
      const sprite = labelSprite(s.label, SITE_COLORS[s.label] ?? '#ffd36b');
      sprite.position.set(s.pos[0], s.pos[1] + Math.max(3.5, s.size[1]), s.pos[2]);
      this.group.add(sprite);
    }
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.3), new THREE.MeshLambertMaterial({ color: '#2d3138' }));
    body.position.y = 0.11;
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.06, 0.32), new THREE.MeshLambertMaterial({ color: '#d9a52b' }));
    band.position.y = 0.12;
    this.lightMat = new THREE.MeshBasicMaterial({ color: '#ff3b30' });
    this.light = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.08), this.lightMat);
    this.light.position.set(0.1, 0.245, 0);
    this.bomb.add(body, band, this.light);
    this.bomb.visible = false;
    this.group.add(this.bomb);
    this.blast = new THREE.Mesh(
      new THREE.SphereGeometry(1, 12, 8),
      new THREE.MeshBasicMaterial({ color: '#ffb347', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    this.blast.visible = false;
    this.group.add(this.blast);
    scene.add(this.group);
  }

  /**
   * @param secondsLeft time until detonation when planted.
   * @returns true on frames where the planted bomb beeps.
   */
  update(bomb: BombState | null, secondsLeft: number, dt: number): boolean {
    let beep = false;
    const shown = bomb && bomb.pos && (bomb.state === 'dropped' || bomb.state === 'planted' || bomb.state === 'defused');
    this.bomb.visible = !!shown;
    if (shown && bomb.pos) {
      this.bomb.position.set(bomb.pos.x, bomb.pos.y, bomb.pos.z);
      if (bomb.state === 'planted') {
        // Beeps speed up as the fuse runs down: once every 1 s, down to 8 per second.
        const interval = Math.max(0.12, Math.min(1, secondsLeft / 10));
        this.blink -= dt;
        if (this.blink <= 0) {
          this.blink = interval;
          beep = true;
        }
        this.light.visible = this.blink > interval * 0.5;
        this.lightMat.color.set('#ff3b30');
      } else {
        this.light.visible = true;
        this.lightMat.color.set(bomb.state === 'defused' ? '#3ee6c4' : '#7a2420');
      }
    }
    if (this.blastLife > 0) {
      this.blastLife -= dt;
      const t = 1 - Math.max(0, this.blastLife) / 1.2;
      this.blast.scale.setScalar(1 + t * 20);
      (this.blast.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - t) * 0.8;
      this.blast.visible = this.blastLife > 0;
    }
    return beep;
  }

  explode(pos: { x: number; y: number; z: number }): void {
    this.blast.position.set(pos.x, pos.y + 0.5, pos.z);
    this.blastLife = 1.2;
    this.blast.visible = true;
  }

  dispose(): void {
    this.scene.remove(this.group);
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
      if (o instanceof THREE.Sprite) {
        o.material.map?.dispose();
        o.material.dispose();
      }
    });
  }
}
