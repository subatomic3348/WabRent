import * as THREE from 'three';

/**
 * Renders the world at a reduced internal resolution and lets the browser upscale it with
 * nearest-neighbour filtering. This is both the pixel-art look and the main GPU saving.
 */
export class PixelRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly canvas: HTMLCanvasElement;
  private pixelSize = 3;
  private observer: ResizeObserver;
  width = 1;
  height = 1;
  onResize: ((w: number, h: number) => void) | null = null;

  constructor(private readonly container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(1);
    this.renderer.autoClear = false;
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'game-canvas';
    container.appendChild(this.canvas);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);
    this.resize();
  }

  setPixelSize(px: number): void {
    this.pixelSize = Math.max(1, px);
    this.resize();
  }

  resize(): void {
    const w = Math.max(1, Math.floor(this.container.clientWidth / this.pixelSize));
    const h = Math.max(1, Math.floor(this.container.clientHeight / this.pixelSize));
    this.width = w;
    this.height = h;
    this.renderer.setSize(w, h, false);
    this.onResize?.(w, h);
  }

  render(world: THREE.Scene, camera: THREE.Camera, overlay?: { scene: THREE.Scene; camera: THREE.Camera }): void {
    const r = this.renderer;
    r.clear();
    r.render(world, camera);
    if (overlay) {
      r.clearDepth();
      r.render(overlay.scene, overlay.camera);
    }
  }

  dispose(): void {
    this.observer.disconnect();
    this.renderer.dispose();
    this.canvas.remove();
  }
}
