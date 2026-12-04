/**
 * The working copy of the universe being edited. It lives here, not in the page,
 * so a video played in between (opened from outside) leaves it as it was. Only
 * "Save" writes it (store.ts); closing the app loses it.
 *
 * `def` is as defined, not translated: a name left as the language file shows
 * it is stored as shipped, so it goes on following the language.
 */
import { useMemo, useSyncExternalStore } from 'react';
import { t, useAppLanguage } from '../i18n';
import { renameSection, toEditable, updateGroup, type Labels } from './editOps';
import { resolveHint } from './groups';
import { findUniverse } from './registry';
import { saveUniverse, type Entry, type Picture } from './store';
import { appText, localizeUniverse, useUniverses } from './text';
import type { UniverseDef } from './types';

export type Draft = {
  def: UniverseDef;
  /** The definition the editing started from. */
  original: UniverseDef;
  /** What it was when the editing started; `new` has never been saved. */
  origin: Entry['origin'] | 'new';
  /** The universe's own poster now: the saved one, or one just chosen. */
  picture?: Picture;
  originalPicture?: Picture;
};

let draft: Draft | null = null;
const listeners = new Set<() => void>();

function set(next: Draft | null) {
  if (next === draft) return;
  draft = next;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const currentDraft = () => draft;

export function useDraft(): Draft | null {
  return useSyncExternalStore(subscribe, currentDraft);
}

export function startDraft(entry: Entry): void {
  const def = toEditable(entry.def);
  const picture = entry.poster ?? undefined;
  set({ def, original: def, origin: entry.origin, picture, originalPicture: picture });
}

export function startNewDraft(def: UniverseDef): void {
  set({ def, original: def, origin: 'new' });
}

/** Applies an edit (editOps.ts); one that returns its input changes nothing. */
export function changeDraft(fn: (def: UniverseDef) => UniverseDef): void {
  if (!draft) return;
  const def = fn(draft.def);
  if (def !== draft.def) set({ ...draft, def });
}

/** A newly chosen poster, or none: the name shows. */
export function setPoster(picture: Picture | null): void {
  if (!draft) return;
  const def = { ...draft.def, poster: picture ? `${draft.def.id}.${picture.ext}` : null };
  set({ ...draft, def, picture: picture ?? undefined });
}

/**
 * The links of a work as what they say: the works pointed at, however each is
 * written (`tv:ID` for a series' first season) and in whatever order. Nothing
 * where there are none.
 */
function linksSaid(hints: object, def: UniverseDef, found: Map<string, string>): object | undefined {
  const target = (written: string) => {
    let id = found.get(written);
    if (id === undefined) found.set(written, (id = resolveHint(written, [def])?.id ?? written));
    return id;
  };
  const said = Object.entries(hints as Record<string, string[] | undefined>).flatMap(([kind, list]) =>
    list && list.length > 0 ? [[kind, [...new Set(list.map(target))].sort()] as const] : []
  );
  return said.length > 0 ? Object.fromEntries(said) : undefined;
}

/** JSON with the keys in one order and links as what they say, so definitions that mean the same compare equal. */
function canonical(def: UniverseDef): string {
  const found = new Map<string, string>();
  return JSON.stringify(def, (key, value: unknown) => {
    const v = key === 'hints' && value && typeof value === 'object' ? linksSaid(value, def, found) : value;
    return v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
      : v;
  });
}

const samePicture = (a?: Picture, b?: Picture) => a?.ext === b?.ext && a?.data === b?.data;

/** Whether leaving would lose something. A new universe is unsaved as a whole. */
export function isDirty(): boolean {
  if (!draft) return false;
  return (
    draft.origin === 'new' ||
    !samePicture(draft.picture, draft.originalPicture) ||
    canonical(draft.def) !== canonical(draft.original)
  );
}

/**
 * Writes the draft and ends the editing; with nothing changed it only ends it,
 * so a shipped universe is not copied for nothing. Rejects, keeping the draft,
 * when it cannot be saved.
 */
export async function saveDraft(): Promise<void> {
  const saving = draft;
  if (!saving) return;
  if (isDirty()) {
    const chosen = samePicture(saving.picture, saving.originalPicture) ? undefined : saving.picture;
    await saveUniverse(saving.def, chosen);
  }
  if (draft === saving) set(null);
}

export function dropDraft(): void {
  set(null);
}

export type PendingAnswer = 'save' | 'discard' | 'cancel';

/**
 * Starts the editing of the universe `id` (none: a new one) by `start`. There
 * is one working copy: where it holds unsaved edits of another universe, `ask`
 * decides first. False when nothing was started; rejects, keeping the copy,
 * when it was to be saved and could not be.
 */
export async function beginEditing(
  id: string | undefined,
  start: () => void,
  ask: (waiting: Draft) => Promise<PendingAnswer>
): Promise<boolean> {
  if (draft && draft.def.id !== id && isDirty()) {
    const answer = await ask(draft);
    if (answer === 'cancel') return false;
    if (answer === 'save') await saveDraft();
    else dropDraft();
  }
  start();
  return true;
}

// ---------------------------------------------------------------- names

/** What to store for a name typed in: the shipped one when it reads as that one shown. */
function stored(typed: string, key: string, shipped: string | undefined): string {
  return shipped !== undefined && typed === (appText(key) ?? shipped) ? shipped : typed;
}

/** A blank name changes nothing: a universe has to have one. */
export function setUniverseName(typed: string): void {
  if (!typed.trim()) return;
  changeDraft((def) => {
    const name = stored(typed, `universe.${def.id}.name`, findUniverse(def.id)?.name);
    return name === def.name ? def : { ...def, name };
  });
}

export function setGroupText(groupId: string, field: 'name' | 'shortName', typed: string): void {
  changeDraft((def) => {
    const shipped = findUniverse(def.id)?.groups?.find((g) => g.id === groupId)?.[field];
    const key = `universe.${def.id}.group.${groupId}.${field === 'name' ? 'name' : 'short'}`;
    return updateGroup(def, groupId, { [field]: stored(typed, key, shipped) });
  });
}

export function setPhaseName(groupId: string, sectionId: string, typed: string): void {
  changeDraft((def) => {
    const shipped = findUniverse(def.id)
      ?.groups?.flatMap((g) => g.sections)
      .find((s) => s.id === sectionId)?.name;
    return renameSection(def, groupId, sectionId, stored(typed, `universe.${def.id}.section.${sectionId}`, shipped));
  });
}

/** The names an edit gives to what it makes, in the language shown. */
export function editLabels(): Labels {
  return {
    unassigned: t('universes.edit.unassigned'),
    unassignedShort: t('universes.edit.unassigned'),
    phase: (n) => t('universes.edit.phaseName', { n }),
  };
}

/** The universe `id` as the page shows it: the one being edited, else the saved one. */
export function useShownUniverse(id: string | undefined): UniverseDef | undefined {
  const universes = useUniverses();
  const editing = useDraft();
  const language = useAppLanguage();
  const drafted = editing && editing.def.id === id ? editing.def : null;
  const shown = useMemo(
    () => (drafted ? localizeUniverse(drafted, appText, findUniverse(drafted.id) ?? null) : undefined),
    [drafted, language] // eslint-disable-line react-hooks/exhaustive-deps
  );
  return shown ?? universes.find((u) => u.id === id);
}
