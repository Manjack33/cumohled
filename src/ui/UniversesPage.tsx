/**
 * Level 1 of the Universes tab: the list of universes, shipped and the user's
 * (UniverseList.tsx), with "New universe", "Import", "Export", "Remove" and,
 * when a shipped one is removed or modified, "Manage universes" in the heading
 * row. Opening one pushes a `universe` view, so Back returns here.
 */
import { useMemo } from 'react';
import FocusButton from './FocusButton';
import FocusGroup, { FocusProvider } from './FocusGroup';
import { useNavGroup } from './focusGroups';
import { useLanding } from './focusStore';
import { useUniverseTransfer } from './ImportFlow';
import UniverseList from './UniverseList';
import { universeTileKey } from './universeKeys';
import { useDraftGuard } from './useDraftGuard';
import { useUniverseManage } from './useUniverseManage';
import { useUniverseRemoval } from './useUniverseRemoval';
import { computeStates } from '../universes/state';
import { allItems } from '../universes/ids';
import { useUniverses } from '../universes/text';
import { useAllTitles } from '../universes/useTitles';
import { useUniversesRead } from '../universes/store';
import { startNewDraft } from '../universes/draft';
import { newId, newUniverse } from '../universes/editOps';
import { t, useAppLanguage } from '../i18n';
import './universes.css';

const PAGE_KEY = 'universes-page';
const NEW_KEY = 'universes-new';
const IMPORT_KEY = 'universes-import';
const EXPORT_KEY = 'universes-export';
const REMOVE_KEY = 'universes-remove';
const MANAGE_KEY = 'universes-manage';

export default function UniversesPage({ onOpen }: { onOpen: (id: string) => void }) {
  useAppLanguage();
  const universes = useUniverses();
  /** Until the removed ones and the order are read, no tiles: they would jump. */
  const read = useUniversesRead();
  const { ref, focusKey } = useNavGroup<HTMLDivElement>({ kind: 'column' }, { focusKey: PAGE_KEY });
  const titles = useAllTitles();

  // Once per library read, not per render.
  const counts = useMemo(
    () =>
      new Map(
        universes.map((def) => {
          const items = allItems(def);
          const states = computeStates(items, titles ?? []);
          const owned = items.filter((i) => states.get(i.id)?.kind === 'owned').length;
          return [def.id, { owned, total: items.length }] as const;
        })
      ),
    [titles, universes]
  );

  useLanding(!read ? null : universes[0] ? universeTileKey(universes[0].id) : NEW_KEY);

  const transfer = useUniverseTransfer();
  const removal = useUniverseRemoval();
  const manage = useUniverseManage();
  const editing = useDraftGuard();

  /** A draft only: nothing is written until it is saved (draft.ts). */
  const createUniverse = () =>
    editing.guard(undefined, () => {
      // The time keeps it apart from a universe made on another computer.
      const id = newId(`u-${Date.now().toString(36)}`, universes.map((u) => u.id));
      const group = t('universes.edit.group.default');
      startNewDraft(newUniverse(id, { universe: t('universes.edit.new'), group, short: group }));
      onOpen(id);
    });

  return (
    <FocusProvider value={focusKey}>
      <div className="search universes-page" ref={ref}>
        <FocusGroup kind="row" className="grid-head universes-head">
          <h2 className="grid-heading">{t('common.nav.universes')}</h2>
          <FocusButton focusKey={NEW_KEY} className="btn-secondary universes-new" onSelect={createUniverse}>
            {t('universes.edit.new')}
          </FocusButton>
          <FocusButton focusKey={IMPORT_KEY} className="btn-secondary" onSelect={transfer.importZip}>
            {t('universes.transfer.import')}
          </FocusButton>
          <FocusButton focusKey={EXPORT_KEY} className="btn-secondary" disabled={universes.length === 0} onSelect={transfer.chooseExport}>
            {t('universes.transfer.export')}
          </FocusButton>
          <FocusButton focusKey={REMOVE_KEY} className="btn-secondary" disabled={universes.length === 0} onSelect={removal.choose}>
            {t('universes.remove.button')}
          </FocusButton>
          {manage.offered && (
            <FocusButton focusKey={MANAGE_KEY} className="btn-secondary" tip={t('universes.manage.tip')} onSelect={manage.open}>
              {t('universes.manage.button')}
            </FocusButton>
          )}
        </FocusGroup>
        {editing.error && <div className="detail-error">{editing.error}</div>}
        {transfer.messages}
        {removal.errors}
        {manage.errors}
        {editing.dialog}
        {transfer.dialogs}
        {removal.dialog}
        {manage.dialog}
        {read && universes.length === 0 && <p className="muted universes-empty">{t('universes.empty')}</p>}
        {read && <UniverseList universes={universes} counts={titles ? counts : null} onOpen={onOpen} />}
      </div>
    </FocusProvider>
  );
}
