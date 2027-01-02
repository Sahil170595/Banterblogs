import type { SystemId } from '@/lib/ecosystem';
import type { MachineModule } from '../kit/machine';
import * as archive from './archive';
import * as banterhearts from './banterhearts';
import * as banterpacks from './banterpacks';
import * as chimeraMultiAgent from './chimeraMultiAgent';
import * as chimeradroid from './chimeradroid';
import * as chimeraforge from './chimeraforge';
import * as echo from './echo';
import * as jarvisConsole from './jarvisConsole';
import * as projectWyvern from './projectWyvern';
import * as thisSite from './thisSite';

/** The nine systems, and what lies on the far side of the hole. */
export type MachineId = SystemId | 'archive';

export const MACHINES = {
  banterpacks,
  banterhearts,
  'chimera-multi-agent': chimeraMultiAgent,
  'jarvis-console': jarvisConsole,
  chimeraforge,
  echo,
  chimeradroid,
  'project-wyvern': projectWyvern,
  'this-site': thisSite,
  archive,
} satisfies Record<MachineId, MachineModule>;
