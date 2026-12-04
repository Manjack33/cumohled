/**
 * One group of the universe: name, short name and colour; its place among the
 * others; deleting it. A group that exists changes as it is edited; a new one
 * is made by "Add".
 */
import { useState, type CSSProperties } from 'react';
import ConfirmButton from './ConfirmButton';
import EditDialog from './EditDialog';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import EditInput from './EditInput';
import NameField from './NameField';
import { GROUP_SWATCHES, inkOn } from '../universes/colors';
import { changeDraft, editLabels, setGroupText } from '../universes/draft';
import { addGroup, deleteGroup, moveGroup, updateGroup } from '../universes/editOps';
import { groupsOf } from '../universes/groups';
import type { UniverseDef } from '../universes/types';
import { t } from '../i18n';

const NAME_KEY = 'edit-group-name';
const SHORT_KEY = 'edit-group-short';
const CLOSE_KEY = 'edit-group-close';
const colorKey = (color: string) => `edit-group-color:${color}`;

function Swatches({ chosen, onChoose }: { chosen: string; onChoose: (color: string) => void }) {
  const colors = GROUP_SWATCHES.includes(chosen) ? GROUP_SWATCHES : [chosen, ...GROUP_SWATCHES];
  return (
    <>
      <p className="muted">{t('universes.edit.group.color')}</p>
      <FocusGroup kind="row" className="edit-swatches" current={colorKey(chosen)}>
        {colors.map((color, n) => (
          <FocusButton
            key={color}
            focusKey={colorKey(color)}
            className={`edit-swatch ${color === chosen ? 'chosen' : ''}`}
            style={{ '--group-color': color, color: inkOn(color) } as CSSProperties}
            label={`${t('universes.edit.group.colorNumber', { n: n + 1 })}${color === chosen ? ' ✓' : ''}`}
            onSelect={() => onChoose(color)}
          >
            <span aria-hidden="true">{color === chosen ? '✓' : ''}</span>
          </FocusButton>
        ))}
      </FocusGroup>
    </>
  );
}

export function NewGroupDialog({ onAdded, onClose }: { onAdded: (groupId: string) => void; onClose: () => void }) {
  const [name, setName] = useState('');
  const [short, setShort] = useState('');
  const [color, setColor] = useState(GROUP_SWATCHES[0]);
  const add = () => {
    if (!name.trim()) return;
    let added: string | undefined;
    changeDraft((def) => {
      const next = addGroup(def, name.trim(), short.trim() || name.trim(), color);
      const known = new Set(groupsOf(def).map((g) => g.id));
      added = groupsOf(next).find((g) => !known.has(g.id))?.id;
      return next;
    });
    if (added) onAdded(added);
    onClose();
  };
  return (
    <EditDialog title={t('universes.edit.group.new')} current={NAME_KEY} onClose={onClose}>
      <EditInput
        focusKey={NAME_KEY}
        className="search-input edit-name-input"
        label={t('universes.edit.group.name')}
        placeholder={t('universes.edit.group.name')}
        value={name}
        onChange={setName}
        onEnter={add}
      />
      <EditInput
        focusKey={SHORT_KEY}
        className="search-input edit-name-input"
        label={t('universes.edit.group.short')}
        placeholder={t('universes.edit.group.short')}
        value={short}
        onChange={setShort}
        onEnter={add}
      />
      <Swatches chosen={color} onChoose={setColor} />
      <FocusGroup kind="row" className="edit-dialog-foot">
        <FocusButton className="btn-primary" disabled={!name.trim()} onSelect={add}>
          {t('universes.edit.group.add')}
        </FocusButton>
        <FocusButton focusKey={CLOSE_KEY} className="btn-secondary" onSelect={onClose}>
          {t('common.close')}
        </FocusButton>
      </FocusGroup>
    </EditDialog>
  );
}

/** `def` as shown (translated); the edits go to the draft. */
export function GroupDialog({ def, groupId, onClose }: { def: UniverseDef; groupId: string; onClose: () => void }) {
  const groups = groupsOf(def);
  const at = groups.findIndex((g) => g.id === groupId);
  const group = groups[at];
  if (!group) return null;
  const deletable = deleteGroup(def, groupId, editLabels()) !== def;
  return (
    <EditDialog title={t('universes.edit.group.title')} current={NAME_KEY} onClose={onClose}>
      <NameField
        focusKey={NAME_KEY}
        label={t('universes.edit.group.name')}
        value={group.name}
        onCommit={(v) => setGroupText(groupId, 'name', v)}
      />
      <NameField
        focusKey={SHORT_KEY}
        label={t('universes.edit.group.short')}
        value={group.shortName}
        onCommit={(v) => setGroupText(groupId, 'shortName', v)}
      />
      <Swatches chosen={group.color} onChoose={(color) => changeDraft((d) => updateGroup(d, groupId, { color }))} />
      <FocusGroup kind="row" className="edit-dialog-foot">
        <FocusButton className="btn-secondary" onSelect={() => changeDraft((d) => moveGroup(d, groupId, at - 1))}>
          {t('universes.edit.group.left')}
        </FocusButton>
        <FocusButton className="btn-secondary" onSelect={() => changeDraft((d) => moveGroup(d, groupId, at + 1))}>
          {t('universes.edit.group.right')}
        </FocusButton>
        {deletable && (
          <ConfirmButton
            className="btn-secondary"
            confirmLabel={t('universes.edit.group.deleteConfirm')}
            onConfirm={() => {
              changeDraft((d) => deleteGroup(d, groupId, editLabels()));
              onClose();
            }}
          >
            {t('common.delete')}
          </ConfirmButton>
        )}
      </FocusGroup>
      {!deletable && <p className="muted">{t('universes.edit.group.keep')}</p>}
      <FocusButton focusKey={CLOSE_KEY} className="btn-primary" onSelect={onClose}>
        {t('common.close')}
      </FocusButton>
    </EditDialog>
  );
}
