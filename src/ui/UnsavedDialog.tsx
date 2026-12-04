/** Leaving the universe editor with changes: save them, drop them, or stay. */
import EditDialog from './EditDialog';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import { t } from '../i18n';

const STAY_KEY = 'edit-unsaved-stay';

interface Props {
  name: string;
  onSave: () => void;
  onDiscard: () => void;
  onStay: () => void;
}

export default function UnsavedDialog({ name, onSave, onDiscard, onStay }: Props) {
  return (
    <EditDialog title={t('universes.edit.unsaved.title')} current={STAY_KEY} onClose={onStay}>
      <p className="muted">{t('universes.edit.unsaved.text', { name })}</p>
      <FocusGroup kind="row" className="edit-dialog-foot" current={STAY_KEY}>
        <FocusButton className="btn-primary" onSelect={onSave}>
          {t('common.save')}
        </FocusButton>
        <FocusButton className="btn-secondary" onSelect={onDiscard}>
          {t('universes.edit.unsaved.discard')}
        </FocusButton>
        <FocusButton focusKey={STAY_KEY} className="btn-secondary" onSelect={onStay}>
          {t('universes.edit.unsaved.stay')}
        </FocusButton>
      </FocusGroup>
    </EditDialog>
  );
}
