import type { SystemId } from '@/lib/ecosystem';

// The roll call's words beside the names: its sentence in the steps in which
// the film tells it, and what each machine of that sentence is in it.

/** The sentence, one phrase for each step of the film's telling (film/acts/gateway.ts). Joined, it is GATEWAY_BODY. */
export const GATEWAY_PHRASES = [
  'The web console, ',
  'the Android client ',
  'and five messaging channels ',
  'all call one gateway, ',
  'and the gateway calls the core.',
] as const;

/** Under the names the sentence is about. Nobody can know from "Echo" that it is the five channels. */
export const ROLL_ROLES: Partial<Record<SystemId, string>> = {
  'jarvis-console': 'the web console',
  chimeradroid: 'the Android client',
  echo: 'five channels',
  banterpacks: 'the gateway',
};
export const CORE_ROLE = 'the core';
