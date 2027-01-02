import { PCG } from '../../hole/shaders/common';
import { LENSING } from './lensing';
import { OWN_TIME } from './round';

const ONE_OF = 4;
/** Points that are drawn for so many grains: some of them are seen twice. */
export const pointsOf = (grains: number): number => Math.ceil(grains / ONE_OF) * (ONE_OF + 1);

/**
 * The hot gas about Sagittarius A*, as single grains that shine. They go round the hole on tilted orbits, so together
 * they are a thick ring and no disc, and most of them come and go in clumps that the hole pulls out into arcs. Every
 * grain is where its light is seen, so what lies behind the hole stands over it and under it. Some are seen twice, a
 * second time by the light that went round the other side: those lie in a thin ring hard by the edge of the black disc.
 */
export const SWARM_VERTEX = /* glsl */ `
precision highp float;
precision highp int;
uniform mat4 projectionMatrix, viewMatrix;
// where the lens is from the hole, in its radii, and the galaxy in the world
uniform vec3 uFrom;
uniform mat3 uUpright;
uniform float uPix, uShare;
// How much of the gas there is; how many grains, and the share of them that is drawn: from far off they are one light.
uniform int uGrains;
uniform float uGas, uShown;
// So far from the middle of the black disc, as a share of its radius, a grain that passes before it is seen, each from
// somewhere between these: the words stand further in, and one circle for all would be a hole in the gas.
uniform vec2 uClear;
out vec3 c;
out float sharp, halo;
const float TAU = 6.28318530718;
// the nearest and the farthest of them, in radii of the hole
const float NEAREST = 1.75, FARTHEST = 24.;
${LENSING}
${PCG}
${OWN_TIME}vec3 random(int id, int kind) { return vec3(pcg(uvec3(id, kind, 91))) / 4294967296.; }
vec2 bell(vec2 h) { return sqrt(-2. * log(h.x + 1e-7)) * vec2(cos(TAU * h.y), sin(TAU * h.y)); }

// ---- its light on the way to the lens
// Light that passes at b, from endlessly far to where it runs at this angle to the way to the hole: how far round the
// hole it has gone. As onTheWay(), but it need not get away again: what comes from the hole is summed up by the sine
// itself, as beside its edge that sum has no end.
float roundTo(float at, float b) {
  float k = EDGE / b;
  bool falls = k > 1.;
  if (falls) at = asin(min(k * sin(at), 1.));
  vec3 s = sin(at * GAUSS_AT), c = cos(at * GAUSS_AT);
  if (falls) return at * dot(GAUSS_COUNT, (1. + s * c * (WAY.x + WAY.y * (s + c) + WAY.z * s * c)) / sqrt(k * k - s * s));
  s = min(k * s, .9999);
  c = sqrt(1. - s * s);
  return at * dot(GAUSS_COUNT, 1. / c + s * (WAY.x + WAY.y * (s + c) + WAY.z * s * c));
}
// Light that leaves at an angle to the way out, r from the hole: how far round that it is when it comes to the lens.
float goesRound(float leaves, float r, float far, out float b) {
  b = passesAt(sin(leaves), r);
  float before = roundTo(asin(min(b * sqrt(1. - 1. / far) / far, 1.)), b);
  return leaves < .5 * HALF_TURN ? roundTo(leaves, b) - before : HALF_TURN + bentBy(b) - roundTo(HALF_TURN - leaves, b) - before;
}
// The search for a way begins no nearer to straight than this, in radians: what comes quite straight passes the hole at
// 0, and roundTo() divides by that.
const float ASIDE_AT_LEAST = 1e-3;
// The other way round: at what angle it leaves what is so far round the hole. seen: at what angle the lens sees it.
// gain: how much of the sky it covers there, for each square radius of the hole.
float leavesAt(float round_, float r, float far, out float seen, out float gain) {
  float slow = sqrt(1. - 1. / far), least = r > far ? HALF_TURN - asin(min(passesAt(1., far) / passesAt(1., r), 1.)) : 0.;
  float wide = HALF_TURN - asin(min(EDGE / passesAt(1., r), 1.)) - least;
  // as if it came straight, but for what the hole does to its first bit of way (Beloborodov 2002)
  float turns = min(round_ + (round_ < HALF_TURN ? atan(r * sin(round_), far - r * cos(round_)) : 0.), 2.9);
  float first = acos(1. - (1. - cos(turns)) * (1. - 1. / r));
  float y = round_ < HALF_TURN ? -log(max(1. - max(first - least, ASIDE_AT_LEAST) / wide, .03)) : round_, slope = 1., b;
  for (int i = 0; i < 4; i++) {
    const float STEP = .01;
    float now = goesRound(least + wide * (1. - exp(-y)), r, far, b);
    slope = max((goesRound(least + wide * (1. - exp(-y - STEP)), r, far, b) - now) / STEP, .05);
    y = clamp(y - (now - round_) / slope, .3 * y, y + 1.5);
  }
  float leaves = least + wide * (1. - exp(-y));
  b = passesAt(sin(leaves), r);
  float sine = min(b * slow / far, 1.);
  seen = asin(sine);
  slope /= wide * exp(-y);
  gain = sine / (r * max(abs(sin(round_)), .04)) * slow / (far * max(sqrt(1. - sine * sine), .2) * sqrt(1. - 1. / r) * slope);
  return leaves;
}

// ---- what comes of it
// By how much its light is shifted, r from the hole, where so much of its way goes towards the lens: over 1 is bluer.
// It goes round as fast as a planet would there; nearer than this, a little inside the last stable orbit (3), it goes no
// faster.
const float FASTEST_AT = 2.6;
float shiftAt(float r, float towards) {
  float speed = sqrt(.5 / (max(r, FASTEST_AT) - 1.));
  return sqrt(1. - 1. / r) * sqrt(1. - speed * speed) / (1. - speed * towards);
}
// The nearer the hotter, but what is about to fall in goes out. What is shifted to the blue is brighter by the fourth
// power of that.
const float SHINES = 104., FALLS_OFF = 3.4;
float lightAt(float r, float shift) { return SHINES * pow(r / 3., -FALLS_OFF) * smoothstep(NEAREST, NEAREST + .45, r) * pow(shift, 4.); }
// Its colour is that of its heat, and the shift counts like more or less of that: near white where it is hot and where
// it comes, ember far out and where it goes away.
const float COOLS = .5;
vec3 tintAt(float r, float shift) {
  float heat = shift * pow(r / 3., -COOLS);
  vec3 tint = mix(vec3(1., .19, .03), vec3(1., .5, .19), smoothstep(.35, .72, heat));
  tint = mix(tint, vec3(1., .78, .52), smoothstep(.7, 1.05, heat));
  return mix(tint, vec3(1., .93, .82), smoothstep(1., 1.5, heat));
}
// Most grains are faint, and few are bright: so much each. The brightest are larger too, for the eye to follow.
const float MOST_ARE = .24, BRIGHTEST = 6., RARE = 12., LARGER = 1.45;
// Where all of them would shine together so brightly, only half are there. They are brighter one by one instead, with
// black between them: else they ran together into a stroke of cream.
const float CROWDED = 190.;
// what share of them is there, for how brightly they would shine together
float stays(float together) { return CROWDED / (CROWDED + together); }
// what goes away from the lens before the black disc would be a brown stain on it: it goes out between these shifts
const vec2 STAINS = vec2(.86, .6);
float cleared(float beside, float shift) { return beside < 1. ? smoothstep(STAINS.y, STAINS.x, shift) : 1.; }

// ---- where they are
// About this they go round, in the frame of the galaxy: the lens looks down on the ring from halfway between its rim
// and its pole. How far from that their orbits are tilted, in radians.
const vec3 POLE = normalize(vec3(-.70, .30, .64));
const float TILTED = .30;
// seconds for a round, and how far off that is: in truth half an hour
const float ROUND_IN = 15., ROUND_AT = 3.;
float roundTakes(float r) { return ROUND_IN * pow(r / ROUND_AT, 1.5); }
// Most of the grains come and go in clumps, each about one distance from the hole and on one orbit: how many clumps
// there are at any time, what share of the grains is in them, the nearest and the farthest, and how many rounds one lasts.
const int CLUMPS = 70;
const float IN_CLUMPS = .75, LASTS = 1.2;
const vec2 CLUMPS_AT = vec2(2.1, 5.04);
// how large it is when it comes: along the way, as a share of its distance, and by so much of TILTED its orbits differ
const vec3 LARGE = vec3(.28, .055, .22);
// Every so often a small, dense clump flares up, goes round once or twice and is torn apart. How many of those there
// can be at once, what share of the grains is in them, and how many seconds after one the next comes in its place.
const int FLARES = 2;
const float IN_FLARES = .035, EVERY = 34.;
// at the moment the stills are taken one is on its way
const float FIRST = .85;
const vec2 FLARES_AT = vec2(2.7, 3.9);
// as LARGE
const vec3 SMALL = vec3(.15, .12, .24);
// how bright, how many rounds it takes to light up, and how fast it goes out after that
const float FLASH = 2.3, LIGHTS_UP = .12, GOES_OUT = 1.6;

// So far round, from x, about the pole of an orbit: the way there, and the way it goes there. Seen from the side that
// the pole is on, the lens's, that is with the clock, as the flares of the real one go (GRAVITY 2018 and 2023).
vec3 onOrbit(float turn, vec3 x, vec3 pole, out vec3 runs) {
  vec3 out_ = x * cos(TAU * turn) - cross(pole, x) * sin(TAU * turn);
  runs = cross(out_, pole);
  return out_;
}

// the way to it and the way it goes, how far off it is, and what its light counts
struct Grain { vec3 out_, runs; float r, weight; };
Grain grainOf(int id, float chosen, float among, float time) {
  vec3 h = random(id, 1);
  vec2 off = bell(h.xy), tilt = bell(random(id, 2).xy) * TILTED;
  float r, turn, weight = 1.;
  if (chosen < IN_FLARES) {
    int flare = int(among * float(FLARES));
    float at = time / EVERY + FIRST + float(flare) / float(FLARES), age = fract(at) * EVERY;
    vec3 n = random(flare, 500 + int(at)), o = random(flare, 900000 + int(at));
    r = mix(FLARES_AT.x, FLARES_AT.y, o.x);
    tilt = .7 * bell(n.xy) * TILTED + SMALL.z * tilt;
    float rounds = age / roundTakes(r);
    r *= 1. + SMALL.y * off.x;
    turn = n.z + SMALL.x * off.y / TAU + age / roundTakes(r);
    weight = FLASH * smoothstep(0., LIGHTS_UP, rounds) * exp(-GOES_OUT * rounds) * mix(.6, 1.4, o.y);
  } else if (chosen < IN_FLARES + IN_CLUMPS) {
    int clump = int(among * float(CLUMPS));
    r = CLUMPS_AT.x * pow(CLUMPS_AT.y / CLUMPS_AT.x, pow((float(clump) + .5) / float(CLUMPS), 1.5));
    float lasts = LASTS * roundTakes(r), at = time / lasts + random(clump, 5).x, age = fract(at);
    vec3 n = random(clump, 100 + int(at)), o = random(clump, 500000 + int(at));
    tilt = bell(n.xy) * TILTED + LARGE.z * tilt;
    r = max(r * (1. + LARGE.y * off.x), NEAREST);
    turn = n.z + LARGE.x * off.y / TAU + age * lasts / roundTakes(r);
    // it comes sooner than it goes, and few are bright
    weight = smoothstep(0., .25, age) * (1. - smoothstep(.4, 1., age)) * (.5 + 1.6 * o.x * o.x);
  } else {
    r = NEAREST * pow(FARTHEST / NEAREST, h.z * h.z);
    turn = among + fract(time / roundTakes(r));
  }
  vec3 x = normalize(cross(POLE, vec3(0., 1., 0.))), pole = normalize(POLE + x * tilt.x + cross(POLE, x) * tilt.y);
  x = normalize(cross(pole, vec3(0., 1., 0.)));
  vec3 runs, out_ = onOrbit(turn, x, pole, runs);
  return Grain(out_, runs, r, weight);
}

// Half the width of a grain, in pixels, and how much wider it gets at most on a finer screen: as the stars about it
// (stars.ts), or it were a smudge among them. And how bright it can be.
const float LEAST_WIDE = .42, FINER = 1.3, BRIGHTEST_OF_ALL = 6.;
// fainter than this it adds nothing
const float LEAST_LIGHT = 1e-4;
// what is so near the lens, as a share of the way to the hole, is not there yet or no more
const vec2 PASSES = vec2(.05, .3);
// a grain that passes before the black disc comes into sight over so much of its radius
const float CLEARS_OVER = .1;
// Of so many grains only one is seen a second time, by so much brighter: were it all of them, the thin ring they make
// would be too dense to be told from a drawn line.
const int ONE_OF = ${ONE_OF};
void main() {
  gl_Position = vec4(2., 2., 2., 1.);
  gl_PointSize = 0.;
  halo = 0.;
  int each = gl_VertexID % (ONE_OF + 1), id = gl_VertexID / (ONE_OF + 1) * ONE_OF + each % ONE_OF;
  bool isSecond = each == ONE_OF;
  // the last of those that are drawn are on their way out: none comes or goes at once as the lens flies
  float shown = (1. - smoothstep(.7 * uShown, uShown, (float(id) + .5) / float(uGrains))) / (.85 * uShown);
  if (shown <= 0.) return;
  vec3 k = random(id, 3);
  float rare = pow(random(id, 2).z, RARE);
  float there;
  vec3 more = random(id, 4);
  Grain g = grainOf(id, k.x, k.y, timeOf(more.y, there));

  // ---- where the lens sees it
  float far = length(uFrom);
  vec3 lens = uFrom / far;
  float cosine = dot(g.out_, lens), round_ = acos(clamp(cosine, -1., 1.));
  // round the hole from there to the lens
  vec3 back = normalize(lens - g.out_ * cosine + 1e-7), side = normalize(g.out_ - lens * cosine + 1e-7);
  if (isSecond) {
    round_ = TAU - round_;
    side = -side;
    back = -back;
  }
  float seen, gain, leaves = leavesAt(round_, g.r, far, seen, gain);
  vec4 v = vec4(mat3(viewMatrix) * (uUpright * (side * sin(seen) - lens * cos(seen))), 1.);
  if (v.z > -1e-4) return;
  vec4 place = projectionMatrix * v;
  if (any(greaterThan(abs(place.xy), vec2(place.w * 1.02)))) return;

  // ---- how bright it is there
  float shift = shiftAt(g.r, dot(g.runs, g.out_ * cos(leaves) + back * sin(leaves)));
  float together = lightAt(g.r, shift) * g.weight, among = stays(together), beside = passesAt(sin(seen), far) / EDGE;
  float light = together * (MOST_ARE + BRIGHTEST * rare) * (1. - smoothstep(.85 * among, among, more.x)) * there;
  light *= smoothstep(PASSES.x, PASSES.y, length(g.out_ * g.r - uFrom) / far);
  light *= smoothstep(0., CLEARS_OVER, beside - mix(uClear.x, uClear.y, k.z));
  light *= cleared(beside, shift);
  // As light, not as things: together they are as bright in the picture from near as from far, however many are drawn.
  float wide = LEAST_WIDE * clamp(uShare, 1., FINER) * (1. + (LARGER - 1.) * rare);
  light *= uGas * shown * (isSecond ? float(ONE_OF) : 1.) * gain / (float(uGrains) * uPix * uPix * TAU * wide * wide);
  if (light < LEAST_LIGHT) return;
  c = tintAt(g.r, shift) * BRIGHTEST_OF_ALL * (1. - exp(-light / BRIGHTEST_OF_ALL));
  sharp = 1. / (2. * wide * wide);
  gl_Position = vec4(place.xy, 0., place.w);
  gl_PointSize = max(7. * wide, 3.);
}`;
