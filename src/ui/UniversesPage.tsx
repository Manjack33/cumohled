/**
 * Level 1 of the Universes tab: the list of universes (only the bundled ones
 * for now). Opening one pushes a `universe` view, so Back returns here.
 */
import { useMemo } from 'react';
import FocusButton from './FocusButton';
import FocusGroup, { FocusProvider } from './FocusGroup';
import { useNavGroup } from './focusGroups';
import { useLanding } from './focusStore';
import { computeStates } from '../universes/state';
import { allItems } from '../universes/ids';
import { UNIVERSES } from '../universes/registry';
import { useAllTitles } from '../universes/useTitles';
import { t, useAppLanguage } from '../i18n';
import './universes.css';

const PAGE_KEY = 'universes-page';
const universeTileKey = (id: string) => `universe-tile:${id}`;

export default function UniversesPage({ onOpen }: { onOpen: (id: string) => void }) {
  useAppLanguage();
  const { ref, focusKey } = useNavGroup<HTMLDivElement>({ kind: 'column' }, { focusKey: PAGE_KEY });
  const titles = useAllTitles();

  // Once per library read, not per render.
  const counts = useMemo(
    () =>
      new Map(
        UNIVERSES.map((def) => {
          const items = allItems(def);
          const states = computeStates(items, titles ?? []);
          const owned = items.filter((i) => states.get(i.id)?.kind === 'owned').length;
          return [def.id, { owned, total: items.length }] as const;
        })
      ),
    [titles]
  );

  useLanding(UNIVERSES[0] ? universeTileKey(UNIVERSES[0].id) : null);

  return (
    <FocusProvider value={focusKey}>
      <div className="search universes-page" ref={ref}>
        <h2 className="grid-heading">{t('common.nav.universes')}</h2>
        <FocusGroup kind="row" className="universes-list">
          {UNIVERSES.map((def) => {
            const c = counts.get(def.id);
            return (
              <FocusButton
                key={def.id}
                focusKey={universeTileKey(def.id)}
                className="universe-tile"
                onSelect={() => onOpen(def.id)}
              >
                <span className="universe-tile-name">{def.name}</span>
                {titles && c && (
                  <span className="universe-tile-summary muted">
                    {t('universes.summary', { owned: c.owned, total: c.total })}
                  </span>
                )}
              </FocusButton>
            );
          })}
        </FocusGroup>
      </div>
    </FocusProvider>
  );
}
