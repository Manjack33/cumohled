/**
 * The universes shown: the ones the app ships with and the ones the user has
 * saved (src-tauri/src/universes.rs, `universes/<id>.json` in the data
 * folder). A saved one with a shipped one's id takes its place.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { validateUniverse } from './ids';
import { UNIVERSES } from './registry';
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

/** The shipped universes in their order, each replaced by a saved one of its id; the user's own follow, by name. */
export function mergeUniverses(builtIn: UniverseDef[], stored: StoredUniverse[]): Entry[] {
  const saved = new Map<string, Entry>();
  for (const s of stored) {
    const def = read(s);
    if (def) saved.set(def.id, { def, origin: 'own', poster: def.poster ? s.poster : null });
  }
  const shipped = builtIn.map((def): Entry => {
    const mine = saved.get(def.id);
    if (!mine) return { def, origin: 'builtin', poster: null };
    saved.delete(def.id);
    return { ...mine, origin: 'modified' };
  });
  return [...shipped, ...[...saved.values()].sort((a, b) => a.def.name.localeCompare(b.def.name))];
}

let entries = mergeUniverses(UNIVERSES, []);
let requested = false;
let latest = 0;
const listeners = new Set<() => void>();

/** The universes as last read. */
export function universeEntries(): Entry[] {
  return entries;
}

/** Reads the saved universes again. A list that cannot be read leaves what is shown, at first the shipped ones. */
export async function reloadUniverses(): Promise<void> {
  requested = true;
  const asked = ++latest;
  try {
    const stored = await invoke<StoredUniverse[]>('list_universes');
    // An answer overtaken by a later question is out of date.
    if (asked !== latest) return;
    entries = mergeUniverses(UNIVERSES, stored ?? []);
    listeners.forEach((l) => l());
  } catch (e) {
    requested = false;
    console.warn('universes: could not read the saved universes', e);
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useUniverseEntries(): Entry[] {
  useEffect(() => {
    if (!requested) void reloadUniverses();
  }, []);
  return useSyncExternalStore(subscribe, universeEntries);
}

/**
 * Saves the whole definition, with a new poster when one is given (the
 * definition is then made to name it). Rejects, writing nothing, on failure.
 */
export async function saveUniverse(def: UniverseDef, poster?: Picture): Promise<void> {
  const saved = poster ? { ...def, poster: `${def.id}.${poster.ext}` } : def;
  validateUniverse(saved);
  await invoke('save_universe', { id: saved.id, json: JSON.stringify(saved), poster: poster ?? null });
  await reloadUniverses();
}

/** Removes the saved universe: a shipped one is as shipped again, the user's own is gone. */
export async function deleteUniverse(id: string): Promise<void> {
  await invoke('delete_universe', { id });
  await reloadUniverses();
}

/** A picture file the user chose. */
export function readPicture(path: string): Promise<Picture> {
  return invoke<Picture>('read_picture', { path });
}
