import * as THREE from 'three';
import type { MachineStage } from '../acts/scene';

// Machines stand on orbits round the hole, and every one of them points at it.

export interface OrbitPlace {
  /** radians round the hole */
  bearing: number;
  /** radians it leans to face the hole's centre */
  pitch: number;
  position: THREE.Vector3;
  /** from the machine's own frame to the world: +X along the orbit, +Y up, -Z towards the hole */
  frame: THREE.Matrix4;
}

/** A place `distance` from the hole's axis, by bearing and height. */
export const aroundHole = (out: THREE.Vector3, distance: number, bearing: number, height: number): THREE.Vector3 =>
  out.set(distance * Math.sin(bearing), height, distance * Math.cos(bearing));

export function orbitPlace({ place }: MachineStage): OrbitPlace {
  const { distance, height } = place;
  const bearing = THREE.MathUtils.degToRad(place.bearing);
  const pitch = Math.atan2(-height, distance);
  const position = aroundHole(new THREE.Vector3(), distance, bearing, height);
  const facing = new THREE.Euler(pitch, bearing, 0, 'YXZ');
  return { bearing, pitch, position, frame: new THREE.Matrix4().makeRotationFromEuler(facing).setPosition(position) };
}
