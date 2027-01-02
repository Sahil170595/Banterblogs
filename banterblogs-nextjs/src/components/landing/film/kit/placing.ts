import * as THREE from 'three';
import { TAU } from './maths';
import { toVector, type PointLike } from './sweep';

// Matrices that put parts where they belong.

const { abs, cos, sin } = Math;

export const translate = (x = 0, y = 0, z = 0): THREE.Matrix4 => new THREE.Matrix4().makeTranslation(x, y, z);
/** Turned about x, then y, then z (radians). */
export const rotate = (x = 0, y = 0, z = 0): THREE.Matrix4 =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(x, y, z));
export const scale = (x: number, y = x, z = x): THREE.Matrix4 => new THREE.Matrix4().makeScale(x, y, z);
export const compose = (...matrices: readonly THREE.Matrix4[]): THREE.Matrix4 =>
  matrices.reduce((product, m) => product.multiply(m), new THREE.Matrix4());

export const turnZ = (angle: number): THREE.Matrix4 => rotate(0, 0, angle);
/** Turned about +Y so that +X goes to the angle that ring() and arcPoints() use. */
export const turnY = (angle: number): THREE.Matrix4 => rotate(0, -angle, 0);
/** Lays something that stands along +Y along +Z, or along +X. Shared: never change them. */
export const Y_TO_Z = rotate(Math.PI / 2);
export const Y_TO_X = rotate(0, 0, -Math.PI / 2);

/** Stands a part that points along +Z on `position`, facing `direction`. */
export function stand(
  position: PointLike = [0, 0, 0],
  direction: PointLike = [0, 0, 1],
  roll = 0,
  size: number | readonly [number, number, number] = 1,
): THREE.Matrix4 {
  const facing = toVector(direction).normalize();
  const up = abs(facing.y) > 0.99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const x = up.cross(facing).normalize();
  const y = facing.clone().cross(x);
  return new THREE.Matrix4()
    .makeBasis(x, y, facing)
    .multiply(new THREE.Matrix4().makeRotationZ(roll))
    .scale(typeof size === 'number' ? new THREE.Vector3(size, size, size) : new THREE.Vector3(...size))
    .setPosition(toVector(position));
}

/** Calls `place(angle, index)` for `count` even steps round a circle. */
export const around = <T>(count: number, place: (angle: number, index: number) => T, from = 0): T[] =>
  Array.from({ length: count }, (_, i) => place(from + (i / count) * TAU, i));

/** Places for bolts on a circle in the plane z, each turned with the circle. */
export const boltCircle = (count: number, r: number, z = 0, from = 0): THREE.Matrix4[] =>
  around(count, (a) => stand([r * cos(a), r * sin(a), z], [0, 0, 1], a), from);
