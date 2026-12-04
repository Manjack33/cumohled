/**
 * The edits of the universe editor, as pure functions over a definition: each
 * returns a new definition that passes `validateUniverse` and leaves its input
 * alone. A step that cannot be taken, or changes nothing, returns the input
 * itself, so `===` tells whether anything happened.
 *
 * A work listed in several groups is one work: removing, regrouping, linking,
 * splitting and merging act on all its occurrences. Moving acts on one group.
 *
 * An edit of a flat universe (only `sections`) returns it grouped (`toEditable`).
 */
import type { Arrow } from '../ui/focusModel';
import { groupsOf, resolveHint } from './groups';
import { allItems, itemId as makeItemId } from './ids';
import { RELATIONS, type Relation } from './links';
import type { UniverseDef, UniverseGroup, UniverseItem, UniverseSection } from './types';

/** The group for works that are in no other. Made when needed, gone when empty unless it is the only group. */
export const UNASSIGNED = 'unassigned';

/** The names an edit may have to give to something it makes. */
export type Labels = { unassigned: string; unassignedShort: string; phase: (n: number) => string };

/** A place in a group: `index` is where the work ends up in that section. */
export type Spot = { sectionId: string; index: number };

const UNASSIGNED_COLOR = '#9c9c9c';
const FIRST_GROUP_COLOR = '#3b82f6';

type Hints = NonNullable<UniverseItem['hints']>;
/** Strongest first: where a work carries two links to the same target, the earlier one wins. */
const HINT_KINDS = RELATIONS;

// ---------------------------------------------------------------- helpers

const itemsOf = (group: UniverseGroup): UniverseItem[] => group.sections.flatMap((s) => s.items);

const holds = (group: UniverseGroup, id: string) => group.sections.some((s) => s.items.some((i) => i.id === id));

const findItem = (def: UniverseDef, id: string) => allItems(def).find((i) => i.id === id);

const sectionIds = (groups: UniverseGroup[]) => groups.flatMap((g) => g.sections.map((s) => s.id));

const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));

const mapGroup = (groups: UniverseGroup[], id: string, fn: (g: UniverseGroup) => UniverseGroup) =>
  groups.map((g) => (g.id === id ? fn(g) : g));

/** Every item of every section replaced by what `fn` gives for it: none, one or several. */
function mapItems(groups: UniverseGroup[], fn: (item: UniverseItem, group: UniverseGroup) => UniverseItem[]): UniverseGroup[] {
  return groups.map((g) => ({ ...g, sections: g.sections.map((s) => ({ ...s, items: s.items.flatMap((i) => fn(i, g)) })) }));
}

/** Appends to the last section of the group, making one if it has none. */
function append(groups: UniverseGroup[], groupId: string, items: UniverseItem[]): UniverseGroup[] {
  return mapGroup(groups, groupId, (g) => {
    if (g.sections.length === 0) return { ...g, sections: [{ id: newId(g.id, sectionIds(groups)), items }] };
    const last = g.sections.length - 1;
    return { ...g, sections: g.sections.map((s, n) => (n === last ? { ...s, items: [...s.items, ...items] } : s)) };
  });
}

function toUnassigned(groups: UniverseGroup[], items: UniverseItem[], labels: Labels): UniverseGroup[] {
  if (items.length === 0) return groups;
  if (groups.some((g) => g.id === UNASSIGNED)) return append(groups, UNASSIGNED, items);
  const group: UniverseGroup = {
    id: UNASSIGNED,
    name: labels.unassigned,
    shortName: labels.unassignedShort,
    color: UNASSIGNED_COLOR,
    sections: [],
  };
  return append([...groups, group], UNASSIGNED, items);
}

function withHints(item: UniverseItem, hints: Hints | undefined): UniverseItem {
  const rest = { ...item };
  delete rest.hints;
  const kept = Object.fromEntries(Object.entries(hints ?? {}).filter(([, list]) => list && list.length > 0));
  return Object.keys(kept).length > 0 ? { ...rest, hints: kept } : rest;
}

/**
 * The links of several hint sets in one: `rename` gives each target its new id
 * (null drops it), and a target is kept once, under its strongest kind.
 */
function uniteHints(sets: (Hints | undefined)[], rename: (target: string) => string | null): Hints {
  const seen = new Set<string>();
  const out: Hints = {};
  for (const kind of HINT_KINDS) {
    for (const target of sets.flatMap((h) => h?.[kind] ?? [])) {
      const next = rename(target);
      if (next === null || seen.has(next)) continue;
      seen.add(next);
      (out[kind] ??= []).push(next);
    }
  }
  return out;
}

/** Drops the links that led somewhere in `before` and lead nowhere in `after`. Links out of this universe stay. */
function dropDeadHints(before: UniverseDef, after: UniverseDef): UniverseDef {
  const verdicts = new Map<string, boolean>();
  const dead = (target: string) => {
    let verdict = verdicts.get(target);
    if (verdict === undefined) {
      verdict = resolveHint(target, [before]) !== null && resolveHint(target, [after]) === null;
      verdicts.set(target, verdict);
    }
    return verdict;
  };
  const groups = mapItems(after.groups ?? [], (item) => {
    if (!HINT_KINDS.some((kind) => item.hints?.[kind]?.some(dead))) return [item];
    const hints: Hints = {};
    for (const kind of HINT_KINDS) hints[kind] = item.hints?.[kind]?.filter((t) => !dead(t));
    return [withHints(item, hints)];
  });
  return { ...after, groups };
}

/** What every edit that changes something ends with. */
function finish(def: UniverseDef, groups: UniverseGroup[]): UniverseDef {
  const spare = (g: UniverseGroup) => g.id === UNASSIGNED && itemsOf(g).length === 0;
  // An empty "unassigned" stays only where dropping it would leave no group at all.
  const kept = groups.some((g) => !spare(g)) ? groups.filter((g) => !spare(g)) : groups;
  const next: UniverseDef = { ...def, groups: kept };
  delete next.sections;
  return dropDeadHints(def, next);
}

// ---------------------------------------------------------------- the universe

/** A flat universe as one group carrying its id; a grouped one as it is. */
export function toEditable(def: UniverseDef): UniverseDef {
  if (def.groups) return def;
  const [group] = groupsOf(def);
  const sections = group.sections.length > 0 ? group.sections : [{ id: `${def.id}-1`, items: [] }];
  const next: UniverseDef = { ...def, groups: [{ ...group, sections }] };
  delete next.sections;
  return next;
}

/** An empty universe: one group with one unnamed phase. */
export function newUniverse(id: string, names: { universe: string; group: string; short: string }): UniverseDef {
  const groupId = newId('group', []);
  return {
    id,
    name: names.universe,
    version: 1,
    groups: [
      {
        id: groupId,
        name: names.group,
        shortName: names.short,
        color: FIRST_GROUP_COLOR,
        sections: [{ id: newId(groupId, []), items: [] }],
      },
    ],
  };
}

/** `prefix-N` with the lowest N not taken. */
export function newId(prefix: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  let n = 1;
  while (used.has(`${prefix}-${n}`)) n++;
  return `${prefix}-${n}`;
}

// ---------------------------------------------------------------- works

export function moveItem(def: UniverseDef, groupId: string, itemId: string, to: Spot): UniverseDef {
  const groups = groupsOf(def);
  const group = groups.find((g) => g.id === groupId);
  const from = group?.sections.find((s) => s.items.some((i) => i.id === itemId));
  const target = group?.sections.find((s) => s.id === to.sectionId);
  if (!group || !from || !target) return def;
  const at = from.items.findIndex((i) => i.id === itemId);
  const item = from.items[at];
  const rest = target.items.filter((i) => i.id !== itemId);
  const index = clamp(to.index, 0, rest.length);
  if (from === target && index === at) return def;
  const place = (s: UniverseSection): UniverseSection => {
    if (s === target) return { ...s, items: [...rest.slice(0, index), item, ...rest.slice(index)] };
    if (s === from) return { ...s, items: s.items.filter((i) => i.id !== itemId) };
    return s;
  };
  return finish(def, mapGroup(groups, groupId, (g) => ({ ...g, sections: g.sections.map(place) })));
}

/**
 * Where an arrow takes a held work in a grid of `columns`. Left and Right: one
 * place in the order of the whole group, over the border of a phase (an empty
 * one too). Up and Down: a row within the phase; from its first or last row to
 * the same column of the phase before or after, or that phase's end.
 */
function arrowSpot(sections: UniverseSection[], itemId: string, arrow: Arrow, columns: number): Spot | null {
  const s = sections.findIndex((section) => section.items.some((i) => i.id === itemId));
  if (s < 0) return null;
  const { id, items } = sections[s];
  const at = items.findIndex((i) => i.id === itemId);
  const before = sections[s - 1];
  const after = sections[s + 1];
  const width = Math.max(1, Math.floor(columns) || 1);
  const column = at % width;
  const row = (index: number) => Math.floor(index / width);
  switch (arrow) {
    case 'left':
      if (at > 0) return { sectionId: id, index: at - 1 };
      return before ? { sectionId: before.id, index: before.items.length } : null;
    case 'right':
      if (at < items.length - 1) return { sectionId: id, index: at + 1 };
      return after ? { sectionId: after.id, index: 0 } : null;
    case 'up': {
      if (at >= width) return { sectionId: id, index: at - width };
      if (!before) return null;
      const lastRow = Math.max(0, row(before.items.length - 1)) * width;
      return { sectionId: before.id, index: Math.min(lastRow + column, before.items.length) };
    }
    case 'down': {
      if (row(at) < row(items.length - 1)) return { sectionId: id, index: Math.min(at + width, items.length - 1) };
      return after ? { sectionId: after.id, index: Math.min(column, after.items.length) } : null;
    }
  }
}

export function moveByArrow(def: UniverseDef, groupId: string, itemId: string, arrow: Arrow, columns: number): UniverseDef {
  const group = groupsOf(def).find((g) => g.id === groupId);
  const spot = group ? arrowSpot(group.sections, itemId, arrow, columns) : null;
  return spot ? moveItem(def, groupId, itemId, spot) : def;
}

/**
 * Adds works to the end of a section. A work the group holds is skipped; one
 * another group holds is copied from there, links and all. "Unassigned" and a
 * real group never both hold a work.
 */
export function addItems(def: UniverseDef, groupId: string, sectionId: string, items: UniverseItem[]): UniverseDef {
  const groups = groupsOf(def);
  const group = groups.find((g) => g.id === groupId);
  if (!group || !group.sections.some((s) => s.id === sectionId)) return def;
  const added = new Map<string, UniverseItem>();
  for (const item of items) {
    if (holds(group, item.id) || added.has(item.id)) continue;
    const existing = findItem(def, item.id);
    if (existing && groupId === UNASSIGNED) continue;
    added.set(item.id, existing ?? item);
  }
  if (added.size === 0) return def;
  const next = groups.map((g) => {
    if (g.id === groupId) {
      return { ...g, sections: g.sections.map((s) => (s.id === sectionId ? { ...s, items: [...s.items, ...added.values()] } : s)) };
    }
    if (g.id !== UNASSIGNED) return g;
    return { ...g, sections: g.sections.map((s) => ({ ...s, items: s.items.filter((i) => !added.has(i.id)) })) };
  });
  return finish(def, next);
}

/** Takes a work out of the universe: out of every group. */
export function removeItem(def: UniverseDef, itemId: string): UniverseDef {
  if (!findItem(def, itemId)) return def;
  return finish(def, mapItems(groupsOf(def), (i) => (i.id === itemId ? [] : [i])));
}

export function groupsHolding(def: UniverseDef, itemId: string): string[] {
  return groupsOf(def)
    .filter((g) => holds(g, itemId))
    .map((g) => g.id);
}

/**
 * Makes the work a member of exactly these groups; with none, of "unassigned"
 * (which is ignored beside any other). A group newly ticked gets it at the end
 * of its last phase.
 */
export function setItemGroups(def: UniverseDef, itemId: string, groupIds: string[], labels: Labels): UniverseDef {
  const groups = groupsOf(def);
  const item = findItem(def, itemId);
  if (!item) return def;
  const real = groups.filter((g) => g.id !== UNASSIGNED && groupIds.includes(g.id)).map((g) => g.id);
  if (real.length === 0 && groupIds.length > 0 && !groupIds.includes(UNASSIGNED)) return def;
  const wanted = new Set(real.length > 0 ? real : [UNASSIGNED]);
  const holding = groupsHolding(def, itemId);
  if (holding.length === wanted.size && holding.every((id) => wanted.has(id))) return def;
  let next = mapItems(groups, (i, g) => (i.id === itemId && !wanted.has(g.id) ? [] : [i]));
  for (const id of real) if (!holding.includes(id)) next = append(next, id, [item]);
  if (real.length === 0 && !holding.includes(UNASSIGNED)) next = toUnassigned(next, [item], labels);
  return finish(def, next);
}

// ---------------------------------------------------------------- groups

/** A new group with one empty phase, last but before a trailing "unassigned". */
export function addGroup(def: UniverseDef, name: string, short: string, color: string): UniverseDef {
  if (!name.trim() || !short.trim() || !color.trim()) return def;
  const groups = groupsOf(def);
  const id = newId('group', groups.map((g) => g.id));
  const group: UniverseGroup = { id, name, shortName: short, color, sections: [{ id: newId(id, sectionIds(groups)), items: [] }] };
  const at = groups[groups.length - 1]?.id === UNASSIGNED ? groups.length - 1 : groups.length;
  return finish(def, [...groups.slice(0, at), group, ...groups.slice(at)]);
}

/** Changes a group's name, short name or colour; a patch with an empty one changes nothing. */
export function updateGroup(
  def: UniverseDef,
  groupId: string,
  patch: Partial<Pick<UniverseGroup, 'name' | 'shortName' | 'color'>>
): UniverseDef {
  const groups = groupsOf(def);
  const group = groups.find((g) => g.id === groupId);
  if (!group) return def;
  const next = {
    ...group,
    name: patch.name ?? group.name,
    shortName: patch.shortName ?? group.shortName,
    color: patch.color ?? group.color,
  };
  if (!next.name.trim() || !next.shortName.trim() || !next.color.trim()) return def;
  if (next.name === group.name && next.shortName === group.shortName && next.color === group.color) return def;
  return finish(def, mapGroup(groups, groupId, () => next));
}

/** `list` with the entry at `from` moved to `to` (clipped); null when that changes nothing. */
function reorder<T>(list: T[], from: number, to: number): T[] | null {
  const index = clamp(to, 0, list.length - 1);
  if (from < 0 || index === from) return null;
  const rest = list.filter((_, n) => n !== from);
  return [...rest.slice(0, index), list[from], ...rest.slice(index)];
}

export function moveGroup(def: UniverseDef, groupId: string, toIndex: number): UniverseDef {
  const groups = groupsOf(def);
  const next = reorder(groups, groups.findIndex((g) => g.id === groupId), toIndex);
  return next ? finish(def, next) : def;
}

/**
 * Deletes a group; its works that no other group holds go to "unassigned". The
 * only group cannot be deleted while empty, nor "unassigned" while it holds
 * works of its own.
 */
export function deleteGroup(def: UniverseDef, groupId: string, labels: Labels): UniverseDef {
  const groups = groupsOf(def);
  const group = groups.find((g) => g.id === groupId);
  if (!group) return def;
  const rest = groups.filter((g) => g !== group);
  if (rest.length === 0 && itemsOf(group).length === 0) return def;
  const orphans = itemsOf(group).filter((i) => !rest.some((g) => holds(g, i.id)));
  if (groupId === UNASSIGNED && orphans.length > 0) return def;
  return finish(def, toUnassigned(rest, orphans, labels));
}

// ---------------------------------------------------------------- phases

/** A new empty phase at the end of a group. A lone unnamed phase gets a name too: with two, each needs one. */
export function addSection(def: UniverseDef, groupId: string, labels: Labels): UniverseDef {
  const groups = groupsOf(def);
  const group = groups.find((g) => g.id === groupId);
  if (!group) return def;
  const named = group.sections.map((s, n) => (s.name ? s : { ...s, name: labels.phase(n + 1) }));
  const section: UniverseSection = { id: newId(groupId, sectionIds(groups)), name: labels.phase(named.length + 1), items: [] };
  return finish(def, mapGroup(groups, groupId, (g) => ({ ...g, sections: [...named, section] })));
}

/** Renames a phase. An empty name is taken only for the only phase of its group. */
export function renameSection(def: UniverseDef, groupId: string, sectionId: string, name: string): UniverseDef {
  const groups = groupsOf(def);
  const group = groups.find((g) => g.id === groupId);
  const section = group?.sections.find((s) => s.id === sectionId);
  if (!group || !section) return def;
  const empty = !name.trim();
  if (empty && group.sections.length > 1) return def;
  if ((empty ? '' : name) === (section.name ?? '')) return def;
  const renamed: UniverseSection = { ...section, name };
  if (empty) delete renamed.name;
  return finish(def, mapGroup(groups, groupId, (g) => ({ ...g, sections: g.sections.map((s) => (s === section ? renamed : s)) })));
}

export function moveSection(def: UniverseDef, groupId: string, sectionId: string, by: -1 | 1): UniverseDef {
  const groups = groupsOf(def);
  const sections = groups.find((g) => g.id === groupId)?.sections ?? [];
  const at = sections.findIndex((s) => s.id === sectionId);
  const next = reorder(sections, at, at + by);
  if (!next) return def;
  return finish(def, mapGroup(groups, groupId, (g) => ({ ...g, sections: next })));
}

/**
 * Deletes a phase; its works that no other group holds go to "unassigned" (from
 * a phase of "unassigned" itself, to its last remaining one). The only phase of
 * a group cannot be deleted.
 */
export function deleteSection(def: UniverseDef, groupId: string, sectionId: string, labels: Labels): UniverseDef {
  const groups = groupsOf(def);
  const group = groups.find((g) => g.id === groupId);
  const section = group?.sections.find((s) => s.id === sectionId);
  if (!group || !section || group.sections.length <= 1) return def;
  const rest = mapGroup(groups, groupId, (g) => ({ ...g, sections: g.sections.filter((s) => s !== section) }));
  const orphans = section.items.filter((i) => !rest.some((g) => holds(g, i.id)));
  return finish(def, toUnassigned(rest, orphans, labels));
}

// ---------------------------------------------------------------- links

/** Where a hint entry leads inside this universe; undefined for one out of it. */
const leadsTo = (def: UniverseDef, entry: string) => resolveHint(entry, [def])?.id;

/**
 * What a work says to watch before it, target item id -> relation, over all its
 * occurrences; where they differ, the stronger one. Links out of this universe
 * are left out.
 */
export function linksOf(def: UniverseDef, itemId: string): Map<string, Relation> {
  const occurrences = allItems(def).filter((i) => i.id === itemId);
  const links = new Map<string, Relation>();
  for (const kind of HINT_KINDS) {
    for (const entry of occurrences.flatMap((i) => i.hints?.[kind] ?? [])) {
      const target = leadsTo(def, entry);
      if (target !== undefined && target !== itemId && !links.has(target)) links.set(target, kind);
    }
  }
  return links;
}

export function strongestLink(links: ReadonlyMap<string, Relation>): Relation | null {
  const kinds = new Set(links.values());
  return HINT_KINDS.find((kind) => kinds.has(kind)) ?? null;
}

/**
 * Sets what kind of link leads from a work to another of this universe; null
 * removes it. Every way of writing that link (`tv:ID`, a season inside a
 * range) gives way to the target's id, on all occurrences of the work.
 */
export function setLink(def: UniverseDef, itemId: string, targetId: string, relation: Relation | null): UniverseDef {
  if (itemId === targetId || !findItem(def, itemId) || !findItem(def, targetId)) return def;
  if ((linksOf(def, itemId).get(targetId) ?? null) === relation) return def;
  const groups = mapItems(groupsOf(def), (item) => {
    if (item.id !== itemId) return [item];
    const hints: Hints = {};
    for (const kind of HINT_KINDS) hints[kind] = item.hints?.[kind]?.filter((e) => leadsTo(def, e) !== targetId);
    if (relation) hints[relation] = [...(hints[relation] ?? []), targetId];
    return [withHints(item, hints)];
  });
  return finish(def, groups);
}

// ---------------------------------------------------------------- series

/**
 * Splits a series tile into the runs of seasons before the chosen ones, the
 * chosen ones and those after. `seasons` are the seasons of the tile (all of
 * the series for a `show`, its range for a `season`); `chosen` must be
 * neighbours among them and not all of them. The first new tile inherits the
 * links and the year.
 */
export function splitSeries(def: UniverseDef, itemId: string, seasons: number[], chosen: number[]): UniverseDef {
  const item = findItem(def, itemId);
  if (!item || item.tmdb.type !== 'tv' || item.kind === 'movie') return def;
  const first = item.season ?? -Infinity;
  const last = item.kind === 'season' ? (item.seasonTo ?? first) : Infinity;
  const all = [...new Set(seasons)].filter((n) => n >= first && n <= last).sort((a, b) => a - b);
  const picked = [...new Set(chosen)].sort((a, b) => a - b);
  const start = all.indexOf(picked[0]);
  if (picked.length === 0 || picked.length >= all.length || start < 0) return def;
  if (picked.some((n, k) => all[start + k] !== n)) return def;

  const runs = [all.slice(0, start), picked, all.slice(start + picked.length)].filter((run) => run.length > 0);
  const ids = runs.map((run) => makeItemId(item.tmdb, run[0]));
  if (allItems(def).some((i) => i.id !== itemId && ids.includes(i.id))) return def;

  const pieces = (original: UniverseItem) =>
    runs.map((run, n): UniverseItem => {
      const piece: UniverseItem = {
        ...original,
        id: ids[n],
        kind: 'season',
        season: run[0],
        seasonTo: run[run.length - 1],
        year: n === 0 ? original.year : null,
      };
      if (run.length === 1) delete piece.seasonTo;
      return withHints(piece, n === 0 ? original.hints : undefined);
    });
  return finish(def, mapItems(groupsOf(def), (i) => (i.id === itemId ? pieces(i) : [i])));
}

/** The other tiles of the same series, each once; none for a film. */
export function siblingsOf(def: UniverseDef, itemId: string): UniverseItem[] {
  const item = findItem(def, itemId);
  if (!item || item.tmdb.type !== 'tv') return [];
  const found = new Map<string, UniverseItem>();
  for (const other of allItems(def)) {
    if (other.id !== itemId && other.tmdb.type === 'tv' && other.tmdb.id === item.tmdb.id) found.set(other.id, other);
  }
  return [...found.values()];
}

/**
 * Merges all tiles of a series into one, which takes in each group the place of
 * the first of them. `seasons` are all seasons of the series (null: unknown):
 * a range covering them all becomes the whole series. Links are united, and
 * those of other works to any of the tiles now lead to the merged one.
 */
export function mergeSeries(def: UniverseDef, itemId: string, seasons: number[] | null): UniverseDef {
  const item = findItem(def, itemId);
  const siblings = siblingsOf(def, itemId);
  if (!item || siblings.length === 0) return def;
  const merged = new Set([itemId, ...siblings.map((i) => i.id)]);
  const tiles = allItems(def).filter((i) => merged.has(i.id));

  const from = Math.min(...tiles.map((i) => i.season ?? Infinity));
  const to = Math.max(...tiles.map((i) => i.seasonTo ?? i.season ?? -Infinity));
  const known = (seasons ?? []).filter((n) => n > 0);
  const whole = tiles.some((i) => i.kind === 'show') || (known.length > 0 && known.every((n) => n >= from && n <= to));
  const id = whole ? makeItemId(item.tmdb) : makeItemId(item.tmdb, from);

  const leadsHere = (target: string) => merged.has(target) || merged.has(resolveHint(target, [def])?.id ?? '');
  const hints = uniteHints(
    tiles.map((i) => i.hints),
    (target) => (leadsHere(target) ? null : target)
  );
  const earliest = tiles.find((i) => i.kind === 'show' || i.season === from) ?? item;
  const years = tiles.flatMap((i) => (i.year === null ? [] : [i.year]));

  const join = (local: UniverseItem): UniverseItem => {
    const one: UniverseItem = {
      ...local,
      id,
      kind: whole ? 'show' : 'season',
      title: earliest.title,
      year: years.length > 0 ? Math.min(...years) : null,
    };
    delete one.season;
    delete one.seasonTo;
    if (!whole) {
      one.season = from;
      if (to > from) one.seasonTo = to;
    }
    return withHints(one, hints);
  };

  const groups = groupsOf(def);
  const inRealGroup = groups.some((g) => g.id !== UNASSIGNED && itemsOf(g).some((i) => merged.has(i.id)));
  const placed = new Set<string>();
  const next = mapItems(groups, (i, g) => {
    if (!merged.has(i.id)) {
      if (!HINT_KINDS.some((kind) => i.hints?.[kind]?.some(leadsHere))) return [i];
      return [withHints(i, uniteHints([i.hints], (target) => (leadsHere(target) ? id : target)))];
    }
    if (placed.has(g.id) || (g.id === UNASSIGNED && inRealGroup)) return [];
    placed.add(g.id);
    return [join(i)];
  });
  return finish(def, next);
}
