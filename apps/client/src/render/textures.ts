import * as THREE from 'three';
import type { MaterialDef } from '@pixelstrike/content';

const SIZE = 32;

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function rand(seed: number) {
  let s = seed || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Four-step palette from one base colour keeps every texture on a coherent, limited palette. */
function palette(hex: string): string[] {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  return [-0.16, -0.07, 0, 0.08].map((dl) =>
    `#${new THREE.Color().setHSL(hsl.h, hsl.s, Math.min(0.95, Math.max(0.03, hsl.l + dl))).getHexString()}`,
  );
}

type Painter = (g: CanvasRenderingContext2D, p: string[], r: () => number, def: MaterialDef) => void;

const px = (g: CanvasRenderingContext2D, x: number, y: number, c: string, w = 1, h = 1) => {
  g.fillStyle = c;
  g.fillRect(x, y, w, h);
};

const speckle = (g: CanvasRenderingContext2D, p: string[], r: () => number, n: number) => {
  for (let i = 0; i < n; i++) px(g, Math.floor(r() * SIZE), Math.floor(r() * SIZE), p[r() < 0.5 ? 1 : 3]!);
};

const PAINTERS: Record<MaterialDef['pattern'], Painter> = {
  tiles(g, p, r) {
    speckle(g, p, r, 60);
    for (let i = 0; i < SIZE; i += 16) {
      px(g, i, 0, p[0]!, 1, SIZE);
      px(g, 0, i, p[0]!, SIZE, 1);
      px(g, i + 1, 1, p[3]!, 14, 1);
      px(g, i + 1, 17, p[3]!, 14, 1);
    }
  },
  concrete(g, p, r) {
    speckle(g, p, r, 120);
    for (let i = 0; i < 3; i++) {
      let x = Math.floor(r() * SIZE);
      let y = Math.floor(r() * SIZE);
      for (let k = 0; k < 7; k++) {
        px(g, x % SIZE, y % SIZE, p[0]!);
        x += r() < 0.5 ? 1 : 0;
        y += 1;
      }
    }
    px(g, 0, 15, p[1]!, SIZE, 1);
  },
  brick(g, p, r) {
    for (let row = 0; row < 4; row++) {
      const y = row * 8;
      const off = row % 2 ? 8 : 0;
      px(g, 0, y, p[3]!, SIZE, 1);
      for (let x = off; x < SIZE + 16; x += 16) px(g, x % SIZE, y, p[3]!, 1, 8);
      for (let i = 0; i < 10; i++) px(g, Math.floor(r() * SIZE), y + 1 + Math.floor(r() * 7), p[r() < 0.5 ? 0 : 1]!);
      px(g, 0, y + 7, p[1]!, SIZE, 1);
    }
  },
  grate(g, p) {
    px(g, 0, 0, p[0]!, SIZE, SIZE);
    for (let i = 0; i < SIZE; i += 4) {
      px(g, i, 0, p[2]!, 2, SIZE);
      px(g, 0, i, p[2]!, SIZE, 2);
      px(g, i, 0, p[3]!, 1, SIZE);
    }
  },
  planks(g, p, r) {
    for (let x = 0; x < SIZE; x += 8) {
      px(g, x, 0, p[0]!, 1, SIZE);
      for (let i = 0; i < 5; i++) px(g, x + 2 + Math.floor(r() * 5), Math.floor(r() * SIZE), p[1]!, 1, 3);
    }
    px(g, 0, 0, p[3]!, SIZE, 3);
    px(g, 0, SIZE - 3, p[3]!, SIZE, 3);
    px(g, 0, 0, p[3]!, 3, SIZE);
    px(g, SIZE - 3, 0, p[3]!, 3, SIZE);
    for (let i = 3; i < SIZE - 3; i++) px(g, i, i, p[3]!, 2, 1);
  },
  hazard(g, _p, _r, def) {
    const accent = def.accent ?? '#222222';
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (((x + y) >> 3) % 2) px(g, x, y, accent);
  },
  paint(g, p, r) {
    for (let x = 0; x < SIZE; x += 4) {
      px(g, x, 0, p[1]!, 1, SIZE);
      px(g, x + 1, 0, p[3]!, 1, SIZE);
    }
    for (let i = 0; i < 18; i++) px(g, Math.floor(r() * SIZE), Math.floor(r() * SIZE), p[0]!, 2, 1);
  },
  panel(g, p, r) {
    speckle(g, p, r, 40);
    px(g, 0, 0, p[0]!, SIZE, 1);
    px(g, 0, 0, p[0]!, 1, SIZE);
    px(g, 1, 1, p[3]!, SIZE - 1, 1);
    px(g, 1, 1, p[3]!, 1, SIZE - 1);
    for (const [x, y] of [
      [3, 3],
      [SIZE - 4, 3],
      [3, SIZE - 4],
      [SIZE - 4, SIZE - 4],
    ] as const) {
      px(g, x, y, p[3]!);
      px(g, x + 1, y + 1, p[0]!);
    }
  },
};

/** Paints a small tiling pixel texture for a material. Same id, same pixels, every time. */
export function createMaterialTexture(def: MaterialDef): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const g = canvas.getContext('2d')!;
  const p = palette(def.color);
  g.fillStyle = p[2]!;
  g.fillRect(0, 0, SIZE, SIZE);
  PAINTERS[def.pattern](g, p, rand(hashString(def.id)), def);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapNearestFilter;
  return tex;
}

export class MaterialLibrary {
  private cache = new Map<string, THREE.MeshLambertMaterial>();

  constructor(private readonly defs: ReadonlyMap<string, MaterialDef>) {}

  get(id: string): THREE.MeshLambertMaterial {
    let m = this.cache.get(id);
    if (!m) {
      const def = this.defs.get(id) ?? { id, pattern: 'concrete' as const, color: '#ff00ff', worldSize: 1 };
      m = new THREE.MeshLambertMaterial({ map: createMaterialTexture(def) });
      this.cache.set(id, m);
    }
    return m;
  }

  worldSize(id: string): number {
    return this.defs.get(id)?.worldSize ?? 1;
  }

  dispose(): void {
    for (const m of this.cache.values()) {
      m.map?.dispose();
      m.dispose();
    }
    this.cache.clear();
  }
}
