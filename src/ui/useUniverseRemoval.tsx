/** "Remove" as the Universes pages offer it: the dialog, the removing, and what failed. */
import { useRef, useState, type ReactNode } from 'react';
import RemoveDialog, { type Removable } from './RemoveDialog';
import { userError } from './errors';
import { currentDraft, isDirty } from '../universes/draft';
import { removeUniverses } from '../universes/manage';
import { findUniverse } from '../universes/registry';
import { useUniverses } from '../universes/text';
import { t, useAppLanguage } from '../i18n';

/** For a page with that button: it draws `dialog`, and `errors` where its notes go. */
export function useUniverseRemoval() {
  useAppLanguage();
  const universes = useUniverses();
  /** The dialog open: `only` one universe, or any of them. */
  const [asked, setAsked] = useState<{ only?: string; onRemoved?: () => void } | null>(null);
  const [lines, setLines] = useState<string[]>([]);
  /** One at a time; the buttons stay enabled, so the ring is not stranded. */
  const busy = useRef(false);

  const open = (next: { only?: string; onRemoved?: () => void }) => {
    if (busy.current) return;
    setLines([]);
    setAsked(next);
  };

  const removable: Removable[] = universes.map((u) => ({
    id: u.id,
    name: u.name,
    shipped: findUniverse(u.id) !== undefined,
    unsaved: currentDraft()?.def.id === u.id && isDirty(),
  }));

  const remove = async (ids: string[], onRemoved?: () => void) => {
    busy.current = true;
    const names = new Map(universes.map((u) => [u.id, u.name]));
    const { failed } = await removeUniverses(ids);
    busy.current = false;
    setLines(failed.map(({ id, error }) => t('universes.remove.error', { name: names.get(id) ?? id, error: userError(error) })));
    if (failed.length === 0) onRemoved?.();
  };

  const dialog: ReactNode = asked && (
    <RemoveDialog
      universes={removable}
      only={asked.only === undefined ? undefined : removable.filter((u) => u.id === asked.only)}
      onConfirm={(ids) => {
        setAsked(null);
        void remove(ids, asked.onRemoved);
      }}
      onCancel={() => setAsked(null)}
    />
  );

  const errors: ReactNode = lines.map((line, n) => (
    <div key={n} className="detail-error universe-transfer-note">
      {line}
    </div>
  ));

  return {
    /** Asks which. */
    choose: () => open({}),
    /** Asks about one; `onRemoved` once it is gone. */
    removeOne: (id: string, onRemoved: () => void) => open({ only: id, onRemoved }),
    dialog,
    errors,
  };
}
