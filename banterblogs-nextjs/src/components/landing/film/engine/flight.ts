import * as THREE from 'three';
import { Spring, lerp } from '../kit';
import type { HoleParams } from './hole/quality';

// The camera's way to a plate that was clicked. The page may change at any
// moment of it, so it is a move that is right wherever it is cut: straight at
// the plate from the first frame on, and slower the nearer it comes.

const { abs, min } = Math;

/** seconds the camera takes to be all but there; and how much sooner it has turned to the plate, as a power */
const SECONDS = 0.44;
const TURNS_FIRST = 1.5;
/** Over a plate, in its own frame: where the camera comes to, and what it looks at. */
const EYE = new THREE.Vector3(0, 2.15, 1.5);
const LOOK = new THREE.Vector3(0, 0, -0.18);
const STRAIGHT = new THREE.Quaternion();
/** degrees */
const LENS = 40;
/** Closer than this it is there, or back. */
const ARRIVED = 1e-3;
/** The shutter on the way: seconds it is open, and the longest blur, as a share of the distance from its centre. */
const EXPOSURE = 1 / 96;
const LONGEST_BLUR = 0.02;

export class Flight {
  /** the plate it flies at, or null on its way back */
  plate: number | null = null;
  /** the plate it flies at, or comes back from */
  target = 0;
  private readonly way = new Spring(0, SECONDS);
  /** a camera only for its lookAt() */
  private readonly aim = new THREE.PerspectiveCamera();
  private readonly aside = new THREE.Quaternion();
  private readonly eye = new THREE.Vector3();
  private readonly look = new THREE.Vector3();

  /** how far along it is, 0 to 1 */
  get share(): number {
    return this.way.value;
  }
  get isUnderway(): boolean {
    return this.plate !== null || this.way.value > 0;
  }

  to(plate: number | null): void {
    this.plate = plate;
    this.target = plate ?? this.target;
  }

  step(dt: number): void {
    if (!this.isUnderway) return;
    this.way.follow(this.plate === null ? 0 : 1, dt);
    if (this.plate !== null || this.way.value > ARRIVED) return;
    this.way.value = this.way.velocity = 0;
  }

  /** Moves a camera from where the film has it. plate: how the plate stands in the world. Returns what the lens does. */
  bend(camera: THREE.PerspectiveCamera, plate: THREE.Matrix4): Pick<HoleParams, 'focus' | 'rush' | 'rushCentre'> {
    const { aim, aside, eye, look, share, way } = this;
    look.copy(LOOK).applyMatrix4(plate);
    eye.copy(EYE).applyMatrix4(plate);
    // How far beside the plate it looks. Only that is turned away on the way, about a plate that is looked at all
    // along: turned from one end to the other instead, it would lose a far plate from view while it comes closer.
    aim.position.copy(camera.position);
    aim.lookAt(look);
    aside.copy(aim.quaternion).invert().multiply(camera.quaternion);
    aside.slerp(STRAIGHT, 1 - (1 - share) ** TURNS_FIRST);
    const speed = abs(way.velocity) * camera.position.distanceTo(eye);
    camera.position.lerp(eye, share);
    aim.position.copy(camera.position);
    aim.lookAt(look);
    camera.quaternion.copy(aim.quaternion).multiply(aside);
    camera.fov = lerp(camera.fov, LENS, share);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const focus = camera.position.distanceTo(look);
    const { x, y } = look.project(camera);
    return { focus, rush: min(LONGEST_BLUR, (speed * EXPOSURE) / focus), rushCentre: [(x + 1) / 2, (y + 1) / 2] };
  }
}
