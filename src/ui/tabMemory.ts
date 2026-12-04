/**
 * Where the person last was inside the Movies, TV shows and Universes tabs.
 *
 * A top-bar press on one of them from elsewhere opens that place again; a
 * press while already in the tab opens its list. What is remembered is the
 * tab's part of the history (history.ts), the list first, so Back from a place
 * come back to walks the way it was walked there. Only a walk that started
 * from the tab counts: a page opened from Home or Search is nobody's. Kept for
 * the running app only.
 *
 * Pure, like history.ts: `Browse` holds the memory and the stack.
 */
import type { Title } from './api';
import { filmCollection } from './filmShelf';
import { current, type Entry } from './history';

export type Tab = 'movies' | 'tv' | 'universes';

export type TabMemory<V> = Map<Tab, Entry<V>[]>;

/** What the rules read of a view (Browse.tsx). */
interface Seen {
  name: string;
  kind?: string;
  id?: string | number | null;
  title?: Title;
  /** A title page's season to open on, as it was showing when remembered. */
  openSeason?: number;
}

const seen = (view: { name: string }) => view as Seen;

/** The tab whose list this view is, as the top bar opens it. */
function listOf(view: { name: string }): Tab | null {
  const { name, kind } = seen(view);
  if (name === 'universes') return 'universes';
  if (name !== 'grid') return null;
  return kind === 'movie' ? 'movies' : kind === 'series' ? 'tv' : null;
}

/** Top-bar places and the player: never part of a tab, however they were reached. */
const OUTSIDE = ['home', 'search', 'settings', 'player'];

/** The tab this walk started in from the top bar, if it did: Home lies under its list. */
function startedIn<V extends { name: string }>(stack: Entry<V>[]): Tab | null {
  return stack.length > 1 ? listOf(stack[1].view) : null;
}

/**
 * The top-bar entry the page on screen belongs to: the tab it was walked to
 * from, else what the page is by itself (its name, where that is no entry).
 */
export function activeTab<V extends { name: string }>(stack: Entry<V>[]): string {
  const view = current(stack);
  const started = startedIn(stack);
  if (started && !OUTSIDE.includes(view.name)) return started;
  const own = listOf(view);
  if (own) return own;
  if (view.name === 'universe') return 'universes';
  if (view.name === 'filmSeries') return 'movies';
  return view.name;
}

/** Whether a view can be come back to. A collection not yet saved cannot. */
function isPlace(view: { name: string; id?: unknown }): boolean {
  if (OUTSIDE.includes(view.name)) return false;
  return !(view.name === 'collection' && view.id === null);
}

/**
 * Take note of where a tab now is; called for every change of the stack. The
 * player, and anything else that is no place, ends the walk: what lies under
 * it is remembered.
 */
export function remember<V extends { name: string }>(memory: TabMemory<V>, stack: Entry<V>[]): void {
  const tab = startedIn(stack);
  if (!tab) return;
  let end = 2;
  while (end < stack.length && isPlace(stack[end].view)) end++;
  const walk = stack.slice(1, end);
  // The last page opens anew: what was in hand on it belonged to leaving it.
  walk[walk.length - 1] = { view: walk[walk.length - 1].view, returnFocus: null };
  memory.set(tab, walk);
}

/**
 * What a top-bar press on `target` brings back: the walk remembered there.
 * Null means the entry opens as ordinary: not one of the three tabs, the
 * person is in it already, or only its list was left.
 */
export function recall<V extends { name: string }>(
  memory: TabMemory<V>,
  stack: Entry<V>[],
  target: string
): Entry<V>[] | null {
  if (activeTab(stack) === target) return null;
  const walk = memory.get(target as Tab);
  return walk && walk.length > 1 ? walk : null;
}

/** Whether bringing a walk back needs the titles read first. */
export function needsTitles<V extends { name: string }>(walk: Entry<V>[]): boolean {
  return walk.some((e) => e.view.name === 'detail' || e.view.name === 'filmSeries');
}

export interface Now<V> {
  /** Every title row there is, those without files too. */
  titles: Title[];
  /** The ids of the universes there are. */
  universes: string[];
  /** The season a remembered title page was last showing. */
  seasonOf: (view: V) => number | undefined;
}

/** The same title still: not gone, not another in its place, not emptied of the files it had. */
function stillThere(was: Title, rows: Title[]): Title | null {
  const row = rows.find((t) => t.id === was.id);
  if (!row || row.kind !== was.kind || row.provider !== was.provider) return null;
  return was.file_count > 0 && row.file_count === 0 ? null : row;
}

/**
 * A remembered walk as it is today: titles read afresh, title pages on the
 * season they showed. Null when anything on it is gone: the tab opens on its
 * list instead.
 */
export function revive<V extends { name: string }>(walk: Entry<V>[], now: Now<V>): Entry<V>[] | null {
  const out: Entry<V>[] = [];
  for (const entry of walk) {
    const view = seen(entry.view);
    if (view.name === 'universe' && !now.universes.includes(String(view.id))) return null;
    if (view.name === 'filmSeries') {
      const held = now.titles.filter((t) => t.file_count > 0);
      if (!filmCollection(held, String(view.id))) return null;
    }
    if (view.name !== 'detail' || !view.title) {
      out.push(entry);
      continue;
    }
    const title = stillThere(view.title, now.titles);
    if (!title) return null;
    const openSeason = now.seasonOf(entry.view) ?? view.openSeason;
    out.push({ ...entry, view: { ...entry.view, title, openSeason } });
  }
  return out;
}

/** The stack for a walk brought back: Home under it, as under any top-bar place. */
export function reopen<V>(home: V, walk: Entry<V>[]): Entry<V>[] {
  return [{ view: home, returnFocus: null }, ...walk];
}
