/**
 * "Export" on the Universes page: which universes, and with several of them
 * whether they go into one ZIP or one each.
 */
import { useLayoutEffect, useState } from 'react';
import EditDialog from './EditDialog';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import TickList from './TickList';
import { useTicks } from './useTicks';
import { focusTo } from './focus';
import { t } from '../i18n';

const OK_KEY = 'export-ok';
const CANCEL_KEY = 'export-cancel';
const ONE_KEY = 'export-one';
const rowKey = (id: string) => `export-universe:${id}`;

interface Props {
  universes: { id: string; name: string }[];
  /** Ticked as the dialog opens; the page ticks none. */
  initialTicked?: string[];
  /** The chosen ids, in the order shown. */
  onDone: (ids: string[], bundle: boolean) => void;
  onCancel: () => void;
}

export default function ExportDialog({ universes, initialTicked = [], onDone, onCancel }: Props) {
  const { ticked, toggle } = useTicks(initialTicked);
  /** The universes chosen, while the kind of ZIP is asked. */
  const [several, setSeveral] = useState<string[] | null>(null);
  const ids = universes.filter((u) => ticked.has(u.id)).map((u) => u.id);
  const ok = () => {
    if (ids.length === 1) onDone(ids, false);
    else if (ids.length > 1) setSeveral(ids);
  };
  const first = universes[0] ? rowKey(universes[0].id) : CANCEL_KEY;
  // OK is gone with the first question: the ring onto the second one's first answer.
  useLayoutEffect(() => {
    if (several) focusTo(ONE_KEY);
  }, [several]);

  return (
    <EditDialog
      title={several ? t('universes.transfer.zips.title') : t('universes.transfer.export.title')}
      current={several ? ONE_KEY : first}
      onClose={onCancel}
    >
      {several ? (
        <ExportBundle onBundle={(bundle) => onDone(several, bundle)} onCancel={onCancel} />
      ) : (
        <>
          <TickList universes={universes} ticked={ticked} rowKey={rowKey} onToggle={toggle} />
          <FocusGroup kind="row" className="edit-dialog-foot" current={OK_KEY}>
            <FocusButton focusKey={OK_KEY} className="btn-primary" disabled={ids.length === 0} onSelect={ok}>
              {t('common.ok')}
            </FocusButton>
            <FocusButton focusKey={CANCEL_KEY} className="btn-secondary" onSelect={onCancel}>
              {t('common.cancel')}
            </FocusButton>
          </FocusGroup>
        </>
      )}
    </EditDialog>
  );
}

/** One ZIP for all of them, or one each. */
export function ExportBundle({ onBundle, onCancel }: { onBundle: (bundle: boolean) => void; onCancel: () => void }) {
  return (
    <>
      <p className="muted">{t('universes.transfer.zips.text')}</p>
      <FocusGroup kind="row" className="edit-dialog-foot" current={ONE_KEY}>
        <FocusButton focusKey={ONE_KEY} className="btn-primary" onSelect={() => onBundle(true)}>
          {t('universes.transfer.zips.one')}
        </FocusButton>
        <FocusButton focusKey="export-each" className="btn-secondary" onSelect={() => onBundle(false)}>
          {t('universes.transfer.zips.each')}
        </FocusButton>
        <FocusButton focusKey="export-zips-cancel" className="btn-secondary" onSelect={onCancel}>
          {t('common.cancel')}
        </FocusButton>
      </FocusGroup>
    </>
  );
}
