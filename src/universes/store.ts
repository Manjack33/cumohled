/**
 * The universes shown: the ones the app ships with and the ones the user has
 * saved (src-tauri/src/universes.rs, `universes/<id>.json` in the data
 * folder). A saved one with a shipped one's id takes its place. Which shipped
 * ones were removed, and the order of the list, are two settings.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { getSetting, setSetting } from '../metadata/api';
import { validateUniverse } from './ids';
import { applyOrder, parseIds, reorderShown } from './order';
import { findUniverse, UNIVERSES } from './registry';
import type { UniverseDef } from './types';

/** A poster file: its extension in lower case and its bytes in base64. */
export type Picture = { ext: string; data: string };

/** A saved universe as the backend lists it. */
export type StoredUniverse = { id: string; json: string; poster: Picture | null };

export type Entry = {
  /** As defined, not translated. */
  def: UniverseDef;
  /** Shipped and untouched, shipped but replaced by a saved one, or the user's own. */
  origin: 'builtin' | 'modified' | 'own';
  /** The picture `def.poster` names, when there is one. */
  poster: Picture | null;
};

/** The definition in a saved file; null, with a warning, when it cannot be used. */
function read(stored: StoredUniverse): UniverseDef | null {
  try {
    const def = validateUniverse(JSON.parse(stored.json));
    if (def.id === stored.id) return def;
    console.warn(`universes: ${stored.id}: the definition carries another id; left out`);
  } catch (e) {
    console.warn(`universes: ${stored.id}: left out`, e);
  }
  return null;
}

/** What the person chose about the list, kept in the settings (and moved with them). */
export type Prefs = {
  /** Shipped universes removed. */
  hidden: string[];
  /** Ids in the order put; those not in it come after. */
  order: string[];
};

const HIDDEN_KEY = 'universe_hidden';
const ORDER_KEY = 'universe_order';
const NO_PREFS: Prefs = { hidden: [], order: [] };

export type ShippedState = {
  id: string;
  state: 'unchanged' | 'modified' | 'removed';
  /** The definition in use: the saved change of a modified one, else as shipped. */
  def: UniverseDef;
};

type Arranged = {
  /** Every universe in order, removed ones in their places. */
  all: Entry[];
  /** Those shown. */
  entries: Entry[];
  /** Every shipped one, in the order they ship in. */
  shipped: ShippedState[];
};

function arrange(builtIn: UniverseDef[], stored: StoredUniverse[], prefs: Prefs): Arranged {
  const saved = new Map<string, Entry>();
  for (const s of stored) {
    const def = read(s);
    if (def) saved.set(def.id, { def, origin: 'own', poster: def.poster ? s.poster : null });
  }
  const hidden = new Set(prefs.hidden);
  const shipped: ShippedState[] = [];
  const first = builtIn.map((def): Entry => {
    const mine = saved.get(def.id);
    saved.delete(def.id);
    const entry: Entry = mine ? { ...mine, origin: 'modified' } : { def, origin: 'builtin', poster: null };
    const state = hidden.has(def.id) ? 'removed' : mine ? 'modified' : 'unchanged';
    shipped.push({ id: def.id, state, def: state === 'modified' ? entry.def : def });
    return entry;
  });
  const own = [...saved.values()].sort((a, b) => a.def.name.localeCompare(b.def.name));
  const byId = new Map([...first, ...own].map((e) => [e.def.id, e]));
  const all = applyOrder([...byId.keys()], prefs.order).map((id) => byId.get(id)!);
  // Only a shipped one is hidden: the user's own is removed with its file.
  const entries = all.filter((e) => e.origin === 'own' || !hidden.has(e.def.id));
  return { all, entries, shipped };
}

/**
 * The universes shown: the shipped ones in their order, each replaced by a saved
 * one of its id, then the user's own by name; as `prefs` reorders them and
 * without the shipped ones removed.
 */
export function mergeUniverses(builtIn: UniverseDef[], stored: StoredUniverse[], prefs: Prefs = NO_PREFS): Entry[] {
  return arrange(builtIn, stored, prefs).entries;
}

let saved: StoredUniverse[] = [];
let prefs = NO_PREFS;
let shown = arrange(UNIVERSES, saved, prefs);
/** Whether a first reading has ended, well or not. */
let settled = false;
let requested = false;
let latest = 0;
const listeners = new Set<() => void>();

function publish() {
  shown = arrange(UNIVERSES, saved, prefs);
  listeners.forEach((l) => l());
}

/** The universes as last read. */
export function universeEntries(): Entry[] {
  return shown.entries;
}

export function shippedStates(): ShippedState[] {
  return shown.shipped;
}

const universesRead = () => settled;

async function readPrefs(): Promise<Prefs> {
  const [hidden, order] = await Promise.all([getSetting(HIDDEN_KEY), getSetting(ORDER_KEY)]);
  return { hidden: parseIds(hidden), order: parseIds(order) };
}

/**
 * Changes one of the lists, read afresh so that nothing stored is lost to a
 * stale copy. `change` returns its input to write nothing.
 */
async function changePrefs(which: keyof Prefs, change: (ids: string[], now: Prefs) => string[]): Promise<void> {
  const now = await readPrefs();
  const next = change(now[which], now);
  if (next !== now[which]) await setSetting(which === 'hidden' ? HIDDEN_KEY : ORDER_KEY, JSON.stringify(next));
  prefs = { ...now, [which]: next };
}

const without = (ids: string[], id: string) => (ids.includes(id) ? ids.filter((other) => other !== id) : ids);

/** Reads the saved universes again. A list that cannot be read leaves what is shown, at first the shipped ones. */
export async function reloadUniverses(): Promise<void> {
  requested = true;
  const asked = ++latest;
  try {
    const [stored, chosen] = await Promise.all([
      invoke<StoredUniverse[]>('list_universes'),
      readPrefs().catch((e: unknown) => {
        console.warn('universes: could not read the order and the removed ones', e);
        return null;
      }),
    ]);
    // An answer overtaken by a later question is out of date.
    if (asked !== latest) return;
    saved = stored ?? [];
    if (chosen) prefs = chosen;
  } catch (e) {
    if (asked !== latest) return;
    requested = false;
    console.warn('universes: could not read the saved universes', e);
  }
  settled = true;
  publish();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function useStore<T>(snapshot: () => T): T {
  useEffect(() => {
    if (!requested) void reloadUniverses();
  }, []);
  return useSyncExternalStore(subscribe, snapshot);
}

export const useUniverseEntries = (): Entry[] => useStore(universeEntries);
export const useShippedStates = (): ShippedState[] => useStore(shippedStates);
export const useUniversesRead = (): boolean => useStore(universesRead);

/**
 * Saves the whole definition, with a new poster when one is given (the
 * definition is then made to name it). A removed shipped universe of its id
 * shows again; a universe that was not here goes to the end of the list.
 * Rejects, writing nothing, on failure.
 */
export async function saveUniverse(def: UniverseDef, poster?: Picture): Promise<void> {
  const written = poster ? { ...def, poster: `${def.id}.${poster.ext}` } : def;
  validateUniverse(written);
  const shipped = findUniverse(written.id) !== undefined;
  const isNew = !shipped && !shown.all.some((e) => e.def.id === written.id);
  await invoke('save_universe', { id: written.id, json: JSON.stringify(written), poster: poster ?? null });
  try {
    if (shipped) await changePrefs('hidden', (ids) => without(ids, written.id));
    else if (isNew) {
      await changePrefs('order', (_, now) => {
        const others = arrange(UNIVERSES, saved, now).all.map((e) => e.def.id);
        return [...others.filter((id) => id !== written.id), written.id];
      }).catch((e: unknown) => console.warn('universes: could not store the place of the new one', e));
    }
  } finally {
    await reloadUniverses();
  }
}

const isSaved = async (id: string) =>
  ((await invoke<StoredUniverse[]>('list_universes')) ?? []).some((s) => s.id === id);

/** Deletes the saved file: a shipped universe is as shipped again, the user's own is gone. */
export async function deleteUniverse(id: string): Promise<void> {
  await invoke('delete_universe', { id });
  await reloadUniverses();
}

/**
 * Takes a universe off the list: a shipped one is remembered as removed and a
 * saved change of it deleted, the user's own is deleted (the core keeps the
 * file as `.bak`). Films, series and what was watched are not touched.
 */
export async function removeUniverse(id: string): Promise<void> {
  try {
    if (findUniverse(id)) {
      // Hidden first: should the deleting fail, nothing is lost by it.
      await changePrefs('hidden', (ids) => (ids.includes(id) ? ids : [...ids, id]));
      if (await isSaved(id)) await invoke('delete_universe', { id });
    } else {
      await invoke('delete_universe', { id });
      await changePrefs('order', (ids) => without(ids, id)).catch((e: unknown) =>
        console.warn('universes: could not tidy the order', e)
      );
    }
  } finally {
    await reloadUniverses();
  }
}

/** A shipped universe as shipped and shown again, in the place it had. */
export async function restoreShipped(id: string): Promise<void> {
  try {
    if (await isSaved(id)) await invoke('delete_universe', { id });
    await changePrefs('hidden', (ids) => without(ids, id));
  } finally {
    await reloadUniverses();
  }
}

/** The shown universes put in this order: at once on screen, then stored; back as before when that fails. */
export async function saveOrder(ids: string[]): Promise<void> {
  const before = prefs;
  const order = reorderShown(shown.all.map((e) => e.def.id), ids);
  prefs = { ...prefs, order };
  publish();
  try {
    await setSetting(ORDER_KEY, JSON.stringify(order));
  } catch (e) {
    prefs = before;
    publish();
    throw e;
  }
}

/** A picture file the user chose. */
export function readPicture(path: string): Promise<Picture> {
  return invoke<Picture>('read_picture', { path });
}
