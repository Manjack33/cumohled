/**
 * The universes the app ships with: every file in the project's `universes/`
 * folder, built into the app as the files in `languages/` are. None is named in
 * code. Validated once when the module loads.
 */
import { UNIVERSE_ID, validateUniverse } from './ids';
import type { UniverseDef } from './types';

/**
 * The definitions in these files (path -> text), by their `order`, those
 * without one after, by name. A file that cannot be used is left out.
 */
export function shippedFrom(files: Record<string, string>): UniverseDef[] {
  const found: UniverseDef[] = [];
  for (const [path, text] of Object.entries(files).sort(([a], [b]) => a.localeCompare(b))) {
    try {
      const def = validateUniverse(JSON.parse(text));
      if (!UNIVERSE_ID.test(def.id)) throw new Error(`not a universe id: ${def.id}`); // i18n-ignore: for the log
      if (found.some((d) => d.id === def.id)) throw new Error(`a second universe ${def.id}`); // i18n-ignore: for the log
      found.push(def);
    } catch (e) {
      console.warn(`universes: ${path}: left out`, e);
    }
  }
  const place = (def: UniverseDef) => def.order ?? Number.MAX_SAFE_INTEGER;
  return found.sort((a, b) => place(a) - place(b) || a.name.localeCompare(b.name));
}

export const UNIVERSES: UniverseDef[] = shippedFrom(
  import.meta.glob('../../universes/*.json', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>
);

export function findUniverse(id: string): UniverseDef | undefined {
  return UNIVERSES.find((u) => u.id === id);
}
