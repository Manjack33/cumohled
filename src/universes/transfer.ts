/**
 * Universes on their way into and out of ZIP files. The core only packs and
 * unpacks (src-tauri/src/universes_zip.rs); what a ZIP holds is judged here,
 * and so is under which id and name it is stored.
 */
import { invoke } from '@tauri-apps/api/core';
import { currentDraft, dropDraft } from './draft';
import { newId } from './editOps';
import { UNIVERSE_ID, validateUniverse } from './ids';
import { findUniverse } from './registry';
import { saveUniverse, type Entry, type Picture } from './store';
import { localizeUniverse, type TextLookup } from './text';
import type { UniverseDef } from './types';

/** One universe in a ZIP, as the core hands it over and takes it. */
export type Packed = { json: string; poster: Picture | null };

/** One ZIP to be written; `file_name` is without `.zip`. */
export type Archive = { file_name: string; universes: Packed[] };

/** A universe read from a ZIP and found usable. `poster` is there exactly when `def.poster` names one. */
export type Incoming = { def: UniverseDef; poster: Picture | null };

/** The name a definition that cannot be used gives itself, else its place in the ZIP. */
function called(json: string, place: number): string {
  try {
    const name = (JSON.parse(json) as { name?: unknown } | null)?.name;
    if (typeof name === 'string' && name.trim()) return name;
  } catch {
    // Not even JSON: said by its place.
  }
  return `#${place}`;
}

/** What can be imported, and what the others call themselves. */
export function readIncoming(packed: Packed[]): { good: Incoming[]; bad: string[] } {
  const good: Incoming[] = [];
  const bad: string[] = [];
  packed.forEach(({ json, poster }, n) => {
    try {
      const def = validateUniverse(JSON.parse(json));
      if (!UNIVERSE_ID.test(def.id)) throw new Error(`not a universe id: ${def.id}`); // i18n-ignore: for the log
      if (typeof def.poster !== 'string') good.push({ def, poster: null });
      else if (poster) good.push({ def, poster });
      else {
        const bare = { ...def };
        delete bare.poster;
        good.push({ def: bare, poster: null });
      }
    } catch (e) {
      console.warn('universes: a definition in the ZIP is left out', e);
      bad.push(called(json, n + 1));
    }
  });
  return { good, bad };
}

/** A universe as it is saved, with its own picture; a shipped logo is not one. */
export function packEntry(entry: Entry): Packed {
  return { json: JSON.stringify(entry.def), poster: entry.poster };
}

/** The ZIPs to write: one for all, or one each. `names` are those shown, `day` is `YYYY-MM-DD`. */
export function archivesFor(entries: Entry[], names: string[], bundle: boolean, day: string): Archive[] {
  if (bundle && entries.length > 1) {
    return [{ file_name: `cumohled-universes-${day}`, universes: entries.map(packEntry) }];
  }
  return entries.map((entry, n) => ({ file_name: `cumohled-universe-${names[n]}-${day}`, universes: [packEntry(entry)] }));
}

/** The name a universe is shown by: a shipped one's names still as shipped are translated. */
export function shownName(def: UniverseDef, lookup: TextLookup): string {
  return localizeUniverse(def, lookup, findUniverse(def.id) ?? null).name;
}

/**
 * The universe under another id. A shipped one no longer finds its names in the
 * language files there, so they are written in as shown. A picture of its own
 * is renamed with it; without one, `logoId` keeps naming the logo it showed.
 */
export function moveTo(incoming: Incoming, id: string, lookup: TextLookup): Incoming {
  if (id === incoming.def.id) return incoming;
  const shipped = findUniverse(incoming.def.id);
  const named = shipped ? localizeUniverse(incoming.def, lookup, shipped) : incoming.def;
  const def: UniverseDef = { ...named, id };
  if (incoming.poster) def.poster = `${id}.${incoming.poster.ext}`;
  else if (def.poster === undefined) def.logoId = def.logoId ?? incoming.def.id;
  return { def, poster: incoming.poster };
}

/** The universe as one more beside those there are: a new id, and a number where its name is taken. */
export function asCopy(incoming: Incoming, taken: Entry[], shownNames: string[], now: number, lookup: TextLookup): Incoming {
  // The time keeps it apart from a universe made on another computer.
  const id = newId(`u-${now.toString(36)}`, taken.map((e) => e.def.id));
  const moved = moveTo(incoming, id, lookup);
  const names = new Set(shownNames);
  let name = moved.def.name;
  for (let n = 2; names.has(name); n++) name = `${moved.def.name} (${n})`;
  return { ...moved, def: { ...moved.def, name } };
}

export type ReimportChoice =
  | { kind: 'same'; one: Incoming }
  | { kind: 'other'; one: Incoming }
  | { kind: 'pick'; from: Incoming[] };

/** Which universe of a ZIP (at least one) is meant for the open one. */
export function reimportChoice(incoming: Incoming[], openId: string): ReimportChoice {
  const same = incoming.find((i) => i.def.id === openId);
  if (same) return { kind: 'same', one: same };
  return incoming.length === 1 ? { kind: 'other', one: incoming[0] } : { kind: 'pick', from: incoming };
}

export type Exported = { saved: string[]; failed: { fileName: string; error: unknown }[] };

/** Writes the ZIPs into Downloads, one call each: one that fails leaves the others and their paths. */
export async function exportUniverses(archives: Archive[]): Promise<Exported> {
  const result: Exported = { saved: [], failed: [] };
  for (const archive of archives) {
    try {
      result.saved.push(...(await invoke<string[]>('export_universes', { archives: [archive] })));
    } catch (error) {
      result.failed.push({ fileName: archive.file_name, error });
    }
  }
  return result;
}

/** The universes in a ZIP file the user chose. */
export function readZip(path: string): Promise<Packed[]> {
  return invoke<Packed[]>('read_universe_zip', { path });
}

/** Saves it, over whatever has its id; unsaved edits of that one go with what they edited. */
export async function store(incoming: Incoming): Promise<void> {
  await saveUniverse(incoming.def, incoming.poster ?? undefined);
  if (currentDraft()?.def.id === incoming.def.id) dropDraft();
}
