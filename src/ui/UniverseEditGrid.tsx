/**
 * The editor's body: the group tabs (and "+ Group"), the open group's phases,
 * each a heading to edit and a grid of tiles ending in the outline that adds a
 * work, and "+ Phase".
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import ConfirmButton from './ConfirmButton';
import EditCard from './EditCard';
import { addTileKey, editCardKey, editTabKey } from './editKeys';
import FocusButton from './FocusButton';
import FocusGroup, { FocusProvider } from './FocusGroup';
import { useFocusLeaf, useNavGroup } from './focusGroups';
import { navFocus } from './focusStore';
import NameField from './NameField';
import { useHoldPress } from './useHoldPress';
import { changeDraft, editLabels, setPhaseName } from '../universes/draft';
import { addSection, deleteSection, moveSection } from '../universes/editOps';
import type { Relation } from '../universes/links';
import type { LibraryRows } from '../universes/useLibraryRows';
import type { UniverseGroup, UniverseItem, UniverseSection } from '../universes/types';
import { t } from '../i18n';

const ADD_GROUP_KEY = 'edit-add-group';
const EDIT_GROUP_KEY = 'edit-edit-group';
const ADD_PHASE_KEY = 'edit-add-phase';

type PointerSpot = { button: number; clientX: number; clientY: number };

export function GroupTabs({
  groups,
  chosen,
  onChoose,
  onMenu,
  onAdd,
  onDragStart,
}: {
  groups: UniverseGroup[];
  chosen: string;
  onChoose: (groupId: string) => void;
  onMenu: (groupId: string) => void;
  onAdd: () => void;
  onDragStart: (e: PointerSpot, groupId: string) => void;
}) {
  return (
    <FocusGroup kind="row" current={editTabKey(chosen)} className="universe-tabs" role="group" aria-label={t('universes.groups')}>
      {groups.map((g, index) => (
        <GroupTab
          key={g.id}
          group={g}
          index={index}
          chosen={g.id === chosen}
          onChoose={() => onChoose(g.id)}
          onMenu={() => onMenu(g.id)}
          onDragStart={(e) => onDragStart(e, g.id)}
        />
      ))}
      <FocusButton focusKey={ADD_GROUP_KEY} className="universe-tab edit-add-group" onSelect={onAdd}>
        {t('universes.edit.group.addButton')}
      </FocusButton>
      <FocusButton focusKey={EDIT_GROUP_KEY} className="universe-tab" onSelect={() => onMenu(chosen)}>
        {t('universes.edit.group.editButton')}
      </FocusButton>
    </FocusGroup>
  );
}

/** A tab that opens its group's dialog on OK held or the right button, and can be dragged. */
function GroupTab({
  group,
  index,
  chosen,
  onChoose,
  onMenu,
  onDragStart,
}: {
  group: UniverseGroup;
  index: number;
  chosen: boolean;
  onChoose: () => void;
  onMenu: () => void;
  onDragStart: (e: PointerSpot) => void;
}) {
  const key = editTabKey(group.id);
  const { ref, focused, navProps } = useFocusLeaf<HTMLButtonElement>({ focusKey: key, onSelect: onChoose });
  const menu = () => {
    navFocus(key);
    onMenu();
  };
  const hold = useHoldPress({ focused, onPress: onChoose, onHold: menu });
  const ringPointerDown = navProps.onPointerDown as (e: { button: number }) => void;
  return (
    <button
      ref={ref}
      className={`universe-tab edit-tab ${chosen ? 'chosen' : ''} ${focused ? 'focused' : ''}`}
      style={{ '--group-color': group.color } as CSSProperties}
      data-drop-group={index}
      onClick={onChoose}
      onContextMenu={hold.onContextMenu}
      {...navProps}
      // After the spread, which has a pointer handler of its own (the ring).
      onPointerDown={(e) => {
        ringPointerDown(e);
        onDragStart(e);
      }}
    >
      {group.shortName}
    </button>
  );
}

export interface PhaseProps {
  group: UniverseGroup;
  rows: LibraryRows;
  /** By work: the strongest kind of link it has, if any. */
  marks: ReadonlyMap<string, Relation | null>;
  /** The work picked up or dragged. */
  heldId: string | null;
  menuFor: string | null;
  menuOf: (item: UniverseItem) => ReactNode;
  onPress: (itemId: string) => void;
  onMenu: (itemId: string) => void;
  onDragStart: (e: PointerSpot, itemId: string) => void;
  onAdd: (sectionId: string) => void;
  /** How many tiles fit across: what Up and Down move a held work by. */
  onColumns: (columns: number) => void;
}

export function Phases(props: PhaseProps) {
  const { group } = props;
  return (
    <>
      {group.sections.map((section) => (
        <Phase key={`${group.id}:${section.id}`} {...props} section={section} />
      ))}
      <FocusGroup kind="row" className="edit-add-phase">
        <FocusButton
          focusKey={ADD_PHASE_KEY}
          className="btn-secondary"
          onSelect={() => changeDraft((d) => addSection(d, group.id, editLabels()))}
        >
          {t('universes.edit.phase.add')}
        </FocusButton>
      </FocusGroup>
    </>
  );
}

function Phase({
  group,
  section,
  rows,
  marks,
  heldId,
  menuFor,
  menuOf,
  onPress,
  onMenu,
  onDragStart,
  onAdd,
  onColumns,
}: PhaseProps & { section: UniverseSection }) {
  const only = group.sections.length === 1;
  const addKey = addTileKey(group.id, section.id);
  const upKey = `edit-phase-up:${group.id}:${section.id}`;
  const downKey = `edit-phase-down:${group.id}:${section.id}`;
  const [across, setAcross] = useState(1);
  const first = section.items[0] ? editCardKey(group.id, section.items[0].id) : addKey;
  const { ref, focusKey } = useNavGroup<HTMLDivElement>(
    { kind: 'grid', columns: across, current: first },
    { focusKey: `edit-section:${group.id}:${section.id}` }
  );
  useEffect(() => {
    const grid = ref.current;
    if (!grid) return;
    const read = () => {
      const columns = Math.max(1, getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length);
      setAcross(columns);
      onColumns(columns);
    };
    read();
    const watch = new ResizeObserver(read);
    watch.observe(grid);
    return () => watch.disconnect();
  }, [ref, onColumns]);

  /** At an end it does nothing, but stays: a control that went would drop the ring. */
  const move = (by: -1 | 1, key: string) => {
    changeDraft((d) => moveSection(d, group.id, section.id, by));
    requestAnimationFrame(() => document.querySelector(`[data-nav-key="${key}"]`)?.scrollIntoView({ block: 'nearest' }));
  };

  return (
    <section className="universe-section">
      <FocusGroup kind="row" className="edit-phase-head">
        <NameField
          focusKey={`edit-phase-name:${group.id}:${section.id}`}
          label={t('universes.edit.phase.name')}
          value={section.name ?? ''}
          allowBlank={only}
          onCommit={(v) => setPhaseName(group.id, section.id, v)}
        />
        <FocusButton focusKey={upKey} className="btn-secondary" label={t('universes.edit.phase.up')} title={t('universes.edit.phase.up')} onSelect={() => move(-1, upKey)}>
          ↑
        </FocusButton>
        <FocusButton focusKey={downKey} className="btn-secondary" label={t('universes.edit.phase.down')} title={t('universes.edit.phase.down')} onSelect={() => move(1, downKey)}>
          ↓
        </FocusButton>
        {!only && (
          <ConfirmButton
            className="btn-secondary"
            confirmLabel={t('universes.edit.phase.deleteConfirm')}
            onConfirm={() => changeDraft((d) => deleteSection(d, group.id, section.id, editLabels()))}
          >
            {t('common.delete')}
          </ConfirmButton>
        )}
      </FocusGroup>
      <FocusProvider value={focusKey}>
        <div className="search-grid universe-grid" ref={ref}>
          {section.items.map((item, index) => (
            <EditCard
              key={item.id}
              groupId={group.id}
              sectionId={section.id}
              index={index}
              item={item}
              row={rows.rowOf(item)}
              owned={rows.states.get(item.id)?.kind === 'owned'}
              held={heldId === item.id}
              link={marks.get(item.id) ?? null}
              menu={menuFor === item.id ? menuOf(item) : null}
              onPress={() => onPress(item.id)}
              onMenu={() => onMenu(item.id)}
              onDragStart={(e) => onDragStart(e, item.id)}
            />
          ))}
          <AddTile focusKey={addKey} sectionId={section.id} onSelect={() => onAdd(section.id)} />
        </div>
      </FocusProvider>
    </section>
  );
}

/** The outline after a phase's last work; a drag over it moves the work to the end. */
function AddTile({ focusKey, sectionId, onSelect }: { focusKey: string; sectionId: string; onSelect: () => void }) {
  const { ref, focused, navProps } = useFocusLeaf<HTMLButtonElement>({ focusKey, onSelect });
  return (
    <button
      ref={ref}
      className={`card edit-add-tile ${focused ? 'focused' : ''}`}
      data-drop-section={sectionId}
      data-drop-index="end"
      onClick={onSelect}
      {...navProps}
    >
      <span className="card-art">{t('universes.edit.addWork')}</span>
    </button>
  );
}
