import * as THREE from 'three';

// The lights of the solid world. The hole is the source: a disc, so its
// highlights are wide. The key carries the one shadow, and follows the machine
// in shot. The number of lights is part of every program, so lights are dimmed,
// never added or removed.

const KEY_COLOR = 0xfff1e2;
const RIM_COLOR = 0xffcfa4;
export const DISK_COLOR = 0xff8f45;
const CORE_COLOR = 0xff7630;
const SKY_COLOR = 0x8f98ad;
const GROUND_COLOR = 0x2a1408;

/** Half the side of the square that the shadow map covers, and how far off the key stands. */
const SHADOW_HALF = 6.4;
const KEY_DISTANCE = 17;
const RIM_DISTANCE = 10;
/** How far the warm light inside a machine reaches. */
const CORE_REACH = 26;
/** Side of the shadow map in texels. */
const SHADOW_SIZE = { high: 2048, low: 1024 };
const SPARE_SHADOW_SIZE = 16;

export interface StageLight {
  /** what the key and the rim point at */
  at: THREE.Vector3;
  /** where they come from, as directions in the world */
  key: THREE.Vector3;
  rim: THREE.Vector3;
  /** where the light inside the machine is */
  core: THREE.Vector3;
  keyPower: number;
  rimPower: number;
  diskPower: number;
  /** the colour of the light from the hole */
  disk: THREE.Color;
  corePower: number;
  skyPower: number;
  /** how dark the key's shadow is, 0 to 1 */
  shadow: number;
}

export const darkness = (): StageLight => ({
  at: new THREE.Vector3(),
  key: new THREE.Vector3(),
  rim: new THREE.Vector3(),
  core: new THREE.Vector3(),
  keyPower: 0,
  rimPower: 0,
  diskPower: 0,
  disk: new THREE.Color(DISK_COLOR),
  corePower: 0,
  skyPower: 0,
  shadow: 0,
});

export class LightRig {
  private readonly key = new THREE.DirectionalLight(KEY_COLOR, 0);
  private readonly rim = new THREE.DirectionalLight(RIM_COLOR, 0);
  private readonly disk = new THREE.PointLight(DISK_COLOR, 0, 0, 0);
  private readonly core = new THREE.PointLight(CORE_COLOR, 0, CORE_REACH, 2);
  private readonly sky = new THREE.HemisphereLight(SKY_COLOR, GROUND_COLOR, 0);
  private readonly shadow = this.key.shadow;
  /** machines are rehearsed with a shadow map of their own, so the one in use is never disturbed */
  private readonly spareShadow: THREE.DirectionalLightShadow;

  constructor(scene: THREE.Scene, high: boolean) {
    const { key, rim, disk, core, sky, shadow } = this;
    key.castShadow = true;
    shadow.mapSize.setScalar(high ? SHADOW_SIZE.high : SHADOW_SIZE.low);
    Object.assign(shadow.camera, {
      left: -SHADOW_HALF,
      right: SHADOW_HALF,
      top: SHADOW_HALF,
      bottom: -SHADOW_HALF,
      near: 1,
      far: KEY_DISTANCE * 2,
    });
    shadow.bias = -0.0006;
    shadow.normalBias = 0.02;
    shadow.radius = 2;
    scene.add(key, key.target, rim, rim.target, disk, core, sky);
    this.spareShadow = shadow.clone();
    this.spareShadow.mapSize.setScalar(SPARE_SHADOW_SIZE);
  }

  set(light: StageLight): void {
    const { key, rim, disk, core, sky } = this;
    key.target.position.copy(light.at);
    key.position.copy(light.at).addScaledVector(light.key, KEY_DISTANCE);
    rim.target.position.copy(light.at);
    rim.position.copy(light.at).addScaledVector(light.rim, RIM_DISTANCE);
    key.target.updateMatrixWorld();
    rim.target.updateMatrixWorld();
    key.intensity = light.keyPower;
    key.shadow.intensity = light.shadow;
    rim.intensity = light.rimPower;
    disk.intensity = light.diskPower;
    disk.color.copy(light.disk);
    core.position.copy(light.core);
    core.intensity = light.corePower;
    sky.intensity = light.skyPower;
  }

  /** Runs `draw` with the key over a machine that stands at the origin, and its shadow drawn in the spare map. */
  rehearse(draw: () => void): void {
    this.key.position.set(3, 12, 9);
    this.key.target.position.set(0, 0, 0);
    this.key.target.updateMatrixWorld();
    this.key.shadow = this.spareShadow;
    try {
      draw();
    } finally {
      this.key.shadow = this.shadow;
    }
  }

  dispose(): void {
    this.spareShadow.dispose();
    this.shadow.dispose();
  }
}
