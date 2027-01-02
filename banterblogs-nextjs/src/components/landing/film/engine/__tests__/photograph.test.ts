import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { packAssemblies, setDetail, unpackParts, type Rig } from '../../kit';
import { MACHINES } from '../../machines';
import type { FilmMaterials } from '../../materials/createMaterials';
import { standInMaterials } from '../../materials/standIns';
import { BlankCanvas } from '../../__tests__/blankCanvas';
import type { Hole } from '../hole/hole';
import { Picture } from '../picture';
import { Stage } from '../stage';
import { fakeGpu } from './fakeGpu';

// What one machine shows of another is photographed once, as the one that shows it comes in.

// it photographs its rooms as it is made, which takes a GPU
vi.mock('../darkroom', () => ({
  Darkroom: class {
    dispose() {}
  },
}));

const COUNTS = { reports: 1, measurements: 1 };
const WHEEL = 'chimera-multi-agent';
const BRIDGE = 'jarvis-console';
/** of the points of a mesh, one in so many is looked at */
const EVERY = 7;

function standUp(id: typeof WHEEL | typeof BRIDGE, stage: Stage): Rig {
  setDetail(0.5);
  const rig = MACHINES[id].rig(unpackParts(packAssemblies(MACHINES[id].build({ detail: 0.5, counts: COUNTS }))), standInMaterials());
  stage.machines.add(rig.root);
  return rig;
}

function setUp() {
  const gpu = fakeGpu();
  const renderer = new THREE.WebGLRenderer({ canvas: gpu.canvas, context: gpu.canvas.getContext('webgl2') as WebGL2RenderingContext });
  const stage = new Stage(renderer, true);
  const picture = new Picture({
    // nothing here looks at it
    hole: {} as Hole,
    stage,
    shadowMap: renderer.shadowMap,
    high: true,
    still: true,
    frozen: true,
    risen: () => 1,
  });
  picture.fit({ width: 1440, height: 900, density: 1 });
  const shared = { kTime: { value: 0 }, kClock: { value: new THREE.Vector3() }, kPixel: { value: 0 }, kPicture: { value: new THREE.Vector2() } };
  picture.materials = { shared } as unknown as FilmMaterials;
  return { gpu, stage, picture, shared };
}

/** How far to the sides, and up and down, a machine reaches in what a lens sees: 1 is the edge of the picture. */
function reachIn(camera: THREE.Camera, { root }: Rig): [number, number] {
  let reach: [number, number] = [0, 0];
  const at = new THREE.Vector3();
  const own = new THREE.Matrix4();
  root.traverseVisible((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    const { position } = part.geometry.attributes;
    for (let copy = 0; copy < (part instanceof THREE.InstancedMesh ? part.count : 1); copy++) {
      if (part instanceof THREE.InstancedMesh) part.getMatrixAt(copy, own);
      else own.identity();
      const stands = part.matrixWorld.clone().multiply(own);
      for (let i = 0; i < position.count; i += EVERY) {
        const { x, y } = at.fromBufferAttribute(position, i).applyMatrix4(stands).project(camera);
        reach = [Math.max(reach[0], Math.abs(x)), Math.max(reach[1], Math.abs(y))];
      }
    }
  });
  return reach;
}

describe('a photograph', () => {
  beforeAll(() => void vi.stubGlobal('OffscreenCanvas', BlankCanvas));
  afterAll(() => void vi.unstubAllGlobals());

  it('is taken of the wheel when the bridge comes in: of that alone, lit, and without the shadow of another', () => {
    const { stage, picture, shared } = setUp();
    const [wheel, bridge] = [standUp(WHEEL, stage), standUp(BRIDGE, stage)];
    const print = new THREE.Texture();
    let onStage: string[] = [];
    let [key, shadow] = [0, 1];
    let reach = [0, 0];
    let isWith = { machines: false, hall: true, links: true };
    let clock = -1;
    stage.show('hall');
    stage.links.mesh.visible = true;
    const taken = vi.spyOn(stage, 'photograph').mockImplementation((camera) => {
      reach = reachIn(camera, wheel);
      isWith = { machines: stage.machines.visible, hall: stage.hall.visible, links: stage.links.mesh.visible };
      clock = shared.kTime.value;
      onStage = stage.machines.children.filter(({ visible }) => visible).map(({ name }) => name);
      for (const light of stage.scene.children) {
        if (light instanceof THREE.DirectionalLight && light.castShadow) [key, shadow] = [light.intensity, light.shadow.intensity];
      }
      return print;
    });
    const shown = vi.spyOn(bridge.mirrors ?? { show: () => {} }, 'show');
    picture.addMachine(WHEEL, wheel);
    expect(taken).not.toHaveBeenCalled();
    picture.addMachine(BRIDGE, bridge);
    expect(taken).toHaveBeenCalledTimes(1);
    expect(shown).toHaveBeenCalledWith(print);
    expect(onStage).toEqual([WHEEL]);
    expect(key).toBeGreaterThan(0);
    expect(shadow).toBe(0);
    // it fills the picture, and is whole in it
    for (const side of reach) {
      expect(side).toBeGreaterThan(0.8);
      expect(side).toBeLessThan(1);
    }
    expect(isWith).toEqual({ machines: true, hall: false, links: false });
    expect(clock).toBe(bridge.mirrors?.time);
    // one pixel of it is one of the file that the lettering is made for, whatever the window is
    expect(shared.kPicture.value.y).toBe(1);
  });

  it('is left out where the wheel could not be made', () => {
    const { stage, picture } = setUp();
    const taken = vi.spyOn(stage, 'photograph');
    picture.addMachine(BRIDGE, standUp(BRIDGE, stage));
    expect(taken).not.toHaveBeenCalled();
  });

  it('keeps one texture on the GPU, and gives it back with the stage', () => {
    const { gpu, stage } = setUp();
    stage.photograph(new THREE.PerspectiveCamera());
    const before = gpu.held();
    const print = stage.photograph(new THREE.PerspectiveCamera());
    expect(print.generateMipmaps).toBe(true);
    // the texture and the framebuffer it was made with
    expect(gpu.held() - before).toBe(2);
    stage.dispose();
    expect(gpu.held()).toBeLessThan(before);
  });
});
