// How finely round things are modelled. One worker models one machine at a
// time, so the setting is the module's own: set it before calling build().

/** 1 for the high tier, 0.5 for the low one. */
export type Detail = 1 | 0.5;

let detail: Detail = 1;

export const setDetail = (value: Detail): void => {
  detail = value;
};
export const currentDetail = (): Detail => detail;

/** `count` segments at full detail, fewer at half, never below `least`. */
export const segments = (count: number, least = 1): number => Math.max(least, Math.round(count * detail));

/** A segment count that segments() leaves alone: `full` at full detail, `half` at half. For what the camera passes at arm's length. */
export const exactSegments = (full: number, half = full): number => (detail === 1 ? full : half) / detail;
