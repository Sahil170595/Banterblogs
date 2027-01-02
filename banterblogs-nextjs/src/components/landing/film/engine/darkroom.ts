import * as THREE from 'three';
import type { Vec3 } from '../kit';
import { TracedGalaxy } from './hole/traced';
import type { Pace } from './pace';
import type { ProgramQueue } from './programQueue';
import type { Temporary } from './temporary';

// What the machines reflect: pictures of a galaxy that is seen nowhere else, taken once while the film loads.

/** Reflections are taken from here, which is about where a machine stands. */
const ORBIT = { height: 1.6, distance: 19 };
/** Side of one face of the cube, and of the filtered map, in pixels. */
const FACE_PIXELS = { high: 192, low: 128 };
const REFLECTION_PIXELS = { high: 256, low: 128 };

/** A box this far from its centre carries the six faces; they overlap a little, so that no seam shows. */
const WALL = 10;
const WALL_SIZE = 20.02;

/** The directions of the six faces, and which way is up in each. */
const FACES: readonly { towards: Vec3; up: Vec3 }[] = [
  { towards: [1, 0, 0], up: [0, 1, 0] },
  { towards: [-1, 0, 0], up: [0, 1, 0] },
  { towards: [0, 1, 0], up: [0, 0, 1] },
  { towards: [0, -1, 0], up: [0, 0, 1] },
  { towards: [0, 0, 1], up: [0, 1, 0] },
  { towards: [0, 0, -1], up: [0, 1, 0] },
];

/** Long neutral strips, so that edges have something to catch. */
interface Strip {
  towards: Vec3;
  width: number;
  height: number;
  power: number;
  color: number;
  roll?: number;
}
const STRIP_DISTANCE = 8;
const STRIPS: readonly Strip[] = [
  { towards: [0.9, 0.5, 0.9], width: 1.1, height: 9, power: 3.4, color: 0xfff1e2, roll: 0.3 },
  { towards: [-0.7, 1, 0.5], width: 7, height: 1.2, power: 2.6, color: 0xf2f3f6, roll: 0.2 },
  { towards: [-1, -0.1, 0.9], width: 0.5, height: 8, power: 2.2, color: 0xffe2c6, roll: -0.2 },
  { towards: [0.1, -1, 0.2], width: 6, height: 6, power: 0.1, color: 0xff8a4a },
];

function strip({ towards, width, height, power, color, roll = 0 }: Strip): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }),
  );
  mesh.position
    .set(...towards)
    .normalize()
    .multiplyScalar(STRIP_DISTANCE);
  mesh.lookAt(0, 0, 0);
  mesh.rotateZ(roll);
  return mesh;
}

/**
 * three.js compiles the filters of a reflection map at the moment it first draws with them, which held the page for 200
 * to 300 ms. So there is a dry run first, against a renderer that only takes notes: it tells which filters to compile
 * ahead, and the shape of the map, which is part of every machine's program.
 */
class ReflectionFilter {
  readonly materials: readonly THREE.Material[];
  readonly shape: THREE.Texture;
  private readonly generator: THREE.PMREMGenerator;
  private isDry = true;

  constructor(
    renderer: THREE.WebGLRenderer,
    private readonly pixels: number,
  ) {
    const noted = new Set<THREE.Material>();
    const note = (object: THREE.Object3D) => {
      const { material } = object as Partial<THREE.Mesh>;
      for (const one of [material ?? []].flat()) noted.add(one);
    };
    const relay = new Proxy(renderer, {
      get: (target, key) => {
        if (this.isDry && key === 'render') return note;
        if (this.isDry && key === 'setRenderTarget') return () => {};
        return Reflect.get(target, key);
      },
      set: (target, key, value) => Reflect.set(target, key, value),
    });
    this.generator = new THREE.PMREMGenerator(relay);
    this.shape = this.run(new THREE.Scene()).texture;
    this.materials = [...noted];
    this.isDry = false;
  }

  run(room: THREE.Scene): THREE.WebGLRenderTarget {
    return this.generator.fromScene(room, 0, 0.1, 60, { size: this.pixels });
  }

  dispose(): void {
    this.generator.dispose();
  }
}

export class Darkroom {
  private readonly filter: ReflectionFilter;
  private galaxy: TracedGalaxy | null = null;
  private reflections: THREE.WebGLRenderTarget | null = null;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly high: boolean,
  ) {
    this.filter = new ReflectionFilter(renderer, high ? REFLECTION_PIXELS.high : REFLECTION_PIXELS.low);
  }

  /** What draws the reflections, to be compiled ahead. */
  get filters(): readonly THREE.Material[] {
    return this.filter.materials;
  }

  /** A texture of the kind environment() will return, which is all that a program depends on. */
  get environmentShape(): THREE.Texture {
    return this.filter.shape;
  }

  /** What the machines reflect. */
  readonly environment = (): THREE.Texture => {
    if (!this.reflections) throw new Error('the reflections were asked for before they were taken');
    return this.reflections.texture;
  };

  /** Compiles what the pictures are made with: they are taken while the film runs. */
  async warm(queue: ProgramQueue): Promise<void> {
    this.galaxy ??= new TracedGalaxy(this.renderer, this.high);
    await this.galaxy.warm(queue);
  }

  /** Takes the galaxy as a machine on its orbit sees it, with its middle towards -Z. */
  async takeReflections({ pause, quiet }: Pick<Pace, 'pause' | 'quiet'>, temporary: Temporary): Promise<void> {
    const { galaxy } = this;
    if (!galaxy) throw new Error('the reflections were to be taken before what they are taken with was compiled');
    const camera = new THREE.PerspectiveCamera(90, 1, 0.1, 400);
    const pixels = this.high ? FACE_PIXELS.high : FACE_PIXELS.low;
    const room = new THREE.Scene();
    const taken: THREE.WebGLRenderTarget[] = [];
    const walls: THREE.Mesh[] = [];
    const held = temporary.hold(() => {
      for (const target of taken) target.dispose();
      for (const { geometry, material } of walls) {
        geometry.dispose();
        for (const one of [material].flat()) one.dispose();
      }
    });
    const put = (mesh: THREE.Mesh) => {
      walls.push(mesh);
      room.add(mesh);
    };
    for (const { towards, up } of FACES) {
      const [x, y, z] = towards;
      camera.position.set(0, ORBIT.height, ORBIT.distance);
      camera.up.set(...up);
      camera.lookAt(x, ORBIT.height + y, ORBIT.distance + z);
      camera.updateMatrixWorld();
      const face = galaxy.capture(camera, pixels);
      taken.push(face);
      const wall = new THREE.Mesh(
        new THREE.PlaneGeometry(WALL_SIZE, WALL_SIZE),
        new THREE.MeshBasicMaterial({ map: face.texture, side: THREE.DoubleSide, toneMapped: false }),
      );
      wall.position.set(x, y, z).multiplyScalar(WALL);
      wall.quaternion.copy(camera.quaternion);
      put(wall);
      await pause();
    }
    for (const one of STRIPS) put(strip(one));
    await quiet(() => {
      this.reflections = this.filter.run(room);
    });
    this.filter.dispose();
    held.free();
    this.close();
    await pause();
  }

  /** The last picture is taken. The reflections stay. */
  private close(): void {
    this.galaxy?.dispose();
    this.galaxy = null;
  }

  dispose(): void {
    this.close();
    this.filter.dispose();
    this.reflections?.dispose();
  }
}
