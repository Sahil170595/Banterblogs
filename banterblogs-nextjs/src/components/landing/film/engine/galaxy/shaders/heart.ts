/**
 * The core from near. It is one body of old stars with a size of its own, brightest in its middle, that grows as the
 * lens comes and breaks up into its stars once the lens is among them. Torn dust stands before it, on sheets in space
 * (clouds.ts).
 */
export const HEART = /* glsl */ `
// how deep the light is, to how wide
const float DEPTH = .3;
// The body: a wide faint one, one that is the core to the eye, and its small bright middle. How bright, how wide.
const vec2 WIDE = vec2(.17, .5), MAIN = vec2(2.6, .15), MIDDLE = vec2(14., .035);
// The stars crowd ever closer towards the hole, on every scale: however near the lens is, there is a knot of them about
// it. How bright, and how wide as a share of the way there: at first, and once it has opened. It opens as the lens
// comes, between so many units from the core, or it would shrink in the picture while its glow goes.
const vec2 KNOT = vec2(9., .075), OPEN = vec2(1.5, .3), OPENS = vec2(.9, .03);
// and how wide at least, in units of the galaxy: with less it would end behind the black disc
const float LEAST = .0015;
// Each body hands over to it, before the lens is among its stars and has them all round. So many of its own widths away
// from the core it is gone, and so many away it is whole.
const vec3 GONE_BY = vec3(.2, .8, 2.5), WHOLE_BY = vec3(2.6, 3.8, 12.);
// so much flatter than round
const float FLAT = 1.45;
const float FARTHEST = 9.;
// from farther off, the eye is wider open
const float FROM_AFAR = 17.;
// How much of the light is the glow of stars that nothing resolves, and how much single stars. Those are few and
// unlike: were there as many as there is light, they would be sand.
const float GLOWS = .22, SINGLE = 1.1, FEW = .4;
// however much light there is: with more, there would be a star in every place for one, and those are as even as sand
const float MOST_OF_THEM = 1.1;
// They stand in clumps and streams, the largest so many units wide, and how unlike those are, as a power of e.
const float CLUMPS = .22, UNEVEN_STARS = 7.;
// and for less light than this throng() has none
const float TOO_FEW = 6e-4;
// what is brighter than this is held back, and before the glow so much of that counts for the stars as well
const float BRIGHT = 7., HELD = .7;
// On the way in the glow goes, and in the middle last: the brightest of it counts for so much more. It is a dazzling
// heart up to where the hole is seen in it, and by then there is black between the stars all about that.
const float LASTS = 2.;
// Nor is there any glow about the middle once the lens is so near, in units, from the first to the second: whatever is
// much fainter than the third is black between its stars. It would be a brown film over all of the picture.
const vec3 BLACK_ABOUT = vec3(2.4, 1.1, 1.3);
// redder at the rim, gold in the middle
vec3 agedAt(float lum) { return mix(mix(vec3(1.16, .66, .35), vec3(1.20, .77, .44), smoothstep(.05, .9, lum)), vec3(1.32, 1.12, .86), smoothstep(.9, 9., lum)); }
// The light of a round crowd along the ray, ahead of the lens. middle: where the ray passes nearest, off: how near.
float crowd(vec2 body, float middle, float off) {
  float w2 = body.y * body.y + off * off, x = middle / sqrt(w2);
  return body.x * pow(body.y * body.y / w2, 2.) * (.5 + .5 * x / sqrt(1. + x * x));
}
// Its stars stand before the hole and behind it. Those that are seen so far beside it lie about as far behind it, most
// of them, and are bent as from there: at every distance of the lens there is the same ring of them about the hole,
// where its second images begin, and those crowd towards its edge, turned over and ever finer.
// Pressed together more than the first of these they would be combed, and less than the second they are all there.
const vec2 CROWDED = vec2(14., 5.);
// Turns the ray to where such a star stands. from: how far off the hole is, in units of the galaxy. How much of the
// light there comes past the hole: 0 is the hole itself.
float pastHole(vec3 axis, float from) {
  float far = uHole.w, cosine = dot(d, axis), sine = length(cross(d, axis)), b = passesAt(sine, far), wide = pixel * far;
  if (cosine <= 0.) return 1.;
  float left = smoothstep(EDGE - .6 * wide, EDGE + .6 * wide, b);
  if (left <= 0.) return 0.;
  b = max(b, EDGE * 1.0001);
  float h = max(.5 * wide, 1e-4), stands = b * (1. - bentBy(b)), to = b + h;
  turned(axis, sine, cosine, stands / far, (to * (1. - bentBy(to)) - stands) / h);
  return left;
}
// The stars of the crowd in rings, as ringed() has those of the sky. Over most of the way from one number of them round a
// ring to the next there is only one of the two: each costs as much as all the other stars here.
const vec2 BOTH = vec2(.35, .65);
// with more of them round the smallest ring there would be none about a small hole: a dark band
const int FEWEST = 4;
vec3 crowdInRings(float lum, float from) {
  float fine = uPix * uRough, k = log2(ROUND * ringAcross * ringSlope * from / CELL), whole = floor(k), part = smoothstep(BOTH.x, BOTH.y, k - whole);
  vec3 sum = vec3(0.);
  for (int i = 0; i < 2; i++) {
    float share = i == 0 ? 1. - part : part;
    if (share <= 0.) continue;
    int rounds = clamp(int(whole) + i, FEWEST, 18);
    float wide = CELL * exp2(float(rounds)) / ROUND, pix = fine * max(wide / ringAcross, ringSlope * from);
    mat2 toPx = mat2(asSeen(ringRound * ringAcross / wide, 1.), asSeen(ringOut / (ringSlope * from), 1.));
    sum += share * throng(vec2(ringAt.x * wide, ringAt.y * from), toPx, lum, pix * uPoint, gainAt(pix), rounds);
  }
  return sum * smoothstep(CROWDED.x, CROWDED.y, ringSlope);
}
// how bright the glow of it is here
float glare = 0.;
// Leaves in T what comes through its dust.
vec3 heart() {
  const vec3 ROUND = vec3(1., 1., FLAT);
  vec3 c = (uNear - CORE) * ROUND, way = d * ROUND;
  float far = length(way), middle = -dot(c, way) / far, off = length(c + way * middle / far);
  float from = length(c);
  vec3 left = smoothstep(GONE_BY, WHOLE_BY, from / vec3(WIDE.y, MAIN.y, MIDDLE.y));
  float total = (left.x * crowd(WIDE, middle, off) + left.y * crowd(MAIN, middle, off) + left.z * crowd(MIDDLE, middle, off)) * (1. + FROM_AFAR * smoothstep(.2, 2.6, from));
  vec2 knot = mix(log(KNOT), log(OPEN), smoothstep(log(OPENS.x), log(OPENS.y), log(from)));
  total += (1. - left.y) * crowd(vec2(exp(knot.x), max(exp(knot.y) * from, LEAST)), middle, off);
  // how much of that is before each sheet of dust: little, or it would lie over the dust like a film
  float at_ = middle / far, wide = DEPTH * (MAIN.y + off), first = atan(-at_ / wide), all = 1.5708 - first, gone = first;
  vec3 sum = vec3(0.);
  vec3 ahead = normalize(CORE - uNear);
  float aside = length((d - ahead * dot(d, ahead)) * WAY_FLAT);
  for (int i = 0; i < SHEETS; i++) {
    float t = (CORE.x + SHEET[i] - uNear.x) / d.x;
    if (d.x <= 0. || t <= 0. || t > FARTHEST) continue;
    float now = atan((t - at_) / wide), light = (now - gone) / all;
    gone = now;
    sum += T * light;
    T *= exp(-dustAt(uNear + d * t, BLOCK[i], TURNED[i], t, aside, t * soft) * TAKES_THERE);
  }
  sum += T * (1.5708 - gone) / all;
  float away = length(uNear - CORE), past = WITHIN && uHole.w > 0. ? pastHole((CORE - uNear) / away, away) : 1.;
  vec3 light = vec3(0.);
  if (past > 0.) {
    // its stars are drawn on the plane of the core: from there they come at the lens, and part
    float t = (CORE.x - uNear.x) / max(d.x, .05), pix = t * soft;
    vec2 at = uNear.yz + d.yz * t;
    float held = 1. / (1. + total / BRIGHT), glows = min(uGlow * (1. + LASTS * total / (1. + total)), 1.);
    float bright = total * total;
    glows *= mix(1., bright / (bright + BLACK_ABOUT.z * BLACK_ABOUT.z), smoothstep(BLACK_ABOUT.x, BLACK_ABOUT.y, from));
    float glow = glows > 0. ? glows * GLOWS * total * held * (.45 + .55 * stardust(at, pix * uPoint)) : 0.;
    float clumps = exp(UNEVEN_STARS * (grainAt(vec3(at, 0.), CLUMPS, pix) - even).w);
    float many = min(FEW * total * uBody, MOST_OF_THEM) * clumps;
    glare = glow * uHeart * past * sum.g;
    vec3 stars = drawn < 1. && many > TOO_FEW ? throng(at, mat2(pixels(vec3(0., 1., 0.), t), pixels(vec3(0., 0., 1.), t)), many, pix * uPoint, gainAt(pix), 0) : vec3(0.);
    if (drawn > 0. && many > TOO_FEW) stars = mix(stars, crowdInRings(many, away), drawn);
    // with the glow behind them gone, nothing has to be held back for that
    stars *= SINGLE * mix(1., held, HELD * glows);
    // as warm as it is dim: what little there is before the dust would be grey
    float seen = total * sum.g * sum.g;
    handOn(agedAt(seen) * stars * (sum * past));
    light = sum * (agedAt(seen * uHeart * uHeart) * glow * uHeart) * past;
  }
  return light;
}
`;
