import * as THREE from 'three';
import type { Mirrored } from '../../kit';
import { WHEEL_PLACE } from '../chimeraMultiAgent/flight';
import { ROOM } from './room';

// The wheel in the floor of the bridge: while it stands in the round window, the
// polished stone mirrors it. It is twenty units off and as flat as a coin, so a
// photograph of it is enough, taken once from before it. That hangs in the
// wheel's own plane, and turns, slides and sinks with it.

/** The machine that is mirrored, as its rig is named. */
const WHEEL_ID = 'chimera-multi-agent';
/** How far all that is on it reaches from its axis: half the side of the photograph, in units of the wheel. */
const REACH = 4.6;
/** How far before the wheel it is taken from: as far as the eye is that looks out of the floor. */
const AWAY = ROOM.hole + 1 - WHEEL_PLACE.distance;
/**
 * When: in the light of the bridge, with the wheel whole. The seconds are those at which the light that runs round its
 * ring is at the foot of that, where no floor shows it.
 */
const TAKEN = { at: 0.2, time: 3.6 };
/** The stone is not quite a mirror: a point of the picture is so many pixels wide in it. */
const SOFT = 1.6;
/** A number as GLSL wants it. */
const f = (x: number) => x.toFixed(5);

export const WHEEL_GLSL = /* glsl */ `
uniform sampler2D bWheelMap;
uniform mat4 bWheel;
uniform float bWheelOn;

/* where the photograph of the wheel is met from p along R, in the bridge's own frame, and how wide a pixel is there, both as shares of its side; px is that width as a slope. Nowhere: outside it */
vec3 bWheelAt( vec3 p, vec3 R, float px ) {
  vec3 o = ( bWheel * vec4( p, 1.0 ) ).xyz, d = ( bWheel * vec4( R, 0.0 ) ).xyz;
  float t = - o.z / min( d.z, -0.0001 );
  if ( t < 0.0 ) return vec3( -1.0 );
  return vec3( ( o.xy + d.xy * t ) * ${f(0.5 / REACH)} + 0.5, px * t * ${f(0.5 / REACH)} );
}

/* what of the wheel is seen there: its light, and how much it hides of what is behind it */
vec4 bWheelFrom( vec3 p, vec3 R, float px ) {
  vec3 at = bWheelAt( p, R, px );
  vec2 off = abs( at.xy - 0.5 );
  if ( max( off.x, off.y ) > 0.5 ) return vec4( 0.0 );
  return textureLod( bWheelMap, at.xy, log2( max( 1.0, at.z * ${f(SOFT)} * float( textureSize( bWheelMap, 0 ).x ) ) ) );
}
`;

/** Where the wheel is, and what it looks like, for the shader. */
export interface WheelPlace {
  /** nothing until it is taken */
  bWheelMap: THREE.IUniform<THREE.Texture | null>;
  /** turns the bridge's own frame into that of the wheel, as it stands and is turned at the moment */
  bWheel: THREE.IUniform<THREE.Matrix4>;
  /** 1 while it is on stage */
  bWheelOn: THREE.IUniform<number>;
}
export const createWheelPlace = (): WheelPlace => ({
  bWheelMap: { value: null },
  bWheel: { value: new THREE.Matrix4() },
  bWheelOn: { value: 0 },
});

/** All of the wheel is in one group, which turns and sinks in the frame of the machine. */
const wheelIn = (machine: THREE.Object3D): THREE.Object3D => machine.children[0];

/**
 * Lets the floor mirror the wheel. Where that is, is read each time the floor is drawn: then every machine stands in
 * its place, in whatever order they came in. What it looks like, the film has to photograph.
 */
export function mirrorWheel(floor: THREE.Mesh, bridge: THREE.Object3D, { bWheelMap, bWheel, bWheelOn }: WheelPlace): Mirrored {
  floor.onBeforeRender = () => {
    const machine = bridge.parent?.children.find(({ name }) => name === WHEEL_ID);
    bWheelOn.value = machine?.visible && bWheelMap.value ? 1 : 0;
    if (!machine || !bWheelOn.value) return;
    bWheel.value.copy(wheelIn(machine).matrixWorld).invert().multiply(floor.matrixWorld);
  };
  return {
    id: WHEEL_ID,
    ...TAKEN,
    aim: (camera, machine) => {
      camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(REACH / AWAY));
      camera.aspect = 1;
      camera.updateProjectionMatrix();
      camera.matrixAutoUpdate = false;
      camera.matrix.multiplyMatrices(wheelIn(machine).matrixWorld, new THREE.Matrix4().makeTranslation(0, 0, AWAY));
      camera.matrix.decompose(camera.position, camera.quaternion, camera.scale);
      camera.updateMatrixWorld(true);
    },
    show: (photograph) => {
      bWheelMap.value = photograph;
    },
  };
}
