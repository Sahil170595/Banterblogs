import * as THREE from 'three';
import { ACTS } from '../../acts';
import { thisSite } from '../acts';
import type { PageWindow } from '../../rollCallRoom';
import type { FilmBox, FilmLay } from '../types';
import { fitsBeside } from './beside';
import { fitFor } from './fit';
import { CameraPath, type Fit, type Fits } from './path';
import { actAt, timedAct } from './timeline';

// The still under the film was taken in a frame of another shape, and it is cut
// to fill the window, so the same thing is larger in it: by half in a window as
// tall as it is wide. Seen from the same place, that is a zoom and no more. So
// the canvas can be laid over the still, and drawn back from there to its own
// frame, instead of the picture jumping to another size.

const { abs, max, min, tan } = Math;

/** From here on the camera on the far side takes the picture. */
const CUT = timedAct('this-site').at(thisSite.hall.cut);
/** The share of the way to its subject that the camera may stand elsewhere: nobody can tell. */
const SAME_PLACE = 0.01;

interface Shot {
  camera: THREE.PerspectiveCamera;
  /** how far away what it looks at is */
  reach: number;
  /** half the frame's height for a thing as far away as it is high */
  half: number;
}

/** What is seen at u in a frame of this shape. */
function take(u: number, { width, height }: Pick<FilmBox, 'width' | 'height'>, fit?: Fit, besides?: Fits): Shot {
  const path = new CameraPath();
  path.layout(width / height, fit, besides);
  const camera = new THREE.PerspectiveCamera();
  const { focus } = u >= CUT ? path.poseHall(camera, u) : path.pose(camera, u);
  return { camera, reach: focus, half: tan(THREE.MathUtils.degToRad(camera.fov) / 2) };
}

/**
 * How the canvas has to lie at u to show what the still of that act shows, both in CSS pixels from the canvas's corner.
 * Null if nothing does that: the camera is not where the still was taken.
 */
export function layOverStill(u: number, canvas: PageWindow, still: FilmBox): FilmLay | null {
  if (!(canvas.width > 0 && canvas.height > 0 && still.width > 0 && still.height > 0)) return null;
  const { rest } = ACTS[actAt(u).index];
  // the still was taken in a window with room for everything
  const film = take(u, canvas, fitFor(canvas), fitsBeside(canvas));
  const shown = take(rest, still);
  const apart = film.camera.position.distanceTo(shown.camera.position);
  if (apart > SAME_PLACE * min(film.reach, shown.reach)) return null;

  const scale = (still.height * film.half) / (canvas.height * shown.half);
  // the still's middle as the film sees it, from the middle of the canvas
  const ahead = shown.camera.getWorldDirection(new THREE.Vector3()).transformDirection(film.camera.matrixWorldInverse);
  if (ahead.z >= 0) return null;
  const pixels = canvas.height / 2 / film.half / -ahead.z;
  /** never so far that the page shows beside the canvas */
  const within = (shift: number, side: number) => {
    const most = max(0, ((scale - 1) * side) / 2);
    return abs(shift) <= most ? shift : Math.sign(shift) * most;
  };
  return {
    scale,
    x: within(still.x + (still.width - canvas.width) / 2 - scale * ahead.x * pixels, canvas.width),
    y: within(still.y + (still.height - canvas.height) / 2 + scale * ahead.y * pixels, canvas.height),
  };
}
