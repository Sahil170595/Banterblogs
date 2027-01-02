import * as THREE from 'three';
import { CORE_ID, type SystemId } from '@/lib/ecosystem';
import { gateway } from '../acts';
import { span, type Rig } from '../kit';
import type { FilmFrame, FilmLabel } from '../types';
import { LINE_UP } from './lineUp';
import { forShape } from './path';
import { linesAt, nameAt, stepAt, toldAt } from './telling';
import { timedAct } from './timeline';

// Where each machine of the line-up is on screen, for the page to write its
// name beside it.

const { cos, sin, tan } = Math;
const { degToRad } = THREE.MathUtils;
const [COMES, NAMED, GOES, GONE] = gateway.labels.at.map(timedAct('gateway').at);

const seen = new THREE.Vector3();

/** Across and down the picture, 0 to 1. */
function onScreen(place: THREE.Vector3, camera: THREE.Camera): { x: number; y: number } {
  const { x, y } = place.project(camera);
  return { x: (x + 1) / 2, y: (1 - y) / 2 };
}

/** How far the names are here, 0 to 1. */
const namedAt = (u: number) => span(u, COMES, NAMED) * (1 - span(u, GOES, GONE));

/** A label for each of the nine, and one for the core, which lies `toCore`, once it is called. None outside the roll call. */
export function labelsAt(
  u: number,
  rigs: ReadonlyMap<SystemId, Rig>,
  camera: THREE.PerspectiveCamera,
  aspect: number,
  toCore: THREE.Vector3,
): FilmLabel[] {
  if (u <= COMES || u >= GONE) return [];
  const named = namedAt(u);
  const places = forShape(gateway.labels.place, aspect);
  const view = tan(degToRad(camera.fov) / 2);
  const labels = LINE_UP.flatMap((id): FilmLabel[] => {
    const rig = rigs.get(id);
    if (!rig) return [];
    const { root, bounds } = rig;
    const { x, y } = onScreen(seen.copy(root.position), camera);
    // half its height on screen, as a share of the frame's
    const reach = (bounds * root.scale.x) / root.position.distanceTo(camera.position) / view / 2;
    const { way, edge } = places[id];
    const lead = [cos(degToRad(way)), sin(degToRad(way))] as const;
    return [
      {
        id,
        x: x + (lead[0] * edge * reach) / aspect,
        y: y + lead[1] * edge * reach,
        opacity: root.visible ? named * nameAt(id, u) : 0,
        lead,
        machine: { x, y, reach },
      },
    ];
  });
  // in the black disc, over the end of the line that calls it
  const core = onScreen(seen.copy(camera.position).add(toCore), camera);
  return [...labels, { id: CORE_ID, ...core, opacity: named * stepAt('core', u) * linesAt(u) }];
}

/** What the page is told of the roll call with every frame. */
export function rollCallAt(...view: Parameters<typeof labelsAt>): Pick<FilmFrame, 'labels' | 'told'> {
  return { labels: labelsAt(...view), told: toldAt(view[0]) };
}
