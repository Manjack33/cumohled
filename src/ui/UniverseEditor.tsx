/**
 * A universe in edit mode (UniverseView.tsx shows this while a draft of it is
 * open): its name and poster, the groups, phases and works. Everything changes
 * the draft (draft.ts); "Save" writes it, "Cancel" drops it, and leaving with
 * changes asks first.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { open } from '@tauri-apps/plugin-dialog';
import AddWorksDialog from './AddWorksDialog';
import ConfirmButton from './ConfirmButton';
import { editCardKey } from './editKeys';
import FocusButton from './FocusButton';
import FocusGroup, { FocusProvider } from './FocusGroup';
import { useNavGroup } from './focusGroups';
import { navFocus, navFocused, navWatch, useClaim, useLanding } from './focusStore';
import { GroupDialog, NewGroupDialog } from './GroupDialog';
import GroupsDialog from './GroupsDialog';
import ItemMenu from './ItemMenu';
import { setLeaveGuard } from './leaveGuard';
import LinksDialog from './LinksDialog';
import NameField from './NameField';
import { MergeDialog, SplitDialog } from './SplitDialog';
import UniverseLogo from './UniverseLogo';
import { GroupTabs, Phases } from './UniverseEditGrid';
import UnsavedDialog from './UnsavedDialog';
import { useTileDrag } from './useTileDrag';
import { userError } from './errors';
import { fetchWorks } from '../universes/addWorks';
import {
  changeDraft,
  currentDraft,
  dropDraft,
  editLabels,
  isDirty,
  saveDraft,
  setPoster,
  setUniverseName,
  type Draft,
} from '../universes/draft';
import {
  addItems,
  groupsHolding,
  linksOf,
  moveGroup,
  moveItem,
  removeItem,
  setItemGroups,
  siblingsOf,
  strongestLink,
} from '../universes/editOps';
import { groupsOf } from '../universes/groups';
import { heldKey, moveHeld, pickUp, putBack, type Held } from '../universes/holding';
import { LOGO_EXTENSIONS, posterFor, useUniverseLogos } from '../universes/logos';
import { deleteUniverse, readPicture, removeUniverse } from '../universes/store';
import { workTitle } from '../universes/text';
import { useLibraryRows } from '../universes/useLibraryRows';
import type { UniverseDef, UniverseItem } from '../universes/types';
import { t, useAppLanguage } from '../i18n';
import './universes.css';

const PAGE_KEY = 'universe-page';
const SAVE_KEY = 'universe-edit-save';
const NAME_KEY = 'universe-edit-name';

type Dialog =
  | { kind: 'links'; itemId: string }
  | { kind: 'groups'; itemId: string }
  | { kind: 'group'; groupId: string }
  | { kind: 'newGroup' }
  | { kind: 'add'; sectionId: string }
  | { kind: 'split'; itemId: string }
  | { kind: 'merge'; itemId: string }
  | { kind: 'unsaved'; proceed: () => void };

interface Props {
  /** The draft as shown: translated. */
  def: UniverseDef;
  draft: Draft;
  groupId?: string;
  onGroup: (groupId: string) => void;
  onBack: () => void;
}

export default function UniverseEditor({ def, draft, groupId, onGroup, onBack }: Props) {
  useAppLanguage();
  const { ref, focusKey } = useNavGroup<HTMLDivElement>({ kind: 'column' }, { focusKey: PAGE_KEY });
  const rows = useLibraryRows(def);
  const logos = useUniverseLogos();
  const logo = posterFor(
    { def: draft.def, origin: draft.origin === 'new' ? 'own' : draft.origin, poster: draft.picture ?? null },
    logos
  );
  const groups = groupsOf(def);
  const group = groups.find((g) => g.id === groupId) ?? groups[0];
  /** The open group's tiles that are marked as having links, with the strongest kind of each. */
  const marks = useMemo(
    () => new Map(group?.sections.flatMap((s) => s.items).map((i) => [i.id, strongestLink(linksOf(def, i.id))])),
    [def, group]
  );
  const [held, setHeld] = useState<Held | null>(null);
  const [dragged, setDragged] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const columns = useRef(1);
  const onColumns = useCallback((n: number) => {
    columns.current = n;
  }, []);
  const startDrag = useTileDrag();

  useLanding(SAVE_KEY);
  useClaim(SAVE_KEY, true);

  // Leaving with changes asks first; with none the editing just ends.
  useLayoutEffect(() => {
    setLeaveGuard((proceed) => {
      if (!isDirty()) {
        proceed();
        dropDraft();
        return;
      }
      setHeld(null);
      setMenuFor(null);
      setDialog({ kind: 'unsaved', proceed });
    });
    return () => setLeaveGuard(null);
  }, []);

  // While a work is held the arrows move it: taken ahead of the focus engine
  // and the shell's Back (capture phase).
  useEffect(() => {
    if (!held) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const action = heldKey(e.key);
      if (!action) return;
      e.preventDefault();
      e.stopPropagation();
      if (action === 'back') {
        putBack(held);
        setHeld(null);
      } else if (action !== 'ignore') moveHeld(held, action, columns.current);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [held]);

  // The ring gone elsewhere (a click) leaves the work where it is.
  useEffect(() => {
    if (!held) return;
    const key = editCardKey(held.groupId, held.itemId);
    return navWatch(key, () => {
      if (navFocused() !== key) setHeld(null);
    });
  }, [held]);

  const pressCard = (itemId: string) => {
    if (held?.itemId === itemId) {
      setHeld(null);
      return;
    }
    navFocus(editCardKey(group.id, itemId));
    setHeld(pickUp(group.id, itemId));
  };

  const openMenu = (itemId: string) => {
    setHeld(null);
    // The ring on its tile first: closing the menu gives it back there.
    navFocus(editCardKey(group.id, itemId));
    setMenuFor(itemId);
  };

  const dragTile = (e: { button: number; clientX: number; clientY: number }, itemId: string) => {
    const before = currentDraft()?.def;
    if (!before) return;
    const inGroup = group.id;
    startDrag(e, {
      onStart: () => {
        setHeld(null);
        setDragged(itemId);
      },
      onOver: (under) => {
        const spot = under.closest<HTMLElement>('[data-drop-section]')?.dataset;
        if (!spot?.dropSection || spot.dropItem === itemId) return;
        const sectionId = spot.dropSection;
        const index = spot.dropIndex === 'end' ? Number.MAX_SAFE_INTEGER : Number(spot.dropIndex);
        changeDraft((d) => moveItem(d, inGroup, itemId, { sectionId, index }));
      },
      onDrop: () => setDragged(null),
      onCancel: () => {
        changeDraft(() => before);
        setDragged(null);
      },
    });
  };

  const dragTab = (e: { button: number; clientX: number; clientY: number }, id: string) => {
    const before = currentDraft()?.def;
    if (!before) return;
    startDrag(e, {
      onStart: () => setHeld(null),
      onOver: (under) => {
        const at = under.closest<HTMLElement>('[data-drop-group]')?.dataset.dropGroup;
        if (at !== undefined) changeDraft((d) => moveGroup(d, id, Number(at)));
      },
      onDrop: () => undefined,
      onCancel: () => changeDraft(() => before),
    });
  };

  /** False, with the reason shown and the draft kept, when it could not be saved. */
  const save = async (): Promise<boolean> => {
    if (busy.current) return false;
    busy.current = true;
    setError(null);
    setHeld(null);
    try {
      await saveDraft();
      return true;
    } catch (e) {
      setError(t('universes.edit.error.save', { error: userError(e) }));
      return false;
    } finally {
      busy.current = false;
    }
  };

  const cancel = () => {
    const wasNew = draft.origin === 'new';
    dropDraft();
    if (wasNew) onBack();
  };

  /** "Restore original" of a shipped universe, "Delete" of the user's own. */
  const remove = async () => {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    try {
      await (draft.origin === 'own' ? removeUniverse : deleteUniverse)(draft.def.id);
      dropDraft();
      if (draft.origin === 'own') onBack();
    } catch (e) {
      setError(t('universes.edit.error.delete', { error: userError(e) }));
    } finally {
      busy.current = false;
    }
  };

  const changePoster = async () => {
    setError(null);
    try {
      const path = await open({
        multiple: false,
        directory: false,
        title: t('universes.edit.poster.pick'),
        filters: [{ name: t('universes.edit.poster.kind'), extensions: [...LOGO_EXTENSIONS] }],
      });
      if (typeof path === 'string') setPoster(await readPicture(path));
    } catch (e) {
      setError(t('universes.edit.error.poster', { error: userError(e) }));
    }
  };

  /** Leaving, from the question: it closes first, so the ring can go where the way leads. */
  const answer = (proceed: () => void, keep: boolean) => {
    setDialog(null);
    window.setTimeout(() => {
      if (!keep) {
        proceed();
        dropDraft();
      } else void save().then((saved) => saved && proceed());
    }, 0);
  };

  if (!group) return null;
  const items = group.sections.flatMap((s) => s.items);
  const itemOf = (id: string) => items.find((i) => i.id === id);
  const nameOf = (item: UniverseItem) => workTitle(item, rows.rowOf(item));

  const menuOf = (item: UniverseItem) => {
    const then = (next: Dialog) => () => {
      setMenuFor(null);
      setDialog(next);
    };
    const isSeries = item.tmdb.type === 'tv' && item.kind !== 'movie';
    return (
      <ItemMenu
        name={nameOf(item)}
        onClose={() => setMenuFor(null)}
        onRemove={() => {
          setMenuFor(null);
          changeDraft((d) => removeItem(d, item.id));
        }}
        onEdit={then({ kind: 'links', itemId: item.id })}
        onGroups={then({ kind: 'groups', itemId: item.id })}
        onSplit={isSeries ? then({ kind: 'split', itemId: item.id }) : undefined}
        onMerge={siblingsOf(def, item.id).length > 0 ? then({ kind: 'merge', itemId: item.id }) : undefined}
      />
    );
  };

  const close = () => setDialog(null);
  const dialogItem = dialog && 'itemId' in dialog ? itemOf(dialog.itemId) : undefined;

  return (
    <FocusProvider value={focusKey}>
      <div className={`search universe-page universe-editing ${held || dragged ? 'holding' : ''}`} ref={ref}>
        <FocusGroup kind="row" className="grid-head universe-edit-head" current={SAVE_KEY}>
          <FocusButton className="back-button" onSelect={onBack}>
            {t('common.back')}
          </FocusButton>
          <FocusButton focusKey={SAVE_KEY} className="btn-primary" onSelect={() => void save()}>
            {t('common.save')}
          </FocusButton>
          <FocusButton className="btn-secondary" onSelect={cancel}>
            {t('common.cancel')}
          </FocusButton>
          <NameField focusKey={NAME_KEY} label={t('universes.edit.name')} value={def.name} onCommit={setUniverseName} />
          <FocusButton className="btn-secondary" onSelect={() => void changePoster()}>
            {t('universes.edit.poster.change')}
          </FocusButton>
          <FocusButton className="btn-secondary" onSelect={() => logo && setPoster(null)}>
            {t('universes.edit.poster.remove')}
          </FocusButton>
          {draft.origin === 'modified' && (
            <ConfirmButton
              className="btn-secondary"
              confirmLabel={t('universes.edit.restoreConfirm')}
              onConfirm={() => void remove()}
            >
              {t('universes.edit.restore')}
            </ConfirmButton>
          )}
          {draft.origin === 'own' && (
            <ConfirmButton
              className="btn-secondary"
              confirmLabel={t('universes.edit.deleteConfirm')}
              onConfirm={() => void remove()}
            >
              {t('universes.edit.delete')}
            </ConfirmButton>
          )}
        </FocusGroup>
        {error && <div className="detail-error">{error}</div>}
        {logo && (
          <div className="universe-logo-block">
            <UniverseLogo logo={logo} background={draft.def.poster === undefined ? def.logoBackground : undefined} name={def.name} />
          </div>
        )}
        <GroupTabs
          groups={groups}
          chosen={group.id}
          onChoose={onGroup}
          onMenu={(id) => setDialog({ kind: 'group', groupId: id })}
          onAdd={() => setDialog({ kind: 'newGroup' })}
          onDragStart={dragTab}
        />
        {held && <div className="detail-note edit-hint">{t('universes.edit.holdHint')}</div>}
        <Phases
          group={group}
          rows={rows}
          marks={marks}
          heldId={held?.itemId ?? dragged}
          menuFor={menuFor}
          menuOf={menuOf}
          onPress={pressCard}
          onMenu={openMenu}
          onDragStart={dragTile}
          onAdd={(sectionId) => setDialog({ kind: 'add', sectionId })}
          onColumns={onColumns}
        />
        {dialog?.kind === 'links' && dialogItem && (
          <LinksDialog def={def} item={dialogItem} groupId={group.id} rows={rows} onClose={close} />
        )}
        {dialog?.kind === 'groups' && dialogItem && (
          <GroupsDialog
            name={nameOf(dialogItem)}
            groups={groups}
            holding={groupsHolding(def, dialogItem.id)}
            onClose={(ids) => {
              changeDraft((d) => setItemGroups(d, dialogItem.id, ids, editLabels()));
              close();
            }}
          />
        )}
        {dialog?.kind === 'group' && <GroupDialog def={def} groupId={dialog.groupId} onClose={close} />}
        {dialog?.kind === 'newGroup' && <NewGroupDialog onAdded={onGroup} onClose={close} />}
        {dialog?.kind === 'add' && (
          <AddWorksDialog
            def={def}
            groupId={group.id}
            titles={rows.titles ?? []}
            onAdd={(added) => {
              const { sectionId } = dialog;
              changeDraft((d) => addItems(d, group.id, sectionId, added));
              close();
              // Posters and details, behind the page; a failure leaves the works added.
              void fetchWorks(added, new Set(rows.byTmdbRef.current.keys()))
                .then(rows.reloadTitles)
                .catch((e) => console.warn('universes: could not fetch the added works', e));
            }}
            onClose={close}
          />
        )}
        {dialog?.kind === 'split' && dialogItem && (
          <SplitDialog item={dialogItem} name={nameOf(dialogItem)} onClose={close} />
        )}
        {dialog?.kind === 'merge' && dialogItem && (
          <MergeDialog item={dialogItem} name={nameOf(dialogItem)} onClose={close} />
        )}
        {dialog?.kind === 'unsaved' && (
          <UnsavedDialog
            text={t('universes.edit.unsaved.text', { name: def.name })}
            onSave={() => answer(dialog.proceed, true)}
            onDiscard={() => answer(dialog.proceed, false)}
            onStay={close}
          />
        )}
      </div>
    </FocusProvider>
  );
}
