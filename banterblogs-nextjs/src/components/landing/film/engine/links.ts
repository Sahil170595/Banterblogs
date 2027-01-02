import * as THREE from 'three';
import { CORE_ID, type NodeId, type SystemId } from '@/lib/ecosystem';
import { gateway } from '../acts';
import type { CallStep } from '../acts/gateway';
import type { Vec3 } from '../kit/maths';
import { DISHES, feedOf } from '../machines/echo';
import { SEE_THROUGH } from '../materials/seeThrough';
import { AS_GOOD_AS_THERE, createInfall, layInfall, PIECES, type Infall, type Sky } from './infall';
import { comeBy, type Clock } from './onward';
import { forShape } from './path';
import { linesAt, stepAt } from './telling';

// Light along the true connections. Each call is drawn from the one who calls to
// the one who is called, and from then on short pulses run along it the same way.
// Everything is a function of the places given, of u and of time.

/** Calls that are drawn from one machine to the next, or to the hole. */
export interface Call {
  from: SystemId;
  to: NodeId;
  /** the step of the sentence that tells it */
  step: CallStep;
  /** where on the caller they start, in its frame: one line for each */
  starts: readonly Vec3[];
  /** where on the called one each line ends, in its frame */
  ends: readonly Vec3[];
  /** how high each line arcs between its ends, or sags */
  lifts: readonly number[];
  /** 1 for the one that matters: wider, and near white */
  heavy: 0 | 1;
}

const { arrive, leave } = gateway.lineUp.calls;

/** The channels arrive one below the other, so far apart. */
const CHANNEL_GAP = 0.2;
const [channelX, channelY, channelZ] = arrive.echo;
/** Those of the dishes on the far side pass under or between the near ones, and none goes through another dish. */
const CHANNEL_LIFTS = [-1.25, 0.5, 0.75, 0.5, -1.75];

/**
 * Who calls whom, as components/platform/connections.ts has it. That file knows more live calls than these: the ones
 * drawn are the ones the caption tells.
 */
export const CALLS: readonly Call[] = [
  {
    from: 'jarvis-console',
    to: 'banterpacks',
    step: 'console',
    starts: [[1.7, -1.1, 1.4]],
    ends: [arrive['jarvis-console']],
    lifts: [1.2],
    heavy: 0,
  },
  {
    from: 'chimeradroid',
    to: 'banterpacks',
    step: 'phone',
    starts: [[0.9, 0, 0]],
    ends: [arrive.chimeradroid],
    lifts: [0.9],
    heavy: 0,
  },
  {
    from: 'echo',
    to: 'banterpacks',
    step: 'channels',
    starts: DISHES.map(feedOf),
    ends: DISHES.map((_, i): Vec3 => [channelX, channelY - i * CHANNEL_GAP, channelZ]),
    lifts: CHANNEL_LIFTS,
    heavy: 0,
  },
  { from: 'banterpacks', to: CORE_ID, step: 'core', starts: [leave.landscape.at], ends: [[0, 0, 0]], lifts: [0], heavy: 1 },
];

/** The lines there are room for. */
const MOST = 8;

/** Half the width of a line with its glow: in units, and the least in pixels of the page. */
const HALF_WIDTH = 0.13;
const LEAST_PIXELS = 4.4;
/** By how much the heavy one is wider where it leaves, where it comes to the hole, and where it goes out. */
const HEAVY = { leaves: 1.9, comes: 1.6, sinks: 0.5 } as const;
/** But never wider to either side than this share of the radius of the black disc: on a phone it were a rope about that. */
const SLENDER = 0.4;
/** So many units from its port the heavy one has all of its glow. */
const GLOWS_FROM = 0.5;
/**
 * In an upright window it leaves along the drum, whose rim would cut it in half: so it is drawn so many units before its
 * place, and is back there so far from the port. The mast is twice as far before it, and covers it.
 */
const FOOT = { clears: 1.5, from: 1.5, to: 4 } as const;
/** Radius of the light where a call arrives, and of the port that the heavy one leaves by, with its glow, in units. */
const PORT_RADIUS = { arrives: 0.62, leaves: 0.46 } as const;
/** The light of that port is drawn so many units before the hull it lies in, or half of it would be behind the hull. */
const PORT_CLEARS = 0.6;

/**
 * The pulses: how far one is behind the other in units, how many of those they run in a second, and by what share of
 * the way between two each line is out of step with the last.
 */
const PULSE = { every: 4.6, speed: 3.4, shift: 0.37 } as const;
/** On the heavy one each is longer by this, and as fast: it is wider, and short ones were beads on it. */
const LONGER = 1.6;
/** Seconds from one pulse to the next: on a call, and on the heavy one. */
const PERIOD = { call: PULSE.every / PULSE.speed, heavy: (PULSE.every * LONGER) / PULSE.speed } as const;
/**
 * Of the way from one to the next: where a pulse begins behind, and where it is brightest. It fades in front as well:
 * cut off there, a step would be seen to run along the line.
 */
const SWELLS = { from: 0.22, crest: 0.76 } as const;
/** The head of a line that is being drawn tapers over so many units, and is brighter than what is behind it. */
const HEAD = { long: 2.2, fades: 1.1 } as const;

const VERTEX = /* glsl */ `
attribute float n;
uniform vec3 a[${MOST}], b[${MOST}], faces;
uniform vec4 way[${PIECES + 1}];
uniform float lift[${MOST}], heavy[${MOST}], grown[${MOST}], sunk[${PIECES + 1}], pixel, disc;
varying float s, w, id, run, behind, big, far, port, sinks;
varying vec2 lies;
void main() {
  int i = int( n + 0.5 );
  big = heavy[ i ];
  far = grown[ i ];
  s = position.x;
  w = position.y;
  id = n;
  port = position.z;
  sinks = run = behind = 0.0;
  lies = vec2( 0.0 );
  vec3 A = a[ i ], B = b[ i ];
  float len = distance( A, B );
  if ( port > 0.5 ) {
    // the light a call makes where it arrives, or where the heavy one leaves, faces the lens
    vec4 q = modelViewMatrix * vec4( big > 0.5 ? A : B, 1.0 );
    // that one is let into the hull: it lies as the hull does there
    vec3 out_ = mat3( modelViewMatrix ) * faces;
    vec2 leans = out_.xy / max( length( out_.xy ), 1e-4 );
    lies = position.xy + leans * dot( position.xy, leans ) * ( 1.0 / max( out_.z, 0.2 ) - 1.0 );
    q.xyz *= 1.0 - big * ${PORT_CLEARS.toFixed(2)} / length( q.xyz );
    q.xy += position.xy * mix( ${PORT_RADIUS.arrives.toFixed(2)}, ${PORT_RADIUS.leaves.toFixed(2)}, big ) * step( 1e-3, len );
    gl_Position = projectionMatrix * q;
    return;
  }
  vec4 q;
  vec2 f;
  float wide = 1.0, most = 1e3;
  if ( big > 0.5 ) {
    int k = int( s * ${PIECES.toFixed(1)} + 0.5 ), last = ${PIECES};
    q = modelViewMatrix * vec4( way[ k ].xyz, 1.0 );
    vec4 q0 = modelViewMatrix * vec4( way[ max( k - 1, 0 ) ].xyz, 1.0 ), q1 = modelViewMatrix * vec4( way[ min( k + 1, last ) ].xyz, 1.0 );
    f = q0.xy / q0.z - q1.xy / q1.z;
    run = way[ k ].w;
    q.xyz *= 1.0 - ${FOOT.clears.toFixed(1)} * ( 1.0 - smoothstep( ${FOOT.from.toFixed(1)}, ${FOOT.to.toFixed(1)}, run ) ) / length( q.xyz );
    len = way[ last ].w;
    sinks = sunk[ k ];
    wide = mix( mix( ${HEAVY.leaves.toFixed(2)}, ${HEAVY.comes.toFixed(2)}, run / max( len, 1e-3 ) ), ${HEAVY.sinks.toFixed(2)}, sinks );
    most = ${SLENDER.toFixed(2)} * disc * - q.z;
  } else {
    vec3 C = ( A + B ) * 0.5 + vec3( 0.0, lift[ i ], 0.0 );
    q = modelViewMatrix * vec4( mix( mix( A, C, s ), mix( C, B, s ), s ), 1.0 );
    vec3 e = ( modelViewMatrix * vec4( mix( C - A, B - C, s ), 0.0 ) ).xyz;
    f = e.xy * - q.z + q.xy * e.z;
    run = s * len;
  }
  // how far behind the tip of the line this is: the head runs out of the end, so that none is left there
  behind = far * ( len + ${HEAD.long.toFixed(1)} ) - run;
  // to either side of the line as the lens sees it
  f = vec2( - f.y, f.x ) / max( length( f ), 1e-5 );
  q.xy += f * position.y * min( max( ${HALF_WIDTH.toFixed(3)}, ${LEAST_PIXELS.toFixed(1)} * pixel * - q.z ) * wide, most );
  gl_Position = projectionMatrix * q;
}`;

/** How much of a pulse there is so many units from where its line starts. */
export const PULSE_GLSL = /* glsl */ `
float pulseAt( float run, float id, float t ) {
  float at = fract( ( run - t * ${PULSE.speed.toFixed(1)} ) / ${PULSE.every.toFixed(1)} + id * ${PULSE.shift.toFixed(2)} );
  float tail = smoothstep( ${SWELLS.from.toFixed(2)}, ${SWELLS.crest.toFixed(2)}, at );
  return tail * tail * ( 1.0 - smoothstep( ${SWELLS.crest.toFixed(2)}, 1.0, at ) );
}`;

/**
 * The light of the heavy one, in its thin core and the glow about it. `left` is how much of it has not gone out: where it
 * winds into the gas it turns to ember, to red, and is gone, as the light of all that falls in. It is amber, and near
 * white where a pulse is. With more light between the pulses the film shows both as white, and none is seen to run.
 */
export const HEAVY_GLSL = /* glsl */ `
const vec3 EMBER = vec3( 1.0, 0.30, 0.06 ), WARM = vec3( 1.0, 0.56, 0.27 ), WHITE = vec3( 1.0, 0.86, 0.70 ), RED = vec3( 0.85, 0.12, 0.02 );
vec3 heavyLight( float core, float glow, float left, float pulse ) {
  vec3 amber = mix( WARM, WHITE, smoothstep( 0.6, 1.0, left ) * ( 0.45 + 0.55 * pulse ) );
  vec3 hot = mix( mix( RED, EMBER, smoothstep( 0.0, 0.4, left ) ), amber, smoothstep( 0.3, 0.75, left ) );
  return hot * core * ( 0.8 + 4.6 * pulse ) + mix( RED, EMBER, left ) * glow * ( 0.45 + 1.1 * pulse );
}`;

const FRAGMENT = /* glsl */ `
uniform float k;
// seconds: of the calls, and of the heavy one
uniform vec2 t;
varying float s, w, id, run, behind, big, far, port, sinks;
varying vec2 lies;
${PULSE_GLSL}
${HEAVY_GLSL}
void main() {
  float even = big > 0.5 ? ${(1 / LONGER).toFixed(4)} : 1.0, now = big > 0.5 ? t.y : t.x;
  if ( port > 0.5 ) {
    float r = length( vec2( s, w ) );
    float dot_ = smoothstep( 0.2, 0.08, r ), glow = exp( - r * r * 9.0 ) * smoothstep( 1.0, 0.6, r );
    if ( big > 0.5 ) {
      // a lit eye in a dark collar with a thin rim: it shines up with every pulse that leaves
      float lit = smoothstep( 0.0, 0.06, far ), h = length( lies ), soft = fwidth( h );
      float eye = 1.0 - smoothstep( 0.17 - soft, 0.17 + soft, h ), collar = 1.0 - smoothstep( 0.36 - soft, 0.36 + soft, h );
      float rim = 1.0 - smoothstep( 0.03 - soft, 0.03 + soft, abs( h - 0.33 ) );
      vec3 c = WHITE * eye * 2.6 + EMBER * rim * 0.8 + EMBER * glow * 0.4;
      gl_FragColor = vec4( c * ( 0.8 + 0.6 * pulseAt( 0.0, id, now * even ) ) * lit * k, clamp( collar * lit * k, 0.012, 1.0 ) );
      return;
    }
    // it flares as the line lands, and settles
    float here = smoothstep( 0.93, 1.0, far ), flare = smoothstep( 0.9, 0.98, far ) * ( 1.0 - smoothstep( 0.985, 1.0, far ) );
    gl_FragColor = vec4( ( WHITE * dot_ * 2.2 + EMBER * glow * ( 0.9 + 3.0 * flare ) ) * here * k, 0.012 );
    return;
  }
  // the head comes to a point
  float head = clamp( behind / ${HEAD.long.toFixed(1)}, 0.0, 1.0 ), taper = sqrt( head ), x = abs( w ) / max( taper, 0.05 );
  float ends = big > 0.5 ? 1.0 : smoothstep( 0.0, 0.03, s ), on = smoothstep( 0.0, 0.1, head ) * ends * k;
  float tip = exp( - max( behind, 0.0 ) / ${HEAD.fades.toFixed(1)} ), pulse = max( pulseAt( run * even, id, now * even ), tip );
  if ( big > 0.5 ) {
    float core = exp( - x * x * 34.0 ), glow = exp( - x * 4.5 ) * ( 1.0 - smoothstep( 0.4, 1.0, x ) ), left = 1.0 - sinks;
    // the glow begins over the port, or its square end would be seen beside that
    float foot = smoothstep( 0.0, ${GLOWS_FROM.toFixed(2)}, run );
    float there = on * smoothstep( 0.0, 0.5, left );
    // dark beside it, so that it reads against the stars
    gl_FragColor = vec4( heavyLight( core, glow * foot, left, pulse ) * there, clamp( mix( core, 1.0 - smoothstep( 0.3, 1.0, x ), foot ) * 0.75 * there, 0.012, 1.0 ) );
    return;
  }
  float body = 1.0 - smoothstep( 0.1, 0.27, x ), halo = exp( - x * x * 6.0 ) * max( 1.0 - x, 0.0 );
  vec3 c = WARM * body * 0.8 + EMBER * halo * 0.5 + ( WHITE * body * 2.6 + EMBER * halo * 1.3 ) * pulse;
  // a thin dark edge, so that it reads across a bright machine too
  gl_FragColor = vec4( c * on, clamp( smoothstep( 1.0, 0.5, x ) * 0.4 * on, 0.012, 1.0 ) );
}`;

/** One line: its two ends, how high it arcs between them, and how much of it is drawn. */
export interface Line {
  from: THREE.Vector3;
  to: THREE.Vector3;
  lift: number;
  heavy: number;
  grown: number;
}

export interface Links {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  readonly uniforms: {
    /** seconds: of the calls, and of the heavy one, whose pulses come less often */
    t: THREE.IUniform<THREE.Vector2>;
    /** how bright they are, 0 to 1 */
    k: THREE.IUniform<number>;
    /** what one pixel of the page covers at a distance of 1 */
    pixel: THREE.IUniform<number>;
    /** the radius of the black disc at a distance of 1 */
    disc: THREE.IUniform<number>;
    /** the way of the heavy one, and how it goes out (infall.ts) */
    way: THREE.IUniform<Infall['way']>;
    sunk: THREE.IUniform<Infall['sunk']>;
    /** where the port in the hull looks that it leaves by */
    faces: THREE.IUniform<THREE.Vector3>;
  };
  set(index: number, line: Line): void;
}

/**
 * A strip from x = 0 to 1, y = -1 to 1, and a square from -1 to 1 with z = 1 for the light at its end: once for each
 * line. `n` is the line's number.
 */
function strips(): THREE.InstancedBufferGeometry {
  const position: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= PIECES; i++) position.push(i / PIECES, -1, 0, i / PIECES, 1, 0);
  for (let i = 0; i < PIECES; i++) {
    const at = i * 2;
    index.push(at, at + 1, at + 3, at, at + 3, at + 2);
  }
  const square = position.length / 3;
  position.push(-1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1);
  index.push(square, square + 1, square + 2, square, square + 2, square + 3);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.setAttribute(
    'n',
    new THREE.InstancedBufferAttribute(
      Float32Array.from({ length: MOST }, (_, i) => i),
      1,
    ),
  );
  geometry.instanceCount = MOST;
  return geometry;
}

export function createLinks(): Links {
  const places = () => Array.from({ length: MOST }, () => new THREE.Vector3());
  const infall = createInfall();
  const uniforms = {
    a: { value: places() },
    b: { value: places() },
    lift: { value: new Float32Array(MOST) },
    heavy: { value: new Float32Array(MOST) },
    grown: { value: new Float32Array(MOST) },
    t: { value: new THREE.Vector2() },
    k: { value: 0 },
    pixel: { value: 0 },
    disc: { value: 0 },
    way: { value: infall.way },
    sunk: { value: infall.sunk },
    faces: { value: new THREE.Vector3(0, 0, 1) },
  };
  const material = new THREE.ShaderMaterial({
    ...SEE_THROUGH,
    uniforms,
    side: THREE.DoubleSide,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
  });
  const mesh = new THREE.Mesh(strips(), material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 5;
  mesh.castShadow = mesh.receiveShadow = false;
  return {
    mesh,
    uniforms,
    set(i, { from, to, lift, heavy, grown }) {
      uniforms.a.value[i].copy(from);
      uniforms.b.value[i].copy(to);
      uniforms.lift.value[i] = lift;
      uniforms.heavy.value[i] = heavy;
      uniforms.grown.value[i] = grown;
    },
  };
}

type RootOf = (id: SystemId) => THREE.Object3D | undefined;

const from = new THREE.Vector3();
const to = new THREE.Vector3();
const centre = new THREE.Vector3();

/**
 * Lays every call of CALLS between where its machines stand now, as far as it has been told at u. A caller that is not
 * there yet has a line without length. The call to the core goes from the far end of the gateway to where the core of
 * the galaxy stands in the sky: `core` is the way there. `aspect` is the picture's.
 */
export function layCalls(links: Links, rootOf: RootOf, sky: Sky, aspect: number, u: number): void {
  const hub = rootOf('banterpacks');
  if (!hub) return;
  centre.copy(sky.camera).addScaledVector(sky.core, AS_GOOD_AS_THERE);
  let line = 0;
  for (const { from: caller, to: called, step, starts, ends, lifts, heavy } of CALLS) {
    const root = rootOf(caller);
    starts.forEach((start, i) => {
      if (called === CORE_ID) to.copy(centre);
      else to.set(...ends[i]).applyMatrix4(hub.matrixWorld);
      if (root) from.set(...start).applyMatrix4(root.matrixWorld);
      else from.copy(to);
      links.set(line++, { from, to, lift: lifts[i], heavy, grown: stepAt(step, u, i, starts.length) });
    });
  }
  const { way, sunk, faces } = links.uniforms;
  const port = forShape(leave, aspect);
  faces.value.set(...port.faces).transformDirection(hub.matrixWorld);
  layInfall({ way: way.value, sunk: sunk.value }, from.set(...port.at).applyMatrix4(hub.matrixWorld), port.tight, sky);
}

export interface CallsView {
  u: number;
  clock: Clock;
  /** how much of theirs is left, 0 to 1 */
  light?: number;
  camera: THREE.PerspectiveCamera;
  /** the way to the core of the galaxy */
  core: THREE.Vector3;
  /** half the angle that the black disc there is seen under, in radians */
  shadow: number;
  /** of the picture, in pixels of the page */
  height: number;
  rootOf: RootOf;
}

/** Draws the calls as they are at this moment, or takes them off the stage. */
export function showCalls(links: Links, { u, clock, light = 1, camera, core, shadow, height, rootOf }: CallsView): void {
  const strength = linesAt(u) * light;
  links.mesh.visible = strength > 0 && stepAt(CALLS[0].step, u) > 0 && Boolean(rootOf('banterpacks')?.visible);
  if (!links.mesh.visible) return;
  const { k, t, pixel, disc } = links.uniforms;
  k.value = strength;
  t.value.set(comeBy(PERIOD.call, clock) * PERIOD.call, comeBy(PERIOD.heavy, clock) * PERIOD.heavy);
  pixel.value = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / height;
  disc.value = Math.tan(shadow);
  layCalls(links, rootOf, { camera: camera.position, core, shadow }, camera.aspect, u);
}
