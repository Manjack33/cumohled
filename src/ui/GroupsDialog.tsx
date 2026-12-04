/**
 * Which groups of the universe hold a work: a list of ticks, applied when the
 * dialog closes. "Unassigned" is not offered: it is where a work with no tick goes.
 */
import { useState, type CSSProperties } from 'react';
import EditDialog from './EditDialog';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import { UNASSIGNED } from '../universes/editOps';
import type { UniverseGroup } from '../universes/types';
import { t } from '../i18n';

const CLOSE_KEY = 'edit-groups-close';
const rowKey = (groupId: string) => `edit-groups:${groupId}`;

interface Props {
  name: string;
  groups: UniverseGroup[];
  /** The groups that hold the work now. */
  holding: string[];
  onClose: (groupIds: string[]) => void;
}

export default function GroupsDialog({ name, groups, holding, onClose }: Props) {
  const offered = groups.filter((g) => g.id !== UNASSIGNED);
  const [ticked, setTicked] = useState(() => new Set(holding.filter((id) => id !== UNASSIGNED)));
  const close = () => onClose([...ticked]);
  const toggle = (id: string) =>
    setTicked((set) => {
      const next = new Set(set);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  return (
    <EditDialog
      title={t('universes.edit.groups.title')}
      current={offered[0] ? rowKey(offered[0].id) : CLOSE_KEY}
      onClose={close}
    >
      <p className="muted">{name}</p>
      <FocusGroup kind="panel" className="shortcuts-list edit-list">
        {offered.map((g) => (
          <FocusButton
            key={g.id}
            focusKey={rowKey(g.id)}
            className={`edit-row ${ticked.has(g.id) ? 'chosen' : ''}`}
            style={{ '--group-color': g.color } as CSSProperties}
            label={`${g.name}${ticked.has(g.id) ? ' ✓' : ''}`}
            onSelect={() => toggle(g.id)}
          >
            <span className="edit-check" aria-hidden="true">
              {ticked.has(g.id) ? '✓' : ''}
            </span>
            <span className="edit-swatch-dot" aria-hidden="true" />
            <span>{g.name}</span>
          </FocusButton>
        ))}
      </FocusGroup>
      <p className="muted">{t('universes.edit.groups.none', { group: t('universes.edit.unassigned') })}</p>
      <FocusButton focusKey={CLOSE_KEY} className="btn-primary" onSelect={close}>
        {t('common.close')}
      </FocusButton>
    </EditDialog>
  );
}
