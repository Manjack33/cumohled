/** "Manage universes" as the Universes page offers it: offered only when a shipped one is removed or modified. */
import { useRef, useState, type ReactNode } from 'react';
import ManageDialog from './ManageDialog';
import { userError } from './errors';
import { currentDraft, isDirty } from '../universes/draft';
import { applyShipped, type ShippedChoice } from '../universes/manage';
import { useShippedStates } from '../universes/store';
import { appText } from '../universes/text';
import { shownName } from '../universes/transfer';
import { t, useAppLanguage } from '../i18n';

/** For the page with that button: it draws `dialog`, and `errors` where its notes go. */
export function useUniverseManage() {
  useAppLanguage();
  const states = useShippedStates();
  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState<string[]>([]);
  /** One at a time. */
  const busy = useRef(false);

  const rows = states.map((s) => ({
    id: s.id,
    name: shownName(s.def, appText),
    state: s.state,
    unsaved: currentDraft()?.def.id === s.id && isDirty(),
  }));

  const apply = async (choices: [string, ShippedChoice][]) => {
    busy.current = true;
    const names = new Map(rows.map((r) => [r.id, r.name]));
    const { failed } = await applyShipped(choices);
    busy.current = false;
    setLines(failed.map(({ id, error }) => t('universes.manage.error', { name: names.get(id) ?? id, error: userError(error) })));
  };

  const dialog: ReactNode = open && (
    <ManageDialog
      rows={rows}
      onDone={(choices) => {
        setOpen(false);
        void apply(choices);
      }}
      onCancel={() => setOpen(false)}
    />
  );

  const errors: ReactNode = lines.map((line, n) => (
    <div key={n} className="detail-error universe-transfer-note">
      {line}
    </div>
  ));

  return {
    /** Whether any shipped universe is removed or modified. */
    offered: states.some((s) => s.state !== 'unchanged'),
    open: () => {
      if (busy.current) return;
      setLines([]);
      setOpen(true);
    },
    dialog,
    errors,
  };
}
