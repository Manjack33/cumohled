/**
 * "Remove" universes: which of them (on the Universes page; inside a universe it
 * is that one), then a confirmation naming them and saying what goes with them.
 */
import { useLayoutEffect, useState } from 'react';
import EditDialog from './EditDialog';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import TickList from './TickList';
import { useTicks } from './useTicks';
import { focusTo } from './focus';
import { t } from '../i18n';

const OK_KEY = 'remove-ok';
const CANCEL_KEY = 'remove-cancel';
const CONFIRM_KEY = 'remove-confirm';
/** Where the ring lands on the confirmation: on the answer that removes nothing. */
const KEEP_KEY = 'remove-keep';
const rowKey = (id: string) => `remove-universe:${id}`;

export interface Removable {
  id: string;
  name: string;
  /** Comes with the app: it can be brought back. */
  shipped: boolean;
  /** A working copy of it holds unsaved edits. */
  unsaved: boolean;
}

interface Props {
  universes: Removable[];
  /** Ticked as the dialog opens; the page ticks none. */
  initialTicked?: string[];
  /** Only these are meant: no list to choose from, the confirmation at once. */
  only?: Removable[];
  onConfirm: (ids: string[]) => void;
  onCancel: () => void;
}

export default function RemoveDialog({ universes, initialTicked = [], only, onConfirm, onCancel }: Props) {
  const { ticked, toggle } = useTicks(initialTicked);
  const [asked, setAsked] = useState<Removable[] | null>(only ?? null);
  const picked = universes.filter((u) => ticked.has(u.id));
  const first = universes[0] ? rowKey(universes[0].id) : CANCEL_KEY;
  // OK is gone with the first question: the ring onto the second one's safe answer.
  useLayoutEffect(() => {
    if (asked) focusTo(KEEP_KEY);
  }, [asked]);

  return (
    <EditDialog
      title={asked ? t('universes.remove.title') : t('universes.remove.pick.title')}
      current={asked ? KEEP_KEY : first}
      onClose={onCancel}
    >
      {asked ? (
        <RemoveConfirm chosen={asked} onConfirm={onConfirm} onCancel={onCancel} />
      ) : (
        <>
          <TickList universes={universes} ticked={ticked} rowKey={rowKey} onToggle={toggle} />
          <FocusGroup kind="row" className="edit-dialog-foot" current={OK_KEY}>
            <FocusButton focusKey={OK_KEY} className="btn-primary" disabled={picked.length === 0} onSelect={() => picked.length > 0 && setAsked(picked)}>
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

export function RemoveConfirm({
  chosen,
  onConfirm,
  onCancel,
}: {
  chosen: Removable[];
  onConfirm: (ids: string[]) => void;
  onCancel: () => void;
}) {
  return (
    <>
      <p>{t('universes.remove.text', { names: chosen.map((u) => u.name).join(', ') })}</p>
      <p className="muted">{t('universes.remove.untouched')}</p>
      {chosen.some((u) => u.shipped) && <p className="muted">{t('universes.remove.shipped')}</p>}
      {chosen.some((u) => !u.shipped) && <p className="muted">{t('universes.remove.own')}</p>}
      {chosen
        .filter((u) => u.unsaved)
        .map((u) => (
          <p key={u.id}>{t('universes.remove.unsaved', { name: u.name })}</p>
        ))}
      <FocusGroup kind="row" className="edit-dialog-foot" current={KEEP_KEY}>
        <FocusButton focusKey={CONFIRM_KEY} className="btn-danger" onSelect={() => onConfirm(chosen.map((u) => u.id))}>
          {t('universes.remove.confirm')}
        </FocusButton>
        <FocusButton focusKey={KEEP_KEY} className="btn-primary" onSelect={onCancel}>
          {t('common.cancel')}
        </FocusButton>
      </FocusGroup>
    </>
  );
}
