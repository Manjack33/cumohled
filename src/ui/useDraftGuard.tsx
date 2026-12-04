/**
 * "Edit universe" and "New universe" while unsaved edits of another universe
 * still wait (they stay when a video is opened over the editor): asked about
 * first, as there is one working copy (draft.ts).
 */
import { useRef, useState, type ReactNode } from 'react';
import UnsavedDialog from './UnsavedDialog';
import { userError } from './errors';
import { beginEditing, type Draft, type PendingAnswer } from '../universes/draft';
import { appText } from '../universes/text';
import { shownName } from '../universes/transfer';
import { t, useAppLanguage } from '../i18n';

/** `guard` starts the editing of `id` (none: a new universe); the page draws `dialog`, and `error` where it fits. */
export function useDraftGuard(): {
  guard: (id: string | undefined, start: () => void) => void;
  dialog: ReactNode;
  error: string | null;
} {
  useAppLanguage();
  const [asked, setAsked] = useState<{ waiting: Draft; resolve: (answer: PendingAnswer) => void } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  const guard = (id: string | undefined, start: () => void) => {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    beginEditing(id, start, (waiting) => new Promise((resolve) => setAsked({ waiting, resolve })))
      .catch((e: unknown) => setError(t('universes.edit.error.save', { error: userError(e) })))
      .finally(() => {
        busy.current = false;
      });
  };

  /** The question closes first, so the ring can go where the answer leads. */
  const answer = (given: PendingAnswer) => {
    const resolve = asked?.resolve;
    setAsked(null);
    window.setTimeout(() => resolve?.(given), 0);
  };

  const dialog = asked && (
    <UnsavedDialog
      text={t('universes.edit.pending.text', { name: shownName(asked.waiting.def, appText) })}
      stay={t('common.cancel')}
      onSave={() => answer('save')}
      onDiscard={() => answer('discard')}
      onStay={() => answer('cancel')}
    />
  );

  return { guard, dialog, error };
}
