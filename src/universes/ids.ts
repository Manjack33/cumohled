import type { TmdbRef, UniverseDef, UniverseItem, UniverseSection } from './types';

/** `movie:ID`, `tv:ID` or `tv:ID:sN`. */
export function itemId(tmdb: TmdbRef, season?: number): string {
  const base = `${tmdb.type}:${tmdb.id}`;
  return season === undefined ? base : `${base}:s${season}`;
}

/** What a universe's id may be: the ids the core takes (universes.rs `check_id`). */
export const UNIVERSE_ID = /^[A-Za-z0-9_-]{1,64}$/;

// i18n-ignore-start: faults in a definition, for whoever writes one
function fail(msg: string): never {
  throw new Error(`Invalid universe: ${msg}`);
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function str(v: unknown, what: string): string {
  if (typeof v !== 'string' || v === '') fail(`${what} must be a non-empty string`);
  return v;
}

function idList(v: unknown, what: string): void {
  if (v === undefined) return;
  if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) fail(`${what} must be a list of ids`);
}

function checkItem(raw: unknown, seen: Set<string>): void {
  if (!isObj(raw)) fail('item must be an object');
  const id = str(raw.id, 'item id');
  if (seen.has(id)) fail(`duplicate item id ${id}`);
  seen.add(id);
  if (raw.kind !== 'movie' && raw.kind !== 'show' && raw.kind !== 'season') fail(`item ${id} has invalid kind`);
  const t = raw.tmdb;
  if (!isObj(t) || (t.type !== 'movie' && t.type !== 'tv') || typeof t.id !== 'number' || !Number.isInteger(t.id)) {
    fail(`item ${id} has invalid tmdb reference`);
  }
  if (raw.kind === 'season') {
    if (typeof raw.season !== 'number' || !Number.isInteger(raw.season)) fail(`item ${id} is a season without season number`);
    if (raw.seasonTo !== undefined) {
      if (typeof raw.seasonTo !== 'number' || !Number.isInteger(raw.seasonTo)) fail(`item ${id} seasonTo must be an integer`);
      if (t.type !== 'tv') fail(`item ${id} has seasonTo but is not a series`);
      if (raw.seasonTo < raw.season) fail(`item ${id} seasonTo must not be lower than season`);
    }
  } else if (raw.season !== undefined || raw.seasonTo !== undefined) {
    fail(`item ${id} has season but is not a season`);
  }
  str(raw.title, `item ${id} title`);
  if (raw.year !== null && typeof raw.year !== 'number') fail(`item ${id} year must be a number or null`);
  if (raw.hints !== undefined) {
    if (!isObj(raw.hints)) fail(`item ${id} hints must be an object`);
    idList(raw.hints.required, `item ${id} hints.required`);
    idList(raw.hints.optional, `item ${id} hints.optional`);
    idList(raw.hints.references, `item ${id} hints.references`);
  }
}

function checkSections(raw: unknown, seen: Set<string>): void {
  if (!Array.isArray(raw)) fail('sections must be a list');
  for (const s of raw) {
    if (!isObj(s)) fail('section must be an object');
    str(s.id, 'section id');
    // A lone section may have no heading; with several, each needs one.
    if (raw.length > 1 || (s.name !== undefined && s.name !== '')) str(s.name, 'section name');
    if (!Array.isArray(s.items)) fail(`section ${String(s.id)} items must be a list`);
    for (const it of s.items) checkItem(it, seen);
  }
}

/** Validates an untrusted definition and returns it typed. Throws `Error` with a message on failure. */
export function validateUniverse(def: unknown): UniverseDef {
  if (!isObj(def)) fail('definition must be an object');
  str(def.id, 'id');
  str(def.name, 'name');
  if (typeof def.version !== 'number') fail('version must be a number');
  if (def.logoBackground !== undefined) {
    const bg = str(def.logoBackground, 'logoBackground');
    if (!/^#[0-9a-fA-F]{3,8}$/.test(bg)) fail('logoBackground must be a hex colour');
  }
  if (def.order !== undefined && (typeof def.order !== 'number' || !Number.isFinite(def.order))) fail('order must be a number');
  if (def.logoId !== undefined && (typeof def.logoId !== 'string' || !UNIVERSE_ID.test(def.logoId))) {
    fail('logoId must be a universe id');
  }
  // A bare file name: it must not lead out of the universes folder.
  if (def.poster !== undefined && def.poster !== null) {
    if (typeof def.poster !== 'string' || !/^[A-Za-z0-9_-]+\.(svg|png|webp|jpe?g)$/.test(def.poster)) {
      fail('poster must be null or the name of a picture file');
    }
  }
  const hasGroups = def.groups !== undefined;
  const hasSections = def.sections !== undefined;
  if (hasGroups && hasSections) fail('use either groups or sections, not both');
  if (!hasGroups && !hasSections) fail('groups or sections required');
  if (hasGroups) {
    if (!Array.isArray(def.groups)) fail('groups must be a list');
    const groupIds = new Set<string>();
    for (const g of def.groups) {
      if (!isObj(g)) fail('group must be an object');
      const gid = str(g.id, 'group id');
      if (groupIds.has(gid)) fail(`duplicate group id ${gid}`);
      groupIds.add(gid);
      str(g.name, `group ${gid} name`);
      str(g.shortName, `group ${gid} shortName`);
      str(g.color, `group ${gid} color`);
      // The same work may appear in several groups (same id), but not twice within one.
      checkSections(g.sections, new Set<string>());
    }
  } else {
    checkSections(def.sections, new Set<string>());
  }
  return def as unknown as UniverseDef;
}

/** All items in order of groups, sections and items. */
export function allItems(def: UniverseDef): UniverseItem[] {
  const sections: UniverseSection[] = def.groups ? def.groups.flatMap((g) => g.sections) : (def.sections ?? []);
  return sections.flatMap((s) => s.items);
}

/** Whether a season item covers the given season (a plain season item covers just its own). */
export function coversSeason(item: UniverseItem, season: number): boolean {
  if (item.kind !== 'season' || item.season === undefined) return false;
  return season >= item.season && season <= (item.seasonTo ?? item.season);
}
// i18n-ignore-end
