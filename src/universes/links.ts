import { groupsOf, resolveHint } from './groups';
import type { TmdbRef, UniverseDef, UniverseGroup, UniverseItem } from './types';

/** Where a work sits in the universes: one entry per group that lists it. */
export interface UniverseLink {
  universeId: string;
  universeName: string;
  groupId: string;
  /** The group's short name (MCU, Netflix): short enough for a button. */
  groupName: string;
  color: string;
}

export type Relation = 'required' | 'optional' | 'references';

/** A recommended work, framed in the colour of its group (with the group's name beside it). */
export interface HintFrame {
  item: UniverseItem;
  relation: Relation;
  color: string;
  groupName: string;
}

/** The kinds of link, strongest first. */
export const RELATIONS: readonly Relation[] = ['required', 'optional', 'references'];

/** The text key naming each kind. */
export const RELATION_KEY = {
  required: 'universes.hints.required',
  optional: 'universes.hints.optional',
  references: 'universes.hints.references',
} as const satisfies Record<Relation, string>;

/** The TMDB reference of a library title; only TMDB-matched movies and series have one. */
export function tmdbRefOf(title: { provider: string; provider_id: string; kind: string }): TmdbRef | null {
  if (title.provider !== 'tmdb') return null;
  const id = Number(title.provider_id);
  if (!Number.isInteger(id) || id <= 0) return null;
  if (title.kind === 'movie') return { type: 'movie', id };
  if (title.kind === 'series') return { type: 'tv', id };
  return null;
}

/** Every (group, item) of the defs that is this TMDB entry; a series also matches its season items. */
function entriesFor(tmdb: TmdbRef, defs: UniverseDef[]): { def: UniverseDef; group: UniverseGroup; item: UniverseItem }[] {
  const found: { def: UniverseDef; group: UniverseGroup; item: UniverseItem }[] = [];
  for (const def of defs) {
    for (const group of groupsOf(def)) {
      for (const section of group.sections) {
        for (const item of section.items) {
          if (item.tmdb.type === tmdb.type && item.tmdb.id === tmdb.id) found.push({ def, group, item });
        }
      }
    }
  }
  return found;
}

/** Buttons for a work's page: one per universe group that lists it (none outside the presets). */
export function universeLinksFor(titleTmdb: TmdbRef, defs: UniverseDef[]): UniverseLink[] {
  const links: UniverseLink[] = [];
  for (const { def, group } of entriesFor(titleTmdb, defs)) {
    if (links.some((l) => l.universeId === def.id && l.groupId === group.id)) continue;
    links.push({
      universeId: def.id,
      universeName: def.name,
      groupId: group.id,
      groupName: group.shortName,
      color: group.color,
    });
  }
  return links;
}

/**
 * What to watch before an item: its hint targets in the order required, optional,
 * references. Unknown targets are left out; a series the preset splits into seasons
 * resolves to its first season. A target is framed in a group that also lists the
 * item when there is one, else in the first group that lists the target.
 */
export function hintFrames(item: UniverseItem, defs: UniverseDef[]): HintFrame[] {
  const frames: HintFrame[] = [];
  const own = new Set<string>();
  for (const def of defs) {
    for (const group of groupsOf(def)) {
      if (group.sections.some((s) => s.items.some((i) => i.id === item.id))) own.add(`${def.id}/${group.id}`);
    }
  }
  for (const relation of RELATIONS) {
    for (const id of item.hints?.[relation] ?? []) {
      const target = resolveHint(id, defs);
      if (!target || target.id === item.id) continue;
      if (frames.some((f) => f.item.id === target.id)) continue;
      const homes = entriesFor(target.tmdb, defs).filter((e) => e.item.id === target.id);
      const home = homes.find((e) => own.has(`${e.def.id}/${e.group.id}`)) ?? homes[0];
      if (!home) continue;
      frames.push({ item: target, relation, color: home.group.color, groupName: home.group.shortName });
    }
  }
  return frames;
}

/**
 * Whether an item speaks for the season asked about: a film or a whole series
 * always, a season item within its range. With no season asked, every item;
 * with a season not known yet (null), no season item.
 */
function speaksFor(item: UniverseItem, season: number | null | undefined): boolean {
  if (season === undefined || item.kind !== 'season' || item.season === undefined) return true;
  return season !== null && season >= item.season && season <= (item.seasonTo ?? item.season);
}

/**
 * The hints of a library title: those of every item of the presets that is this
 * work, merged, the strongest relation first. For a series split into season
 * items, `season` keeps to the items it is in, universe by universe; without it
 * all of them count. A work already recommended as its own prerequisite is dropped.
 */
export function hintsForTmdb(tmdb: TmdbRef, defs: UniverseDef[], season?: number | null): HintFrame[] {
  const entries = entriesFor(tmdb, defs).filter((e) => speaksFor(e.item, season));
  const seen = new Set<string>();
  const own = new Set(entries.map((e) => e.item.id));
  const all: HintFrame[] = [];
  for (const e of entries) {
    // Two universes can give a season item of one id different ranges and links.
    const key = season !== undefined && e.item.kind === 'season' ? `${e.def.id}/${e.item.id}` : e.item.id;
    if (seen.has(key)) continue;
    seen.add(key);
    all.push(...hintFrames(e.item, defs));
  }
  const merged: HintFrame[] = [];
  for (const relation of RELATIONS) {
    for (const f of all) {
      if (f.relation !== relation || own.has(f.item.id)) continue;
      if (!merged.some((m) => m.item.id === f.item.id)) merged.push(f);
    }
  }
  return merged;
}

/**
 * The year a recommended work is dated by: its own, else the library's. A later
 * season has only its own: the library's is the year its series began.
 */
export function hintYear(item: UniverseItem, libraryYear: number | null | undefined): number | null {
  const ofTheWork = item.kind !== 'season' || item.season === 1;
  return item.year ?? (ofTheWork ? (libraryYear ?? null) : null);
}

/** What to watch before, as listed: by kind, within a kind the oldest first, undated works last. */
export function sortHints(frames: HintFrame[], yearOf: (item: UniverseItem) => number | null): HintFrame[] {
  const keyed = frames.map((frame) => ({ frame, kind: RELATIONS.indexOf(frame.relation), year: yearOf(frame.item) }));
  const undated = Number.MAX_SAFE_INTEGER;
  // The sort is stable: works of one year stay as they came.
  keyed.sort((a, b) => a.kind - b.kind || (a.year ?? undated) - (b.year ?? undated));
  return keyed.map((k) => k.frame);
}

/** The group a season of a series belongs to in the universes, for colouring the season tabs. */
export interface SeasonGroup {
  color: string;
  groupName: string;
}

/**
 * Season number -> the group listing that season of the series. A season listed in
 * several groups takes the one in `prefer` (the universe and group the page was
 * opened from) when there is one, else the first. Seasons no group lists are absent.
 */
export function seasonGroupsFor(
  tvId: number,
  defs: UniverseDef[],
  prefer?: { universeId?: string; groupId?: string }
): Map<number, SeasonGroup> {
  const result = new Map<number, SeasonGroup>();
  const preferred = new Set<number>();
  for (const { def, group, item } of entriesFor({ type: 'tv', id: tvId }, defs)) {
    if (item.kind !== 'season' || item.season === undefined) continue;
    const isPreferred = def.id === prefer?.universeId && group.id === prefer?.groupId;
    // A range item colours every season it covers.
    for (let season = item.season; season <= (item.seasonTo ?? item.season); season++) {
      if (result.has(season) && !(isPreferred && !preferred.has(season))) continue;
      result.set(season, { color: group.color, groupName: group.shortName });
      if (isPreferred) preferred.add(season);
    }
  }
  return result;
}
