import marvel from './presets/marvel.json';
import { validateUniverse } from './ids';
import type { UniverseDef } from './types';

/** The universes the app ships with, validated once when the module loads. */
export const UNIVERSES: UniverseDef[] = [validateUniverse(marvel)];

export function findUniverse(id: string): UniverseDef | undefined {
  return UNIVERSES.find((u) => u.id === id);
}
