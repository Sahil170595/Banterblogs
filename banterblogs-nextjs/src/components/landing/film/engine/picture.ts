import * as THREE from 'three';
import type { SystemId } from '@/lib/ecosystem';
import type { PageWindow } from '../../rollCallRoom';
import { thisSite } from '../acts';
import { ease, span, type Mirrored, type Rig } from '../kit';
import type { ArchiveRig } from '../machines/archive';
import type { FilmMaterials } from '../materials/createMaterials';
import type { FilmFrame } from '../types';
import { Cast } from './cast';
import { HALL_PLACE, isTunnelThere, lightTunnel, reflectedAt, runAt, wakeSky } from './hall';
import type { Round } from './galaxy/orbits';
import type { Hole, HoleFrame } from './hole/hole';
import { KeyShadow } from './keyShadow';
import { ActLights, litBy } from './light';
import { rollCallAt } from './labels';
import { LineUpOrbit } from './lineUp';
import { showCalls } from './links';
import { clockOf } from './onward';
import { gradeAt } from './look';
import { CameraPath, forShape, type Sway } from './path';
import { fitsBeside } from './beside';
import { fitFor } from './fit';
import { LensFlight } from './lensFlight';
import type { Plates } from './plates';
import { shutterBlur } from './shutter';
import type { Spotlight } from './spotlight';
import type { Stage } from './stage';
import { actAt, timedAct, type TimedAct } from './timeline';
import { WideSky } from './wideSky';

// One picture of the film: everything that is there at u, put in its place, lit
// and drawn. It keeps no time of its own. The same moment always gives the same
// picture, apart from what the reader's hand has done to the plates and the
// spotlight, which the loop moves on.

const { floor, max, min, tan } = Math;

const act = timedAct('this-site');
const { hall } = thisSite;
/** From here on the camera on the far side draws the picture: both see nothing but the core then. */
const CUT = act.at(hall.cut);
/** The far end of its view: past that of the tunnel. */
const HALL_FAR = 400;
/** The camera is held still over so much of u before that: the two pictures would not sway alike. */
const STEADIES = 0.3;
/** How much a camera that is held by hand sways at u, 0 to 1. */
export const swayAt = (u: number): number => 1 - span(u, CUT - STEADIES, CUT);

/** Finer than so many pixels to a CSS pixel, small writing is no easier to read: it is as small to the eye. */
const EYE = 1.7;
/** Least half width of a cable or a rail in the picture, in pixels. */
const THINNEST = { high: 0.55, low: 0.7 };
/** what is in focus on the far side while the camera falls, for the blur of the shutter */
const HALL_FOCUS = 4;
/** the least aperture that draws the depth of field at all */
const LEAST_APERTURE = 0.011;
/** the seed of the grain in a picture that must come out the same each time */
const STILL_GRAIN = 0.3;

export interface Moment {
  u: number;
  /** seconds of ambient time */
  time: number;
  /** those by which the sky behind the archive turns and the person in it walks, if they are others: in a phone's loop both stand still */
  skyTime?: number;
  /** in a phone's loop: the clock of all that only goes one way (stars, gas, sparks, dust, the light on a line), and how much light the calls have */
  round?: Round;
  /** u a second */
  velocity: number;
  /** for how many pictures it has been standing */
  stood: number;
  /** draws what this moment does not need too, as faintly as it can be, so that it exists before an act asks for it */
  rehearses: boolean;
  /** moving too fast to be looked at */
  isFlung: boolean;
  pointer: Sway['pointer'];
  /** what the reader does to the archive */
  plates: Plates;
}

type Solid = Pick<HoleFrame, 'scene'>;

export interface PictureOptions {
  hole: Hole;
  stage: Stage;
  shadowMap: THREE.WebGLShadowMap;
  high: boolean;
  /** no sway, no shutter, no lights that come up: every picture depends on u and time alone */
  still: boolean;
  /** ambient time stands: no sway */
  frozen: boolean;
  /** how far the lights of an act's machine have come up, 0 to 1 */
  risen: (machine: TimedAct) => number;
}

/** What the canvas is, in CSS pixels and pixels to each of them. */
export interface Canvas extends PageWindow {
  density: number;
}

export class Picture {
  readonly camera = new THREE.PerspectiveCamera(30, 1, 0.05, 400);
  readonly cast: Cast;
  archive: ArchiveRig | null = null;
  materials: FilmMaterials | null = null;

  /** the camera on the far side, as it drew the archive last */
  readonly hallCamera = new THREE.PerspectiveCamera(60, 1, 0.05, HALL_FAR);
  private readonly lineUp = new LineUpOrbit();
  private readonly lights = new ActLights();
  private readonly shadow: KeyShadow;
  private readonly path = new CameraPath();
  private readonly flight = new LensFlight();
  private readonly wideSky = new WideSky();
  private canvas: Canvas = { width: 1, height: 1, density: 1 };
  private aspect = 0;

  constructor(private readonly options: PictureOptions) {
    const { stage, high, shadowMap } = options;
    this.cast = new Cast(this.lineUp, high);
    this.shadow = new KeyShadow(shadowMap);
    stage.hall.position.copy(HALL_PLACE);
    stage.hall.rotation.y = Math.PI;
  }

  fit(canvas: Canvas): void {
    const { width, height, queried } = this.canvas;
    this.canvas = canvas;
    // its shape is not all that counts: the page's words are as large in a small window as in a large one
    if (this.aspect > 0 && canvas.width === width && canvas.height === height && canvas.queried === queried) return;
    const aspect = canvas.width / canvas.height;
    this.aspect = aspect;
    this.path.layout(aspect, fitFor(canvas), fitsBeside(canvas));
    this.flight.layout(aspect, this.path, CUT, canvas.height);
    this.wideSky.layout(aspect, CUT);
    this.lineUp.layout(aspect, this.path);
    this.archive?.keepTo(forShape(hall.aisle, aspect));
  }

  addMachine(id: SystemId, rig: Rig): void {
    this.cast.rigs.set(id, rig);
    this.shadow.renew();
    if (rig.mirrors) this.photograph(id, rig.mirrors);
  }

  /** Takes the picture that one machine shows of another. Every frame puts all of them back in their places. */
  private photograph(by: SystemId, { id, at, time, aim, show }: Mirrored): void {
    const { cast, path } = this;
    const { stage } = this.options;
    const other = cast.rigs.get(id);
    // it could not be made: then there is nothing to mirror
    if (!other) return;
    const act = timedAct(by);
    const u = act.at(at);
    const camera = new THREE.PerspectiveCamera();
    const height = stage.photographSide;
    // as the hero of its own act it is there wherever the lens is
    const view = { camera, u, time, act: timedAct(id), height, density: 1, caster: null };
    cast.place(view);
    aim(camera, other.root);
    // and again, in the detail it has from there
    cast.place(view);
    for (const { root } of cast.rigs.values()) root.visible = root === other.root;
    stage.links.mesh.visible = false;
    const light = this.lights.at(u, act, { bearing: path.placeAt(u).bearing, aim: path.aim, risen: () => 1 });
    // the one shadow there is belongs to whoever is in shot
    stage.lights.set({ ...light, shadow: 0 });
    this.setThinnest(camera, { height, density: 1 }, height);
    this.setClock(time);
    stage.show('machines');
    show(stage.photograph(camera));
  }

  addArchive(rig: ArchiveRig): void {
    this.archive = rig;
    rig.keepTo(forShape(hall.aisle, this.aspect));
    this.shadow.renew();
  }

  /** The names of the machines, where they are in the picture last drawn at u, and how far their sentence is told. */
  rollCallAt(u: number): Pick<FilmFrame, 'labels' | 'told'> {
    return rollCallAt(u, this.cast.rigs, this.camera, this.aspect, this.flight.coreFor(u, this.camera));
  }

  /** The light on one machine of the roll call. */
  get spotlight(): Spotlight {
    return this.lineUp.spotlight;
  }

  draw(moment: Moment): void {
    const { hole, stage, still } = this.options;
    const { u, time, skyTime = time, round, rehearses } = moment;
    const { params } = hole;
    Object.assign(params, { exposure: gradeAt('exposure', u), aperture: 0, rush: 0 });
    this.setClock(time, round);
    const isInHall = this.archive !== null && u >= CUT;
    if (this.archive && isInHall) this.moveArchive(this.archive, moment);
    const world = isInHall ? this.drawHall(moment) : this.drawMachines(moment);
    if (rehearses) {
      stage.settle();
      params.aperture = max(params.aperture, LEAST_APERTURE);
    }
    const sky = isInHall ? wakeSky(this.flight.inHall(u, this.hallCamera, HALL_PLACE), u, skyTime) : this.flight.at(u, this.camera);
    sky.sky *= gradeAt('sky', u);
    this.wideSky.turn(sky, gradeAt('wideSky', u), u, this.camera);
    hole.trace(isInHall ? this.hallCamera : this.camera, { ...world, time, round, sky });
    hole.finish(still ? STILL_GRAIN : (time * 7.13) % 1);
  }

  private setClock(time: number, round?: Round): void {
    if (!this.materials) return;
    const { kTime, kClock } = this.materials.shared;
    kTime.value = time;
    kClock.value.set(...clockOf(time, round));
  }

  private moveArchive(archive: ArchiveRig, { u, time, skyTime, plates }: Moment): void {
    const [unrolls, isFloor] = hall.unroll.map(act.at);
    const [drifts, isClose] = hall.drift.map(act.at);
    archive.root.visible = isTunnelThere(u);
    if (!archive.root.visible) return;
    archive.update(span(u, unrolls, isFloor, ease.linear), time, 1 - span(u, drifts, isClose), plates, runAt(u, this.path, this.flight.shadowAt(u)), skyTime);
    archive.look(gradeAt('sheen', u) * reflectedAt(u), gradeAt('letters', u));
  }

  /** Lights and draws the far side for the hall's camera. */
  private drawFarSide(u: number, target: THREE.WebGLRenderTarget): void {
    const { stage } = this.options;
    stage.lights.set(lightTunnel(u, this.path, this.lights.inHall(this.hallCamera, thisSite, gradeAt('hallDisk', u), HALL_PLACE), this.flight.shadowAt(u)));
    this.setThinnest(this.hallCamera);
    stage.show('hall');
    stage.draw(target, this.hallCamera);
  }

  /** The far side as the whole picture. */
  private drawHall(moment: Moment): Solid {
    const { path } = this;
    const { stage, hole } = this.options;
    Object.assign(hole.params, path.poseHall(this.hallCamera, moment.u));
    this.blur(moment, HALL_FOCUS, this.hallCamera, path.hallPositionAt);
    Object.assign(hole.params, moment.plates.bend(this.hallCamera));
    const target = moment.stood > 0 ? stage.atRest : stage.main;
    this.drawFarSide(moment.u, target);
    return { scene: { target } };
  }

  /** The machines, in the middle of the galaxy. */
  private drawMachines(moment: Moment): Solid {
    const { stage, hole, still, frozen } = this.options;
    const { u, time, pointer } = moment;
    const { camera, cast, flight, lineUp, path } = this;
    const amount = still || frozen ? 0 : swayAt(u);
    const lens = path.pose(camera, u, { time, amount, pointer });
    lineUp.fly(camera, flight.coreFor(u, camera), u, time);
    Object.assign(hole.params, lens);
    this.blur(moment, lens.focus, camera, path.positionAt);

    this.setStage(moment);
    if (cast.isEmpty) return {};
    this.setThinnest(camera);
    stage.draw(stage.main, camera);
    return { scene: { target: stage.main } };
  }

  /** Puts the machines, the light between them and the lights in place. */
  private setStage({ u, time, round, isFlung }: Moment): void {
    const { stage, risen, high, still, frozen } = this.options;
    const { camera, cast, shadow, canvas, path, flight } = this;
    const now = actAt(u);
    const light = this.lights.at(u, now, { bearing: path.placeAt(u).bearing, aim: path.aim, risen });
    const { height, density } = canvas;
    const pose = cast.place({ camera, u, time, act: now, height, density, caster: shadow.caster });
    showCalls(stage.links, { u, clock: clockOf(time, round), light: round?.calls, camera, core: flight.coreFor(u, camera), shadow: flight.shadowAt(u), height, rootOf: (id) => cast.rigs.get(id)?.root });
    shadow.update(cast.rigs, pose, {
      machine: litBy(now)?.id ?? null,
      light,
      flung: isFlung,
      everyFrame: high || still || frozen,
    });
    stage.lights.set(light);
    stage.show('machines');
  }

  private setThinnest(
    { fov }: THREE.PerspectiveCamera,
    { height, density }: Pick<Canvas, 'height' | 'density'> = this.canvas,
    drawnHigh = this.options.stage.main.height,
  ): void {
    if (!this.materials) return;
    const half = this.options.high ? THINNEST.high : THINNEST.low;
    const { kPixel, kPicture } = this.materials.shared;
    const pixels = max(1, floor(height * density));
    kPixel.value = (half * 2 * tan(THREE.MathUtils.degToRad(fov) / 2)) / (height * density);
    kPicture.value.set(height * min(density, EYE), drawnHigh / pixels);
  }

  private blur(
    moment: Moment,
    focus: number,
    camera: THREE.PerspectiveCamera,
    positionAt: CameraPath['positionAt'],
  ): void {
    const { still, high, hole } = this.options;
    if (still) return;
    const { u, velocity } = moment;
    const blur = shutterBlur({ u, velocity, focus, camera, positionAt }, high, gradeAt('rush', u) * this.flight.shutter(u));
    if (blur) Object.assign(hole.params, blur);
  }
}
