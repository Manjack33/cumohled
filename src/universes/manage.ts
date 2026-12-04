/**
 * Removing universes, and what "Manage universes" does to the shipped ones. A
 * working copy (draft.ts) of a universe removed or put back to its default goes
 * with what it edited.
 */
import { currentDraft, dropDraft } from './draft';
import { findUniverse } from './registry';
import { removeUniverse, restoreShipped, universeEntries } from './store';
import { appText } from './text';
import { asCopy, shownName, store } from './transfer';

export type Failed = { id: string; error: unknown };
export type ShippedChoice = 'keep' | 'restore' | 'copy';

function dropDraftOf(id: string): void {
  if (currentDraft()?.def.id === id) dropDraft();
}

/** The shipped definition as one more universe of the user's, showing the shipped logo. */
async function addDefault(id: string): Promise<void> {
  const def = findUniverse(id);
  if (!def) return;
  const taken = universeEntries();
  const names = taken.map((e) => shownName(e.def, appText));
  await store(asCopy({ def, poster: null }, taken, names, Date.now(), appText));
}

/** One after the other; one that fails leaves the others done. */
async function each(ids: string[], work: (id: string) => Promise<void>): Promise<{ failed: Failed[] }> {
  const failed: Failed[] = [];
  for (const id of ids) {
    try {
      await work(id);
    } catch (error) {
      failed.push({ id, error });
    }
  }
  return { failed };
}

export function removeUniverses(ids: string[]) {
  return each(ids, async (id) => {
    await removeUniverse(id);
    dropDraftOf(id);
  });
}

export function applyShipped(choices: [string, ShippedChoice][]) {
  const chosen = new Map(choices);
  return each([...chosen.keys()], async (id) => {
    const choice = chosen.get(id);
    if (choice === 'restore') {
      await restoreShipped(id);
      dropDraftOf(id);
    } else if (choice === 'copy') await addDefault(id);
  });
}
