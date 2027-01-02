import * as THREE from 'three';

// The light of a plate that is picked: a line that runs along its edge, a glow
// round that line, and what falls from there on the plates beside it. It adds
// light and nothing else, so a plate that is not lit looks as it always did.
// It ends where a plate does: light with nothing solid behind it turns to dots
// along an outline.

/** Above the inlay and the bolts, and just clear of the plates that lie beside it. */
const ON_TOP = 0.02;

/** The size of a plate, and where along its edge the line runs. */
export interface PlateShape {
  width: number;
  length: number;
  /** of its corners */
  radius: number;
  /** from its edge inwards to the middle of the line, and half the width of the line */
  inset: number;
  half: number;
}

const VERTEX = /* glsl */ `
/* where the light comes from: the middle of the lit plate, seen from this one, and how strong it is */
attribute vec3 from;
varying vec2 vAt;
varying vec3 vFrom;
void main() {
  vAt = position.xz;
  vFrom = from;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( position, 1.0 );
}`;

const FRAGMENT = /* glsl */ `
uniform vec4 uPlate;
uniform float uHalf;
uniform vec3 uHot, uEmber;
varying vec2 vAt;
varying vec3 vFrom;
/* distance from the edge of a plate: negative inside it */
float edge( vec2 at ) {
  vec2 q = abs( at ) - uPlate.xy + uPlate.z;
  return length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 ) - uPlate.z;
}
void main() {
  float d = edge( vAt ), px = fwidth( d );
  if ( d > 0.0 ) discard;
  vec3 c;
  if ( dot( vFrom.xy, vFrom.xy ) < 0.01 ) {
    float line = abs( d + uPlate.w );
    /* never thinner than the picture can draw it: further off it is wider and fainter, or it would break into dashes */
    float w = max( uHalf, px * 0.75 );
    float core = ( 1.0 - smoothstep( w * 0.55, w * 1.35, line ) ) * uHalf / w;
    /* the last term is all over the face, so that whoever stands on it is seen against it */
    c = uHot * core + uEmber * ( exp( - line / 0.055 ) * 0.2 + exp( - line / 0.24 ) * 0.055 + 0.011 );
  } else {
    float off = max( edge( vAt - vFrom.xy ), 0.0 );
    c = uEmber * ( exp( - off / 0.16 ) * 0.06 + exp( - off / 0.6 ) * 0.03 );
  }
  gl_FragColor = vec4( c * vFrom.z, 0.0 );
}`;

/** A square over the plate, in its own frame. */
export function plateLightGeometry({ width, length }: PlateShape): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(width, length);
  geometry.rotateX(-Math.PI / 2).translate(0, ON_TOP, 0);
  geometry.deleteAttribute('normal');
  geometry.deleteAttribute('uv');
  return geometry;
}

export function plateLightMaterial({ width, length, radius, inset, half }: PlateShape): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      uPlate: { value: new THREE.Vector4(width / 2, length / 2, radius, inset) },
      uHalf: { value: half },
      uHot: { value: new THREE.Color().setRGB(5.2, 1.75, 0.5) },
      uEmber: { value: new THREE.Color().setRGB(3, 0.62, 0.1) },
    },
    transparent: true,
    // light is added to the picture, and what it falls on covers no more than before
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
    depthWrite: false,
  });
}
