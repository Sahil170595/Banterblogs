import {
  Assembly,
  Y_TO_Z,
  boltCircle,
  box,
  exactSegments,
  sector,
  slab,
  stud,
  translate,
  turned,
  type KitGeometry,
} from '../../kit';
import { BLADE_PIN } from './measures';

// What turns inside the ring: the blades of the iris that shuts the opening,
// and the constitutional router, two rings that turn against each other.

const { PI, cos, sin } = Math;

/** A sickle blade with its ribs, a wear strip along the cutting edge, and the pin it swings on at the origin. */
export function addBlade(assembly: Assembly): void {
  const aboutPin = (geometry: KitGeometry) => geometry.translate(-BLADE_PIN, 0, 0);
  const sickle = sector(1.54, 2.28, -0.1, 1.76, { r: 0.2, seg: exactSegments(20) });
  assembly.add(aboutPin(slab(sickle, 0.02, 0.006)), 'forged');
  const doubler = sector(1.74, 2.14, 0.06, 1.66, { r: 0.12, seg: exactSegments(16) });
  assembly.add(aboutPin(slab(doubler, 0.012, 0.004)), 'forged', translate(0, 0, 0.019));
  const wearStrip = sector(1.535, 1.6, -0.02, 1.72, { r: 0.012, seg: exactSegments(20) });
  assembly.add(aboutPin(slab(wearStrip, 0.034, 0.005)), 'machined');
  const rib = sector(1.905, 1.935, 0.16, 1.56, { r: 0.008, seg: exactSegments(14) });
  assembly.add(aboutPin(slab(rib, 0.02, 0.003)), 'machined', translate(0, 0, 0.028));
  const pin = turned(
    [
      [0, 0],
      [0.11, 0],
      [0.11, 0.05],
      [0.06, 0.07],
      [0, 0.07],
    ],
    16,
  );
  assembly.add(pin, 'machined', Y_TO_Z);
  for (let i = 0; i < 12; i++) {
    const a = 0.1 + i * 0.135;
    assembly.add(stud(0.013), 'machined', translate(1.665 * cos(a) - BLADE_PIN, 1.665 * sin(a), 0.02));
  }
}

export function addRouter(assembly: Assembly): void {
  const NODES = 18;
  const seg = exactSegments(96);
  const ring = turned(
    [
      [1.24, -0.1],
      [1.24, 0.1],
      [1.34, 0.12],
      [1.34, -0.12],
    ],
    seg,
  );
  assembly.add(ring, 'forged', Y_TO_Z);
  const track = turned(
    [
      [1.235, 0.1],
      [1.235, 0.125],
      [1.27, 0.125],
      [1.27, 0.1],
    ],
    seg,
  );
  assembly.add(track, 'machined', Y_TO_Z);
  assembly.addAll(box(0.1, 0.2, 0.3, 0.02), 'forged', boltCircle(NODES, 1.31));
  assembly.addAll(box(0.05, 0.1, 0.32, 0.012), 'copper', boltCircle(NODES / 2, 1.265));
  assembly.addAll(box(0.022, 0.13, 0.012, 0.003), 'seam', boltCircle(NODES, 1.305, 0.122, PI / NODES));
}
