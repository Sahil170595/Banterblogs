import * as THREE from 'three';

/**
 * How everything see-through is drawn: colour already multiplied by its alpha, no depth written. The hole lays such
 * pixels over the gas as long as their alpha is above 0.002, so light that covers nothing still needs a trace of it.
 */
export const SEE_THROUGH = {
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
} as const;
