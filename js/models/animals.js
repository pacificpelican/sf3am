import { makeQuad } from './quad.js';
import { makeBird, makeSealion } from './birds.js';

const QUADS = { dog: 1, cat: 1, coyote: 1, raccoon: 1, squirrel: 1, horse: 1, buffalo: 1 };
const BIRDS = { pigeon: 1, seagull: 1, pelican: 1, goose: 1, conure: 1 };

export function makeAnimal(kind, opts = {}) {
  if (QUADS[kind]) return makeQuad(kind, opts);
  if (BIRDS[kind]) return makeBird(kind, opts);
  if (kind === 'sealion') return makeSealion(opts);
  throw new Error('makeAnimal: unknown kind ' + kind);
}
