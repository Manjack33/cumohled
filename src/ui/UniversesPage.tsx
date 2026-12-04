/**
 * Level 1 of the Universes tab: the list of universes, shipped and the user's.
 * Opening one pushes a `universe` view, so Back returns here.
 */
import { useMemo } from 'react';
import FocusButton from './FocusButton';
import FocusGroup, { FocusProvider } from './FocusGroup';
import { useNavGroup } from './focusGroups';
import { useLanding } from './focusStore';
import { computeStates } from '../universes/state';
import { allItems } from '../universes/ids';
import { useUniverses } from '../universes/text';
import { useAllTitles } from '../universes/useTitles';
import { posterFor, reportBrokenLogo, useUniverseLogos } from '../universes/logos';
import { useUniverseEntries } from '../universes/store';
import { startNewDraft } from '../universes/draft';
import { newId, newUniverse } from '../universes/editOps';
import { t, useAppLanguage } from '../i18n';
import './universes.css';

const PAGE_KEY = 'universes-page';
const NEW_KEY = 'universes-new';
const universeTileKey = (id: string) => `universe-tile:${id}`;

export default function UniversesPage({ onOpen }: { onOpen: (id: string) => void }) {
  useAppLanguage();
  const universes = useUniverses();
  const entries = useUniverseEntries();
  const { ref, focusKey } = useNavGroup<HTMLDivElement>({ kind: 'column' }, { focusKey: PAGE_KEY });
  const titles = useAllTitles();
  const logos = useUniverseLogos();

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

  useLanding(universes[0] ? universeTileKey(universes[0].id) : NEW_KEY);

  /** A draft only: nothing is written until it is saved (draft.ts). */
  const createUniverse = () => {
    // The time keeps it apart from a universe made on another computer.
    const id = newId(`u-${Date.now().toString(36)}`, universes.map((u) => u.id));
    const group = t('universes.edit.group.default');
    startNewDraft(newUniverse(id, { universe: t('universes.edit.new'), group, short: group }));
    onOpen(id);
  };

  return (
    <FocusProvider value={focusKey}>
      <div className="search universes-page" ref={ref}>
        <FocusGroup kind="row" className="grid-head universes-head">
          <h2 className="grid-heading">{t('common.nav.universes')}</h2>
          <FocusButton focusKey={NEW_KEY} className="btn-secondary universes-new" onSelect={createUniverse}>
            {t('universes.edit.new')}
          </FocusButton>
        </FocusGroup>
        <FocusGroup kind="row" className="universes-list">
          {universes.map((def) => {
            const c = counts.get(def.id);
            const entry = entries.find((e) => e.def.id === def.id);
            const logo = entry && posterFor(entry, logos);
            // The background belongs to the shipped logo, not to a picture of the user's.
            const background = def.poster === undefined ? def.logoBackground : undefined;
            return (
              <FocusButton
                key={def.id}
                focusKey={universeTileKey(def.id)}
                className={`universe-tile${logo ? ' has-logo' : ''}`}
                label={logo ? (titles && c ? `${def.name}, ${t('universes.summary', { owned: c.owned, total: c.total })}` : def.name) : undefined}
                style={logo && background ? { background } : undefined}
                onSelect={() => onOpen(def.id)}
              >
                {logo ? (
                  <>
                    <img className="universe-tile-logo" src={logo} alt="" draggable={false} onError={() => reportBrokenLogo(logo)} />
                    {titles && c && (
                      <span className="universe-tile-count" aria-hidden="true">
                        {t('universes.tile.count', { owned: c.owned, total: c.total })}
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    <span className="universe-tile-name">{def.name}</span>
                    {titles && c && (
                      <span className="universe-tile-summary muted">
                        {t('universes.summary', { owned: c.owned, total: c.total })}
                      </span>
                    )}
                  </>
                )}
              </FocusButton>
            );
          })}
        </FocusGroup>
      </div>
    </FocusProvider>
  );
}
