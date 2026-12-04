/**
 * "Import" and "Reimport", step by step: what is stored at once, what is asked
 * about, and what came of it. The questions are put by `ask` (ImportFlow.tsx).
 * Nothing is overwritten without an answer saying so.
 */
import { invoke } from '@tauri-apps/api/core';
import { currentDraft, isDirty } from './draft';
import { reloadUniverses, universeEntries, type Entry, type StoredUniverse } from './store';
import { appText } from './text';
import { asCopy, moveTo, readIncoming, reimportChoice, shownName, store, type Incoming, type Packed } from './transfer';

export type Question =
  /** Import: a universe of this id is here. */
  | { kind: 'exists'; name: string; unsaved: boolean }
  /** Reimport: which of the ZIP's universes. */
  | { kind: 'pick'; names: string[] }
  /** Reimport: what to do with it; `other` when it is not the open universe's own. */
  | { kind: 'reimport'; open: string; incoming: string; other: boolean; unsaved: boolean };

/** A number answers `pick`; `cancel` is also Back. */
export type Answer = 'replace' | 'copy' | 'skip' | 'cancel' | number;

export type Ask = (question: Question) => Promise<Answer>;

export type Report = {
  /** Names of universes added, copies among them. */
  imported: string[];
  /** Names of universes overwritten. */
  replaced: string[];
  skipped: number;
  /** What the unusable ones in the ZIP call themselves. */
  bad: string[];
  failed: { name: string; error: unknown }[];
};

const emptyReport = (bad: string[]): Report => ({ imported: [], replaced: [], skipped: 0, bad, failed: [] });

const find = (id: string): Entry | undefined => universeEntries().find((e) => e.def.id === id);

const nameOf = (incoming: Incoming) => shownName(incoming.def, appText);

const unsavedEdits = (id: string) => currentDraft()?.def.id === id && isDirty();

/**
 * The ids saved on disk now, the universes shown read again with them. Rejects
 * when they cannot be read: without them an import could overwrite one unasked.
 */
async function savedIds(): Promise<Set<string>> {
  const stored = await invoke<StoredUniverse[]>('list_universes');
  await reloadUniverses();
  return new Set(stored.map((s) => s.id));
}

async function save(report: Report, incoming: Incoming, done: string[]): Promise<void> {
  const name = nameOf(incoming);
  try {
    await store(incoming);
    done.push(name);
  } catch (error) {
    report.failed.push({ name, error });
  }
}

const copyOf = (incoming: Incoming) => {
  const taken = universeEntries();
  return asCopy(incoming, taken, taken.map((e) => shownName(e.def, appText)), Date.now(), appText);
};

/** Takes in every universe of a ZIP: the new ones first, then one question for each that is here already. */
export async function runImport(packed: Packed[], ask: Ask): Promise<Report> {
  const { good, bad } = readIncoming(packed);
  const report = emptyReport(bad);
  if (good.length === 0) return report;
  const onDisk = await savedIds();
  const waiting: Incoming[] = [];
  for (const one of good) {
    // Read anew each time: a ZIP may name one id twice.
    if (onDisk.has(one.def.id) || find(one.def.id)) waiting.push(one);
    else {
      await save(report, one, report.imported);
      onDisk.add(one.def.id);
    }
  }
  for (const [n, one] of waiting.entries()) {
    const here = find(one.def.id);
    const answer = await ask({
      kind: 'exists',
      name: here ? shownName(here.def, appText) : nameOf(one),
      unsaved: unsavedEdits(one.def.id),
    });
    if (answer === 'replace') await save(report, one, report.replaced);
    else if (answer === 'copy') await save(report, copyOf(one), report.imported);
    else if (answer === 'skip') report.skipped += 1;
    else {
      report.skipped += waiting.length - n;
      break;
    }
  }
  return report;
}

/** Brings one universe of a ZIP over the open one, or beside it. */
export async function runReimport(packed: Packed[], openId: string, ask: Ask): Promise<Report> {
  const { good, bad } = readIncoming(packed);
  const report = emptyReport(bad);
  if (good.length === 0) return report;
  await savedIds();
  const open = find(openId);
  if (!open) return report;
  const choice = reimportChoice(good, openId);
  let one: Incoming;
  if (choice.kind === 'pick') {
    const answer = await ask({ kind: 'pick', names: choice.from.map(nameOf) });
    if (typeof answer !== 'number') return report;
    one = choice.from[answer];
  } else one = choice.one;
  const answer = await ask({
    kind: 'reimport',
    open: shownName(open.def, appText),
    incoming: nameOf(one),
    other: one.def.id !== openId,
    unsaved: unsavedEdits(openId),
  });
  if (answer === 'replace') await save(report, moveTo(one, openId, appText), report.replaced);
  else if (answer === 'copy') await save(report, copyOf(one), report.imported);
  return report;
}
