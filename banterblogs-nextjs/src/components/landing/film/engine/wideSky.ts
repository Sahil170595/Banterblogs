import * as THREE from 'three';
import type { Placed } from './galaxy/galaxy';
import { LensFlight } from './lensFlight';
import { CameraPath, COMPOSED_FOR, isTall } from './path';

// The galaxy stands behind an upright picture as its first screen needs it, and
// that is another way than behind a wide one. An act that was composed with the
// band where a wide picture has it can have it there in both (`wideSky` in its
// grade): it is turned over to that and back while the lens is on its way.

export class WideSky {
  private flight: LensFlight | null = null;
  private readonly matrix = new THREE.Matrix4();
  private readonly own = new THREE.Quaternion();
  private readonly wide = new THREE.Quaternion();

  /** cut: see LensFlight.layout() */
  layout(aspect: number, cut: number): void {
    this.flight = null;
    if (!isTall(aspect)) return;
    const path = new CameraPath();
    path.layout(COMPOSED_FOR);
    this.flight = new LensFlight();
    this.flight.layout(COMPOSED_FOR, path, cut);
  }

  /** Turns the galaxy behind an upright picture so far towards how a wide one has it: 0 not at all, 1 all the way. */
  turn(placed: Placed, share: number, u: number, camera: THREE.PerspectiveCamera): void {
    if (!this.flight || share <= 0) return;
    const { own, wide, matrix } = this;
    own.setFromRotationMatrix(matrix.setFromMatrix3(placed.frame));
    wide.setFromRotationMatrix(matrix.setFromMatrix3(this.flight.at(u, camera).frame));
    placed.frame.setFromMatrix4(matrix.makeRotationFromQuaternion(own.slerp(wide, share)));
  }
}
