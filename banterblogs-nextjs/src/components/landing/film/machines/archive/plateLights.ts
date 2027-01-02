import * as THREE from 'three';
import { flagsOf } from '../../kit';
import type { MachineMaterials } from '../../materials/machineMaterials';
import { plateLightGeometry, plateLightMaterial, type PlateShape } from '../../materials/plateLight';

// What lights up on a plate: the line along its edge, its face, the seams at
// its sides and its lettering; and what of that falls on the plates around it.
// Only what is lit costs anything.

const { abs, max } = Math;

/** How many times brighter the seams of a plate are when it is fully lit. */
const SEAMS_LIT = 3.4;
/** less than this is not seen */
const FAINTEST = 0.004;
/**
 * Squares of light there is room for, to each plate. A plate that is lit takes nine, one for itself and one for each
 * plate around it. A pointer that sweeps across the floor leaves a dozen glowing.
 */
const ROOM = 4;
/** plates further off than this are not reached by the light of another, across and along */
const REACH = 1;

/** Where a plate lies, counted in plates: to the right, and away from the reader. */
export interface Place {
  across: number;
  along: number;
}

export interface PlateLightsOptions {
  shape: PlateShape;
  /** every plate, where it is in this picture, and the seams of every plate. There may be more of them than places: those only go dark */
  plates: THREE.InstancedMesh;
  seams: THREE.InstancedMesh;
  lettering: THREE.BufferGeometry;
  places: readonly Place[];
  /** from one plate to the next, across and along */
  pitch: readonly [across: number, along: number];
}

export class PlateLights {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly lit: THREE.InstancedBufferAttribute;
  /** for each square of light: where the plate is that it comes from, and how strong it is */
  private readonly from: THREE.InstancedBufferAttribute;
  private readonly room: number;
  private readonly tint = new THREE.Color();
  private readonly matrix = new THREE.Matrix4();
  /** squares of light in this picture */
  private shown = 0;
  /** the last picture had something lit, so this one has to say what is not; and so has the first */
  private isStale = true;

  constructor(
    materials: MachineMaterials,
    private readonly options: PlateLightsOptions,
  ) {
    const { shape, seams, lettering, places } = options;
    this.room = max(1, places.length * ROOM);
    const each = (count: number, size: number) =>
      new THREE.InstancedBufferAttribute(new Float32Array(count * size), size).setUsage(THREE.DynamicDrawUsage);
    const copies = seams.instanceMatrix.count;
    this.lit = each(copies, 1);
    this.from = each(this.room, 3);
    lettering.setAttribute('lit', this.lit);
    // from the start: with a colour for each copy they are drawn by another program
    for (let i = 0; i < copies; i++) seams.setColorAt(i, this.tint.setScalar(1));
    seams.instanceColor?.setUsage(THREE.DynamicDrawUsage);

    const geometry = plateLightGeometry(shape);
    geometry.setAttribute('from', this.from);
    this.mesh = new THREE.InstancedMesh(geometry, materials.own(plateLightMaterial(shape)), this.room);
    this.mesh.name = 'plate light';
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    // over the plates, under their lettering
    this.mesh.renderOrder = 1;
    flagsOf(this.mesh).noOcclusion = true;
  }

  /**
   * Once the plates of a picture are in place. light: 0 to 1 for each, below 0 its lettering steps back; null: none is
   * lit. dark: how far each has gone out, seams and lettering, 0 to 1; null: none has.
   */
  set(light: ArrayLike<number> | null, dark: ArrayLike<number> | null = null): void {
    if (!light && !dark && !this.isStale) return;
    this.isStale = light !== null || dark !== null;
    const { seams, places } = this.options;
    this.shown = 0;
    for (let i = 0; i < this.lit.count; i++) {
      const bright = (i < places.length && light?.[i]) || 0;
      const out = dark?.[i] ?? 0;
      this.lit.setX(i, max(-1, bright - out));
      seams.setColorAt(i, this.tint.setScalar((1 + (SEAMS_LIT - 1) * max(0, bright)) * (1 - out)));
      if (bright > FAINTEST) this.shine(i, bright);
    }
    this.lit.needsUpdate = this.from.needsUpdate = this.mesh.instanceMatrix.needsUpdate = true;
    if (seams.instanceColor) seams.instanceColor.needsUpdate = true;
    // never none at all: what gets its buffers ready out of sight draws it as it is
    this.mesh.count = max(1, this.shown);
    this.mesh.visible = this.shown > 0;
  }

  /** The light of one plate, on itself and on those around it. */
  private shine(source: number, bright: number): void {
    const { places, pitch, plates } = this.options;
    const at = places[source];
    for (let i = 0; i < places.length && this.shown < this.room; i++) {
      const [across, along] = [at.across - places[i].across, at.along - places[i].along];
      if (abs(across) > REACH || abs(along) > REACH) continue;
      plates.getMatrixAt(i, this.matrix);
      this.mesh.setMatrixAt(this.shown, this.matrix);
      this.from.setXYZ(this.shown, across * pitch[0], -along * pitch[1], bright);
      this.shown++;
    }
  }
}
