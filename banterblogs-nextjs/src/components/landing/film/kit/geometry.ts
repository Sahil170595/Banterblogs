import * as THREE from 'three';

// What every geometry of the film carries, and the builder that makes it.
//
//   uv    in world units, along the part and across it, so brushing and panel
//         maps keep their scale on every part
//   kit   (sky visibility 0..1, edge -1 crevice..+1 bevel, heat 0..1, seed)
//   thin  the radius of a thin round bar; only where there are any
//
// Units are about a metre. plate() and bolts stand on z = 0 and point along
// +Z; lathe() and ring() turn about +Y. In a machine's own frame +X runs along
// the orbit, +Y is up and -Z points at the hole.

export interface KitAttributes extends THREE.NormalBufferAttributes {
  position: THREE.BufferAttribute;
  normal: THREE.BufferAttribute;
  uv: THREE.BufferAttribute;
  kit: THREE.BufferAttribute;
}
export type KitGeometry = THREE.BufferGeometry<KitAttributes>;

const KIT_ATTRIBUTES = ['position', 'normal', 'uv', 'kit'];
/** Twice the area of a triangle, squared, below which it is dropped. */
const DEGENERATE = 1e-26;

/** The geometry's index; everything the kit makes has one. */
export function indexOf(geometry: THREE.BufferGeometry): THREE.BufferAttribute {
  if (!geometry.index) throw new Error('kit: a geometry without an index');
  return geometry.index;
}

type Numbers = readonly number[] | Float32Array;

export function kitGeometry(
  position: Numbers,
  normal: Numbers,
  uv: Numbers,
  kit: Numbers,
  index: number[] | Uint32Array,
): KitGeometry {
  const float = (values: Numbers, size: number) =>
    new THREE.BufferAttribute(values instanceof Float32Array ? values : new Float32Array(values), size);
  const geometry: KitGeometry = new THREE.BufferGeometry<KitAttributes>();
  geometry.setAttribute('position', float(position, 3));
  geometry.setAttribute('normal', float(normal, 3));
  geometry.setAttribute('uv', float(uv, 2));
  geometry.setAttribute('kit', float(kit, 4));
  geometry.setIndex(index instanceof Uint32Array ? new THREE.BufferAttribute(index, 1) : index);
  return geometry;
}

/** Gives a stock three.js geometry the attributes the kit's surfaces read, and takes away any others. */
export function adoptGeometry(source: THREE.BufferGeometry, edge = 0): KitGeometry {
  const geometry = source.index ? source : source.clone();
  const count = geometry.attributes.position.count;
  if (!geometry.index) geometry.setIndex([...Array(count).keys()]);
  if (!geometry.attributes.uv) geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  const kit = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    kit[i * 4] = 1;
    kit[i * 4 + 1] = edge;
  }
  geometry.setAttribute('kit', new THREE.BufferAttribute(kit, 4));
  for (const name of Object.keys(geometry.attributes)) {
    if (!KIT_ATTRIBUTES.includes(name)) geometry.deleteAttribute(name);
  }
  return geometry as KitGeometry;
}

/** A round bar no thicker than this (radius) is marked, so that the shader can keep it from falling between two pixels. */
export const THIN = 0.06;

export function markThin<G extends THREE.BufferGeometry>(geometry: G, radius: number): G {
  if (radius <= THIN) {
    const radii = new Float32Array(geometry.attributes.position.count).fill(radius);
    geometry.setAttribute('thin', new THREE.BufferAttribute(radii, 1));
  }
  return geometry;
}

/** Collects vertices and triangles. Callers never think about winding: it follows the normals they give. */
export class MeshBuilder {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly kit: number[] = [];
  private readonly triangles: number[] = [];

  get vertexCount(): number {
    return this.positions.length / 3;
  }

  /** Adds a vertex and returns its number. */
  vertex(
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    u = 0,
    v = 0,
    edge = 0,
    heat = 0,
  ): number {
    this.positions.push(x, y, z);
    this.normals.push(nx, ny, nz);
    this.uvs.push(u, v);
    this.kit.push(1, edge, heat, 0);
    return this.vertexCount - 1;
  }

  positionOf(vertex: number): [number, number, number] {
    const at = vertex * 3;
    return [this.positions[at], this.positions[at + 1], this.positions[at + 2]];
  }

  triangle(a: number, b: number, c: number): void {
    this.triangles.push(a, b, c);
  }

  /** Joins two rows of vertices into quads. */
  strip(a: readonly number[], b: readonly number[]): void {
    for (let j = 0; j < a.length - 1; j++) this.triangles.push(a[j], a[j + 1], b[j + 1], a[j], b[j + 1], b[j]);
  }

  build(): KitGeometry {
    const { positions: p, normals: n, triangles } = this;
    const index: number[] = [];
    for (let t = 0; t < triangles.length; t += 3) {
      const a = triangles[t] * 3;
      const b = triangles[t + 1] * 3;
      const c = triangles[t + 2] * 3;
      const ux = p[b] - p[a];
      const uy = p[b + 1] - p[a + 1];
      const uz = p[b + 2] - p[a + 2];
      const vx = p[c] - p[a];
      const vy = p[c + 1] - p[a + 1];
      const vz = p[c + 2] - p[a + 2];
      const fx = uy * vz - uz * vy;
      const fy = uz * vx - ux * vz;
      const fz = ux * vy - uy * vx;
      if (fx * fx + fy * fy + fz * fz < DEGENERATE) continue;
      const facing =
        fx * (n[a] + n[b] + n[c]) + fy * (n[a + 1] + n[b + 1] + n[c + 1]) + fz * (n[a + 2] + n[b + 2] + n[c + 2]);
      if (facing >= 0) index.push(triangles[t], triangles[t + 1], triangles[t + 2]);
      else index.push(triangles[t], triangles[t + 2], triangles[t + 1]);
    }
    return kitGeometry(p, n, this.uvs, this.kit, index);
  }
}
