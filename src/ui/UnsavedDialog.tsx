/**
 * Unsaved changes of a universe: save them, drop them, or stay. Asked on
 * leaving the editor, and before another universe is edited (useDraftGuard.tsx).
 */
import EditDialog from './EditDialog';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import { t } from '../i18n';

const STAY_KEY = 'edit-unsaved-stay';

interface Props {
  /** The question, naming the universe. */
  text: string;
  /** The words of the way that changes nothing; "Stay" unless said. */
  stay?: string;
  onSave: () => void;
  onDiscard: () => void;
  onStay: () => void;
}

export default function UnsavedDialog({ text, stay, onSave, onDiscard, onStay }: Props) {
  return (
    <EditDialog title={t('universes.edit.unsaved.title')} current={STAY_KEY} onClose={onStay}>
      <p className="muted">{text}</p>
      <FocusGroup kind="row" className="edit-dialog-foot" current={STAY_KEY}>
        <FocusButton className="btn-primary" onSelect={onSave}>
          {t('common.save')}
        </FocusButton>
        <FocusButton className="btn-secondary" onSelect={onDiscard}>
          {t('universes.edit.unsaved.discard')}
        </FocusButton>
        <FocusButton focusKey={STAY_KEY} className="btn-secondary" onSelect={onStay}>
          {stay ?? t('universes.edit.unsaved.stay')}
        </FocusButton>
      </FocusGroup>
    </EditDialog>
  );
}
