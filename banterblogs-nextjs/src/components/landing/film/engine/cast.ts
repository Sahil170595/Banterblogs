import * as THREE from 'three';
import type { SystemId } from '@/lib/ecosystem';
import { chimera, gateway } from '../acts';
import type { MachineStage } from '../acts/scene';
import { FAR_CELLS, clamp01, ease, span, type Rig } from '../kit';
import { placeOf } from './light';
import type { LineUpOrbit } from './lineUp';
import { aroundHole, type OrbitPlace } from './orbit';
import { FILM_END, TIMELINE, timedAct, type TimedAct } from './timeline';

// Which machines are on stage, and how each of them stands: on its own orbit in
// its act, then in the line-up.

const { atan2, min, tan } = Math;

/** From here on the machines gather for the line-up: the camera is close to the hole and has none in view. */
const RINGSIDE = timedAct('chimera').at(0.8);
/** The machines sink away between these, before the low pass: so far, and so small. */
const CLEARS = chimera.clear.map(timedAct('chimera').at);
const CLEARED = { away: 1.6, smaller: 0.9 };
/**
 * Radians a machine drifts back along its orbit once its act is over, so that it has left the widest window before it is
 * switched off.
 */
const SLIP = 0.42;
/** Beyond this distance a machine of full size leaves out its fine groups. */
const FINE_WITHIN = { high: 17, low: 12.5 };
/** Beyond this one a machine of the line-up leaves out the parts that would be a few pixels. The lens flies past it later. */
const CRUMBS_WITHIN = 30;
/**
 * The coarse version is judged against pixels no finer than this: on a dense screen one of its cells may then cover a
 * little more than one.
 */
const FAR_DENSITY = 1.25;
/** A machine that roams a little out of view, or stands very close, is drawn anyway: shares of its radius. */
const IN_VIEW = 1.1;
const CLOSE = 1.5;
/** Its reflections are those of a ball of this many times its radius. */
const REFLECTED = 1.8;
/** In its own act a machine is lit from where the hole is in the world, and takes no shade from itself. */
const AT_THE_HOLE = new THREE.Vector4(0, 0, 0, 0);

/** A machine on stage before the line-up, by the act that is about it. */
interface Role {
  act: TimedAct;
  stage: MachineStage;
  /** when it is there, and when it starts to leave (u) */
  seen: readonly [from: number, to: number];
  leavesAt: number;
  place: OrbitPlace;
}
const roles = new Map<string, Role>(
  TIMELINE.flatMap((act) => {
    const stage = act.scene.machine;
    if (!stage) return [];
    const [from, to] = stage.seen;
    const seen = [act.at(from), act.at(to)] as const;
    return [[act.id, { act, stage, seen, leavesAt: act.at(stage.leave?.from ?? to), place: placeOf(act) }] as const];
  }),
);

/** How a machine stands at one moment, wherever it is. */
interface Standing {
  /** its bearing round the hole, for its reflections */
  bearing: number;
  scale: number;
  /** the share of the light that falls on it */
  stage: number;
  /** of the line-up only: where the light of the hole falls on it from, and how far the dust has it */
  hole?: THREE.Vector4;
  dust?: number;
  action: number;
}

export interface CastView {
  camera: THREE.PerspectiveCamera;
  u: number;
  time: number;
  act: TimedAct;
  /** of the picture in CSS pixels, and how many of its own there are to one */
  height: number;
  density: number;
  /** the machine the key's shadow is drawn for */
  caster: string | null;
}

export class Cast {
  readonly rigs = new Map<SystemId, Rig>();

  private readonly toMachine = new THREE.Vector3();
  private readonly view = new THREE.Frustum();
  private readonly viewMatrix = new THREE.Matrix4();
  private readonly ball = new THREE.Sphere();

  constructor(
    private readonly lineUp: LineUpOrbit,
    private readonly high: boolean,
  ) {}

  get isEmpty(): boolean {
    for (const { root } of this.rigs.values()) if (root.visible) return false;
    return true;
  }

  /**
   * Puts every machine where it is at this moment, or takes it off the stage. One hero to a shot: a machine is there
   * only between two moments at which it is out of frame. Returns how the shadow's caster stands, as text that changes
   * when its shadow does.
   */
  place(view: CastView): string {
    const { camera } = view;
    this.view.setFromProjectionMatrix(
      this.viewMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    let casterPose = '';
    for (const [id, rig] of this.rigs) {
      const standing = view.u > RINGSIDE ? this.standInLineUp(id, rig, view.u) : standOnOrbit(id, rig, view.u);
      rig.root.visible = standing !== null && this.dress(id, rig, standing, view);
      if (!rig.root.visible || !standing) continue;
      if (id === view.caster) {
        casterPose = `${standing.action} ${rig.fine[0]?.visible} ${rig.moving ? view.time : ''}`;
      }
    }
    return casterPose;
  }

  private standInLineUp(id: SystemId, { root }: Rig, u: number): Standing | null {
    const standing = this.lineUp.standingAt(id, u, root.position);
    if (!standing) return null;
    root.rotation.set(0, standing.heading, 0);
    return { ...standing, bearing: atan2(root.position.x, root.position.z) };
  }

  /** Sets what depends on the camera, and moves the machine. False if it is out of view. */
  private dress(id: SystemId, rig: Rig, standing: Standing, view: CastView): boolean {
    const { root, materials } = rig;
    const { camera, u, time, act, height, density } = view;
    const { scale } = standing;
    const inLineUp = u > RINGSIDE;
    root.scale.setScalar(scale);
    const radius = rig.bounds * scale;
    const away = this.toMachine.copy(root.position).sub(camera.position).length();
    this.ball.center.copy(root.position);
    this.ball.radius = radius * IN_VIEW;
    const isHero = Boolean(act.scene.machine) && id === act.id;
    const roams = Boolean(rig.roams) && !inLineUp;
    if (!this.view.intersectsSphere(this.ball) && away >= radius * CLOSE && !isHero && !roams) return false;

    materials.dim(standing.stage);
    const { kStage, kHole, kDust } = materials.uniforms;
    kStage.value = standing.stage;
    kHole.value.copy(standing.hole ?? AT_THE_HOLE);
    kDust.value = standing.dust ?? 0;
    rig.dropCrumbs(inLineUp && away > CRUMBS_WITHIN && !gateway.lineUp.close.includes(id));
    const cell = (2 * radius) / FAR_CELLS / away;
    const cellPixels =
      (cell * height * min(density, FAR_DENSITY)) / (2 * tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    rig.drawFar(cellPixels < 1);
    // a smaller one has to be nearer; none that is named is near enough, but the lens passes them all
    const isNear = away < (this.high ? FINE_WITHIN.high : FINE_WITHIN.low) * scale;
    for (const group of rig.fine) group.visible = isNear;
    materials.place(standing.bearing, root.position, radius * REFLECTED);
    rig.update(standing.action, time);
    root.updateMatrixWorld(true);
    return true;
  }
}

/** Puts a machine where it stands on its own orbit at u, or nowhere. */
function standOnOrbit(id: SystemId, { root }: Rig, u: number): Standing | null {
  const role = roles.get(id);
  const cleared = span(u, CLEARS[0], CLEARS[1]);
  if (!role || u < role.seen[0] || u > role.seen[1] || cleared >= 1) return null;
  const { act, stage, seen, leavesAt, place } = role;
  const { leave, turn = 0, wakes } = stage;
  const [starts, ends] = stage.action;
  const out = leave ? leave.by * ease.inOut(clamp01((u - leavesAt) / (seen[1] - leavesAt))) : 0;
  const slips = !leave && u > act.to && seen[1] > act.to && seen[1] < FILM_END;
  const bearing = place.bearing - (slips ? SLIP * ease.in(clamp01((u - act.to) / (seen[1] - act.to))) : 0);
  aroundHole(root.position, 1, bearing, 0)
    .multiplyScalar(stage.place.distance)
    .setY(place.position.y)
    .multiplyScalar(1 + cleared * CLEARED.away + out);
  root.rotation.set(place.pitch, bearing + turn, 0, 'YXZ');
  return {
    bearing,
    scale: 1 - cleared * CLEARED.smaller,
    stage: wakes === undefined ? 1 : span(u, seen[0], act.at(wakes)),
    action: clamp01((u - act.at(starts)) / ((ends - starts) * act.length)),
  };
}
