import tomb from './tomb.js';
import olms from './olms.js';
import manor from './manor.js';

export const ADVENTURES = [tomb, olms, manor];
export const adventureById = Object.fromEntries(ADVENTURES.map(a => [a.id, a]));
