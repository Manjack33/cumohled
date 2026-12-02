import marvel from './presets/marvel.json';
import starwars from './presets/starwars.json';
import startrek from './presets/startrek.json';
import { validateUniverse } from './ids';
import type { UniverseDef } from './types';

/** The universes the app ships with, validated once when the module loads. */
export const UNIVERSES: UniverseDef[] = [validateUniverse(marvel), validateUniverse(starwars), validateUniverse(startrek)];

export function findUniverse(id: string): UniverseDef | undefined {
  return UNIVERSES.find((u) => u.id === id);
}
