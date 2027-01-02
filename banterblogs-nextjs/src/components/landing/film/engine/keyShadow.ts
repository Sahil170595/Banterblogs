import type * as THREE from 'three';
import type { SystemId } from '@/lib/ecosystem';
import type { ActId } from '../../acts';
import { flagsOf, isMesh, type Rig } from '../kit';
import type { StageLight } from './lightRig';

// The key light's shadow map is drawn again only when what is in it changed:
// another machine in the light, a machine that moved, or a key that turned.

/** The map is not worth drawing for a shadow fainter than this. */
const FAINTEST = 0.01;
/** A shadow that was left out comes back over so many frames: this is the share of one. */
const COMES_BACK = 0.12;

export interface ShadowMoment {
  /** the machine the light is on */
  machine: ActId | null;
  light: StageLight;
  /**
   * In a hard fling a machine is gone before its shadow could be seen, and drawing the map is what made the frame
   * late: it is left out, and comes in softly when the reader slows down.
   */
  flung: boolean;
  /** draws it at every change; otherwise at every second one, which a small GPU can carry */
  everyFrame: boolean;
}

export class KeyShadow {
  /** the machine that casts it */
  caster: ActId | null = null;
  private recast = true;
  private drawnFor: ActId | null = null;
  private drawnAs = '';
  private strength = 1;
  private changes = 0;

  constructor(private readonly shadowMap: THREE.WebGLShadowMap) {}

  /** Another machine is there: who casts is settled again. */
  renew(): void {
    this.recast = true;
  }

  /** pose: how the caster stands, as text that changes when it does. Dims the light's shadow while it is left out. */
  update(rigs: ReadonlyMap<SystemId, Rig>, pose: string, { machine, light, flung, everyFrame }: ShadowMoment): void {
    if (machine !== this.caster || this.recast) {
      this.caster = machine;
      this.recast = false;
      for (const [id, { root }] of rigs) {
        root.traverse((object) => {
          if (isMesh(object)) object.castShadow = id === machine && Boolean(flagsOf(object).castsShadow);
        });
      }
      this.drawnAs = '';
    }
    const picture = `${machine} ${pose} ${light.key.x.toFixed(4)} ${light.key.z.toFixed(4)}`;
    const leftOut = flung && machine !== this.drawnFor;
    this.strength = leftOut ? 0 : Math.min(1, this.strength + COMES_BACK);
    const isDue = machine && !leftOut && light.shadow > FAINTEST && picture !== this.drawnAs;
    if (isDue && (everyFrame || ++this.changes % 2)) {
      this.shadowMap.needsUpdate = true;
      this.drawnAs = picture;
      this.drawnFor = machine;
    }
    light.shadow *= this.strength;
  }
}
