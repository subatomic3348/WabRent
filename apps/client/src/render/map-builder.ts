import * as THREE from 'three';
import {
  brushCollisionBoxes,
  brushLocalToWorld,
  localBoxToWorld,
  type AABB,
  type Brush,
  type MapData,
  type Vec3,
} from '@pixelstrike/sim';
import type { PrefabDef } from '@pixelstrike/content';
import type { MaterialLibrary } from './textures';

type V = [number, number, number];

/** Accumulates triangles per material so the whole static map is one draw call per material. */
class Batch {
  positions: number[] = [];
  normals: number[] = [];
  uvs: number[] = [];
  constructor(readonly worldSize: number) {}

  /** Adds a planar polygon (3 or 4 points); winding is fixed up to face `facing`. */
  poly(points: V[], facing: V): void {
    const [a, b, c] = points as [V, V, V];
    const ab = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const ac = new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    const n = ab.cross(ac);
    if (n.dot(new THREE.Vector3(...facing)) < 0) points = [...points].reverse();
    const nn = new THREE.Vector3(...facing).normalize();
    const ax = Math.abs(nn.x);
    const ay = Math.abs(nn.y);
    const az = Math.abs(nn.z);
    const uv = (p: V): [number, number] => {
      const s = this.worldSize;
      if (ay >= ax && ay >= az) return [p[0] / s, p[2] / s];
      if (ax >= az) return [p[2] / s, p[1] / s];
      return [p[0] / s, p[1] / s];
    };
    const tris = points.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2];
    for (const i of tris) {
      const p = points[i]!;
      this.positions.push(...p);
      this.normals.push(nn.x, nn.y, nn.z);
      this.uvs.push(...uv(p));
    }
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    g.computeBoundingSphere();
    return g;
  }
}

function boxFaces(b: AABB, add: (face: 'top' | 'bottom' | 'side', pts: V[], n: V) => void): void {
  const { minX: x0, minY: y0, minZ: z0, maxX: x1, maxY: y1, maxZ: z1 } = b;
  add('top', [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0]);
  add('bottom', [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0]);
  add('side', [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [1, 0, 0]);
  add('side', [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], [-1, 0, 0]);
  add('side', [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]);
  add('side', [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1]);
}

const toV = (p: Vec3): V => [p.x, p.y, p.z];

function addBrush(b: Brush, map: MapData, batchFor: (matId: string) => Batch): void {
  const matFor = (face: 'top' | 'bottom' | 'side') => {
    const idx = b.mat[face] ?? b.mat.all;
    return map.materials[idx] ?? map.materials[0]!;
  };
  const add = (face: 'top' | 'bottom' | 'side', pts: V[], n: V) => batchFor(matFor(face)).poly(pts, n);

  if (b.shape === 'wedge') {
    const [w, h, l] = b.size;
    const P = (x: number, y: number, z: number) => toV(brushLocalToWorld(b, x, y, z));
    const N = (x: number, y: number, z: number): V => {
      const o = brushLocalToWorld(b, 0, 0, 0);
      const p = brushLocalToWorld(b, x, y, z);
      return [p.x - o.x, p.y - o.y, p.z - o.z];
    };
    const hw = w / 2;
    const hl = l / 2;
    add('bottom', [P(-hw, 0, -hl), P(hw, 0, -hl), P(hw, 0, hl), P(-hw, 0, hl)], N(0, -1, 0));
    add('side', [P(-hw, 0, hl), P(hw, 0, hl), P(hw, h, hl), P(-hw, h, hl)], N(0, 0, 1));
    add('top', [P(-hw, 0, -hl), P(hw, 0, -hl), P(hw, h, hl), P(-hw, h, hl)], N(0, l, -h));
    add('side', [P(hw, 0, -hl), P(hw, 0, hl), P(hw, h, hl)], N(1, 0, 0));
    add('side', [P(-hw, 0, -hl), P(-hw, 0, hl), P(-hw, h, hl)], N(-1, 0, 0));
    return;
  }
  for (const lb of brushCollisionBoxes(b)) boxFaces(localBoxToWorld(b, lb), add);
}

/** A box geometry whose UVs repeat by world size instead of stretching 0..1 over each face. */
function worldUvBox(size: [number, number, number], worldSize: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(...size);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  // BoxGeometry face order: +x, -x, +y, -y, +z, -z; 4 vertices each.
  const dims: [number, number][] = [
    [size[2], size[1]],
    [size[2], size[1]],
    [size[0], size[2]],
    [size[0], size[2]],
    [size[0], size[1]],
    [size[0], size[1]],
  ];
  for (let f = 0; f < 6; f++) {
    const [du, dv] = dims[f]!;
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(k, (uv.getX(k) * du) / worldSize, (uv.getY(k) * dv) / worldSize);
    }
  }
  return g;
}

function cylinderGeometry(radius: number, height: number, worldSize: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(radius, radius, height, 10, 1);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  const circ = 2 * Math.PI * radius;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * circ) / worldSize, (uv.getY(i) * height) / worldSize);
  return g;
}

/**
 * Rebuilds the visible map from its editable data: static brushes merged per material, props
 * drawn with one InstancedMesh per prefab part. Markers are invisible in play.
 */
export function buildMapGroup(map: MapData, prefabs: ReadonlyMap<string, PrefabDef>, materials: MaterialLibrary): THREE.Group {
  const group = new THREE.Group();
  group.name = `map:${map.meta.id}`;

  const batches = new Map<string, Batch>();
  const batchFor = (id: string) => {
    let b = batches.get(id);
    if (!b) batches.set(id, (b = new Batch(materials.worldSize(id))));
    return b;
  };
  for (const b of map.brushes) addBrush(b, map, batchFor);
  for (const [id, batch] of batches) {
    const mesh = new THREE.Mesh(batch.geometry(), materials.get(id));
    mesh.name = `brushes:${id}`;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }

  const byPrefab = new Map<string, typeof map.props>();
  for (const p of map.props) {
    if (!prefabs.has(p.prefab)) continue;
    const list = byPrefab.get(p.prefab) ?? [];
    list.push(p);
    byPrefab.set(p.prefab, list);
  }
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const white = new THREE.Color(1, 1, 1);
  for (const [prefabId, props] of byPrefab) {
    const prefab = prefabs.get(prefabId)!;
    for (const part of prefab.parts) {
      const ws = materials.worldSize(part.material);
      const geo =
        part.kind === 'box' ? worldUvBox(part.size, ws) : cylinderGeometry(part.radius, part.height, ws);
      geo.translate(...part.center);
      const inst = new THREE.InstancedMesh(geo, materials.get(part.material), props.length);
      inst.name = `prefab:${prefabId}`;
      props.forEach((p, i) => {
        q.setFromAxisAngle(up, (p.rotY * Math.PI) / 180);
        m.compose(new THREE.Vector3(...p.pos), q, new THREE.Vector3(p.scale, p.scale, p.scale));
        inst.setMatrixAt(i, m);
        inst.setColorAt(i, p.tint ? new THREE.Color(p.tint) : white);
      });
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
      group.add(inst);
    }
  }
  return group;
}

export function disposeGroup(group: THREE.Object3D): void {
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) o.geometry.dispose();
  });
}
