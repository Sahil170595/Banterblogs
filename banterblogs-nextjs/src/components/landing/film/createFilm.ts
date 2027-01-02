import { startFilm } from './engine/film';
import type { CreateFilm } from './types';

/** The film for the page, whose still of the same moment shows the machines lit: the film begins with them lit too. */
export const createFilm: CreateFilm = (options) => startFilm({ ...options, startsLit: true });
