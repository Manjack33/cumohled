import { coversSeason } from './ids';
import type { UniverseDef, UniverseGroup, UniverseItem } from './types';

/** Colour for a group that cannot be found; neutral, so it never passes for a real one. */
const NEUTRAL = '#9c9c9c';

/** The groups of a universe; a flat one (only `sections`) counts as a single group of its own. */
export function groupsOf(def: UniverseDef): UniverseGroup[] {
  if (def.groups) return def.groups;
  return [{ id: def.id, name: def.name, shortName: def.name, color: NEUTRAL, sections: def.sections ?? [] }];
}

/** The colour of a group, as the preset carries it. */
export function groupColor(def: UniverseDef, groupId: string): string {
  return groupsOf(def).find((g) => g.id === groupId)?.color ?? NEUTRAL;
}

/** Everywhere an item is listed: one entry per group that holds it (a work can be in several). */
export function locate(
  defs: UniverseDef[],
  itemId: string
): { universe: UniverseDef; group: UniverseGroup; item: UniverseItem }[] {
  const found: { universe: UniverseDef; group: UniverseGroup; item: UniverseItem }[] = [];
  for (const universe of defs) {
    for (const group of groupsOf(universe)) {
      const item = group.sections.flatMap((s) => s.items).find((i) => i.id === itemId);
      if (item) found.push({ universe, group, item });
    }
  }
  return found;
}

/**
 * The item a hint points at. A series the preset splits into seasons has no item
 * of its own (`tv:ID`): the hint then means its first season. Unknown ids give null.
 */
export function resolveHint(id: string, defs: UniverseDef[]): UniverseItem | null {
  const all = defs.flatMap((d) => groupsOf(d).flatMap((g) => g.sections.flatMap((s) => s.items)));
  const exact = all.find((i) => i.id === id);
  if (exact) return exact;
  // A season inside a range item (`tv:ID:s4` for an item covering S3-S5) means that item.
  const inSeason = /^tv:(\d+):s(\d+)$/.exec(id);
  if (inSeason) {
    return (
      all.find((i) => i.tmdb.type === 'tv' && i.tmdb.id === Number(inSeason[1]) && coversSeason(i, Number(inSeason[2]))) ??
      null
    );
  }
  const match = /^tv:(\d+)$/.exec(id);
  if (!match) return null;
  const seasons = all.filter((i) => i.kind === 'season' && i.tmdb.type === 'tv' && i.tmdb.id === Number(match[1]));
  if (seasons.length === 0) return null;
  return seasons.reduce((a, b) => ((b.season ?? Infinity) < (a.season ?? Infinity) ? b : a));
}
