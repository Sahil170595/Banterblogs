// The modelling kit, for build() and rig() functions. Inside the kit, modules
// import each other directly.

export { Assembly, assemblies, type AddOptions, type Assemblies, type PartSet } from './assembly';
export { arcPoints, grid, railing, rod, truss, type GridPoint } from './bars';
export { box } from './box';
export { exactSegments, segments, setDetail, type Detail } from './detail';
export { FAR_CELLS } from './farIndex';
export { figure, inCoat, walkingLeg } from './figure';
export { flagsOf, geometryFlagsOf, isInstanced, isMesh } from './flags';
export {
  CITY_MATERIALS,
  IRIS_CLOSED,
  addTower,
  city,
  irisLeaf,
  loft,
  person,
  type LoftStation,
  type Tier,
} from './forms';
export { THIN, adoptGeometry, kitGeometry, markThin, MeshBuilder, type KitGeometry } from './geometry';
export { bolt, stud, washer } from './hardware';
export {
  CopiesGroup,
  Machine,
  PartGroup,
  type BuildContext,
  type MachineModule,
  type Mirrored,
  type Rig,
  type RigExtras,
} from './machine';
export { HALF_PI, TAU, clamp01, lerp, rng, type Rng, type Vec2, type Vec3 } from './maths';
export { merge, tessellate, transformed, type MergePart } from './merge';
export { Spring, ease, span, track, trackAll, type Easing, type Key } from './motion';
export {
  circle,
  filleted,
  gear,
  insetPoint,
  moveOutline,
  outline,
  polygon,
  regularPolygon,
  roundRect,
  sector,
  type CornerSpec,
  type Outline,
} from './outlines';
export { packAssemblies, unpackParts, type PackedPart, type Parts } from './packed';
export { Y_TO_X, Y_TO_Z, around, boltCircle, compose, rotate, scale, stand, translate, turnY, turnZ } from './placing';
export { block, plate, slab } from './plate';
export { band, lathe, ring } from './revolve';
export { addClevis, addGirder, addRam, aimCable, aimRam, landing, tank, turned } from './structure';
export { pipe, sweep, toVector, type PointLike } from './sweep';
