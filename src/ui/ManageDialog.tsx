/**
 * "Manage universes": every shipped one with its state and, for each, whether to
 * keep it as it is, put it back to its default, or add the default beside it.
 * Nothing happens without OK.
 */
import { useState } from 'react';
import EditDialog from './EditDialog';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import type { ShippedChoice } from '../universes/manage';
import type { ShippedState } from '../universes/store';
import { t, type MessageKey } from '../i18n';

const OK_KEY = 'manage-ok';
const CANCEL_KEY = 'manage-cancel';
const choiceKey = (id: string, choice: ShippedChoice) => `manage:${id}:${choice}`;

const STATE_WORDS: Record<ShippedState['state'], MessageKey> = {
  unchanged: 'universes.manage.state.unchanged',
  modified: 'universes.manage.state.modified',
  removed: 'universes.manage.state.removed',
};

const CHOICE_WORDS: Record<ShippedChoice, MessageKey> = {
  keep: 'universes.manage.keep',
  restore: 'universes.manage.restore',
  copy: 'universes.manage.copy',
};

export interface ManagedRow {
  id: string;
  name: string;
  state: ShippedState['state'];
  /** A working copy of it holds unsaved edits. */
  unsaved: boolean;
}

interface Props {
  rows: ManagedRow[];
  /** Chosen as the dialog opens; "keep" where nothing is said. */
  initialChoices?: Record<string, ShippedChoice>;
  onDone: (choices: [string, ShippedChoice][]) => void;
  onCancel: () => void;
}

export default function ManageDialog({ rows, initialChoices = {}, onDone, onCancel }: Props) {
  const [choices, setChoices] = useState<Record<string, ShippedChoice>>(initialChoices);
  const chosen = (id: string) => choices[id] ?? 'keep';

  return (
    <EditDialog
      title={t('universes.manage.title')}
      current={rows[0] ? choiceKey(rows[0].id, chosen(rows[0].id)) : CANCEL_KEY}
      onClose={onCancel}
    >
      <p className="muted">{t('universes.manage.text')}</p>
      <FocusGroup kind="panel" className="shortcuts-list edit-list">
        {rows.map((row) => {
          const options: ShippedChoice[] = row.state === 'unchanged' ? ['keep', 'copy'] : ['keep', 'restore', 'copy'];
          return (
            <div key={row.id} className="manage-universe">
              <p className="manage-universe-name">
                <strong>{row.name}</strong> <span className="muted">({t(STATE_WORDS[row.state])})</span>
              </p>
              <FocusGroup kind="row" className="manage-choices" current={choiceKey(row.id, chosen(row.id))}>
                {options.map((choice) => {
                  const on = chosen(row.id) === choice;
                  return (
                    <FocusButton
                      key={choice}
                      focusKey={choiceKey(row.id, choice)}
                      className={`edit-row ${on ? 'chosen' : ''}`}
                      label={`${row.name}: ${t(CHOICE_WORDS[choice])}${on ? ' ✓' : ''}`}
                      onSelect={() => setChoices((all) => ({ ...all, [row.id]: choice }))}
                    >
                      <span className="edit-check" aria-hidden="true">
                        {on ? '✓' : ''}
                      </span>
                      <span>{t(CHOICE_WORDS[choice])}</span>
                    </FocusButton>
                  );
                })}
              </FocusGroup>
              {chosen(row.id) === 'restore' && row.state === 'modified' && (
                <p>{t('universes.manage.discards', { name: row.name })}</p>
              )}
              {chosen(row.id) === 'restore' && row.unsaved && <p>{t('universes.remove.unsaved', { name: row.name })}</p>}
            </div>
          );
        })}
      </FocusGroup>
      <FocusGroup kind="row" className="edit-dialog-foot" current={OK_KEY}>
        <FocusButton focusKey={OK_KEY} className="btn-primary" onSelect={() => onDone(rows.map((r) => [r.id, chosen(r.id)]))}>
          {t('common.ok')}
        </FocusButton>
        <FocusButton focusKey={CANCEL_KEY} className="btn-secondary" onSelect={onCancel}>
          {t('common.cancel')}
        </FocusButton>
      </FocusGroup>
    </EditDialog>
  );
}
