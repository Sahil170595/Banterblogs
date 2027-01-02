import * as THREE from 'three';

// The handset's screen. First it listens: a ring that the voice moves. Then
// the ring draws in to the light at the top, and under it comes the same
// conversation as on the bridge, carried over, with one tool that waits for a
// yes. Shapes only: no words, no figures.

const VERTEX = /* glsl */ `
varying vec2 u;
void main() {
  u = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`;

const FRAGMENT = /* glsl */ `
uniform float on, t, tall, corner, answer;
varying vec2 u;
float w;
vec2 p;
vec3 c;

float around( vec2 q, vec2 h, float r ) {
  q = abs( q ) - h + r;
  return length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 ) - r;
}
float box( vec2 o, vec2 h, float r ) {
  return around( p - o, h, r );
}
void fill( float d, vec3 k ) {
  c = mix( c, k, smoothstep( w, -w, d ) );
}
void line( float y, float a, float b, float s, vec3 k ) {
  if ( b > a ) fill( length( vec2( max( abs( p.x - 0.5 * ( a + b ) ) - 0.5 * ( b - a ), 0.0 ), p.y - y ) ) - s, k );
}

const vec3 INK = vec3( 1.15, 0.80, 0.54 ), SOFT = vec3( 0.46, 0.20, 0.085 ), HOT = vec3( 2.3, 0.60, 0.11 ), SELF = vec3( 0.17, 0.050, 0.014 );

/* the voice: a ring that ripples, with echoes round it and its words under it; it draws in as k goes to 1 */
void voice( float k ) {
  float e = k * k * ( 3.0 - 2.0 * k ), size = mix( 0.285, 0.017, e );
  vec2 q = p - mix( vec2( 0.0, 0.20 ), vec2( 0.385, 0.96 ), e );
  float a = atan( q.y, q.x ), r = length( q ),
    loud = 0.55 + 0.45 * sin( t * 1.3 ) * sin( t * 0.47 + 1.0 ),
    wave = ( sin( a * 5.0 + t * 2.1 ) + 0.7 * sin( a * 8.0 - t * 2.9 ) + 0.5 * sin( a * 13.0 + t * 4.3 ) ) * 0.026 * loud * size * ( 1.0 - e ),
    d = abs( r - size - wave );
  c += HOT * ( 0.10 * exp( - d * d / ( size * size * 0.10 ) ) + 0.05 * exp( - max( r - size, 0.0 ) / ( size * 1.1 ) ) ) * ( 1.0 - 0.8 * e );
  for ( int i = 1; i < 4; i ++ ) {
    float far = size * ( 1.0 + 0.22 * float( i ) ) + wave * ( 1.0 + 0.8 * float( i ) );
    c = mix( c, SOFT * 1.3, smoothstep( w, - w, abs( r - far ) - 0.0016 ) * ( 0.75 - 0.2 * float( i ) ) * ( 1.0 - e ) );
  }
  fill( d - mix( 0.0115, 0.017, e ), HOT );
  // the light that runs round it
  float s = a - t * 0.9;
  c = mix( c, vec3( 2.6, 1.7, 1.0 ), smoothstep( w, - w, d - 0.0115 ) * pow( max( 0.5 + 0.5 * cos( s ), 0.0 ), 14.0 ) * ( 1.0 - e ) );
  // bars inside, as loud as the ring is wide
  for ( int i = -4; i <= 4; i ++ ) {
    float x = float( i ), high = ( 0.10 + 0.9 * abs( sin( t * 2.3 + x * 1.7 ) * sin( t * 1.1 + x * 0.6 ) ) ) * 0.085 * ( 1.0 - 0.09 * x * x * 0.6 );
    float bar = around( q - vec2( x * 0.030, 0.0 ), vec2( 0.0062, 0.010 + high ), 0.0062 );
    c = mix( c, INK, smoothstep( w, - w, bar ) * ( 1.0 - smoothstep( 0.0, 0.3, k ) ) );
  }
  // what it has heard
  vec3 before = c;
  line( -0.300, -0.27, 0.27, 0.0115, INK );
  line( -0.365, -0.19, 0.19, 0.0115, INK );
  line( -0.455, -0.10, 0.10, 0.0075, SOFT * 1.5 );
  c = mix( before, c, 1.0 - smoothstep( 0.0, 0.35, k ) );
}

/* item i of the conversation rises into place as k passes: how much of it is there */
float turn( float i, float k ) {
  float here = smoothstep( 0.0, 1.0, clamp( k * 3.2 - 0.9 - i * 0.28, 0.0, 1.0 ) );
  p.y += 0.07 * ( 1.0 - here );
  return here;
}

void main() {
  vec2 at = vec2( u.x - 0.5, ( u.y - 0.5 ) * tall );
  p = at;
  w = fwidth( p.x ) * 0.9;
  c = vec3( 0.0042, 0.0019, 0.0011 ) + vec3( 0.0100, 0.0028, 0.0008 ) * exp( - dot( p, p ) * 1.3 );
  vec3 under;
  float here;

  // who it is
  line( 0.96, -0.40, -0.10, 0.0125, INK );
  voice( answer );
  under = c;
  line( 0.885, -0.42, 0.42, 0.0012, SOFT * 0.6 );
  c = mix( under, c, answer );

  // asked, answered, asked again
  under = c;
  here = turn( 0.0, answer );
  fill( box( vec2( 0.15, 0.735 ), vec2( 0.27, 0.082 ), 0.045 ), SELF );
  line( 0.763, -0.065, 0.355, 0.0095, INK );
  line( 0.705, -0.065, 0.19, 0.0095, INK );
  c = mix( under, c, here );
  under = c;
  p = at;
  here = turn( 1.0, answer );
  line( 0.545, -0.40, 0.33, 0.0095, INK * 0.8 );
  line( 0.485, -0.40, 0.37, 0.0095, INK * 0.8 );
  line( 0.425, -0.40, 0.02, 0.0095, INK * 0.8 );
  c = mix( under, c, here );
  under = c;
  p = at;
  here = turn( 2.0, answer );
  fill( box( vec2( 0.21, 0.275 ), vec2( 0.21, 0.055 ), 0.045 ), SELF );
  line( 0.275, 0.055, 0.355, 0.0095, INK );
  c = mix( under, c, here );
  under = c;
  p = at;
  here = turn( 3.0, answer );

  // the tool that waits: a card with a bright yes and a quiet no
  {
    float d = box( vec2( 0.0, -0.06 ), vec2( 0.42, 0.185 ), 0.04 ), b = 0.6 + 0.4 * sin( t * 1.6 );
    fill( d, vec3( 0.034, 0.0120, 0.0045 ) );
    fill( abs( d + 0.003 ) - 0.0026, HOT * ( 0.35 + 0.3 * b ) );
    fill( box( vec2( -0.325, 0.045 ), vec2( 0.034 ), 0.012 ), SOFT );
    line( 0.063, -0.25, 0.20, 0.0095, INK );
    line( 0.018, -0.25, 0.03, 0.0065, SOFT );
    fill( box( vec2( -0.195, -0.148 ), vec2( 0.175, 0.048 ), 0.022 ), HOT * ( 0.62 + 0.16 * b ) );
    line( -0.148, -0.255, -0.135, 0.0095, vec3( 0.05, 0.012, 0.003 ) );
    fill( abs( box( vec2( 0.195, -0.148 ), vec2( 0.172, 0.045 ), 0.020 ) ) - 0.0022, SOFT * 1.4 );
    line( -0.148, 0.145, 0.245, 0.0095, INK * 0.7 );
  }

  c = mix( under, c, here );
  under = c;
  p = at;
  here = turn( 4.0, answer );
  // the answer being spoken, line by line
  {
    float said = fract( t * 0.11 ) * 5.2;
    for ( int i = 0; i < 4; i ++ ) {
      float k = clamp( said - float( i ), 0.0, 1.0 ), y = -0.36 - 0.06 * float( i ),
        full = i == 0 ? 0.31 : i == 1 ? 0.37 : i == 2 ? 0.25 : -0.02, e = mix( -0.40, full, k );
      if ( k > 0.0 ) line( y, -0.40, e, 0.0095, INK * 0.8 );
      if ( k > 0.0 && k < 1.0 ) fill( length( p - vec2( e + 0.03, y ) ) - 0.013, HOT );
    }
  }

  c = mix( under, c, here );
  p = at;
  // where one writes, with the microphone, and the bar to swipe up
  fill( box( vec2( 0.0, -0.845 ), vec2( 0.42, 0.058 ), 0.057 ), vec3( 0.045, 0.0175, 0.0075 ) );
  line( -0.845, -0.35, -0.08, 0.0070, SOFT );
  fill( length( p - vec2( 0.355, -0.845 ) ) - 0.038, HOT * 0.8 );
  {
    float d = box( vec2( 0.355, -0.838 ), vec2( 0.0075, 0.016 ), 0.0075 );
    fill( d, vec3( 0.05, 0.012, 0.003 ) );
  }
  line( 0.055 - tall * 0.5, -0.13, 0.13, 0.0065, INK * 0.7 );

  vec2 g = abs( p ) - vec2( 0.5, tall * 0.5 ) + corner;
  if ( length( max( g, 0.0 ) ) + min( max( g.x, g.y ), 0.0 ) > corner ) discard;
  gl_FragColor = vec4( c * on, 1.0 );
}`;

export interface VoiceScreen {
  material: THREE.ShaderMaterial;
  /** how bright it is, 0 to 1 */
  on: THREE.IUniform<number>;
  /** seconds */
  time: THREE.IUniform<number>;
  /** 0 while it listens, 1 once the conversation is there */
  answer: THREE.IUniform<number>;
}

/** For a screen of this size; the picture is measured in shares of its width. */
export function voiceScreen({ width, height, corner }: { width: number; height: number; corner: number }): VoiceScreen {
  const on = { value: 1 };
  const time = { value: 0 };
  const answer = { value: 0 };
  const material = new THREE.ShaderMaterial({
    uniforms: {
      on,
      t: time,
      answer,
      tall: { value: height / width },
      corner: { value: corner / width },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
  });
  return { material, on, time, answer };
}
