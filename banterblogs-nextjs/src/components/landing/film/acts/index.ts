import { banterhearts } from './banterhearts';
import { banterpacks } from './banterpacks';
import { chimera } from './chimera';
import { chimeraMultiAgent } from './chimeraMultiAgent';
import { chimeradroid } from './chimeradroid';
import { chimeraforge } from './chimeraforge';
import { echo } from './echo';
import { gateway } from './gateway';
import { jarvisConsole } from './jarvisConsole';
import { open } from './open';
import { projectWyvern } from './projectWyvern';
import type { ActScene } from './scene';
import { thisSite } from './thisSite';

/** Every act's scene, in the order of ../../acts.ts. */
export const SCENES: readonly ActScene[] = [
  open,
  banterpacks,
  banterhearts,
  chimeraMultiAgent,
  jarvisConsole,
  chimeraforge,
  echo,
  chimeradroid,
  projectWyvern,
  chimera,
  gateway,
  thisSite,
];

export { chimera, gateway, thisSite };
