import * as THREE from 'three';
import {
  Assembly,
  Y_TO_X,
  around,
  box,
  compose,
  outline,
  pipe,
  rod,
  slab,
  stand,
  stud,
  translate,
  turnZ,
  turned,
  type Detail,
  type Vec3,
} from '../../kit';
import type { MaterialKey } from '../../materials/keys';
import { FLANGE, JOINT, TUNNEL_CORNER } from './measures';

// What joins two modules: a docking tunnel in two stages, for the +x side (the
// other side is the same part turned half round about y), hooks that close over
// the flanges, and the light on either side of the joint.

const { PI, cos, sin } = Math;

/** The plane of the joint, in the frame of a tunnel that is all the way out. */
export const atJoint = (): THREE.Matrix4 => compose(translate(JOINT[0], JOINT[1], 0), turnZ(-PI / 6));

/** The outer stage: a short tube with four guide rods round it. */
export function addOuterStage(assembly: Assembly): void {
  const tube = turned(
    [
      [0.2, 0.08],
      [0.235, 0.08],
      [0.235, 0.6],
      [0.255, 0.61],
      [0.255, 0.66],
      [0.2, 0.66],
    ],
    28,
  );
  assembly.add(tube, 'machined', compose(Y_TO_X));
  for (const a of [0.8, 2.3, 3.9, 5.5]) {
    const [y, z] = [0.245 * cos(a), 0.245 * sin(a)];
    assembly.add(rod([0.1, y, z], [0.6, y, z], 0.012, 5), 'machined');
  }
}

/**
 * The tail of the tunnel. While that is drawn in, for the flight here, it stands out on the far side of the hull: a turned
 * cover with a raised rim, a boss in its middle and bolts round that.
 */
function addTail(assembly: Assembly): void {
  const cover = turned(
    [
      [0, -0.056],
      [0.044, -0.056, 0.006],
      [0.052, -0.03, 0.006],
      [0.148, -0.03, 0.006],
      [0.156, -0.05, 0.006],
      [0.207, -0.05, 0.008],
      [0.207, 0.012, 0.006],
      [0.19, 0.012],
    ],
    32,
  );
  assembly.add(cover, 'machined', Y_TO_X);
  around(8, (a) => assembly.add(stud(0.013), 'steel', stand([-0.03, 0.1 * cos(a), 0.1 * sin(a)], [-1, 0, 0])));
}

/** The inner stage: the tunnel itself, with its bend and the flange at its end. */
export function addInnerStage(assembly: Assembly, detail: Detail): void {
  const path: Vec3[] = [
    [-0.02, 0, 0],
    [TUNNEL_CORNER, 0, 0],
    [JOINT[0], JOINT[1], 0],
  ];
  assembly.add(pipe(path, { r: 0.195, bend: 0.16, radial: detail === 1 ? 24 : 16, step: 0.05 }), 'steel');
  addTail(assembly);
  for (let i = 0; i < 5; i++) {
    const rib = turned(
      [
        [0.19, 0.62 + i * 0.16],
        [0.208, 0.62 + i * 0.16],
        [0.208, 0.65 + i * 0.16],
        [0.19, 0.65 + i * 0.16],
      ],
      24,
    );
    assembly.add(rib, 'forged', Y_TO_X);
  }
  const joint = atJoint();
  const collar = (r0: number, r1: number, x0: number, x1: number, material: MaterialKey, seg = 32) => {
    const section = turned(
      [
        [r0, x0],
        [r1, x0],
        [r1, x1],
        [r0, x1],
      ],
      seg,
    );
    assembly.add(section, material, compose(joint, Y_TO_X));
  };
  collar(0.12, FLANGE, -0.055, -0.002, 'machined');
  collar(0.18, 0.255, -0.12, -0.05, 'forged');
  collar(0.2, 0.235, -0.004, 0.004, 'machined', 28);
  around(
    12,
    (a) => {
      const bolt = stand([-0.055, 0.265 * cos(a), 0.265 * sin(a)], [-1, 0, 0]);
      assembly.add(stud(0.016), 'forged', compose(joint, bolt));
    },
    PI / 12,
  );
}

/** A hook pivots on one flange, reaches over the joint and pulls the other in. x runs across the joint, y outward. */
export function addHook(assembly: Assembly): void {
  const claw = outline(
    [
      [-0.09, -0.03, 0.02],
      [-0.03, -0.045, 0.01],
      [0.0, 0.012, 0.01],
      [0.06, 0.012, 0.01],
      [0.062, -0.05, 0.008],
      [0.1, -0.05, 0.02],
      [0.11, 0.05, 0.03],
      [-0.07, 0.055, 0.03],
    ],
    { seg: 2 },
  );
  assembly.add(slab(claw, 0.07, 0.008), 'machined', translate(0, 0, -0.035));
  assembly.add(rod([-0.06, 0, -0.06], [-0.06, 0, 0.06], 0.022, 8), 'machined');
}

/** A lit band on either side of the joint. */
export function addCollar(assembly: Assembly): void {
  const R0 = 0.256;
  const R1 = 0.272;
  for (const [x0, x1] of [
    [-0.1, -0.062],
    [0.062, 0.1],
  ]) {
    const lit = turned(
      [
        [R0, x0],
        [R1, x0],
        [R1, x1],
        [R0, x1],
      ],
      40,
      0.003,
    );
    assembly.add(lit, 'tip', Y_TO_X);
  }
}

/** One of the lights that run round the finished ring. */
export function addRunningLight(assembly: Assembly): void {
  assembly.add(box(0.1, 0.03, 0.014, 0.005), 'tip');
}
