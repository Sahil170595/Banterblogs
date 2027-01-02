import * as THREE from 'three';
import { sleep } from '../gpu';
import type { ProgramQueue } from '../programQueue';
import { Pass, uniform, type PassRenderer, type Uniforms } from '../hole/passes';
import { Atlas } from './atlas';
import { BrightStars, onAndOn, type Round } from './orbits';
import { SIZES, type Size } from './sizes';
import { Unfolded } from './unfolded';
import { marchFragment, type Region } from './shaders/march';
import { CROWD_VERTEX, NEAR_STARS_VERTEX, STARS_FRAGMENT, STARS_VERTEX } from './shaders/stars';
import { SWARM_VERTEX, pointsOf } from './shaders/swarm';

// The Milky Way as a place. For every frame it makes the light along every pixel, and the single stars over it, seen
// from where the lens is among its clouds.

const { max, min } = Math;
const { lerp, smoothstep } = THREE.MathUtils;

/** how many sets there are about the lens, and the width of the finest */
const SETS = 5;
const FINEST = 0.09;
/** between these distances from where the film begins, the lens comes among the dust */
const AMONG = { from: 0.6, to: 2.5 };
/** between these distances from the core, the bulge becomes a place */
export const CLOSE = { from: 5.4, to: 3 };
/** and between these it leaves the star clouds before that behind */
const AMID = { from: 3.9, to: 2.1 };
const CORE = new THREE.Vector3(8, 0, 0);
/**
 * Between these distances from the core, in units, its glow goes on the way in, and black comes between its stars: before
 * the hole is more than a dot, for about that it would be a grey card with a hole in it.
 */
const GLOWS = { from: 1.1, to: 0.115 };
/** farther from the core than this, in units, the crowd about the hole is one light, and its bend nothing to see */
const CROWD = { from: 3.2, to: 1.4 };
/** Nearer to the hole than the first of these, in its radii, the hot gas about it goes, and from the second on there is none. */
const GAS_GOES = { from: 4.6, to: 2.6 };
/**
 * From farther off than this, in the same, ever fewer of so many grains are drawn, each for more of them. By the square
 * of the distance there were as many to a pixel as from here, and a small hole had a string of beads about it; were they
 * all there, they would run together into cream.
 */
const GRAINS = { from: 11, of: 620_000, fewer: 1.45 };
/**
 * The words stand in the black disc. From this share of its radius on, and for every grain from there on, hot gas may
 * pass before it: later on a phone, whose words fill it. The shapes are width / height.
 */
const CLEAR = { least: 0.66, most: 0.92, phone: 0.58, tablet: 0.68, to: 0.95 };
/** So near the hole, in its radii, the words may show, and so far off none do: there the gas passes before all of it. */
const WORDS = { from: 32, to: 16 };
/** with these limits so much further in, they are none (shaders/swarm.ts) */
const OPENS = 1.1;
/** Seen from there the stars of the bulge, which nobody could tell apart from where the film begins, are so much brighter. */
const SWARM_WITHIN = 18;
/**
 * From the middle the whole sky is far off: it is drawn as from where the film begins, the other way round, or it would
 * be the first screen again. Done twice, it is undone.
 */
const OTHER_WAY = new THREE.Matrix3().makeScale(1, -1);
/**
 * Nearer than this to where the film begins, in units, the lens stands there, and the shortest program draws the sky.
 * Beside the distances of what it sees, the numbers of the shader cannot hold less.
 */
const AT_HOME = 1e-8;
/**
 * ms after which a program may draw that is compiled while the film is shown. The driver turns what was compiled into the
 * GPU's own code in a thread of its own, for up to 0.7 s, and a draw before that holds up all that is drawn after it.
 */
const FINISHES = 2000;
/** as the glow of the core goes, its single stars are so much brighter */
const GROWS = 0.7;
const THIN = 0.3;
/**
 * The lens never hangs quite still before the hole: the sky behind that sways by so many radians, once in so many
 * seconds, and what is bent about the hole slides and parts.
 */
const GLIDES = { by: 0.022, every: 46, over: new THREE.Vector3(0.25, 0.4, 0.88).normalize() } as const;
/** A star of the glow is as wide as a pixel of a screen with 900 lines, within limits, and so is one that stands alone. */
const STAR_SHARE = { least: 0.85, most: 1.8 };
const LINES = 900;
const WIDEST_POINT = 1.45;

/** Where the lens is in the galaxy, in its units, and how the galaxy stands in the world: core, left and pole. */
export interface Placed {
  eye: THREE.Vector3;
  frame: THREE.Matrix3;
  /** where it is from Sagittarius A*, in radii of that; null: nowhere near */
  from: THREE.Vector3 | null;
  /** it is in the middle, and all of the sky is far */
  isWithin: boolean;
  /** how much of the sky there is, and how much of the core's own light, 0 to 1 */
  sky: number;
  heart: number;
  /** the same for its brighter stars, that go after its glow, and for the thinning of the crowd */
  body: number;
  /** on the way out of the hole: where the sky is seen, and half the angle of that; from a half turn on it is all round */
  window: { way: THREE.Vector3; half: number };
  /** how far the words in the black disc reach from its middle, as a share of its radius: they keep their size in a small window */
  words: number;
  /** how much its single stars twinkle, 0 to 1: at 0 a few of them glint */
  twinkles: number;
}

export interface GalaxyFrame {
  camera: THREE.PerspectiveCamera;
  placed: Placed;
  width: number;
  height: number;
  time: number;
  /** the clock of the stars and the gas, if it is another */
  round?: Round;
  /** how finely the light between the single stars is worked out, against the best this GPU gets, 0 to 1 */
  glow: number;
}

/** How much of the hot gas about the hole there is for a lens so many of its radii off: on the way in it is all gone before the lens is through. */
export const gasFrom = (far: number): number => smoothstep(far, GAS_GOES.to, GAS_GOES.from);
/** How much of the glow between the stars of the core there is for a lens so far off it, in units, as distances shrink: by shares. */
export const glowFrom = (away: number): number => smoothstep(Math.log(away), Math.log(GLOWS.to), Math.log(GLOWS.from));
export const isAtHome = (eye: THREE.Vector3): boolean => eye.length() < AT_HOME;

/** From which share of the radius of the black disc hot gas may pass before it, in a picture of this shape with words that reach so far. */
export const clearFrom = (aspect: number, words: number): number =>
  min(max(lerp(CLEAR.most, CLEAR.least, smoothstep(aspect, CLEAR.phone, CLEAR.tablet)), words), CLEAR.most);

/** Its light, the stars in that and what comes through, packed (shaders/packed.ts). */
const marchTarget = () =>
  new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.UnsignedIntType,
    format: THREE.RGBAIntegerFormat,
    internalFormat: 'RGBA32UI',
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    depthBuffer: false,
  });

export class Galaxy {
  private readonly hole = new THREE.Vector3();
  private readonly turn = new THREE.Matrix4();
  private readonly glide = new THREE.Matrix3();
  /** the few that go round the hole */
  private readonly bright = new BrightStars();
  readonly target = marchTarget();
  private readonly unfolded = new Unfolded(this.target);
  /** the same sky by a program for each place the lens may be in */
  private readonly passes: Record<Region, Pass>;
  private readonly size: Size;
  private readonly atlas: Atlas;
  private readonly own = {
    tSeen: uniform<THREE.Texture | null>(this.target.texture),
    uFrame: uniform(new THREE.Matrix3()),
    uEye: uniform(new THREE.Vector3()),
    uAmong: uniform(0),
    uClose: uniform(0),
    uAmid: uniform(0),
    uRough: uniform(1),
    uTime: uniform(0),
    uRound: uniform(new THREE.Vector2()),
    uShare: uniform(1),
    uPoint: uniform(1),
    uPicture: uniform(new THREE.Vector2(1, 1)),
    uEach: uniform(1),
    uFinest: uniform(FINEST),
    uHole: uniform(new THREE.Vector4()),
    uWindow: uniform(new THREE.Vector4(0, 0, 1, Math.PI)),
    uFrom: uniform(new THREE.Vector3(1, 0, 0)),
    uUpright: uniform(new THREE.Matrix3()),
    uCrowd: uniform(0),
    uWays: uniform(this.bright.ways),
    uLights: uniform(this.bright.lights),
    uGas: uniform(0),
    uShown: uniform(1),
    uGrains: uniform(1),
    uClear: uniform(new THREE.Vector2()),
    uWithin: uniform(false),
    uSky: uniform(1),
    uHeart: uniform(0),
    uGlow: uniform(1),
    uBody: uniform(0),
    uThin: uniform(0),
    uNear: uniform(new THREE.Vector3()),
    uPassing: uniform(0),
    uSwarm: uniform(1),
    uTwinkles: uniform(0),
    uAll: uniform(1),
  };
  private readonly scene = new THREE.Scene();
  private readonly points: THREE.Points<THREE.BufferGeometry, THREE.RawShaderMaterial>[];

  /** shared: the camera, and the solid world before the galaxy */
  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    high: boolean,
    shared: Uniforms,
  ) {
    this.size = SIZES[high ? 'high' : 'low'];
    const { own, size } = this;
    this.atlas = new Atlas(size.atlas);
    own.uEach.value = size.near;
    own.uAll.value = this.atlas.stars;
    own.uGrains.value = size.grains;
    const all = { ...shared, ...own, ...this.atlas.uniforms };
    const passFor = (region: Region) => new Pass(marchFragment({ leaves: size.leaves, isCrisp: size.crisp, region }), all);
    this.passes = { home: passFor('home'), stars: passFor('stars'), core: passFor('core'), middle: passFor('middle') };
    this.points = [
      this.cloudOf(this.atlas.stars * 2, STARS_VERTEX, all),
      this.cloudOf(size.near * SETS, NEAR_STARS_VERTEX, all),
      this.cloudOf(size.crowd, CROWD_VERTEX, all),
      this.cloudOf(pointsOf(size.grains), SWARM_VERTEX, all),
    ];
    this.scene.add(...this.points);
  }

  /** Its light and the stars in that, for whoever puts the picture together. */
  get sky(): Uniforms {
    const { uFrame, uEye, uPoint, uHole } = this.own;
    return { ...this.unfolded.uniforms, uFrame, uEye, uPoint, uHole, tStardust: this.atlas.uniforms.tStardust };
  }
  /** It is read before anything is drawn into it, and a shader that reads whole numbers may not find another kind there. */
  settle(): void {
    this.renderer.initRenderTarget(this.target);
  }

  private readonly flush = () => this.renderer.getContext().flush();

  /**
   * Compiles what the first picture needs without holding the page, and works the galaxy out. The lens is at home until
   * the first machine is in. light: of the kind that its single stars are drawn into.
   */
  async warm(queue: ProgramQueue, drawer: PassRenderer, light: THREE.WebGLRenderTarget): Promise<void> {
    const { target, passes, scene, renderer, atlas } = this;
    const camera = new THREE.PerspectiveCamera();
    const stars = () => {
      renderer.setRenderTarget(target);
      const compiled = renderer.compileAsync(scene, camera);
      renderer.setRenderTarget(null);
      return compiled;
    };
    // waited for together: when the film is let go, each of them is refused
    await Promise.all([
      queue.send(() => drawer.compile(passes.home, target)),
      queue.send(stars).then(() => queue.draw(() => drawer.run(() => this.drawOneOfEach(light, camera)))),
      this.unfolded.warm(queue, drawer),
      atlas.warm(queue, drawer, this.flush),
    ]);
    // the driver may still have something to do for the first draw with it
    await queue.draw(() => drawer.run(() => drawer.draw(passes.home, target)));
  }

  /** Compiles what draws the sky from among the stars, for which the first machine waits. */
  async warmAway(queue: ProgramQueue, drawer: PassRenderer): Promise<void> {
    const { stars } = this.passes;
    // the film runs meanwhile: its own target is as large as the picture
    const any = marchTarget();
    try {
      await queue.send(() => drawer.compile(stars, any));
      await queue.draw(() => drawer.run(() => drawer.draw(stars, any)));
    } finally {
      any.dispose();
    }
  }

  /**
   * Compiles what draws it before the core and at the hole, which takes the driver longest. Somebody may be scrolling by
   * then. settle: asks about the programs that are compiled, between two frames.
   */
  async warmCore(queue: ProgramQueue, drawer: PassRenderer, settle: () => Promise<void>): Promise<void> {
    const { core, middle } = this.passes;
    const any = marchTarget();
    const warm = async (pass: Pass) => {
      await queue.sendLater(() => drawer.compile(pass, any));
      await sleep(FINISHES);
      await settle();
      await queue.draw(() => drawer.run(() => drawer.draw(pass, any)));
    };
    try {
      await Promise.all([core, middle].map(warm));
    } finally {
      any.dispose();
    }
  }

  /**
   * One star of every cloud, also of those that are not seen before the middle of the film. They have two outputs, and no
   * corners that could come as whole numbers (../firstDraw.ts): it is the second output that the driver compiles them
   * once more for, and that keeps them.
   */
  private drawOneOfEach(onto: THREE.WebGLRenderTarget, camera: THREE.Camera): void {
    const counts = this.points.map(({ geometry }) => geometry.drawRange.count);
    for (const { geometry } of this.points) geometry.setDrawRange(0, 1);
    this.renderer.setRenderTarget(onto);
    this.renderer.render(this.scene, camera);
    this.points.forEach(({ geometry }, i) => geometry.setDrawRange(0, counts[i]));
  }

  private cloudOf(count: number, vertexShader: string, uniforms: Uniforms) {
    // the shader works out every place; three.js only has to know how many there are
    const geometry = new THREE.BufferGeometry();
    geometry.setDrawRange(0, count);
    const material = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      uniforms,
      vertexShader,
      fragmentShader: STARS_FRAGMENT,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    return points;
  }

  private place({ eye, frame, from, isWithin, sky, heart, body, window, twinkles }: Placed, time: number): void {
    const { own } = this;
    const away = isWithin ? 0 : eye.distanceTo(CORE);
    own.uWithin.value = isWithin;
    own.uSwarm.value = isWithin ? SWARM_WITHIN : 1;
    own.uSky.value = sky;
    own.uTwinkles.value = twinkles;
    own.uEye.value.copy(eye);
    own.uNear.value.copy(eye);
    own.uUpright.value.copy(frame);
    own.uFrame.value.copy(frame);
    own.uWindow.value.set(window.way.x, window.way.y, window.way.z, window.half);
    const near = from ? 1 - smoothstep(away, CROWD.to, CROWD.from) : 0;
    const glow = isWithin ? glowFrom(eye.distanceTo(CORE)) : 1;
    own.uCrowd.value = near * (1 + GROWS * (1 - heart * glow));
    const isThere = 1 - smoothstep(eye.distanceTo(CORE), CLOSE.to, CLOSE.from);
    own.uHeart.value = heart * isThere;
    own.uGlow.value = heart > 0 ? glow : 0;
    own.uBody.value = body * isThere;
    own.uThin.value = THIN * (1 - body);
    own.uPassing.value = body * smoothstep(eye.length(), AMONG.from, AMONG.to);
    own.uHole.value.set(0, 0, 0, 0);
    own.uGas.value = 0;
    if (from && near > 0) {
      own.uFrom.value.copy(from);
      const far = from.length();
      own.uHole.value.set(-from.x / far, -from.y / far, -from.z / far, far / near);
      own.uGas.value = near * gasFrom(far);
      own.uShown.value = min(((GRAINS.from / far) ** GRAINS.fewer * GRAINS.of) / this.size.grains, 1);
    }
    if (isWithin) {
      own.uEye.value.set(0, 0, 0);
      own.uFrame.value.multiply(OTHER_WAY);
      const hole = this.hole.set(own.uHole.value.x, own.uHole.value.y, own.uHole.value.z).applyMatrix3(OTHER_WAY);
      const turn = this.turn.makeRotationAxis(GLIDES.over, GLIDES.by * Math.sin((2 * Math.PI * time) / GLIDES.every));
      own.uFrame.value.multiply(this.glide.setFromMatrix4(turn));
      hole.applyMatrix3(this.glide.transpose());
      own.uHole.value.set(hole.x, hole.y, hole.z, own.uHole.value.w);
    }
    own.uAmong.value = isWithin ? 0 : smoothstep(eye.length(), AMONG.from, AMONG.to);
    own.uClose.value = isWithin ? 0 : 1 - smoothstep(away, CLOSE.to, CLOSE.from);
    own.uAmid.value = isWithin ? 0 : 1 - smoothstep(away, AMID.to, AMID.from);
  }

  /** Where the lens is, by what it was just told of that: whatever the program for it leaves out is at nothing there. */
  private regionOf({ eye, isWithin }: Placed): Region {
    const { uBody, uHole } = this.own;
    if (isWithin) return 'middle';
    if (isAtHome(eye)) return 'home';
    return uBody.value > 0 || uHole.value.w > 0 ? 'core' : 'stars';
  }

  /** The light along every pixel, into this galaxy's own target. */
  march(draw: PassRenderer, { placed, width, height, time, glow }: GalaxyFrame): void {
    const { own, target, size, passes } = this;
    this.atlas.make(draw, this.flush);
    this.place(placed, time);
    own.uPoint.value = min(max(min(width, height) / LINES, 1), WIDEST_POINT);
    const rough = size.rough[own.uAmong.value > 0 || placed.isWithin ? 1 : 0] / glow;
    own.uRough.value = rough;
    const [across, down] = [Math.ceil(width / rough), Math.ceil(height / rough)];
    if (target.width !== across || target.height !== down) target.setSize(across, down);
    draw.draw(passes[this.regionOf(placed)], target);
    const { value: point } = own.uPoint;
    this.unfolded.draw(draw, target, [width / across / point, height / down / point]);
  }

  /** The single stars, over what is in `onto`. */
  drawStars(onto: THREE.WebGLRenderTarget, frame: GalaxyFrame): void {
    const { own, renderer } = this;
    const { round = onAndOn(frame.time) } = frame;
    own.uTime.value = round.time;
    own.uRound.value.set(round.over, round.seconds);
    own.uShare.value = min(max(frame.height / LINES, STAR_SHARE.least), STAR_SHARE.most);
    own.uPicture.value.set(frame.width, frame.height);
    const isOpen = smoothstep(own.uFrom.value.length(), WORDS.to, WORDS.from) * OPENS;
    own.uClear.value.set(clearFrom(frame.width / frame.height, frame.placed.words) - isOpen, CLEAR.to - isOpen);
    // from outside the dust nobody sees the swarm, nor the sets about the lens
    const isAmong = own.uAmong.value > 0;
    this.points[0].geometry.setDrawRange(0, own.uWithin.value ? 2 * this.atlas.stars : isAmong ? this.atlas.stars : this.size.atlas.sparse);
    this.points[1].visible = own.uPassing.value > 0;
    this.points[2].visible = own.uCrowd.value > 0;
    if (this.points[2].visible) this.bright.see(own.uFrom.value, round);
    this.points[3].visible = own.uGas.value > 0;
    this.points[3].geometry.setDrawRange(0, pointsOf(own.uShown.value * this.size.grains));
    renderer.setRenderTarget(onto);
    renderer.render(this.scene, frame.camera);
  }

  dispose(): void {
    this.atlas.dispose();
    this.target.dispose();
    this.unfolded.dispose();
    for (const { material } of Object.values(this.passes)) material.dispose();
    for (const { geometry, material } of this.points) {
      geometry.dispose();
      material.dispose();
    }
  }
}
